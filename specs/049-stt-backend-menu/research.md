# Research: Transcription Backend Menu

Evidence below is from the current source (paths cited); nothing was run.

## R1. Persistence and stale-edit detection

**Finding.** `SessionManager.setSttConfig` (`session.manager.ts`) queues on `queueConfig`, rechecks `current()`, writes atomically through `writeConfig(..., 'atomic', ..., sttConfig)`, then assigns `this.sttConfig` and calls `notifySpeechConfig()`. It has no revision, so a menu form cannot tell that the tool changed the settings. `AudioService` reads `sessionManager.getSttConfig()` per note.

**Decision.** Add `sttConfigRevision` (incremented on every successful STT commit, tool or menu) with `getSttConfigRevision()`, and `replaceSttConfig(candidate, expectedRevision, current)`. `ensureInitialized()` and the unreadable-config guard run **before** the queue: initialization awaits `queueConfig` (`session.manager.ts` ≈ 135–147), so calling it inside the queue could deadlock even after config has loaded. Inside the queue, in this order: (1) `current()` — request authority first, so an expired request never reports `unchanged` or stale; (2) candidate equals the current four fields → `'unchanged'`, no write; (3) revision ≠ expected → `StaleSttConfigError`, nothing written, newer settings untouched; (4) one atomic `writeConfig` that keeps its own pre-publication `current()` rechecks, then assign `sttConfig`, bump revision, notify. Failure at any point leaves memory and file as before (the existing assignment-after-write order). `setSttConfig` keeps signature/behaviour and shares a private commit helper.

**Rationale.** Same revision/queue/currentness pattern as `setLocalSttLanguage`/`setSpeechSettings`. Same-process only, as the spec requires; the existing multi-process last-writer limit is unchanged (documented in `docs/reference.md`).

**Alternatives.** Compare-by-value only (rejected: misses an A→B→A change and cannot distinguish "already equal" from "superseded"); a persisted version field (rejected: new field, downgrade/ignore semantics, spec forbids new persisted fields); cross-process merge (out of scope).

## R2. Managed STT lifecycle on save

**Finding.** `notifySpeechConfig()` → `syncManagedSpeech()` (`whatsapp-ng.ts`) → `ManagedSpeechService.update(state)`. For each role, when the key changes it retires the previous entry (`queueRetirement`) and, if connected and the saved profile matches the trusted `CRISPASR_STT_CMD` endpoint/model, **reads `this.env[selected.env]` and forks the worker** (`start`). It can also call `failRole` (operator notification) when the key variable is missing. Other callers of `syncManagedSpeech`: the status callback on connect (`whatsapp-ng.ts` ≈ line 380), startup (≈ 752), TTS preparation, and `AudioService`'s remote gate (`beforeRemote`, line 107) *before* `managedSpeech.gate`. Therefore the first remote note for a matching profile already starts the server by an existing mechanism, and `gate` waits for readiness.

**Decision.** Add an options argument `update(state, { start = true })`. With `start: false` the service still records state and still retires entries whose key changed (existing retirement and cancellation of in-flight managed work, unchanged), but returns before the descriptor-invalid reporting, platform check, key read, `failRole` and `start`. The `SessionManager` speech-config callback gains a `startup` boolean (`true` by default, `false` only from `replaceSttConfig`); `whatsapp-ng.ts` forwards it as `syncManagedSpeech(startup)`. `setSttConfig` (tool) passes `true`, so tool behaviour is unchanged.

**Consequence.** After a menu save while connected with a matching managed profile: no key read, no provider contact, no start at save time. Startup stays with whichever **existing** sync runs next — Connect/status/startup, TTS preparation, or the remote gate on the next voice note (typically the first). The feature adds no trigger and imposes no Off/Connect requirement. Because Connect and TTS preparation can also synchronize managed speech, the confirmation text must not claim the key is read only while transcribing; it promises only that saving reads no key and contacts no provider. Failures follow existing rules, with no fallback.

**Alternatives.** Skip `notifySpeechConfig` entirely on menu save (rejected: leaves a stale entry for the old profile running, contradicts "existing retirement"); guard on `connected` (rejected: that is exactly the case to protect); changing `update()` default (rejected: alters tool behaviour).

## R3. Validation parity and shared predicates

