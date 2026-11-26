---
description: "Task list for 049 Transcription Backend Menu"
---

# Tasks: Transcription Backend Menu

**Input**: Design documents from `specs/049-stt-backend-menu/` — [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1–R9), [data-model.md](data-model.md), [contracts/terminal-ui.md](contracts/terminal-ui.md), [contracts/config-and-lifecycle.md](contracts/config-and-lifecycle.md), [quickstart.md](quickstart.md)

**Tests**: Included. The repo requires a failing regression before a fix (`AGENTS.md` → Validation) and the user requires two named regressions (stale Local no-op: T005, T033, T034; managed STT startup on the next note, not on save, without FFmpeg: T026–T027). Within each phase, write the test tasks first and confirm they fail for the expected reason before the implementation tasks.

**Organization**: Grouped by user story. Foundational services (Phase 2) block every story because all five depend on the shared validator, the guarded save and the retire-only managed-speech notification.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: different file, no dependency on an incomplete task
- Paths are relative to the repository root; `data-model.md` citations name `Entity.field` there
- Isolation for every command: disposable `HOME`/`PI_CODING_AGENT_DIR`, credential-free `env -i`, `WHATSAPP_NG_LOCALE=en` (see [quickstart.md](quickstart.md)); synthetic data and key-variable **names** only; no real account, provider, key, model download or managed server

## Path Conventions

Single project: `src/services/`, `src/ui/`, `src/i18n.ts`, `whatsapp-ng.ts`, `tests/unit/`.

---

## Phase 1: Setup

**Purpose**: Establish a verified baseline; no behaviour change.

- [X] T001 Run the affected suites in isolation and record the result as the baseline: `npm test -- --maxWorkers=2 tests/unit/session.manager.test.ts tests/unit/managed-speech.service.test.ts tests/unit/remote-audio.transcriber.test.ts tests/unit/audio.service.test.ts tests/unit/voice-settings.view.test.ts tests/unit/terminal-menu-i18n.test.ts tests/unit/whatsapp-ng.extension.test.ts tests/unit/remote-stt.integration.test.ts`; note which tests skip (the FFmpeg-gated suite in `tests/unit/remote-stt.integration.test.ts` skips without FFmpeg and is not evidence).
- [X] T002 [P] Read the owners this feature touches so later tasks need no rediscovery: `src/services/session.manager.ts` (`setSttConfig`, `queueConfig`, `writeConfig`, `notifySpeechConfig`, `ensureInitialized`), `src/services/managed-speech.service.ts` (`update`, `queueRetirement`, `gate`), `src/services/remote-audio.transcriber.ts` (`createRemoteAudioTranscriber`), `src/ui/voice-settings.view.ts`, `src/ui/locale-settings.view.ts` (sibling view pattern), `whatsapp-ng.ts` (`syncManagedSpeech`, `setSpeechConfigCallback`, `voiceActions`). Record nothing; no edits.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared validator, guarded save, retire-only managed-speech notification, localized strings.

**⚠️ CRITICAL**: No user story starts before this phase completes.

### Tests first (must fail first)

