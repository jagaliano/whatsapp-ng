---
description: "Task list for 050 Connect-Activated WhatsApp Tools"
---

# Tasks: Connect-Activated WhatsApp Tools

**Input**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md) (R1 to R8), [data-model.md](data-model.md), [contracts/tool-activation.md](contracts/tool-activation.md) (C1 to C17), [quickstart.md](quickstart.md)

**Tests**: Included, because the plan and `AGENTS.md` require them. Write each story's tests before its implementation. Tests marked *guard* pass before the change too; they protect behaviour that must not break.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: different file, and no dependency on an incomplete task
- Paths are relative to the repository root. Line numbers refer to `69649be` and are only hints
- Run tests with a disposable `HOME` and `PI_CODING_AGENT_DIR`, a credential-free environment and `WHATSAPP_NG_LOCALE=en`. Use synthetic data only
- Do not commit, push or reload the live Pi session as part of any task
- The working tree already has unrelated, uncommitted Spec Kit changes under `.specify/`, `.pi/`, `.devin/` and `CHANGELOG.md`. Leave them as they are
- To run suites in isolation from the repository root:

  ```sh
  H=$(mktemp -d); env -i PATH="$PATH" TMPDIR="${TMPDIR:-/tmp}" HOME="$H" PI_CODING_AGENT_DIR="$H/agent" WHATSAPP_NG_LOCALE=en PI_OFFLINE=1 npm test -- <files> --maxWorkers=2
  ```

---

## Phase 1: Setup

- [X] T001 Run the three affected suites, unchanged, and record the result under Validation Record in `specs/050-connect-activated-tools/tasks.md`: `npm test -- tests/unit/whatsapp-ng.message-end.test.ts tests/unit/whatsapp-ng.extension.test.ts tests/unit/phone-control.rpc.test.ts --maxWorkers=2`

---

## Phase 2: Foundational

No tasks. The registration helper belongs to US1, and activation belongs to US2.

---

## Phase 3: User Story 1 - Sessions that never use WhatsApp carry no WhatsApp tools (P1)

**Goal**: All nine tools are registered but inactive until something activates them.

**Independent Test**: Start the real Pi host with synthetic saved credentials, no `--tools` and no connection. No WhatsApp tool is active, `read` is active, and the transcription-backend menu works.

### Tests for User Story 1

