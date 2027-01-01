# Feature Specification: Connect-Activated WhatsApp Tools

**Feature Branch**: `050-connect-activated-tools` (spec directory only; no branch created)

**Created**: 2027-01-01

**Status**: Implemented

**Input**: User description: "Keep WhatsApp tools out of the model context until WhatsApp connects. Today all 9 LLM tools are active in every Pi session, even when WhatsApp is never used. Register them inactive and activate them on the first successful connection in the current extension runtime. Saved credentials alone must not activate them. Keep them active through temporary disconnects, and do not re-enable a tool the operator disabled when WhatsApp reconnects. Preserve unrelated active tools. Explicit Off keeps its current behaviour: it withdraws only the three send tools, and a late connected status while Off activates nothing. /whatsapp, pairing and the terminal voice settings keep working before connection. Tools explicitly selected with --tools stay active from startup. Accepted trade-off: before connection the model cannot read local history or call configure_wa_stt / configure_wa_tts. No new setting, dependency or persisted field. Update the README and docs/reference.md."

## Clarifications

### Session 2027-01-01

- Q: Should connecting respect a WhatsApp tool removed with a `-name` entry (`--tools +ls,-send_reaction`)? → A: No. Pi does not report these entries to extensions. Document `--exclude-tools` as the way to keep a WhatsApp tool off.
- Q: Should the tools stay active after `/tree` returns to a point before the connection? → A: No. Pi's own restore applies. Document it and how to recover.

## Terms

- **WhatsApp tools**: the nine tools this extension offers the model: `send_wa_message`, `send_wa_media`, `send_reaction`, `request_wa_history`, `list_wa_conversations`, `get_wa_conversation_history`, `check_wa_new_messages`, `configure_wa_stt` and `configure_wa_tts`.
- **Send tools**: `send_wa_message`, `send_wa_media` and `send_reaction`.
- **Active**: described to the model and callable by it.
- **Runtime**: one loaded instance of the extension. Reloading Pi or replacing the session starts a new one.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sessions that never use WhatsApp carry no WhatsApp tools (Priority: P1)

An operator has the extension installed, and possibly a paired account, but is using Pi for unrelated work. The model is not given any WhatsApp tools, so they take no context and cannot distract it.

**Why this priority**: This is the reason for the change. Every session pays for nine tools today, including sessions that never touch WhatsApp.

**Independent Test**: Start a new session with synthetic saved credentials and without connecting. Confirm that no WhatsApp tool is active and that all other tools are as they would be without the extension.

**Acceptance Scenarios**:

1. **Given** no saved credentials, **When** a new session starts, **Then** no WhatsApp tool is active.
2. **Given** saved credentials and auto-connect disabled, **When** a new session starts, **Then** no WhatsApp tool is active.
3. **Given** Off has not withdrawn any send tools, **When** a connection attempt ends without succeeding, **Then** no WhatsApp tool has become active.
4. **Given** WhatsApp has not connected, **When** the operator opens `/whatsapp`, pairs an account or changes terminal voice settings, **Then** these work as they do today.

---

### User Story 2 - Connecting makes the tools available (Priority: P1)

An operator connects WhatsApp from the menu, by pairing, or through auto-connect. All WhatsApp tools become available without a restart or any extra step.

**Why this priority**: Without it, Story 1 would simply remove the feature.

**Independent Test**: From a session with no active WhatsApp tools, complete a synthetic connection. Confirm that all nine are active and that previously active tools are unchanged.

**Acceptance Scenarios**:

1. **Given** no WhatsApp tool is active, **When** WhatsApp connects for the first time in the runtime, **Then** all nine are active for any request that starts afterwards, including one from an incoming WhatsApp message.
2. **Given** other tools are active, **When** WhatsApp connects, **Then** those tools remain active and no unrelated tool is added.
3. **Given** auto-connect is enabled, **When** the startup connection succeeds, **Then** the result is the same as for a manual connection.

---

### User Story 3 - Disconnects, Off and operator choices are respected (Priority: P2)

Once the tools have appeared, a brief network drop does not remove them, a reconnect does not undo the operator's own choices, and Off behaves as it does today.

**Why this priority**: It prevents surprises after the first connection, but matters only once Stories 1 and 2 work.

**Independent Test**: Connect, disable one WhatsApp tool, drop and restore the connection, and confirm the active set is unchanged. Separately, confirm the Off and Connect results below.

**Acceptance Scenarios**:

1. **Given** the tools are active, **When** the connection drops, **Then** they stay active.
2. **Given** the operator disabled a WhatsApp tool after the first connection, **When** WhatsApp reconnects in the same runtime, **Then** that tool stays disabled.
3. **Given** the tools are active, **When** the operator turns WhatsApp Off, **Then** only the send tools are withdrawn, and a later Connect restores the ones that Off withdrew.
4. **Given** WhatsApp is Off and has not connected in this runtime, **When** a late connected status arrives, **Then** no tool becomes active.
5. **Given** WhatsApp was turned Off before its first connection, **When** the operator chooses Connect and the connection succeeds, **Then** all nine tools become active.

---

### Edge Cases