- [X] T003 [P] Create `tests/unit/stt-config-validation.test.ts` covering `classifySttConfig` and `describeSttConfig` (research R3/R4): the classification table in [data-model.md](data-model.md) `SttBackendDescription.kind` / `SttBackendDescription.hasRemoteFields` (nothing saved; valid language-only → `local` with `hasRemoteFields` true; invalid language-only → `invalid`; `''`-only fields → `local`; partial profile → `invalid`; complete → `remote`); every per-field rule of `SttConfig.sttEndpoint`, `SttConfig.sttModel`, `SttConfig.sttEnv`, `SttConfig.sttLanguage` (non-string JSON, over-length, CR/LF/NUL model, URL credentials/query/fragment, plain-HTTP opt-in both ways via `WHATSAPP_NG_ALLOW_PLAIN_HTTP`, bad env name, `auto`); `SttBackendDescription.fields` display rules (endpoint shown as origin+path only; invalid never echoed; control-character values hidden with no prefill; `SttBackendDescription.invalidFields` names only); no import of `remote-audio.transcriber` from the module (assert via module source or import graph).
- [X] T004 [P] Create `tests/unit/session.manager.stt-replace.test.ts` for `replaceSttConfig` / `getSttConfigRevision` / `StaleSttConfigError` per [contracts/config-and-lifecycle.md](contracts/config-and-lifecycle.md), using the isolated-root helpers in `tests/unit/session.manager.test.ts`: saved → exactly one `writeConfig` and revision +1 and unrelated settings plus `localSttLanguage` preserved; Local `{}` clears all four fields; failed atomic `rename` → memory, file and revision unchanged; unreadable config → rejects with nothing written; **no deadlock when called immediately after construction** (initialization runs before the queue; use a fake-timer or timeout guard so a deadlock fails the test); `current()` false → rejects `Settings request expired` and writes nothing; tool `setSttConfig` still behaves as before and bumps the revision (`SessionManager.sttConfigRevision`).
- [X] T005 [P] In the same file (`tests/unit/session.manager.stt-replace.test.ts`) add the **stale Local no-op regression** (spec FR-017/FR-018, US4 scenario 6, SC-002) — [data-model.md](data-model.md) `Staged-edit baseline.expectedRevision`: (a) with a saved Remote STT profile, capture revision R, then `setSttConfig({})` (the tool path) clears it (revision R+1); `replaceSttConfig({}, R)` MUST resolve `'unchanged'`, MUST NOT throw `StaleSttConfigError`, MUST NOT call `writeConfig`/rename, MUST NOT notify the speech callback, and MUST leave revision at R+1; (b) the same stale Local after the tool instead changed to a *different* remote profile → `StaleSttConfigError`, file/memory still the newer profile, no write; (c) stale Remote candidate that already equals the newer settings → `'unchanged'`; (d) **ordering**: an expired `current()` with an equal candidate or a stale revision rejects as expired, never `'unchanged'`/stale (authority first); (e) Local with a valid language-only value saved is a write (clears it), not a no-op; (f) A→B→A change while a form is open is detected as stale via the revision (not value comparison) when the candidate differs.
- [X] T006 [P] Extend `tests/unit/managed-speech.service.test.ts` for `update(state, { start: false })` ([contracts/config-and-lifecycle.md](contracts/config-and-lifecycle.md) → `ManagedSpeechService.update`): with a connected state and a trusted `CRISPASR_STT_CMD` matching the saved profile, `start:false` performs no key-variable read (counting env proxy), no `fork`, no `failRole`/notify; a running entry whose key changes is still retired/aborted exactly as today; a later default `update(state)` starts as before; the default (no options) path is byte-for-byte unchanged against the existing assertions.
- [X] T007 [P] Extend `tests/unit/remote-audio.transcriber.test.ts`: add a regression asserting `createRemoteAudioTranscriber` outputs (null / throws the existing message / transcriber) are unchanged for the T003 matrix, so the delegation in T010 cannot alter behaviour.

### Implementation