- [X] T002 [US1] In `tests/unit/whatsapp-ng.message-end.test.ts`, add a `connect-activated tools (spec 050)` describe block after the existing Off tests. Give it a local helper that starts with `getStatus` and `getEffectiveStatus` both returning `disconnected`, sets the active tools to `['read']`, clears the `setActiveTools` mock, and can report a status through the latest `setStatusCallback` callback while updating both status mocks. Add C1 (exactly the nine names in the spec's Terms section, each with `defaultActive: false`), C3 (*guard*: reporting `connecting` then `disconnected` never calls `setActiveTools`) and the first half of C16 (*guard*: with `getStatus` returning `connected` but `getEffectiveStatus` returning `disconnected`, calling the callback directly with `connected` never calls `setActiveTools`). The helper cannot express C16, because it changes both mocks together
- [X] T003 [P] [US1] In `tests/unit/whatsapp-ng.extension.test.ts` (≈ line 1128), update the definition comparison for C11: expect the saved fixture plus `defaultActive: false` on `configure_wa_stt` and `configure_wa_tts`, and nothing else. Do not edit `tests/fixtures/configure-tools-exposure.head.json`
- [X] T004 [P] [US1] In `tests/unit/phone-control.rpc.test.ts`, add a `lazy-tools` scenario that starts without `--tools` and without `--whatsapp-ng-online`. Read the active tools with `/phone-fixture tools` and assert C2. Add `lazy-tools-nocreds`, which is the same but skips writing `auth/creds.json`, and assert C17. In the same file, start the existing `stt-backend` scenario without `--tools` and assert that no WhatsApp tool is active before its menu steps run (C13). Use separate mode names, not a `:variant` suffix, because the suffix sets the locale
- [X] T005 [US1] Run the three suites. Confirm that C1, C2, C11, C13 and C17 fail because the tools are active or lack `defaultActive`, and that C3 and C16 pass. This is the negative control for registration. Record this in `specs/050-connect-activated-tools/tasks.md`

### Implementation for User Story 1

- [X] T006 [US1] In `whatsapp-ng.ts`, beside `setOutboundEnabled` (≈ line 294), add the `connectionTools` set (`data-model.md` `connectionTools`) and `registerConnectionTool`, typed as `ExtensionAPI['registerTool']`, which records the tool name and calls `pi.registerTool({ ...tool, defaultActive: false })`. Change the nine `pi.registerTool({` calls (≈ lines 908 to 1290) to `registerConnectionTool({` and leave the rest of each definition untouched (research R1, R5)
- [X] T007 [US1] Rerun the three suites and `npm run typecheck`. C1, C2, C3, C11, C13, C16 and C17 pass. Record the result in `specs/050-connect-activated-tools/tasks.md`

**Checkpoint**: The tools are out of the context, but nothing turns them on yet. **Do not release at this point**; continue with US2.

---

## Phase 4: User Story 2 - Connecting makes the tools available (P1) 🎯 MVP together with US1

**Goal**: The first successful connection activates all nine tools and leaves other tools alone.

**Independent Test**: Start with no WhatsApp tool active and complete a synthetic connection, from the menu and through auto-connect. All nine become active and the previous tools remain.

### Tests for User Story 2

- [X] T008 [US2] In the spec 050 block of `tests/unit/whatsapp-ng.message-end.test.ts`, add a test that reports `connected` and expects exactly `read` plus the nine tools, with no duplicates and one `setActiveTools` call. Extend the C16 test: after the stale status, a real connection reported through the helper activates all nine
- [X] T009 [P] [US2] In `tests/unit/phone-control.rpc.test.ts` and, for C15, `tests/fixtures/phone-control-rpc.extension.ts`, add the following, each also asserting zero network attempts and no `extension_error` records:
  - C4: extend `lazy-tools` to choose **Connection** → **Connect WhatsApp**, then poll for the previous tools plus all nine; assert zero model starts
  - C12: `lazy-tools-auto`, added to the fixture's `automatic` condition; poll for all nine without using the menu
  - C9 (*guard*): `lazy-tools-only` with `--tools read,send_wa_media`; only those two are active before and after connecting
  - C10: `lazy-tools-exclude` with `--exclude-tools send_reaction`; after connecting, all except `send_reaction` are active
  - C15: `lazy-tools-request`. Add it to the test's `modelFixture` list and pass a new `WA_PHONE_RPC_LAZY_TOOLS` variable that also turns on `modelFixture` in the fixture. In the fixture's `streamSimple`, append the tool names declared by each request to a new `requestTools` metric. Pi does not fill `context.tools` here: replay the `system` messages in order, deleting `toolsRemoved` names and adding `toolsAdded` names. In the test, send a terminal prompt, wait for `statsSettled` to be 1, connect, wait for the tools, run `/phone-fixture stats-start` to deliver a WhatsApp message, and wait for `statsSettled` to be 2
- [X] T010 [US2] Run both suites. Confirm that T008, the extended C16, C4, C10, C12 and C15 fail because nothing activates the tools, and that C9 passes. Record this in `specs/050-connect-activated-tools/tasks.md`

### Implementation for User Story 2

- [X] T011 [US2] In `whatsapp-ng.ts`, add `connectionToolsActivated` (`data-model.md` `connectionToolsActivated`) and `activateConnectionTools()` beside the T006 helper, following the two steps under Activation in `contracts/tool-activation.md`. Call it just before `syncManagedSpeech()` in the effectively-connected branch of the status callback (≈ line 633). Do not change `setOutboundEnabled` (research R2 to R4). Add a short comment saying why it runs only once
- [X] T012 [US2] Rerun both suites and `npm run typecheck`. Everything from T008 and T009 passes. Record the result in `specs/050-connect-activated-tools/tasks.md`

**Checkpoint**: US1 and US2 together are the smallest version that can ship.

---

## Phase 5: User Story 3 - Disconnects, Off and operator choices are respected (P2)

**Goal**: Prove the once-only and Off rules that T011 implements.

**Independent Test**: After a synthetic connection, disable one tool, then disconnect and reconnect: the active set does not change. Separately, Off before the first connection blocks activation until Connect.

### Tests for User Story 3

- [X] T013 [US3] In the spec 050 block of `tests/unit/whatsapp-ng.message-end.test.ts`, add the following, always calling `mocks.settingsMenus.connect()` in `finally` because Off state is shared across the process:
  - C5: connect, remove `send_reaction` from the active set, then disconnect and reconnect; the set is unchanged both times
  - C7 and C8: Off, then a late `connected` leaves only `read`; Connect alone still leaves only `read`; the next `connected` activates all nine
- [X] T014 [P] [US3] In `tests/unit/phone-control.rpc.test.ts`, add C14 as `lazy-tools-carry`, with `WA_PHONE_RPC_FAIL_STARTS` set to `2,3,4,5` so that only the first connection succeeds. Connect, wait for the tools, turn WhatsApp off from the menu, call `request('new_session')` and check that no WhatsApp tool is active. Connect again, wait for the second socket start, and check that the previous tools plus only the three send tools are active. The failed start records one `extension_error` with `Synthetic socket start failure`; allow that one and no other
- [X] T015 [US3] In the spec 050 block of `tests/unit/whatsapp-ng.message-end.test.ts`, add C6, starting from tools activated by reporting `connected`: Off leaves `read` and exactly the other six, and Connect brings back all nine. Call `mocks.settingsMenus.connect()` in `finally`. Leave the existing Off tests (≈ lines 783 and 817) unchanged and passing
- [X] T016 [US3] Prove that the new tests detect mistakes by temporarily editing `whatsapp-ng.ts`, one edit at a time. Without the `connectionToolsActivated` check, C5 must fail. Without the `deliberatelyOff` check, C7 must fail. With the status callback checking only `getStatus()` instead of the effective status, C16 must fail. Restore each edit, rerun the suite and record the results in `specs/050-connect-activated-tools/tasks.md`

**Checkpoint**: All runtime behaviour is complete and tested.

---

## Phase 6: Polish & Cross-Cutting Concerns

The required content is listed under Documentation in `contracts/tool-activation.md`.

- [X] T017 [P] Update `README.md`: in **LLM-Callable Tools**, say when the tools appear, what disconnects and Off do, and what is unavailable before connecting, and correct the statement that the inbox tools "work offline" so it says they need one connection first. In the remote speech setup (≈ line 102), say that asking Pi to call `configure_wa_stt` needs a connection first and that the `/whatsapp` menu does not
- [X] T018 [P] Update `docs/reference.md`: add a short tool-availability section next to **Off and diagnostics** covering the README points plus `--tools`, `--exclude-tools`, `-name` entries, resume, reload, `/tree` with its recovery steps, and Connect after Off in a new session (spec Edge Cases). Link to it from the `configure_wa_stt` paragraph (≈ line 35) and the `configure_wa_tts` paragraph (≈ line 76)
- [X] T019 [P] Update `docs/crispasr.md`: beside the `configure_wa_*` example (≈ line 303), say to connect first or use the menu. In `tests/manual/prerelease-acceptance.md`, under **Transcription backends and configuration**, say to connect before the cases that call `configure_wa_stt`
- [X] T020 [P] Add an entry under the existing **Unreleased** heading in `CHANGELOG.md` and keep the uncommitted Spec Kit entry already there. Describe the change, and say that headless runs needing these tools without connecting must name them with `--tools`
- [X] T021 [P] Add a 050 row to the index in `specs/README.md`, following the 048 row
- [X] T022 Run the full checks in `specs/050-connect-activated-tools/quickstart.md` (step 2). Identify every skipped test and check the changed Markdown links and anchors. Record commands, results and skips in `specs/050-connect-activated-tools/tasks.md`
- [X] T023 Review the final diff against FR-001 to FR-014, with `whatsapp-ng.ts` as the only runtime file changed. For FR-003 and SC-005, confirm that only `setOutboundEnabled` and `activateConnectionTools` read the active tools (`rg -n 'getActiveTools' whatsapp-ng.ts src`), so no other menu action can depend on them, and record that. Then set the status in `specs/050-connect-activated-tools/spec.md` to Implemented

The operator check in quickstart step 3 uses a real account. It is optional and left to the operator, so it is not a task.

---

## Dependencies & Execution Order

```text
T001 → US1 (T002–T007) → US2 (T008–T012) → US3 (T013–T016) → T017–T021 → T022 → T023
```

- **US1**: needs only the baseline.
- **US2**: needs the helper and recorded names from T006.
- **US3**: needs the activation from T011.
- **T017 to T021**: wording is fixed by the contract, so these can be drafted at any time and checked after US3.

The stories can be tested separately but not built in parallel, because they all edit `whatsapp-ng.ts` and share two test files.

## Parallel Opportunities

```text
US1:    T002, T003 and T004 (three different test files)
US2:    T008 and T009 (two different test files)
US3:    T014 alongside T013 and T015 (two different test files)
Polish: T017, T018, T019, T020 and T021 (different documents)
```

## Implementation Strategy

1. **MVP**: T001 to T012 (US1 and US2). US1 alone would remove the tools with no automatic way to get them back.
2. **US3**: T013 to T016. Finish these before any release, because they prove that a reconnect does not override the operator.
3. **Polish**: documentation, full checks and final review.

## Validation Record

Source checkout on macOS, Node 26.15.1, pinned Pi 1.5.0 RPC host. Tests used disposable `HOME` and `PI_CODING_AGENT_DIR`, a credential-free environment, and the existing synthetic provider/socket and network guards.

- T001: `npm test -- tests/unit/whatsapp-ng.message-end.test.ts tests/unit/whatsapp-ng.extension.test.ts tests/unit/phone-control.rpc.test.ts --maxWorkers=2` — 281 passed across 3 files, no skips (123.51 s). The initial attempt hit the shell's 120 s timeout; a longer run completed.
- T005: same three suites before registration changed — 281 passed, 5 expected failures. A focused JSON run confirmed C1 and C11 lacked `defaultActive: false`; C2, C13 and C17 saw all nine tools at startup. C3 and C16 passed.
- T007: same three suites after registration changed — 286 passed, no skips. `npm run typecheck` passed.
- T010: `npm test -- tests/unit/whatsapp-ng.message-end.test.ts tests/unit/phone-control.rpc.test.ts --maxWorkers=2` (JSON reporter) without activation — 197 passed, 6 expected failures, no skips. T008, C16, C4, C10, C12 and C15 failed because the tools were not activated or declared. C9 passed.
- T012: same two suites with activation enabled — 203 passed, no skips. `npm run typecheck` passed.
- T013–T015: both suites filtered to `connect-activated tools|\(lazy-tools-carry\)` — 8 passed (other cases filtered). C14 observed exactly the expected synthetic socket error and zero network attempts.
- T016: `npm test -- tests/unit/whatsapp-ng.message-end.test.ts --maxWorkers=2` (JSON reporter), once for each mutation: C5 alone failed without the once-only guard; C7 alone failed without the Off guard; C16 alone failed when trusting raw status. Each mutation was removed; the restored suite passed 158 of 158.
- T022: `npm test -- --maxWorkers=2 --reporter=json` — 2,610 passed across 108 files, 0 failed, 3 skipped, 0 todo. All skips were in `tests/unit/media-large.test.ts` because the isolated run left `WHATSAPP_NG_LARGE_MEDIA` unset: byte-identical 512 MiB receive within the 16 MiB budget, 512 MiB + 1 byte inbound refusal, and byte-identical 512 MiB preparation/encryption within the 16 MiB budget. No native-tool tests were skipped. `npm run lint`, `npm run typecheck` and `git diff --check` passed; 21 changed/new local Markdown links and anchors resolved. A supplemental standalone TypeScript comparison found five pre-existing diagnostics in the RPC fixture and Vitest config, and none introduced by this change; those files are outside the declared typecheck.
- T023: Reviewed FR-001–FR-014 against C1–C17, the runtime diff and the updated operator docs. `whatsapp-ng.ts` is the only runtime change. Removing the new helpers/activation call and reversing the nine registration substitutions yields the exact HEAD entrypoint. `rg -n 'getActiveTools' whatsapp-ng.ts src` found only `setOutboundEnabled` and `activateConnectionTools`, confirming no other menu action depends on active tools (FR-003, SC-005). No live account, live Pi reload, package release or platform qualification was performed.
