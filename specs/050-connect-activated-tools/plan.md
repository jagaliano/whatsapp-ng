# Implementation Plan: Connect-Activated WhatsApp Tools

**Branch**: `050-connect-activated-tools` (spec directory; no git branch created) | **Date**: 2027-01-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/050-connect-activated-tools/spec.md`

## Summary

Register all nine WhatsApp tools inactive, then activate them together the first time the runtime reports an effective connection. Everything happens in `whatsapp-ng.ts`, using Pi's own `defaultActive` and `setActiveTools`.

1. **Register through one helper.** `registerConnectionTool` records the tool's name and registers it with `defaultActive: false`. The nine existing `pi.registerTool({` calls switch to it and are otherwise unchanged, so the list of names cannot drift from the registrations.
2. **Activate once.** `activateConnectionTools()` does nothing if it has already run in this runtime or WhatsApp is Off. Otherwise it adds the recorded names to the current active set.
3. **Call it in one place.** The status callback's existing "effectively connected" branch calls it before `syncManagedSpeech()`. Manual connect, pairing, auto-connect and phone reload all reach that branch.

Off and Connect (`setOutboundEnabled`) are not changed.

## Technical Context

**Language/Version**: TypeScript ES modules (strict), Node 26.x

**Primary Dependencies**: Pi 1.5.0 extension API (`registerTool`, `defaultActive`, `getActiveTools`, `setActiveTools`); no new dependency

**Storage**: N/A. One in-memory flag per runtime; nothing is saved

**Testing**: Vitest; the existing mocked-entry suite and the production-entry Pi RPC fixture

**Target Platform**: macOS, Linux and Windows, wherever Pi runs

**Project Type**: Pi extension (single project)

**Performance Goals**: No I/O or network use. One change to the active set per runtime, which may cost one prompt-cache miss when connecting mid-session

**Constraints**: Tool names, schemas, authorization and errors unchanged; Off behaviour unchanged; no setting, menu entry or saved field

**Scale/Scope**: About 15 new lines and 9 one-word edits in `whatsapp-ng.ts`; 3 test files and 1 test fixture; README, 2 docs, the manual acceptance checklist, changelog and specs index

No NEEDS CLARIFICATION items remain. See [research.md](./research.md).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Pre-design | Post-design |
|---|---|---|
| I. OOP | Pass: registration and Off handling already live in the composition root, and there is no new state to own beyond one flag | Pass |
| II. Clean Code | Pass: two small functions, each doing one thing | Pass |
| III. SOLID | Pass: gating is separate from tool behaviour and from Off; no service gains a dependency on Pi's tool set | Pass |
| IV. TypeScript | Pass: the helper is typed as `ExtensionAPI['registerTool']`, with no `any` | Pass |
| V. Simplicity | Pass: uses Pi's mechanism; no new class, event, retry or saved state | Pass |
| Workflow | Pass: behaviour change recorded under `specs/050-connect-activated-tools/` | Pass |

## Project Structure

### Documentation (this feature)

```text
specs/050-connect-activated-tools/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/tool-activation.md
├── checklists/requirements.md
└── tasks.md             # Created by /speckit.tasks
```

### Source Code (repository root)

```text
whatsapp-ng.ts                                # helper, one-time activation, status-callback call, 9 registrations

tests/unit/
├── whatsapp-ng.message-end.test.ts           # activation, disconnect, operator choice, Off
├── whatsapp-ng.extension.test.ts             # expected definitions gain defaultActive: false
└── phone-control.rpc.test.ts                 # real Pi host: startup, connect, explicit selection, model requests

tests/fixtures/
└── phone-control-rpc.extension.ts            # records the tools each model request declares

README.md                                     # LLM-Callable Tools, Remote speech setup
docs/reference.md                             # availability, Off, --exclude-tools, /tree
docs/crispasr.md                              # note beside the configure_wa_* example
tests/manual/prerelease-acceptance.md         # connect before the configure_wa_stt cases
CHANGELOG.md                                  # Unreleased entry
specs/README.md                               # index row
```

**Structure Decision**: Keep the change in `whatsapp-ng.ts`. Tool registration, the status callback and Off's active-tool handling are already there, and a service would need all three passed in.

## Test Strategy

Write the tests first and confirm they fail for the expected reason. The [contract](./contracts/tool-activation.md) lists each case and its requirement.

- **Mocked entry**: nine inactive registrations; no change on connecting, failed or stale connected statuses; activation keeps unrelated tools; disconnect and reconnect; Off before and after the first connection.
- **Real Pi 1.5.0 host**: no `--tools`, with and without saved credentials, then Connect; the tools declared in model requests before and after connecting; Connect after Off in a new session; auto-connect; plain `--tools`; `--exclude-tools`; the transcription-backend menu while the tools are inactive. The mocks cannot prove these because Pi decides them.
- **Negative controls**: the registration tests must fail before the change (T005). Temporary edits to the finished code must make the once-only, Off and effective-status tests fail (T016).

Resume, reload and `/tree` are Pi's behaviour and get no new tests here.

## Risks

- **Pi versions without `defaultActive`**: the peer range is `*`. Such a version would presumably ignore the field and keep today's behaviour. Not tested.
- **Prompt cache**: connecting mid-session changes the declared tools, which may invalidate the cached prefix once on some providers.
- **Headless runs**: `pi -p` and scheduled jobs that read local WhatsApp history without connecting must now name those tools with `--tools`. The changelog must say so.

## Complexity Tracking

No constitution violations.