- [X] T008 Create `src/services/stt-config-validation.ts` (pure; imports only `endpoint-policy.js` and `local-stt-options.js`): export `classifySttConfig(config: SttConfig)` implementing the ordered rules in research R3 (the rules of [data-model.md](data-model.md) `SttConfig.sttEndpoint`, `SttConfig.sttModel`, `SttConfig.sttEnv`, `SttConfig.sttLanguage`, moved verbatim from `createRemoteAudioTranscriber`; no trimming or normalization) and `describeSttConfig(config)` returning `SttBackendDescription` (`kind`, `hasRemoteFields`, `fields`, `invalidFields`) with the display-only/`prefill` rules of research R4 and a fixed hidden-value placeholder. Strict TypeScript, no `any`; make T003 pass.
- [X] T009 Export the types needed by the view from `src/services/stt-config-validation.ts` (`SttField`, `SttFieldState`, `SttBackendDescription`) and add `buildRemoteCandidate(draft)` per [data-model.md](data-model.md) `RemoteSttDraft.endpoint`/`.model`/`.env`/`.language` and `RemoteCandidateResult`: raw verbatim values, empty or whitespace-only input = blank (language clears; required field stays undefined and is reported missing), complete only when all three required fields are defined and `classifySttConfig(candidate).kind === 'remote'`; returns `{ ok: true, config } | { ok: false, missing, invalid }` with field names only. Extend T003 with these cases first.
- [X] T010 Edit `src/services/remote-audio.transcriber.ts`: make `createRemoteAudioTranscriber` call `classifySttConfig` (return `null` for `local`, throw the existing `RemoteSttError` message for `invalid`, build the transcriber for `remote`) with identical behaviour and error text; remove the duplicated inline checks; make T007 and the existing transcriber tests pass.
- [X] T011 Edit `src/services/session.manager.ts`: add `sttConfigRevision` (starts 0, in memory only), `getSttConfigRevision()`, exported `StaleSttConfigError`, and `replaceSttConfig(candidate, expectedRevision, current)` in the exact order of [contracts/config-and-lifecycle.md](contracts/config-and-lifecycle.md) (initialization and unreadable guard **before** `queueConfig`; inside one queued task: `current()` first → strict raw equality → `'unchanged'` → revision check → one `writeConfig(..., 'atomic', ..., candidate)` carrying `current` → assign `sttConfig`, bump revision, `notifySpeechConfig(false)`). Make `setSttConfig` share the commit and bump the revision while keeping its signature and `notifySpeechConfig(true)`. Change `setSpeechConfigCallback` to `(startup: boolean) => void`; `setSpeechSettings` (≈ line 517) passes `true`. Make T004 and T005 pass.
- [X] T012 Edit `src/services/managed-speech.service.ts`: `update(state, options?: { start?: boolean })`; with `start === false` keep the state assignment and the existing retire-on-key-change block, then `continue` before the invalid-descriptor report, platform check, key-variable read, `failRole` and `start`. Default behaviour unchanged. Make T006 pass.
- [X] T013 Edit `whatsapp-ng.ts`: `sessionManager.setSpeechConfigCallback(startup => syncManagedSpeech(startup))` (line ≈ 105) and `syncManagedSpeech(startup = true)` forwarding `{ start: startup }` to `managedSpeech.update`; leave every other `syncManagedSpeech()` call (connect, status callback, startup ≈ 752, TTS preparation ≈ 376–381, `AudioService` remote gate ≈ 106–108) untouched so startup stays with those existing syncs.
- [X] T014 [P] Edit `src/i18n.ts`: add the `voice.stt*` keys used by [contracts/terminal-ui.md](contracts/terminal-ui.md) in `en`, `pt-BR`, `es` and `fr` (entry label with `{state}`, state names, field labels, prompts, missing/invalid field messages, Local confirmation with count, Remote confirmation promising only that **saving reads no key and contacts no provider** — no claim about when the key is read, outcomes saved / already matches / stale-reopen, hidden-value placeholder, Back label). Add the all-locales coverage case for these keys to `tests/unit/terminal-menu-i18n.test.ts` (write the test first and see it fail).

**Checkpoint**: validator, guarded save, retire-only update and strings exist and are unit-tested; no user-visible change yet.

---

## Phase 3: User Story 1 — See and switch the active transcription backend (P1) 🎯 MVP

**Goal**: The Advanced entry shows the backend; the operator can switch Local ↔ Remote STT from the terminal; the next note uses it.

**Independent Test**: WhatsApp Off, no owner: entry shows Local → set a valid Remote STT profile → entry shows Remote STT and `config.json` holds exactly the three fields → choose Local → fields gone, `localSttLanguage` untouched; a following synthetic note uses the saved backend.

### Tests for User Story 1 (write first, expect failure)

- [X] T015 [P] [US1] Extend `tests/unit/voice-settings.view.test.ts`: the Advanced list shows `Transcription backend: Local | Remote STT | Invalid Remote STT configuration` (spec FR-002) directly after Local transcription language and nowhere outside Advanced; the label is recomputed after a save; selecting it opens the submenu; the existing invalid-saved-TTS gate is unchanged and no TTS repair path appears.
- [X] T016 [P] [US1] Create `tests/unit/stt-backend.view.test.ts` (reuse the `setup()` fake-session/fake-ctx style of `tests/unit/voice-settings.view.test.ts`, with the fake session exposing `getSttConfig`, `getSttConfigRevision`, `replaceSttConfig`): submenu title shows the state and field rows per [contracts/terminal-ui.md](contracts/terminal-ui.md); **Local** with a saved profile → confirmation naming the field count and stating the local transcription language is unchanged → `replaceSttConfig({}, baseline, current)` once; **Local** when the screen snapshot has no remote field → no confirmation (nothing to confirm), but `replaceSttConfig({}, baseline, current)` is still called once; only a session `'unchanged'` result produces the "Already using Local; nothing changed" notice (the snapshot decides whether to show a confirmation, never whether to skip the guard); **Local** with a valid language-only value displays Local but performs the clearing write; **Remote STT** from Local → draft menu → set endpoint/model/env → Save → confirmation → exactly one `replaceSttConfig` carrying the baseline revision; Back leaves everything untouched. **Stale Local regression (screen shows Local, tool saves Remote STT)**: render the submenu while the fake session holds no remote field (shows Local, baseline revision R); before the operator acts, the fake tool path saves a complete Remote STT profile (revision R+1); the operator then chooses Local → the view calls `replaceSttConfig({}, R, current)` (every Local choice does; no short-circuit from the stale screen), the session rejects it with `StaleSttConfigError`, the view shows the stale-reopen notice, saves nothing, and the saved/active profile is still the newer Remote STT profile (assert `getSttConfig()` equals it and no `{}` write happened); the re-rendered screen shows Remote STT with baseline R+1. This is a different case from the Remote → Local `'unchanged'` no-op in T033 (there the saved settings already equal `{}` at confirmation).
- [X] T017 [P] [US1] Extend `tests/unit/audio.service.test.ts` (FFmpeg-independent: override the private `convertToWav` with `vi.spyOn(AudioService.prototype as any, 'convertToWav')` writing a tiny file; stub the transcriber boundaries): a config provider switched between two `transcribe` calls routes the first note to Local and the second to Remote (and back) with no new `AudioService` instance, restart or reconnect (spec FR-025).

