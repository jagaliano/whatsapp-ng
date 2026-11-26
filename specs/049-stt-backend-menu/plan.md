# Implementation Plan: Transcription Backend Menu

**Branch**: `049-stt-backend-menu` (spec directory; no git branch created) | **Date**: 2026-11-25 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/049-stt-backend-menu/spec.md`

## Summary

Add a terminal-only **Transcription backend** entry to **Voice → Advanced speech settings**. A new view (`src/ui/stt-backend.view.ts`) shows the saved backend (**Local**, **Remote STT** or **Invalid Remote STT configuration**), lets the operator stage a Remote STT draft field by field (endpoint, model, key-variable **name**, optional language), or reset to Local, and commits after an explicit confirmation.

Design anchors (see [research.md](research.md)):

1. **One persisted shape, one validator.** The menu reads/writes the same four `SttConfig` fields as `configure_wa_stt`. The complete validation lives in one pure module, `src/services/stt-config-validation.ts` (`classifySttConfig`, `describeSttConfig`), used by both `createRemoteAudioTranscriber` and the menu; it imports neither, so there is no cycle. Typed input is never trimmed or normalized, and display text is kept separate from raw draft values.
2. **One guarded save.** `SessionManager` gains `getSttConfigRevision()` and `replaceSttConfig(candidate, expectedRevision, current)`. `ensureInitialized()` runs *before* the config queue (initialization awaits that queue); inside it: request authority → identical-candidate no-op → stale-revision rejection → one atomic `writeConfig` with its existing pre-publication rechecks, and only then the in-memory (active) config update. `setSttConfig` (the tool path) keeps its signature and behaviour; it only shares the revision bump.
3. **Save ≠ managed-server startup.** Today any save runs `ManagedSpeechService.update()`, which reads the key variable and forks a matching managed STT server while connected. Menu saves instead notify with a *retire-only* update (`update(state, { start: false })`): existing retirement/cancellation still happen, but no key read, no start, no `failRole` notice. Startup is deferred to whichever existing sync runs next (Connect/status, TTS preparation, or the remote gate on the next voice note); no new trigger and no Off/Connect requirement.
4. **No runtime change needed for "next note / in-flight note".** `AudioService.transcribe` already reads `getSttConfig()` per note and captures one transcriber/options snapshot for the operation, and has no retry. Tests lock that behaviour.
5. **Display safety.** `describeSttConfig` classifies the saved shape exactly as the runtime does and exposes only display-safe text (endpoint origin+path, never the raw URL; no control characters; invalid fields by name only). Hidden values are excluded from summaries and input prefills.
6. **Entry shows the backend.** The Advanced list label is `Transcription backend: <Local | Remote STT | Invalid Remote STT configuration>`; field details live in the submenu.

## Technical Context

**Language/Version**: TypeScript ES modules (strict), Node 26.x

**Primary Dependencies**: Pi 1.5.0 SDK (`ExtensionCommandContext` UI dialogs), Baileys (untouched); no new dependencies

**Storage**: `config.json` in the data root via `SessionManager` (`src/services/session.manager.ts`); fields `sttEndpoint`, `sttModel`, `sttEnv`, `sttLanguage` only. No new persisted field.

**Testing**: Vitest (`tests/unit/**/*.test.ts`), existing production-entry/RPC fixtures, isolated `pi --no-extensions -e ./whatsapp-ng.ts`

**Target Platform**: macOS, Linux, Windows (where Pi runs)

**Project Type**: Pi extension (single project)

**Performance Goals**: No extra I/O beyond one atomic config write per confirmed change; no process spawn, probe, network call or key read on save

**Constraints**: Terminal-only; works Off/disconnected/no owner; `configure_wa_stt` schema, visibility and authorization unchanged; request-authority and currentness reused; no silent backend fallback; keys never read/shown; same-process stale detection only

**Scale/Scope**: 1 new view, 1 new pure service module, 1 new extension-entry test, 1 small `SessionManager` API addition, 1 `ManagedSpeechService.update` option, 1 callback parameter, ~25 i18n keys × 4 locales, docs

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-design | Post-design |
|---|---|---|
| I. OOP | Pass — state stays in `SessionManager`/`ManagedSpeechService`; the view is a thin UI function like its siblings; pure helpers sit beside their owner | Pass |
| II. Clean Code | Pass — `classifySttConfig`, `describeSttConfig`, `replaceSttConfig` each do one thing; view split from the 280-line voice view | Pass |
| III. SOLID | Pass — SRP: validation module vs persistence vs UI; DIP: view depends on a narrow `SttSettingsSession` interface, not the whole manager; OCP: `update` gains an option, no behaviour change by default | Pass |
| IV. TypeScript | Pass — typed `SttField`, `SttClassification`/`SttBackendDescription` union, `StaleSttConfigError`; no `any` | Pass |
| V. Simplicity | Pass — revision counter reuses the existing pattern; no new framework, no persisted field, no merge logic; no one-use abstraction beyond the one pure module shared by three callers | Pass |
| Workflow | Pass — behaviour change → this spec/plan/tasks folder | Pass |

No Complexity Tracking entries.

## Project Structure

### Documentation (this feature)

```text
specs/049-stt-backend-menu/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── terminal-ui.md
│   └── config-and-lifecycle.md
├── checklists/requirements.md
└── tasks.md            # /speckit.tasks (not created here)
```

### Source Code (repository root)

```text
src/services/stt-config-validation.ts           # NEW: classifySttConfig + describeSttConfig (pure; complete validation; no transcriber import)
src/services/remote-audio.transcriber.ts        # createRemoteAudioTranscriber delegates validation to classifySttConfig (same errors/behaviour)
src/services/session.manager.ts                 # sttConfigRevision, getSttConfigRevision(), replaceSttConfig(), StaleSttConfigError; setSttConfig shares commit; ensureInitialized before queue; callback gets a startup flag
src/services/managed-speech.service.ts          # update(state, { start?: boolean }): retire-only mode (default unchanged)
whatsapp-ng.ts                                  # speech-config callback maps startup flag → syncManagedSpeech(start); no other change
src/ui/stt-backend.view.ts                      # NEW: Transcription backend screen, draft editor, Local reset, confirmations
src/ui/voice-settings.view.ts                   # Advanced list gains the entry with a dynamic backend label; dispatch to the new view
src/i18n.ts                                     # voice.stt* keys × en/pt-BR/es/fr
tests/unit/stt-config-validation.test.ts       # NEW: classification, display safety, parity matrix
tests/unit/stt-backend.view.test.ts             # NEW: flows, cancel, stale, expiry, failure, no-key prompts
tests/unit/session.manager.stt-replace.test.ts  # NEW: revision, no-op, stale, atomic failure, unreadable, tool unchanged
tests/unit/managed-speech.service.test.ts       # extend: start:false = no key read/fork, retirement still happens
tests/unit/whatsapp-ng.stt-backend.extension.test.ts  # NEW: production entry, real SessionManager + ManagedSpeechService, mocked boundaries (fork, env/key spy, socket, fetch, conversion seam): connected save → no fork/key read/fetch; next note starts via existing gate; Off/no-owner save
tests/unit/remote-stt.integration.test.ts       # extend (FFmpeg-gated): in-flight note; no fallback; end-to-end upload
tests/unit/voice-settings.view.test.ts          # extend: entry present in Advanced only; label order
tests/unit/terminal-menu-i18n.test.ts           # extend: new keys in all locales
README.md, docs/reference.md, docs/menu-diagrams.md, CHANGELOG.md
```

**Structure Decision**: Single project, existing layout. The new view mirrors `locale-settings.view.ts`/`media-limits-settings.view.ts` (one file per settings screen) rather than growing `voice-settings.view.ts`. The shared validation module sits in `src/services/` next to `local-stt-options.ts`, which already shares language syntax between local and remote STT.

## Phase outputs

- Phase 0 → [research.md](research.md): all decisions resolved; no `NEEDS CLARIFICATION` left.
- Phase 1 → [data-model.md](data-model.md), [contracts/terminal-ui.md](contracts/terminal-ui.md), [contracts/config-and-lifecycle.md](contracts/config-and-lifecycle.md), [quickstart.md](quickstart.md).

## Complexity Tracking

None.
