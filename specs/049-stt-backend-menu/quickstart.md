# Quickstart: Validate the Transcription Backend Menu

Synthetic data only. No real account, key, provider, model download or managed server.

```sh
TEST_HOME="$(mktemp -d)"
TEST_AGENT_DIR="$TEST_HOME/.pi/agent"
mkdir -p "$TEST_AGENT_DIR"
run_isolated() {
  env -i PATH="$PATH" HOME="$TEST_HOME" PI_CODING_AGENT_DIR="$TEST_AGENT_DIR" \
    USERPROFILE="$TEST_HOME" TMPDIR="${TMPDIR:-/tmp}" WHATSAPP_NG_LOCALE=en "$@"
}
```

(Windows: also isolate `APPDATA`/`LOCALAPPDATA`.) Fixtures use fake sockets, a fake fetch/network guard, a fake worker/fork for managed speech, and key-variable **names** only.

## Unit regressions (new/extended)

| Area | Scenarios | Spec |
|---|---|---|
| `stt-config-validation` (pure) | classification table incl. valid/invalid language-only, non-string JSON, over-length, URL credentials; display rules (no raw invalid, control characters hidden, endpoint normalised); candidate completeness (blank/all-blank rejected); **no normalization** (`" KEY"` and padded values rejected/accepted identically by menu and tool); parity matrix of raw complete candidates vs `createRemoteAudioTranscriber` and vs the tool's `execute` (plain-HTTP opt-in both ways); no import cycle with the transcriber | FR-002/003/011/013, SC-003/004 |
| `session.manager` | `replaceSttConfig`: saved → one write, revision++, unrelated settings preserved; no deadlock when called right after construction (initialization before the queue); expired `current()` checked before `'unchanged'`/stale; Local `{}` clears all four and leaves `localSttLanguage`; identical → `'unchanged'` no write; language-only saved + Local → write; stale revision → rejected, newer kept; equal-after-stale → `'unchanged'`; failed `rename` → memory/file unchanged; `current()=false` → unchanged; unreadable config → reject; tool `setSttConfig` bumps revision and behaves as before | FR-012/014–018, SC-002 |
| `managed-speech.service` | `update(state, {start:false})` with matching connected profile: no key read, no `fork`, no `failRole` notice; running entry with changed key is still retired/aborted; later `update(state)` starts as before; default path unchanged | FR-023/026 |
| `whatsapp-ng.stt-backend.extension` (production entry, real `SessionManager`+`ManagedSpeechService`; mocked `fork`, env/key spy, socket, `fetch`, conversion seam; **not** FFmpeg-gated) | connected + trusted matching managed STT: menu save → no fork, no key read, no fetch, no failure notice; next voice note → existing remote gate starts the worker; Off/disconnected/no-owner save works; retirement of a running managed entry still happens on save | FR-019–025, SC-004 |
| `remote-stt.integration` (FFmpeg-gated; skips are not evidence) | note held in flight across a save never reaches the other backend (both directions); Remote failure never selects local; `configure_wa_stt` behaviour unchanged | FR-026–027, SC-005–006 |
| `stt-backend.view` | Advanced entry label shows Local / Remote STT / Invalid; submenu field details; editing only the model leaves an untouched endpoint byte-identical (including one whose display form differs or is hidden); hidden values never in summaries or prefills; Local confirm text; Remote draft edit-one-field preserves others; blank language clears; `auto`; invalid field rejected without change; incomplete/all-blank rejected; confirmation does not claim when the key is read; no prompt/notify/confirm contains a key value, URL credential or control characters; cancel/Back/Esc no save; stale form rejected and newer kept; expired request → `expireSettingsRequest`, no save; failed write notice | US1–US4 |
| `voice-settings.view` / i18n | entry only under Advanced; label order; all new keys in 4 locales | FR-001/028 |
| exposure | `configure_wa_stt`/`tts` schemas and phone menus unchanged | FR-005/022 |

## Production entry (isolated)

1. `run_isolated pi --no-extensions -e ./whatsapp-ng.ts` (or the existing production-entry RPC fixture), WhatsApp Off, no owner configured.
2. `/whatsapp` → Voice → Advanced speech settings → Transcription backend: shows **Local**.
3. Remote STT → set endpoint `http://127.0.0.1:9/v1`, model `fixture`, variable name `FIXTURE_STT_KEY`, language blank → Save → confirm. Expect saved notice; `config.json` in the isolated root has exactly the three fields and no key; no network call (use the existing network guard).
4. Reopen: shows Remote STT with those values. Switch to Local → confirm → the four STT fields are gone from `config.json`, `localSttLanguage` untouched.
5. Do not send audio, set real keys or start a speech server. Operator reload/live check on a real account is a separate, pending step.

## Declared checks

```sh
npm test -- --maxWorkers=2
npm run lint
npm run typecheck
git diff --check
```

Also check changed Markdown links/anchors. Report skips (native tools) explicitly; they are not evidence.