### Implementation for User Story 1

- [X] T018 [US1] Create `src/ui/stt-backend.view.ts`: `showSttBackendSettings(ctx, session, actions)` with a narrow `SttSettingsSession` interface (`getSttConfig`, `getSttConfigRevision`, `replaceSttConfig`) and the shared `actions.current`; render the submenu from `describeSttConfig`; capture the baseline revision when each screen render starts; implement Local (**every Local choice calls `replaceSttConfig({}, baseline, current)`**; the screen snapshot decides only whether a confirmation is shown — skipped when it has no remote field, shown with the field count otherwise — never whether to skip the guard, so a concurrent tool save is rejected as stale rather than overwritten; the only no-change notice comes from the session's `'unchanged'` result) and the Remote STT draft menu (Edit endpoint / model / key variable name / remote language / Save / Back) holding raw values per [data-model.md](data-model.md) `RemoteSttDraft.endpoint`/`.model`/`.env`/`.language`, Save → `buildRemoteCandidate` → confirmation → `replaceSttConfig`; handle the outcomes needed by T016 here: `'saved'` → saved notice, `'unchanged'` → no-change notice, `StaleSttConfigError` → stale-reopen notice with no retry or merge and re-render from freshly read settings with a newly captured baseline (so T016's stale Local regression passes at the MVP checkpoint); localized strings only (T014). Never request or display a key. Make T016 pass.
- [X] T019 [US1] Edit `src/ui/voice-settings.view.ts`: add the dynamic `Transcription backend: <state>` entry to the Advanced list (computed per render via `describeSttConfig(session.getSttConfig())`), compare selection against the same computed label, dispatch to `showSttBackendSettings`, and widen the session interface with the three STT members; keep `showOwnerSettings` and all existing entries unchanged. Make T015 pass.
- [X] T020 [US1] Edit `whatsapp-ng.ts` only if needed so `showVoiceSettings(ctx, sessionManager, voiceActions(...))` passes the real `SessionManager` STT members (no new tool or phone surface); confirm with `npx tsc --noEmit` (`npm run typecheck`) and make T017 pass (expected to pass without `audio.service.ts` changes; if it fails, fix minimally in `src/services/audio.service.ts` and note why).

**Checkpoint**: MVP — switch from the terminal, next note follows the saved backend.

---

## Phase 4: User Story 2 — Edit Remote STT settings safely (P1)

**Goal**: Validated, verbatim, display-safe editing; never a key; no Local-reset shortcut in the Remote form.

**Independent Test**: Valid combinations save once; invalid/incomplete ones save nothing and name fields only; no prompt, summary or message contains a key, URL credential or control character; editing one field leaves untouched fields byte-identical.

### Tests for User Story 2 (write first, expect failure)

