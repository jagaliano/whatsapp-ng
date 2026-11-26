# Requirement coverage (T043)

Source evidence on macOS; Node 26. All runs used `env -i` with a disposable `HOME`/`PI_CODING_AGENT_DIR`/`TMPDIR` and `WHATSAPP_NG_LOCALE=en`. This maps requirements to automated source/fixture tests; it is not physical-menu or live-account acceptance ([tests/manual/prerelease-acceptance.md](../../../tests/manual/prerelease-acceptance.md) holds the operator-run row).

Files: **V** `tests/unit/stt-backend.view.test.ts`, **VS** `voice-settings.view.test.ts`, **SM** `session.manager.stt-replace.test.ts`, **CV** `stt-config-validation.test.ts`, **RT** `remote-audio.transcriber.test.ts`, **MS** `managed-speech.service.test.ts`, **X** `whatsapp-ng.stt-backend.extension.test.ts`, **E** `whatsapp-ng.extension.test.ts`, **ME** `whatsapp-ng.message-end.test.ts`, **A** `audio.service.test.ts`, **I** `remote-stt.integration.test.ts` (FFmpeg-gated), **L** `terminal-menu-i18n.test.ts`, **P** `phone-menu-i18n.test.ts` (all under `tests/unit/`).

| Requirement | Tests |
| --- | --- |
| FR-001 | VS "terminal Transcription backend entry" (entry order and submenu opens) |
| FR-002 | VS entry label per config state ({} / language-only / remote / invalid endpoint / invalid language); V screen titles; CV `classifySttConfig` |
| FR-003 | V "shows the state and field rows…"; V display-safety block (invalid by name only, hidden model); CV `describeSttConfig` |
| FR-004 | V "never asks for or displays a key value"; X saves with zero key reads |
| FR-005 | P "no phone Transcription backend control"; E exposure snapshot (tool/command list unchanged) |
| FR-006, FR-007 | V Local/Remote switching; US2 draft editing tests |
| FR-008 | V "blank language clears it and auto is accepted" |
| FR-009 | V Local confirmation saves `{}`; SM first case (all four fields removed); X Local save |
| FR-010 | SM first case (`localSttLanguage` preserved); V Local confirmation states the language is not changed |
| FR-011 | V "whitespace-only required input…", "an all-blank Save is incomplete, never a Local reset" |
| FR-012 | X saved `config.json` holds the same `stt*` fields; E SC-003 parity uses the tool's persisted shape |
| FR-013 | E "agrees with the terminal menu on every complete Remote STT candidate (SC-003 parity)"; CV; RT parity matrix; V padded-value verdicts |
| FR-014 | SM "saves once…" (one rename); V `replaceSttConfig` called exactly once per save |
| FR-015 | V US4 cancel/Back/Esc/invalid/declined table; V failed write; SM rename failure leaves memory/file/revision unchanged |
| FR-016 | SM "saves once…, preserves unrelated settings"; SM "does not bump the STT revision for unrelated saves" |
| FR-017 | SM stale cases (a)–(f); V stale Local/Remote regressions; X real-SessionManager stale Remote form |
| FR-018 | SM (a), (c), (e); V Local-from-Local, identical Remote candidate, tool-cleared Local; X Local after tool `{}` leaves the file untouched |
| FR-019, FR-020 | X "saves while Off and while disconnected without an owner, connection attempt…" |
| FR-021 | V expiry during save / open confirmation (one notice, no re-render); V shared settings-request expiry |
| FR-022 | E exposure snapshot equals the `HEAD` dump; ME configure tools stay active through Off/Connect; E existing tool authorization tests; X tool path still starts managed speech |
| FR-023 | X connected save starts nothing (no key read, fork, fetch); MS `start: false` cases; X retire-only save to Local/profile B |
| FR-024 | X unreachable profile with unset key saves; failure only on the next note |
| FR-025 | A "routes the next note to the newly saved backend…"; X next note starts the worker via the existing gate |
| FR-026 | A held Remote/Local notes (complete and fail); I held notes through real conversion; X retirement cancels pending managed work |
| FR-027 | A failing Remote (HTTP/request/timeout/unset key) never creates Local; A Local unavailable makes no Remote request; I 503 without fallback; X unset key without Local |
| FR-028 | L "declares every Transcription backend string in every locale" and placeholder parity |
| FR-029 | V failed write does not echo the error; V invalid fields named only (`secret` never shown); V key sentinel never shown |
| SC-001 | X Off/disconnected/no-owner save; V Local ↔ Remote switching |
| SC-002 | V US4 cancel/invalid/expiry/failure; SM stale cases; X real-SessionManager stale form |
| SC-003 | E SC-003 parity matrix (46 cases); V incomplete/all-blank forms |
| SC-004 | V key sentinel, `secret` and control-character checks; X zero key reads/fetch/fork/connection attempts on save |
| SC-005 | A per-note routing and held-note tests; I held notes; X next-note startup |
| SC-006 | A and I Remote failure without Local; X unset key without Local |
| SC-007 | L locale completeness; E exposure snapshot; P phone menus; existing suites unchanged and passing |

Named regressions: **stale Local no-op**: SM (a), V "Local confirmed after the tool already cleared the settings…", X "Local confirmed after the tool cleared the settings is unchanged…". **FFmpeg-independent startup on the next note, not on save**: X "connected save with a matching managed provider starts nothing; the next note starts the worker via the existing gate". The X suite stubs `convertToWav`.

Mutation checks made during implementation. Each source file was restored and its hash checked afterwards:

- `gate` skipping the probe: caught by X.
- Retirement not cancelling pending checks: caught by X.
- `replaceSttConfig` without the stale check, or with staleness checked before equality: caught by X.
- Remote error falling back to Local, or a failed note retried: caught by A.
- An edited `configure_wa_stt` prompt snippet: caught by E.
- `configure_wa_stt` withdrawn on Off: caught by ME.

Gaps: none found in automated coverage. Physical-menu and live-account behaviour are not covered here; see the operator-run row.
