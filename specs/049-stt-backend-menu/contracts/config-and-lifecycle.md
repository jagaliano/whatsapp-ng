# Contract: Config persistence and speech lifecycle

## `SessionManager`

```ts
getSttConfig(): SttConfig;                       // unchanged
getSttConfigRevision(): number;                  // new
setSttConfig(config: SttConfig, current?: () => boolean): Promise<void>;   // unchanged signature & behaviour (tool path)
replaceSttConfig(candidate: SttConfig, expectedRevision: number, current?: () => boolean): Promise<'saved' | 'unchanged'>;  // new
class StaleSttConfigError extends Error {}       // new
```

`replaceSttConfig` order. Initialization **precedes** the queue (as `setSttConfig` does today) because `ensureInitialized()` itself awaits `queueConfig` (`session.manager.ts` ≈ 135–147); calling it inside the queue could deadlock.

Before the queue:

1. `await ensureInitialized()`; `!configLoaded || configReadFailure` → `Error('Configuration is unreadable; originals preserved')`, nothing written.

Inside one `queueConfig` task (serialized with every other config write):

2. `!current()` → `Error('Settings request expired')`. Authority is checked **first**, so an expired request can never report `'unchanged'` or stale, nor learn anything about current settings.
3. Candidate field-equal (strict, raw values) to the current four fields → `'unchanged'` (no write, no notify, revision unchanged).
4. `expectedRevision !== sttConfigRevision` → `StaleSttConfigError` (nothing written; newer settings and revision untouched).
5. One `writeConfig(..., 'atomic', ..., candidate)` carrying `current` so its existing pre-publication rechecks (immediately before the atomic rename) stay in force.
6. Only after the write succeeds: `sttConfig = candidate`, `sttConfigRevision++`, then `notifySpeechConfig(false)`.

A thrown error at any step leaves `sttConfig`, revision and the file unchanged. Unrelated persisted settings are carried through by `writeConfig` as for every other save. `setSttConfig` gains only the revision bump and still calls `notifySpeechConfig(true)`. Because steps 2–6 are one queued task and the revision is read inside it, a tool write that queued earlier is observed; one that queues later is serialized after.

## Speech-config callback

`setSpeechConfigCallback(cb: (startup: boolean) => void)`. Existing call sites (`setSpeechSettings`, line ~517) pass `true`. `whatsapp-ng.ts`: `sessionManager.setSpeechConfigCallback(startup => syncManagedSpeech(startup))`; `syncManagedSpeech(startup = true)` forwards `managedSpeech.update(state, { start: startup })`.

## `ManagedSpeechService.update(state, options?: { start?: boolean })`

| `start` | Behaviour |
|---|---|
| `true` (default) | Unchanged |
| `false` | Records `state`; for each role whose key changed, deletes and retires the previous entry (abort, stop request, existing retirement bookkeeping) exactly as today; then skips invalid-descriptor reporting, platform check, key-variable read, `failRole` and `start`. No fork, no key read. |

Startup after a menu save is **deferred to whichever existing sync runs next**: Connect / status change / startup (`syncManagedSpeech()`), TTS preparation, or `AudioService`'s remote gate on the next voice note. None of these is required to be "Off" or "Connect"-specific, and the menu adds no new trigger. `gate()` is unchanged.

## Runtime effect (no code change)

`AudioService.transcribe` reads `getSttConfig()` per note and keeps one transcriber for that note, without retry or fallback. Therefore: next note after `'saved'` uses the new backend without restart/reconnect; a note in flight never changes backend and is never replayed elsewhere; Remote failures return the existing error result and never select a local transcriber.

## Unchanged

`configure_wa_stt` registration, schema, `OwnerAuthorization` capture, merge semantics (`{}`/omitted/`null`), result payload and error text; `configure_wa_tts`; phone menus; environment-only variables.