- [X] T021 [P] [US2] Extend `tests/unit/stt-backend.view.test.ts`: editing only the model carries the saved **raw** endpoint/env/language into the candidate byte-for-byte — including an endpoint whose display form (origin+path) differs from its raw form (trailing slash, or a leading space that `new URL` tolerates) and a saved runtime-valid model containing control characters, which is never prefilled, never shown and never replaced; blank language clears it; `auto` accepted; **parity, not blanket rejection** — padded values are accepted or rejected exactly as `classifySttConfig`/`createRemoteAudioTranscriber` decide, with no trimming by the menu: `" KEY"` (env fails `^[A-Za-z_][A-Za-z0-9_]*$`) is rejected, a leading-space endpoint such as `" https://stt.example/v1"` that `new URL` accepts is accepted **and persisted verbatim with its space** (candidate raw value equals the typed value, and the menu and the tool agree), a padded model is accepted verbatim (the runtime trims only at request time), while a leading-space URL that fails the policy (plain HTTP without opt-in, credentials, query, fragment) is rejected by both; for each case assert the menu verdict equals `classifySttConfig`'s verdict; whitespace-only required input leaves the field empty and Save reports it missing; all-blank Save → "Incomplete: endpoint, model, key variable name", never a Local reset; a rejected field names the field and leaves the draft unchanged; confirmation text promises only that saving reads no key and contacts no provider and contains no claim about when the key is read; no prompt, title, notify or confirm string ever contains a key value (set a sentinel in the env and assert it never appears).
- [X] T022 [P] [US2] Extend `tests/unit/stt-backend.view.test.ts` with display-safety cases (spec US2 scenario 7, FR-003, SC-004): keep two groups apart. **(a) Invalid saved fields** — an endpoint with embedded credentials, query or fragment, plain HTTP without opt-in, or unparseable; an env name with a control character or space (fails the name regex); a language failing the syntax check; a model containing CR/LF/NUL or over 256 characters — render as `invalid` by field name only, never echoed; the label is **Invalid Remote STT configuration**; saved data is untouched until a valid Save or Local; an invalid saved field starts empty in the draft and must be re-entered. **(b) Runtime-valid but display-unsafe** — a saved model containing ESC/C1/tab or other control characters other than CR/LF/NUL passes `createRemoteAudioTranscriber`, so the label stays **Remote STT**, the model row shows the fixed hidden-value placeholder, the value is never rendered in titles, prefills or confirmations, and a candidate that leaves the model untouched keeps its raw bytes. Do not treat (b) as invalid and do not treat (a) as merely hidden.
- [X] T023 [P] [US2] Extend `tests/unit/whatsapp-ng.extension.test.ts` with the SC-003 parity matrix: for a table of raw **complete** candidates (valid/invalid endpoint incl. plain HTTP with and without opt-in, credentials/query/fragment, model, env name, language incl. `auto`, padded values), run the registered `configure_wa_stt` tool (`pi.tools.get('configure_wa_stt').execute`, as at lines ≈ 546–640) and `classifySttConfig`/`buildRemoteCandidate` and assert they agree on accept/reject; assert the tool's `{}`/omitted/`null` semantics and error text are unchanged.

### Implementation for User Story 2