**Finding.** `createRemoteAudioTranscriber` (`remote-audio.transcriber.ts`) is the single validator, used by the tool (as construction-only validation) and by `AudioService`. Order: invalid non-empty language → throw; all of endpoint/model/env undefined or `''` → `null` (Local); otherwise all three must be strings with model non-blank/≤256/no CR LF NUL, endpoint ≤2048 and a parseable URL passing `allowsPlainHttp` with no username/password/search/hash, env ≤128 matching `^[A-Za-z_][A-Za-z0-9_]*$`.

**Decision.** One pure module, `src/services/stt-config-validation.ts`, owns the **complete** validation: `classifySttConfig(config: SttConfig): SttClassification` implements exactly the ordered rules above (invalid language → invalid; all-three-unset-or-`''` → local; otherwise per-field required checks including model `trim()` non-empty, length bounds, CR/LF/NUL, URL parse, `allowsPlainHttp`, no credentials/query/fragment, env-name regex) and reports a per-field result. It imports only `endpoint-policy` and `local-stt-options`, never the transcriber, so there is no cycle. `createRemoteAudioTranscriber` calls it and throws its existing message when `kind === 'invalid'`, returning `null` for `local` (behaviour and text unchanged; existing transcriber tests are the regression guard). The menu calls the same function on the candidate; there is no second final gate and no per-field copy to drift. A complete candidate additionally requires that endpoint, model and env are all nonblank (a classifier `local` result for a form with all three blank is rejected by the menu as incomplete, not treated as a Local reset).

**No normalization.** The menu never trims or rewrites a nonblank value: what is typed (or carried over from the saved raw value) is exactly what is validated and persisted, so `" KEY"` is rejected by both menu and tool, and any value the tool accepts is persisted identically. Only an input that is empty or whitespace-only counts as *blank*: for language it clears the saved language; for a required field it leaves the draft field empty, rejected at Save as incomplete. The parity matrix (SC-003) therefore compares the same raw strings through the menu path and the tool's `execute`, including padded values.

**Alternatives.** Re-implement validation in the view (rejected: drift); route the menu through the tool's `execute` (rejected: owner/local authorization, tool-call semantics, `{}` reset semantics); validator calls the transcriber factory (rejected: circular import and constructs a transcriber to validate).

## R4. Classification and display safety

**Decision.** `describeSttConfig(config)` (same module) is built on `classifySttConfig` and mirrors the runtime exactly: invalid non-empty language → `invalid`; all three required fields unset-or-`''` → `local` (with `hasRemoteFields` true when any raw field, including a valid language-only value or `''`, is present, so Local selection is not a no-op); otherwise any failing required field → `invalid`; else `remote`. Each field gets `unset | valid | invalid`.

**Display text and draft values are separate.** The description returns a display-safe `display` string per field; raw draft values are never derived from it:

- invalid → the word "invalid" by field name, never the value (URL-embedded credentials, non-string JSON, over-length, bad names);
- valid endpoint → `origin + pathname` for **display only**;
- valid model/env/language → shown only if free of C0/C1 control characters; otherwise a fixed hidden-value placeholder;
- a **hidden** value is excluded from summaries, confirmations and input prefills (the prompt opens empty and says a value is hidden). Display text is never written back.

The draft (R5) holds raw values: untouched fields carry their saved raw string verbatim (valid ones only), so editing only the model cannot normalize, clear or replace an untouched endpoint — even when its display form differs from its raw form or is hidden. An *invalid* saved field starts empty in the draft and must be re-entered.

`Local` display for a valid language-only value; `Invalid` for an invalid language-only value (the runtime throws on it before it would choose Local).

## R5. UI flow

**Decision.** `showSttBackendSettings(ctx, session, actions)` in a new view. The Advanced list entry itself shows the backend (R5a). Screen → select among **Local**, **Remote STT**, **Back**. Remote STT opens a staged **draft** menu: Edit endpoint / Edit model / Edit key-variable name / Edit remote language / Save / Back. A draft starts from the raw valid saved values (untouched fields stay byte-identical) or empty. Each edit takes the typed text verbatim and validates that single field with the shared classifier (language: `auto` or code, blank clears; required fields: blank leaves the draft field empty, rejected at Save as incomplete). Prompts are prefilled only with values that are valid *and* display-safe; hidden values are never prefilled. Save runs the shared classifier on the candidate, shows an explicit confirmation (display-safe fields, key-variable **name**, and a line promising that saving reads no key and contacts no provider; it does not claim when the key is read), then `replaceSttConfig`. Local: the screen snapshot decides only whether a confirmation is shown — one naming what will be cleared (counts, never invalid contents) when the snapshot has a remote field, none when it has none. Every Local action that proceeds calls `replaceSttConfig({}, baseline, current)`; the view never skips the guard from the snapshot, so a screen that showed Local while the tool saved Remote STT is rejected as stale and the newer profile is preserved. Only the session's `'unchanged'` result produces the "already Local; nothing changed" notice, and a stale result produces the reopen notice and a re-render from fresh settings. The expected revision is captured when the screen is (re)rendered and used for both flows, so a form left open across a tool change is rejected as stale.

