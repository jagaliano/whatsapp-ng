# Research: Connect-Activated WhatsApp Tools

Checked on 2027-01-01 against the repository's Pi 1.5.0 development dependency. Pi paths below are relative to `node_modules/@mariozechner/pi-coding-agent/`. Experiments ran in a disposable copy of `69649be` with synthetic credentials and no network.

## R1. Keeping tools out of the context

- **Decision**: Register with `defaultActive: false`.
- **Rationale**: Documented in `docs/extensions.md` (Dynamic Tool Loading). The tool stays registered, but its declaration and prompt snippet are left out while it is inactive. Pi still activates it when `--tools` or `defaultTools` names it.
- **Alternatives considered**:
  - *Register on first connection*: `--tools` could not activate the tools at startup, which breaks FR-011.
  - *Remove them in `session_start`*: cannot tell a default tool from one selected with `--tools`.
  - *`exposure: "deferred"`*: changes how the tools are found and called, which breaks FR-012.

## R2. When to activate

- **Decision**: In the status callback's existing effectively-connected branch.
- **Rationale**: `handleConnectionOpen` in `src/services/whatsapp.service.ts` saves the connected status and reports it only after checking that the socket and session are still current. Every way of connecting passes through it. `getEffectiveStatus()` also requires a live socket, so restored or saved state cannot trigger activation (FR-002).
- **Alternatives considered**: `session_start` with saved credentials (rejected by FR-002); the menu's Connect action (runs before the connection succeeds and misses auto-connect).

## R3. Activating once

- **Decision**: A boolean in the extension factory, set only when activation actually runs.
- **Rationale**: Pi creates a new factory instance on reload and session replacement, which matches the spec's definition of a runtime. Checking Off before setting the flag satisfies FR-010.
- **Alternatives considered**: Process-wide state like `suspendedOutboundTools` (would leave a new session without tools after connecting); saved state (ruled out by FR-013).

## R4. Interaction with Off

- **Decision**: Leave `setOutboundEnabled` unchanged.
- **Rationale**: Off records only send tools that are active, so Off before the first connection records none, and the next connection activates all nine. Off after it records and restores them as today. Connect clears Off before the connection is reported.
- **Consequence**: The withdrawn names are kept for the whole Pi process, so they outlive a session. In the real Pi host, connect → Off → `/new` started with no WhatsApp tools. Connect then restored the three send tools, and they stayed after that connection failed. The spec accepts this as the exception to FR-002.
- **Alternatives considered**: Clearing the withdrawn names when the session changes (changes Off's current behaviour, which FR-009 protects).

## R5. Avoiding a second list of names

- **Decision**: `registerConnectionTool`, typed as `ExtensionAPI['registerTool']`, records the name and adds the field.
- **Rationale**: One place to change, and a new tool is included automatically. It passed typecheck and lint, and the per-tool parameter types are still inferred.
- **Alternatives considered**: Nine `defaultActive: false` lines plus a list of nine names (works, but the two can drift apart).

## R6. Explicit tool selection

Connecting in the real Pi host gave these results:

| Startup option | Active before | Active after connecting |
|---|---|---|
| none | no WhatsApp tools | all nine |
| `--tools read,send_wa_media` | `send_wa_media` | `send_wa_media` only |
| `--tools +send_wa_media` | `send_wa_media` | all nine |
| `--exclude-tools send_reaction` | no WhatsApp tools | all except `send_reaction` |
| `--tools +ls,-send_reaction` | no WhatsApp tools | all nine, including `send_reaction` |

- **Decision**: Accept the last row and document `--exclude-tools` (operator decision, 2027-01-01).
- **Rationale**: `-name` only edits the startup selection. The tool stays registered, and nothing in the extension API reports the entry. From Pi's source, `-name` in the `defaultTools` setting works the same way; that was not run.
- **Alternatives considered**: Parsing Pi's command line (tied to its argument format, and misses `defaultTools`).

## R7. Resume, reload and `/tree`

- **Decision**: Leave Pi's behaviour as it is and document it (operator decision for `/tree`, 2027-01-01).
- **Findings**:
  - Resume and `/tree` restore the tools recorded on that branch (`_restoreToolsFromTranscript` in `dist/core/agent-session.js`). Reload carries over the active set.
  - A probe with a stand-in inactive tool confirmed `/tree`: going back to before activation made the tool inactive, and returning to a later point made it active again.
- **Alternatives considered**: Re-adding the previously active WhatsApp tools after `/tree` (brings branched sessions into scope).

## R8. Evidence from the prototype

The cases C14 to C17 were added later and also passed against the prototype. C16 failed when the status callback was changed to trust the raw status, and the C6 test failed when Off was changed to withdraw only `send_wa_message`.

With R1 to R5 applied in the disposable copy, `tsc --noEmit` and ESLint on `whatsapp-ng.ts` were clean. The full suite reported 2600 passed, 1 failed and 3 skipped. The failure was `namespace-contract.test.ts` reading the copy's `node_modules` symlink; it passed once the symlink was excluded. The skips were not investigated.

This shows the design is feasible. It does not replace validating the real implementation.