- [X] T024 [US2] Harden `src/ui/stt-backend.view.ts`: raw-value draft semantics (untouched fields are never re-derived from display text), verbatim per-field validation through `classifySttConfig`, hidden/invalid values excluded from titles, prefills and confirmations, missing/invalid field-name messages, confirmation text per [contracts/terminal-ui.md](contracts/terminal-ui.md). Make T021 and T022 pass.
- [X] T025 [US2] Fix any divergence T023 reveals in `src/services/stt-config-validation.ts` (never by changing the tool's schema or authorization — spec FR-022); re-run `tests/unit/remote-audio.transcriber.test.ts`.

**Checkpoint**: US1 + US2 — complete safe editing.

---

## Phase 5: User Story 3 — Work without WhatsApp, owner or provider access (P2)

**Goal**: Works Off/disconnected/no-owner; saving never reads the key, contacts the provider, uploads, connects WhatsApp, or starts a managed server — including while **connected with a matching managed STT provider**; the server is started by an existing sync on the **next note**, not on save.

**Independent Test**: In the production entry with real `SessionManager` and `ManagedSpeechService` and mocked boundaries only, save while connected → nothing starts; next voice note → the existing remote gate starts the worker.

### Tests for User Story 3 (write first, expect failure)

- [X] T026 [US3] Create `tests/unit/whatsapp-ng.stt-backend.extension.test.ts` — the **FFmpeg-independent managed-startup regression** (research R8; must NOT use `describe.skipIf` and must not need FFmpeg). Harness: load the production entry (`whatsapp-ng.ts`) with the **real** `SessionManager` rooted in a disposable temp data root and the **real** `ManagedSpeechService`; mock only boundaries — `node:child_process` `fork` returning a fake worker `EventEmitter` (`connected`, `send`, `exitCode`, answers **both** protocol messages: on `{ type: 'start' }` it emits `{ type: 'ready' }`, and on `{ type: 'check', id }` it emits `{ type: 'checked', id, ok: true }`, since `ManagedSpeechService.gate` sends a `check` after `ready` and would otherwise time out after 8 s; record every message sent to it), the Baileys socket/`WhatsAppService` status (connected / Off / disconnected via the existing fixtures in `tests/fixtures/`), global `fetch` (record calls), a `process.env` counting Proxy installed **before** the entry loads (the service captures `options.env ?? process.env` at construction) so reads of the synthetic key-variable name are counted, `CRISPASR_STT_CMD` set to a trusted loopback descriptor whose endpoint/model match the profile saved, and `vi.spyOn(AudioService.prototype as any, 'convertToWav')` writing a tiny WAV so no FFmpeg is needed. Drive `/whatsapp → Voice → Advanced speech settings → Transcription backend` through the registered command with a fake UI. Provide the harness only in this task (scenario tests in T027–T030 reuse it in the same file).
- [X] T027 [US3] In the same file, scenario **connected save → no startup on save → startup on next note**: with WhatsApp connected and the matching managed STT descriptor declared, save the Remote STT profile via the menu; assert `fork` not called, no worker message, **zero reads of the key variable during the save** (counted by the env proxy, which is reset immediately after the save assertion), zero `fetch` calls, no failure notification, status still connected (spec FR-023, SC-004). Then deliver one synthetic voice note through the production incoming-audio path; assert the worker is now forked through the existing `AudioService` remote gate (`syncManagedSpeech` + `managedSpeech.gate`), the fake worker received `start` then `check` and answered both, the key variable is read on the next note — by the existing sync for worker startup and by the remote transcriber for the request (assert reads occur only after the note is delivered and do not assert an exact count or a single reader) — and the fake `fetch` receives the upload only after `ready`/`checked` — i.e. started on the next note, not on save (spec FR-025, SC-005).
- [X] T028 [US3] In the same file: **Off / disconnected / no owner** — with `deliberatelyOff` and no configured owner, the save succeeds, WhatsApp stays Off/disconnected, no connection attempt is made, no fork, no key read, no fetch (spec FR-019, FR-020, SC-001); the same save while disconnected-but-not-Off.
- [X] T029 [US3] In the same file: **retirement still allowed** — with a managed STT worker already running for profile A (started by an earlier sync), saving profile B or Local via the menu aborts/retires worker A through the existing `queueRetirement` (fake worker receives `stop`; in-flight managed work cancelled) while adding no new fork, probe or key read (spec FR-023/FR-026, US3 scenario 5).
- [X] T030 [US3] In the same file: **unreachable provider / unset key** — saving a profile whose endpoint is unreachable and whose key variable is unset succeeds with no side effects; the failure appears only on the next note under existing rules, with no Local fallback attempted (spec FR-024, FR-027). Also assert that the tool path (`configure_wa_stt` with the same matching profile while connected) still starts the managed server on its existing sync (`notifySpeechConfig(true)`), proving the retire-only mode is menu-only.

### Implementation for User Story 3

- [X] T031 [US3] Make T026–T030 pass with the smallest wiring fixes, expected to be already supplied by T011–T013 (`replaceSttConfig` → `notifySpeechConfig(false)` → `syncManagedSpeech(false)` → `update(state, { start: false })`). If a scenario fails, fix in `whatsapp-ng.ts` / `src/services/session.manager.ts` / `src/services/managed-speech.service.ts` only; do not add a new startup trigger, an Off/Connect requirement, or change `AudioService` startup behaviour (research R2).

**Checkpoint**: side-effect boundary proven against the real wiring without FFmpeg.

---

## Phase 6: User Story 4 — Cancel, failure, stale and expiry leave configuration untouched (P2)

**Goal**: Cancel/invalid/failed write/expired request/stale form never change saved or active settings; identical saves are no-ops.

**Independent Test**: For each case snapshot saved file content and active config before/after; identical, except that a stale form leaves the *newer* settings in place.

### Tests for User Story 4 (write first, expect failure)

- [X] T032 [P] [US4] Extend `tests/unit/stt-backend.view.test.ts`: Back/Esc/cancel at every step before the final confirmation → no `replaceSttConfig` call; declining the confirmation → none; invalid input → none; `replaceSttConfig` rejecting with a write error → generic failure notice, session fake unchanged, returns to a rendered screen; `actions.current()` false at save → `expireSettingsRequest` (existing notice "Settings changed while this menu was open. Reopen /whatsapp." via `withSettingsRequest`, as in `tests/unit/voice-settings.view.test.ts`), nothing saved, no renewal by Back.
- [X] T033 [P] [US4] Extend `tests/unit/stt-backend.view.test.ts` with the **view-level stale Local no-op regression** (spec US4 scenario 6, FR-017/FR-018): open the Local confirmation with a saved profile; while the confirmation is pending, the fake session's tool path clears the STT settings (revision advances, settings now `{}`); confirming Local reports "Already using Local transcription; nothing changed." (the contract's Local `'unchanged'` notice) — not the stale-reopen message — with no second write and no error; contrast case where the tool replaced it with a *different* profile → stale-reopen message, newer profile preserved (not the form-open snapshot), view returns to a freshly rendered screen with the new baseline; stale Remote form restoring a superseded endpoint is rejected (the newer endpoint remains); identical Remote candidate → "No change" with no write.
- [X] T034 [P] [US4] Add a real-`SessionManager` end-to-end stale case to `tests/unit/whatsapp-ng.stt-backend.extension.test.ts`: open the Remote form, execute `configure_wa_stt` through the registered tool in the same process (changing the endpoint), confirm the old form → rejected, `config.json` and the active `getSttConfig()` equal the tool's newer values, no managed start; repeat with the tool performing `{}` and the form being Local → `'unchanged'` outcome, file mtime/content untouched.

