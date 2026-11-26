# Contract: Terminal UI (terminal-only)

Applies to **`/whatsapp` → Voice → Advanced speech settings → Transcription backend**. Not exposed through `configure_wa_stt`, `configure_wa_tts`, any model tool, phone menus or phone commands. All strings exist in `en`, `pt-BR`, `es`, `fr`; nothing shown or logged contains a key value, a raw invalid saved value, URL credentials or control characters.

## Entry

Advanced list order: Local transcription language, **Transcription backend: <state>**, then the existing entries (Speech service, voice, speed, format, default mode, preview, Back). The entry label itself shows the configured backend — `Transcription backend: Local`, `Transcription backend: Remote STT` or `Transcription backend: Invalid Remote STT configuration` — recomputed on every render (FR-002). Field details are in the submenu only. Visible in the same state as the other Advanced entries; no connection, owner or WhatsApp state requirement. The existing gate for invalid saved TTS settings is inherited; no TTS repair path is added.

## Backend screen

Title (one block):

```text
Transcription backend: <Local | Remote STT | Invalid Remote STT configuration>
Endpoint: <origin/path | not set | invalid>
Model: <value | not set | invalid>
Key variable name: <NAME | not set | invalid>
Remote language: <code | auto (provider detection) | not set (provider detection) | invalid>
```

Rows after the first line are shown for `remote` and `invalid` kinds, and for `local` only when a valid language-only value is saved (so the operator can see what Local will clear). Options: **Local**, **Remote STT**, **Back**.

## Local

The screen snapshot (`hasRemoteFields` and the baseline revision captured when the screen rendered) decides **only whether a confirmation is shown**. It never decides whether to skip the guarded save. Every Local action that proceeds calls `replaceSttConfig({}, baseline, current)`.

- `hasRemoteFields` true in the snapshot → confirm first: "Switch to Local transcription? This removes the saved remote transcription settings (<n> fields). The local transcription language is not changed." Declining or Back saves nothing and does not call `replaceSttConfig`. On yes → `replaceSttConfig({}, baseline, current)`.
- `hasRemoteFields` false in the snapshot → nothing to confirm, so no confirmation is shown; proceed directly to `replaceSttConfig({}, baseline, current)`.

Outcomes (same for both branches):

- `'unchanged'` (the session's current settings already hold no remote field) → notify "Already using Local transcription; nothing changed." This is the **only** source of the no-change notice. No write happened.
- `'saved'` → saved notice.
- `StaleSttConfigError` (settings changed after the screen was rendered and no longer equal the candidate) → stale-reopen notice, nothing saved, the newer settings preserved, no retry or merge; the screen is re-rendered from freshly read settings with a new baseline. This includes a screen that showed Local while the tool saved a Remote STT profile.
- Expired request authority → existing expiry handling; nothing saved.

## Remote STT draft

Options: **Edit endpoint**, **Edit model**, **Edit key variable name**, **Edit remote language**, **Save**, **Back**. Draft values are displayed with the same display rules as saved values (display text only; the draft keeps the raw values and never normalizes untouched fields); the title states "Not saved until you choose Save".

| Input | Prompt | Behaviour |
|---|---|---|
| endpoint | "Endpoint (base URL, e.g. https://host/v1)" | taken verbatim (never trimmed or rewritten); per-field validity via the shared validator; invalid → error naming the field, draft unchanged; prefilled only with a valid, display-safe saved value |
| model | "Model" | same |
| key variable name | "Environment variable NAME that holds the API key (not the key)" | same; the key itself is never requested; a hidden value is never prefilled |
| language | "Remote language code, auto for provider detection, or blank to clear" | empty/whitespace-only clears; otherwise verbatim, `auto` or a code accepted by the shared language check |

**Save**: missing required field(s) → "Incomplete: <field names>" (all blank included; never a Local reset); invalid → field names; otherwise confirm showing endpoint, model, variable **name**, language, plus "Saving does not read the key or contact the provider." (No claim about when the key is later read: Connect, TTS preparation or a voice note may synchronize managed speech.) On yes → `replaceSttConfig(candidate, baseline, actions.current)`.

## Outcomes

| Result | Operator sees | State |
|---|---|---|
| `'saved'` | "Transcription backend saved: <Local \| Remote STT>." | file + active updated once |
| `'unchanged'` | "No change; settings already match." | untouched |
| stale | "Transcription settings changed elsewhere; nothing saved. Reopen this entry." | newer settings kept; returns to a freshly rendered backend screen |
| request expired (`!actions.current()`) | existing expired notice via `expireSettingsRequest()` | untouched; no renewal |
| write/unreadable failure | existing generic failure notice | untouched |
| Back / Esc / cancel anywhere before Save-confirm | none | untouched |

## Not shown / not done on save

API key value, environment contents, raw invalid saved values. No provider contact, probe, upload, key read, WhatsApp connect or managed-server start. See [config-and-lifecycle.md](config-and-lifecycle.md).