- **Explicit tool selection**: WhatsApp tools named with `--tools` are active from startup. Tools left out of a plain `--tools` list, or named in `--exclude-tools`, stay unavailable even after connecting. A `-name` entry only changes the startup selection, so connecting still activates that tool.
- **Resumed session or reload**: Pi restores the tools that were active, so WhatsApp tools may already be active before this runtime connects. This feature does not remove them.
- **`/tree` to a point before the connection**: Pi restores the tools recorded at that point, so the WhatsApp tools become inactive while WhatsApp stays connected, and a reconnect does not bring them back. Returning to a later point restores them; so does reloading and connecting again. Automatic replies are unaffected.
- **Session recorded before this change**: resuming it restores the WhatsApp tools it recorded, even if WhatsApp was never connected. New sessions are unaffected.
- **Tool disabled before a reload or session replacement**: the next first connection in the new runtime activates it again, because the operator's choice is not stored.
- **Connect after Off in a new session**: Off lasts for the whole Pi process, so a session started after Off is also Off and has no WhatsApp tools. Choosing Connect there restores the send tools that Off withdrew straight away, even if that connection then fails. The other six wait for a successful connection.
- **Logout or rejected credentials after a connection**: treated like any other disconnect. The tools stay active and report their existing errors.
- **Local history before connection**: the model cannot read it. The terminal menu's existing recents view remains available.

## Requirements *(mandatory)*

### Functional Requirements

**Before the first connection**

- **FR-001**: In a new session without an explicit tool selection, no WhatsApp tool MUST be active before WhatsApp first connects.
- **FR-002**: Saved credentials, saved settings, connection attempts and pairing in progress MUST NOT activate WhatsApp tools. The only exception is choosing Connect after Off, which restores the send tools that Off withdrew (FR-009) before the connection succeeds.
- **FR-003**: `/whatsapp`, pairing, connecting and terminal voice settings MUST keep working while the tools are inactive.

**On the first connection**

- **FR-004**: The first successful connection in a runtime MUST activate all nine WhatsApp tools, however the connection was started, unless WhatsApp is Off.
- **FR-005**: The tools MUST be active for any request that starts after the connection is reported, with no restart, reload or extra operator step.
- **FR-006**: Activation MUST leave every other active tool active and MUST NOT activate any tool that is not a WhatsApp tool.
- **FR-007**: Activation MUST happen at most once per runtime, so that reconnecting never re-enables a tool the operator has disabled.

**Disconnects and Off**

- **FR-008**: A disconnect that is not an explicit Off MUST NOT change which tools are active.
- **FR-009**: Explicit Off MUST keep its current behaviour: it withdraws only the active send tools, and a later Connect restores those it withdrew.
- **FR-010**: A connected status received while WhatsApp is Off MUST NOT activate any tool, and MUST NOT use up the runtime's one activation.

**Selection and compatibility**

- **FR-011**: WhatsApp tools explicitly selected at startup MUST be active from startup, and tools left out of a plain `--tools` list or named in `--exclude-tools` MUST NOT be activated by connecting.
- **FR-012**: Each tool's name, inputs, results, authorization and error behaviour MUST remain unchanged once it is active.
- **FR-013**: The change MUST NOT add a setting, menu entry, dependency or saved field.

**Documentation**

- **FR-014**: The README and `docs/reference.md` MUST state when the tools become available, what Off and disconnects do to them, and that the model cannot read local history or change speech configuration before the first connection. They MUST point to the terminal menu as the way to change speech configuration before then. `docs/reference.md` MUST also cover `--exclude-tools`, `/tree` and choosing Connect after Off in a new session, as described in Edge Cases.

### Out of Scope

These limits are deliberate.

- Removing the tools again on disconnect, logout or failed reconnects.
- Correcting the active tools of resumed, reloaded or branched sessions.
- Remembering the operator's tool choices across runtimes.
- Changing the guidance the model receives about WhatsApp reply delivery.
- Keeping some WhatsApp tools active before connection, or hiding some after it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A new session that never connects WhatsApp has 0 WhatsApp tools active, with and without saved credentials.
- **SC-002**: After the first successful connection, 9 of 9 WhatsApp tools are available to the next request, with 0 extra operator steps.
- **SC-003**: Across connecting, disconnecting, reconnecting, Off and Connect, 0 unrelated tools are added or removed.
- **SC-004**: After a tool is disabled by the operator, it is re-enabled by 0 reconnects in the same runtime.
- **SC-005**: Every `/whatsapp` action available before this change while disconnected remains available while the tools are inactive.
- **SC-006**: An operator reading only the README can tell why the tools are missing and how to make them appear.

All criteria can be checked with synthetic accounts and connections; none needs a live WhatsApp account.

## Assumptions

- "Connected" means the same connected state the extension already reports in its status line.
- Restoring tools on resume and reload is Pi's existing behaviour and is acceptable, because the earlier conversation may depend on those tools.
- Re-activating a previously disabled tool in a new runtime is acceptable, because avoiding it would need saved state.
- An operator who wants WhatsApp tools before connecting can select them explicitly at startup.
- `docs/crispasr.md` also tells operators to call the configuration tools, so it needs a short note about connecting first or using the menu.
- Pi, at the repository's supported baseline, can register a tool as inactive and activate it later.