### Implementation for User Story 4

- [X] T035 [US4] Complete the remaining outcome handling in `src/ui/stt-backend.view.ts` (`'unchanged'` and `StaleSttConfigError` are already handled by T018; extend only if T033/T034 expose a gap): `!actions.current()` → `expireSettingsRequest()`, other errors → generic failure notice; Back never saves or renews authority; make T032–T034 pass.

**Checkpoint**: US1–US4 independently verified.

---

## Phase 7: User Story 5 — In-flight and failing transcriptions (P3)

**Goal**: A note in flight never switches or retries on another backend; Remote failures never fall back to Local; Local unavailability never uses Remote.

**Independent Test**: Hold a synthetic transcription open on one backend, save the other, release it: it never reaches the other backend; the next note does.

### Tests for User Story 5 (write first, expect failure)

- [X] T036 [P] [US5] Extend `tests/unit/audio.service.test.ts` (FFmpeg-independent, `convertToWav` overridden): hold a Remote transcription open (deferred promise), switch the config provider to Local mid-flight, release → the held note completes on Remote and never calls the local transcriber; the next note calls Local only; symmetric Local-held/Remote-next case; no second attempt of the held note on any backend.
- [X] T037 [P] [US5] Extend `tests/unit/audio.service.test.ts`: Remote configured and failing (HTTP error, key variable unset) → the existing error result is returned and the local transcriber is never created or called; Local unavailable → existing unavailability result and no remote request (spec US5 scenarios 2–3, FR-027, SC-006).
- [X] T038 [P] [US5] Extend the FFmpeg-gated `tests/unit/remote-stt.integration.test.ts` with the end-to-end in-flight and no-fallback cases through the real conversion path; keep `describe.skipIf(!ffmpeg)` and record any skip in the validation report as **not evidence** (the FFmpeg-independent T036/T037 are the required coverage).

### Implementation for User Story 5

- [X] T039 [US5] Make T036–T038 pass. No production change is expected (research R6: `AudioService.transcribe` snapshots the config once per note and has no retry/fallback). If a test fails, fix minimally in `src/services/audio.service.ts` and explain the defect in the task note.

**Checkpoint**: all five stories verified.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T040 [P] Add the exposure regression to `tests/unit/whatsapp-ng.extension.test.ts`: `configure_wa_stt` and `configure_wa_tts` schemas, descriptions, visibility and owner/local authorization are identical to the pre-change snapshot; no phone menu/command (`tests/unit/phone-menu-i18n.test.ts`, `tests/unit/command-menu.service.test.ts` assertions) gains a Transcription backend entry (spec FR-005, FR-022, SC-007).
- [X] T041 [P] Docs: `docs/reference.md` (Voice → Advanced speech settings and the Remote STT section: new terminal control, same persisted fields, Local resets all four, retire-only save semantics and next-existing-sync startup, same-process stale detection and unchanged cross-process last-writer note), `docs/menu-diagrams.md` (section 8 tree + notes), `README.md` (voice setup mention near line 84), `CHANGELOG.md` entry (no new spec folder beyond 049). Describe behaviour only; no fresh-validation claims.
- [X] T042 [P] Add one bounded scenario to `tests/manual/prerelease-acceptance.md`: Off + no owner, switch Local → Remote → Local with synthetic values, confirm no network call and no key prompt; mark it operator-run (not completed by this work).
- [X] T043 Re-check requirement coverage: map FR-001…FR-029 and SC-001…SC-007 to a passing test in this list and list any gap; specifically confirm the two named regressions exist and pass — stale Local no-op (T005, T033, T034) and FFmpeg-independent managed startup on the next note, not on save (T027).
- [X] T044 Run the isolated production-entry check from [quickstart.md](quickstart.md) (existing RPC fixture or `pi --no-extensions -e ./whatsapp-ng.ts` with disposable `HOME`/`PI_CODING_AGENT_DIR`): Off, no owner, Local → Remote → Local; inspect the disposable `config.json` for exactly the three/four fields and no key. Do not reload the owning live Pi process, send audio, set real keys, or start a server. Report as source/fixture evidence, not live-account behaviour.
- [X] T045 Final gates: `npm test -- --maxWorkers=2`, `npm run lint`, `npm run typecheck`, `git diff --check`, and a check of changed Markdown links/anchors; report exact commands, results and every skip (FFmpeg/Tesseract/native), and state which pending items need an operator reload or live check.

