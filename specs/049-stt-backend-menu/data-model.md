# Data Model: Transcription Backend Menu

No new persisted field. All state below is either the existing persisted STT shape or transient menu/in-memory state.

## SttConfig (persisted, existing)

`sttEndpoint?`, `sttModel?`, `sttEnv?` (variable **name**), `sttLanguage?` in `config.json`, loaded raw into `SessionManager.sttConfig` (values may be hand-edited and of any JSON type). Serialized by `writeConfig` with `undefined` omitted. A **Local reset** persists `{}` (all four omitted), identical to `configure_wa_stt({})`.

## SttBackendDescription (derived, transient)

```ts
type SttField = 'endpoint' | 'model' | 'env' | 'language';
type SttFieldState = { state: 'unset' } | { state: 'invalid' } | { state: 'valid'; display: string; hidden: boolean; prefill?: string };
interface SttBackendDescription {
  kind: 'local' | 'remote' | 'invalid';
  hasRemoteFields: boolean;           // any raw field present (incl. '' or a valid language-only value)
  fields: Record<SttField, SttFieldState>;
  invalidFields: SttField[];          // names only
}
```

Classification (mirrors `createRemoteAudioTranscriber`; evaluated in this order):

| Saved shape | `kind` | `hasRemoteFields` |
|---|---|---|
| nothing saved | `local` | false |
| valid language only (`auto` or code) | `local` | true |
| invalid language (any other fields) | `invalid` | true |
| endpoint, model, env all unset-or-`''`, language unset-or-`''`, but some field saved as `''` | `local` | true |
| any of endpoint/model/env set, one or more fails its predicate | `invalid` | true |
| endpoint, model, env all valid | `remote` | true |

`display` is display-only text, never persisted and never converted back into a draft value: endpoint → `origin + pathname`; model/env/language → value if free of C0/C1 control characters else the hidden-value placeholder; invalid → no value at all. `prefill` (input default) is present only when the raw value is valid *and* display-safe (shown verbatim); hidden or invalid values have none.

## RemoteSttDraft (transient, menu only)

`{ endpoint?: string; model?: string; env?: string; language?: string }` — **raw** values, never display text. Initialised from the saved raw strings of fields that classify `valid` (carried byte-identical, even when hidden or when their display form differs); invalid or unset fields start `undefined`. An edit replaces exactly one field with the typed text verbatim; an empty/whitespace-only edit sets the field to `undefined` (language: clears it). Never contains a key. Discarded by Back/cancel/expiry.

## RemoteCandidateResult

Built from the draft: `{ sttEndpoint, sttModel, sttEnv, sttLanguage? }` (language omitted when `undefined`; `auto` kept as `auto`, as the tool persists it). Valid iff all three required fields are defined **and** `classifySttConfig(candidate).kind === 'remote'`; otherwise `{ ok: false; missing: SttField[]; invalid: SttField[] }` with field names only. A candidate is never trimmed or normalized.

## Staged-edit baseline (transient)

`expectedRevision: number` — `SessionManager.getSttConfigRevision()` captured when the Transcription backend screen is rendered. Compared inside the config queue at commit.

## SessionManager additions (in-memory)

| Member | Meaning |
|---|---|
| `sttConfigRevision` | Starts 0; `++` after each successful STT commit (tool or menu); not persisted; not bumped by unrelated saves or failed writes |
| `getSttConfigRevision()` | Read for the baseline |
| `replaceSttConfig(candidate, expectedRevision, current)` | Returns `'saved' \| 'unchanged'`; throws `StaleSttConfigError` or the existing expiry/unreadable/write errors |

## State transitions

```text
screen rendered (baseline=R) ──Local──► confirm ──yes──► replaceSttConfig({}, R)
                │                                    ├ no remote field saved ─► 'unchanged' (no write)
                │                                    ├ revision ≠ R ──────────► stale: nothing saved, reopen
                │                                    ├ write fails ───────────► error: memory & file unchanged
                │                                    └ ok ───────────────────► file+memory updated, revision++, retire-only notify
                └─Remote──► draft edits ──Save──► classifySttConfig ─fail─► field names, nothing saved
                                                      └ ok ─► confirm ─yes─► replaceSttConfig(candidate, R) (same branches)
```

Equality (`'unchanged'`) is checked before staleness, so a stale form whose candidate already equals the newer saved settings reports no change.
