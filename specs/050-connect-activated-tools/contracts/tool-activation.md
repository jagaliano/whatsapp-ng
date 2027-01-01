# Contract: Tool Activation

## Registration

- All nine WhatsApp tools are registered at extension load with `defaultActive: false`.
- Every other field of each definition is unchanged.

## Activation

On a status report while the effective status is `connected`:

1. If this runtime has already activated the tools, or WhatsApp is Off, do nothing.
2. Otherwise mark the runtime as activated and call `pi.setActiveTools` once with the current active tools followed by any missing WhatsApp tools, without duplicates.

Pi ignores names it has not registered, so tools removed by a plain `--tools` list or `--exclude-tools` stay unavailable. No other code path activates WhatsApp tools, except the existing restore after Off. That restore runs when Connect is chosen, before the connection succeeds.

## Required behaviour

"Mock" is the mocked-entry suite and "Host" is the real Pi RPC fixture.

| # | Given | When | Then | Requirement | Test |
|---|---|---|---|---|---|
| C1 | extension loaded | inspect registrations | nine tools, all `defaultActive: false` | FR-001 | Mock |
| C2 | saved credentials, no tool selection | session starts | no WhatsApp tool active; `read` active | FR-001, FR-002 | Host |
| C3 | not yet connected | connecting, then disconnected | active set not written | FR-002 | Mock |
| C4 | C2 | Connect from `/whatsapp` | previous tools plus all nine | FR-003 to FR-006 | Host |
| C5 | activated, one tool disabled by the operator | disconnect, reconnect | active set unchanged both times | FR-007, FR-008 | Mock |
| C6 | activated by connecting | Off, then Connect | exactly the three send tools withdrawn and the other six kept, then all nine again | FR-009 | Mock |
| C7 | Off before first connection | late connected status | nothing activated | FR-010 | Mock |
| C8 | C7 | Connect, then connected | all nine active | FR-004, FR-010 | Mock |
| C9 | `--tools read,send_wa_media` | start, then connect | only those two, both times | FR-011 | Host |
| C10 | `--exclude-tools send_reaction` | connect | all except `send_reaction` | FR-011 | Host |
| C11 | existing definition snapshot | compare | only `defaultActive` differs | FR-012 | Mock (updated) |
| C12 | auto-connect enabled, no tool selection | startup connection succeeds | previous tools plus all nine | FR-004 | Host |
| C13 | not connected, no tool selection | use the terminal transcription-backend menu | it works as today with no WhatsApp tool active | FR-003 | Host (existing scenario, without `--tools`) |
| C14 | connected, then Off, then a new session in the same process | Connect, and the connection fails | no WhatsApp tool active before Connect; only the three send tools after it | FR-002, FR-009 | Host |
| C15 | no tool selection | one model request before connecting, then one from an incoming WhatsApp message after it | the first request declares no WhatsApp tool; the second declares the previous tools plus all nine | FR-001, FR-005 | Host |
| C16 | not yet activated | `connected` reported while the effective status is `disconnected` | active set not written; a later effective connection still activates all nine | FR-002 | Mock |
| C17 | no saved credentials, no tool selection | session starts | no WhatsApp tool active; `read` active | FR-001 | Host |

## Documentation

| File | Must say |
|---|---|
| `README.md`, LLM-Callable Tools | Tools appear on the first connection. Disconnects keep them; Off hides only the send tools. Before connecting, the model cannot read local history or change speech settings; use `/whatsapp` for speech settings |
| `README.md`, Remote speech setup | Asking Pi to call `configure_wa_stt` requires having connected first; the menu does not |
| `docs/reference.md` | The above, plus `--tools`, `--exclude-tools`, `-name` entries, resume, reload, `/tree` with recovery steps, and Connect after Off in a new session |
| `docs/crispasr.md`, step 5 | Connect first, or use the menu |
| `tests/manual/prerelease-acceptance.md`, Transcription backends and configuration | Connect before the cases that call `configure_wa_stt` |
| `CHANGELOG.md`, Unreleased | The change, and that headless runs needing these tools without connecting must name them with `--tools` |