---

## Dependencies & Execution Order

### Phase dependencies

- **Phase 1** → **Phase 2** (blocks all stories) → **Phases 3–7** → **Phase 8**.
- Within Phase 2: T003–T007 (tests, parallel) → T008 → T009 → T010 (needs T008/T009, T007) ; T011 (needs T004/T005) and T012 (needs T006) are independent of T008–T010 and of each other; T013 needs T011 + T012; T014 parallel to everything.

### User-story dependencies

- **US1 (P1)**: after Phase 2; MVP.
- **US2 (P1)**: after US1's `stt-backend.view.ts` exists (T018) — hardens the same file; T023 independent.
- **US3 (P2)**: after Phase 2 and T018/T019 (menu reachable for the end-to-end drive); its harness (T026) can be written in parallel with US1/US2 views using the fake UI.
- **US4 (P2)**: after T018; T034 after T026.
- **US5 (P3)**: after Phase 2 only (no UI dependency); can run in parallel with US1–US4.

### Within each story

Failing tests → implementation → story checkpoint. Tasks touching the same file are sequential: `src/ui/stt-backend.view.ts` (T018 → T024 → T035), `tests/unit/stt-backend.view.test.ts` (T016 → T021 → T022 → T032 → T033), `tests/unit/whatsapp-ng.stt-backend.extension.test.ts` (T026 → T027 → T028 → T029 → T030 → T034), `tests/unit/audio.service.test.ts` (T017 → T036 → T037), `tests/unit/whatsapp-ng.extension.test.ts` (T023 → T040).

### Parallel opportunities

- Phase 2 tests: T003, T004/T005 (same file, sequential), T006, T007, and T014 together.
- After Phase 2: US5 (T036–T039) alongside US1; T015 alongside T016/T017; T023 alongside T021/T022; T032/T033 together; T040, T041, T042 together in Polish.

### Parallel example: Phase 2 tests

```text
Task: "tests/unit/stt-config-validation.test.ts (T003)"
Task: "tests/unit/session.manager.stt-replace.test.ts (T004, T005)"
Task: "tests/unit/managed-speech.service.test.ts extension (T006)"
Task: "tests/unit/remote-audio.transcriber.test.ts extension (T007)"
```

---

## Implementation Strategy

### MVP first (User Story 1)

1. Phase 1, then Phase 2 (tests first; every foundational test must fail before its implementation).
2. Phase 3 (US1). **Stop and validate**: Off + no owner, switch both ways, next note follows the saved backend.

### Incremental delivery

1. US2 (safe editing) → US3 (side-effect boundary with the real wiring) → US4 (stale/cancel/expiry, including the stale Local no-op) → US5 (in-flight/no-fallback) → Polish.
2. Each story's checkpoint leaves previous stories green; run the affected suites after each phase and the full gates at T045.

### Boundaries (unchanged by any task)

No change to `configure_wa_stt`/`configure_wa_tts` schema, visibility or authorization; no new persisted field; no new managed-startup trigger; no dependency, config outside the repo, Git, publish or live-account action.

---

## Notes

- Constrained-field citations: `SttConfig.sttEndpoint`, `SttConfig.sttModel`, `SttConfig.sttEnv`, `SttConfig.sttLanguage` (T003, T008), `SttBackendDescription.kind`, `.hasRemoteFields`, `.fields`, `.invalidFields` (T003, T008), `RemoteSttDraft.endpoint`/`.model`/`.env`/`.language` and `RemoteCandidateResult` (T009, T018), `Staged-edit baseline.expectedRevision` (T005, T011, T018) — all in [data-model.md](data-model.md).
- Verify each new test fails for the intended reason before implementing.
- Do not commit, branch, install, publish or run hooks as part of this list.