**Why a draft menu rather than four sequential inputs.** Spec scenario "edit only the model, others preserved" needs a keep-semantics that the Pi `input` placeholder does not provide (Enter on a placeholder returns an empty string, as the local-language Set already shows).

**R5a. Entry label.** FR-002 requires the *entry* to show the backend, so the Advanced list label is dynamic: `Transcription backend: Local | Remote STT | Invalid Remote STT configuration`, recomputed on every render from `describeSttConfig(session.getSttConfig())`; field details stay in the submenu. Selection compares against the same computed label. The existing gate (invalid saved TTS settings → Voice offers only its reset) is inherited unchanged; no TTS repair path is added.

**Authority.** The view only uses `actions.current` (already `voiceActions().current`: request authority + runtime/account/generation) and passes it to `replaceSttConfig`; on failure with `!actions.current()` it calls `expireSettingsRequest()` like the sibling views. No WhatsApp connection, owner or `ensureInitialized`-time requirement beyond the existing config-readable guard; Voice is reachable Off/disconnected because it only needs `SessionManager`.

## R6. "Next note" and "in-flight note"

**Finding.** `AudioService.transcribe` reads `getSttConfig()` once per note, builds `remote = createRemoteAudioTranscriber(...)` and one local options snapshot, then runs that single transcriber with no retry or fallback. Switching to Local mid-note leaves the remote request running; switching to Remote leaves the local run on its captured backend. Only managed-server retirement/abort (R2) can end an in-flight remote note, which is the allowed existing behaviour.

**Decision.** No `AudioService` change. Add regression tests holding a transcription open across a save (both directions), asserting the held note never reaches the other backend and the next note does; and a Remote STT failure test asserting no local transcriber is selected.

## R7. Accepted limitations (not regressions)

- The Voice screen is gated on readable speech settings (`getSpeechSettings()` throws when saved TTS/voice settings are invalid; the view then offers only reset). The new entry is under Advanced, so it inherits that gate. Same as Local transcription language today.
- Another Pi process writing STT settings is not detected (last-writer, documented).
- `AudioService.refreshLocalSelection()` is not called on a backend change; local selection caching is untouched by this feature.

## R8. Test placement

The connected "save → next-note startup" regression must exercise the **real wiring**, which the existing `whatsapp-ng.extension.test.ts` does not (it mocks `SessionManager` and `setSpeechConfigCallback` wholesale) and the FFmpeg-gated `remote-stt.integration.test.ts` cannot guarantee. New `tests/unit/whatsapp-ng.stt-backend.extension.test.ts` loads the production entry with a **real** `SessionManager` in a disposable root and a **real** `ManagedSpeechService`, mocking only boundaries: `node:child_process` `fork` (fake worker), the `CRISPASR_STT_CMD` environment descriptor and key-variable access (spied), the Baileys socket, `fetch`, and the audio-conversion seam so no FFmpeg is needed. It drives `/whatsapp` → Voice → Advanced → Transcription backend, then a voice note. Assertions: save while connected → no fork, no key read, no fetch; the next note's existing remote gate starts the worker; the same test in Off/no-owner state saves successfully; the existing FFmpeg-gated suite keeps the end-to-end upload cases.

## R9. Documentation scope

`docs/reference.md` (Voice/Advanced speech settings paragraph, Remote STT section: terminal control now exists; tool unchanged), `docs/menu-diagrams.md` (section 8 tree + notes), `README.md` (line ~84 voice setup mention), `CHANGELOG.md`. `SECURITY.md`/`DEPENDENCIES.md`: no change (no new dependency/boundary). `tests/manual/prerelease-acceptance.md`: add one bounded scenario.

## Open items for review (non-blocking)

1. **Verbatim input** (R3): no trimming; padded required values are rejected exactly as the tool rejects them.
2. **Startup timing** (R2): deferred to the next existing sync; no new trigger.
3. **Hidden-value placeholder** (R4): model/env/language values with control characters are hidden from summaries and prefills; the backend label is unaffected.
