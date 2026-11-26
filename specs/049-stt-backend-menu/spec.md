# Feature Specification: Transcription Backend Menu

**Feature Branch**: `049-stt-backend-menu` (spec directory only; no branch created)

**Created**: 2026-11-25

**Status**: Draft

**Input**: User description: "Add a Transcription backend option under /whatsapp → Voice → Advanced speech settings. The menu currently lets operators change the local transcription language but not choose the backend for incoming voice notes. Terminal-only control; works while WhatsApp is disconnected or explicitly Off, without connecting WhatsApp or requiring a configured WhatsApp owner. Show the configured backend; choose Local or Remote STT; for Remote STT show and edit endpoint, model, API-key environment-variable name and optional remote language. Never ask for or display the key. Blank remote language clears it; `auto` uses provider detection. Selecting Local clears the remote STT settings, matching `configure_wa_stt({})`, retains no dormant remote profile and leaves the separate Local transcription language unchanged. Same persisted settings and validation rules as `configure_wa_stt`. One save per valid change; cancel, invalid input or failed write leaves saved and active configuration unchanged. Preserve existing request-authority checks; an expired request must not save. Saving must not read the key, contact or probe the provider, upload audio or start a managed STT server. The next eligible voice note uses the saved settings with no restart or reconnect; no silent fallback to Local; an in-flight note never switches backend. Revision 1 (review): managed-server retirement/cancellation stays allowed; malformed saved values are never echoed; validation parity covers complete Remote STT candidates only; stale staged edits are rejected. `configure_wa_stt` and its authorization are unchanged. TTS, phone menus and model-tool visibility are out of scope." (Full request retained in the originating `/speckit.specify` invocation.)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See and switch the active transcription backend (Priority: P1)

An operator opens **Voice → Advanced speech settings** in the terminal `/whatsapp` menu and sees a **Transcription backend** entry that states which backend currently handles incoming voice notes (Local or Remote STT). They can switch between the two. The next voice note that reaches transcription uses the newly saved choice without restarting Pi or reconnecting WhatsApp.

**Why this priority**: Today the backend can only be chosen through a model tool that needs a verified owner or local request. Operators who are offline, Off, or have no owner configured cannot change it from the menu. This is the core value.

**Independent Test**: With WhatsApp disconnected and no owner configured, open the menu, confirm it shows Local, switch to Remote STT with valid synthetic values, and confirm the persisted settings and the backend used for a following synthetic voice note both reflect Remote STT. Then switch back to Local and confirm the same for Local.

**Acceptance Scenarios**:

1. **Given** no remote STT settings are saved, **When** the operator opens Advanced speech settings, **Then** the Transcription backend entry shows **Local**.
2. **Given** a complete valid remote STT profile is saved, **When** the operator opens Advanced speech settings, **Then** the entry shows **Remote STT**, together with the saved endpoint, model, key-variable name and remote language (or a "provider detection / not set" indication).
3. **Given** the backend is Local, **When** the operator chooses Remote STT and supplies valid endpoint, model and key-variable name, **Then** the values are saved together as a single change, a confirmation is shown, and the entry now shows Remote STT.
4. **Given** the backend is Remote STT, **When** the operator chooses Local, **Then** all remote STT settings are removed in a single save, the entry shows Local, and the separate Local transcription language setting is unchanged.
5. **Given** a backend change has been saved, **When** the next eligible voice note arrives, **Then** it is transcribed with the newly saved backend without a Pi restart or WhatsApp reconnect, subject to existing backend availability and failure rules.
6. **Given** the saved remote settings are partial or malformed, **When** the operator opens Advanced speech settings, **Then** the entry is labelled **Invalid Remote STT configuration** (neither Local nor a working Remote STT is implied), valid saved fields are shown, invalid fields are identified by name only, and the saved data is unchanged until the operator saves a valid Remote STT profile or selects Local.

---

### User Story 2 - Edit Remote STT settings safely (Priority: P1)

When Remote STT is selected (or being selected), the operator can edit the endpoint, model, API-key environment-variable name and optional remote language. The menu never asks for or shows the API key; only the variable **name** is handled. Invalid values are rejected with a clear message and nothing is saved. The Remote STT form always requires a complete profile; it has no "blank everything" shortcut (selecting Local is the reset).

**Why this priority**: Remote STT cannot be selected without a valid profile, and mishandling the credential would be a privacy/security defect.

**Independent Test**: Enter each field with valid and invalid synthetic values and confirm valid combinations save once, invalid ones are rejected without any change, and no prompt, status line or message contains a key value.

**Acceptance Scenarios**:

1. **Given** Remote STT is saved, **When** the operator edits only the model, **Then** the other saved fields are preserved and the result is saved in one change.
2. **Given** a saved remote language, **When** the operator submits a blank remote language, **Then** the saved language is cleared and provider detection is used; other fields are unchanged.
3. **Given** any state, **When** the operator enters `auto` as the remote language, **Then** `auto` is accepted under the same rules as `configure_wa_stt` and the provider's language detection is used.
4. **Given** the operator enters a complete Remote STT candidate that `configure_wa_stt` would reject (for example a non-HTTPS non-loopback endpoint without the existing explicit plain-HTTP opt-in, an endpoint with credentials, query or fragment, or a malformed key-variable name or language), **When** they confirm, **Then** the menu shows a rejection message naming the field, saves nothing, and both the saved and the active configuration stay as before.
5. **Given** the Remote STT form has a blank endpoint, model or key-variable name (including all three blank), **When** the operator confirms, **Then** the form rejects it as incomplete and saves nothing; it is never treated as a Local reset.
6. **Given** any step of the flow, **When** the operator inspects prompts, summaries, confirmations and errors, **Then** the API key value never appears and the operator is never asked for it; only the variable name is shown.
7. **Given** a hand-edited saved endpoint contains embedded credentials, or any saved field contains terminal control characters, **When** the menu displays the saved profile, **Then** that field is reported as invalid without echoing its contents, and no credential or control character is rendered.

---

### User Story 3 - Work without WhatsApp, owner or provider access (Priority: P2)

The control works while WhatsApp is disconnected or explicitly Off and without a configured WhatsApp owner. Opening or saving never connects WhatsApp, and saving never reads the key, contacts or probes the provider, uploads audio or starts a managed STT server, whether WhatsApp is Off or connected.

**Why this priority**: The control exists precisely for states where the existing tool path is unavailable; side effects during a configuration save would undermine privacy and offline use.

**Independent Test**: With a network guard, a fake provider and a fake managed-server launcher, change the backend (a) while WhatsApp is Off with no owner and (b) while WhatsApp is connected with a trusted managed STT provider whose endpoint and model match the profile being saved; verify the settings change, and that no key read, network call, upload or server start was caused by the save, and that WhatsApp's connection state was not changed.

**Acceptance Scenarios**:

1. **Given** WhatsApp is explicitly Off, **When** the operator saves a backend change, **Then** it succeeds and WhatsApp remains Off and disconnected.
2. **Given** WhatsApp is disconnected and no owner is configured, **When** the operator saves a backend change, **Then** it succeeds.
3. **Given** a backend change is saved while WhatsApp is Off or disconnected, **When** the save completes, **Then** the credential variable has not been read, no request has been made to the provider, no audio has been uploaded, and no managed STT server has been started.
4. **Given** WhatsApp is connected and a trusted managed STT server is declared whose endpoint and model match the Remote STT profile being saved, **When** the operator saves that profile, **Then** the save itself does not start that server, read the key variable or contact the provider.
5. **Given** a managed STT server is already running and the operator saves a different backend or profile, **When** the save completes, **Then** existing retirement of that server and cancellation of its in-flight work may occur; the save adds no new start, probe or key read.
6. **Given** the saved Remote STT profile points at an unreachable provider or an unset key variable, **When** the operator saves it, **Then** the save still succeeds; any failure surfaces only when a voice note is later transcribed.

---

### User Story 4 - Cancel, failure and expiry leave configuration untouched (Priority: P2)

Cancelling, entering invalid values, a failed write, or an expired menu request leaves the saved configuration on disk and the active configuration in use exactly as they were.

**Why this priority**: Transcription settings gate where voice content goes; a partial or stale change could silently redirect audio.

**Independent Test**: For each of cancel, invalid input, injected write failure and expired request, snapshot saved and active settings before and after and confirm they are identical.

**Acceptance Scenarios**:

1. **Given** the operator has begun editing Remote STT values, **When** they cancel or go Back before confirming, **Then** nothing is saved and the active backend is unchanged.
2. **Given** a valid change is confirmed, **When** the write fails, **Then** an error is shown and both the saved file content and the active backend are unchanged.
3. **Given** the menu request has expired or lost its authority (for example the session or request context changed), **When** the operator attempts to save, **Then** nothing is saved, the operator is told the request is no longer current, and no authority is silently renewed.
4. **Given** the operator navigates Back, **When** the previous screen is shown, **Then** no setting is changed by Back alone.
5. **Given** the operator has a Remote STT form or Local confirmation open, **When** `configure_wa_stt` (or any other writer in the same Pi process) changes the saved STT settings before the operator confirms, **Then** confirming rejects the stale edit, saves nothing, leaves the newer settings in place (not the snapshot from when the form opened), does not restore the superseded values, and asks the operator to reopen the menu entry to see current values.
6. **Given** the saved STT settings already equal the confirmed candidate when the operator confirms (including after an intervening change), **Then** the menu reports no change and performs no write.

---

### User Story 5 - Predictable behavior for in-flight and failing transcriptions (Priority: P3)

A voice note already being transcribed never switches to a different backend, and is never retried on another backend, because the operator saves a change meanwhile. Existing retirement and cancellation behavior (for example of a managed server) still applies and may end that note's processing. If Remote STT is selected and fails, the failure is reported; the system does not retry the same note locally.

**Why this priority**: Avoids mixed-backend results and unexpected audio routing, but is an edge relative to the main flow.

**Independent Test**: Start a synthetic transcription held open on one backend, save a change to the other, release it, and confirm the held note was never handled by the other backend (it completes on its original backend or ends under existing cancellation/retirement rules, with no retry elsewhere) while the next note uses the new backend. Make Remote STT fail and confirm no Local transcription is attempted.

**Acceptance Scenarios**:

1. **Given** a voice note is mid-transcription on backend A, **When** the operator saves backend B, **Then** that note is never processed or retried on B (it completes on A, or fails/cancels under existing rules) and the next eligible note uses B.
2. **Given** Remote STT is saved and the provider returns an error or the key variable is unset, **When** a voice note is transcribed, **Then** the failure is reported under existing failure rules and no Local fallback is attempted.
3. **Given** Local is selected but local transcription is unavailable, **When** a voice note arrives, **Then** existing unavailability behavior applies and no remote provider is used.

---

### Edge Cases

- A saved remote profile that is incomplete or malformed (for example edited by hand): the menu labels it **Invalid Remote STT configuration**, shows only fields that individually pass validation, names invalid fields without echoing their contents, never renders credentials embedded in a URL or control characters, and preserves the saved data until the operator saves a valid profile or selects Local. Voice notes follow existing failure rules (no Local fallback).
- A valid saved remote language with no endpoint, model or key-variable name displays as **Local** (as today), but selecting Local is not a no-op: it clears that language. An invalid language-only value displays as **Invalid Remote STT configuration** (language is validated before Local is selected), is identified by name without echoing its contents, and is preserved until the operator saves a valid Remote STT profile or selects Local, which clears it.
- A stale form: see User Story 4; no cross-process merging is added.
- Values entered with leading/trailing whitespace: treated under the same rules as `configure_wa_stt` for a complete candidate.
- Selecting Local when no remote field of any kind is saved: no-op, with no needless write or false "changed" confirmation.
- Selecting Remote STT while Remote STT is already saved with identical values: no-op.
- Two Pi processes editing settings concurrently: existing last-writer behavior is unchanged; this feature adds no merge.
- Plain-HTTP non-loopback endpoints: accepted only under the existing explicit opt-in; the menu does not introduce a new way to enable it.
- A managed STT server configured through trusted environment settings: saving never starts or probes it, including while connected with a matching profile; existing retirement/cancellation may stop an already-running one. Until it is started by an existing mechanism, voice notes for that profile follow existing unavailability rules with no fallback.
- Menu opened while a voice note is mid-transcription: viewing never affects that note.
- Localized UI: all new labels, prompts and messages exist in each shipped locale.

## Requirements *(mandatory)*

### Functional Requirements

**Entry and display**

- **FR-001**: Terminal **Voice → Advanced speech settings** MUST include a **Transcription backend** entry alongside the existing Local transcription language entry.
- **FR-002**: The entry MUST show the currently configured backend: **Local** when no remote STT profile is saved (including when only a valid remote language is saved), **Remote STT** when a complete valid one is saved, and **Invalid Remote STT configuration** when saved remote settings are partial or malformed (including an invalid language-only value); the invalid label MUST NOT imply that either Local or Remote STT is working.
- **FR-003**: For Remote STT, the menu MUST show the saved endpoint, model, API-key environment-variable **name**, and remote language (or an explicit indication that provider detection / no language is in use). Only values that individually pass validation MAY be displayed; an invalid field MUST be identified by name without echoing its contents, and credentials embedded in a saved URL and terminal control characters MUST NEVER be rendered. Invalid saved data MUST be preserved until the operator saves a valid Remote STT profile or selects Local.
- **FR-004**: The menu MUST NOT ask for, read, display or log an API key value at any point.
- **FR-005**: The control MUST be terminal-only; it MUST NOT appear in phone menus, phone commands, or model-tool visibility.

**Choosing and editing**

- **FR-006**: The operator MUST be able to choose **Local** or **Remote STT**.
- **FR-007**: For Remote STT, the operator MUST be able to edit endpoint, model, key-variable name and optional remote language.
- **FR-008**: A blank remote language MUST clear the saved remote language; `auto` MUST select provider language detection.
- **FR-009**: Choosing **Local** MUST clear all remote STT settings (endpoint, model, key-variable name, remote language), equivalent to `configure_wa_stt({})`, and MUST NOT retain a dormant remote profile.
- **FR-010**: Choosing **Local** or editing Remote STT MUST NOT change the separate Local transcription language setting, and editing the remote language MUST NOT change it either.
- **FR-011**: The Remote STT form MUST require a complete valid profile (non-blank endpoint, model and key-variable name) before it can be saved; an incomplete or all-blank form MUST be rejected, never treated as a Local reset.

**Persistence and validation**

- **FR-012**: The feature MUST read and write the same persisted STT settings that `configure_wa_stt` uses, with no new setting fields.
- **FR-013**: For a complete Remote STT candidate, validation of endpoint, model, key-variable name and remote language MUST follow the same rules as `configure_wa_stt` (including transport-security rules, credential-in-URL prohibition and language syntax): a complete candidate accepted or rejected by one MUST be accepted or rejected by the other. This parity does not extend to tool-only semantics: `{}` or all-blank required fields as a Local reset, omitted-field preservation, and `null` language remain tool behavior.
- **FR-014**: Each valid change MUST be applied as exactly one save covering all affected fields; partial application of a multi-field change MUST NOT be observable on disk or in active configuration.
- **FR-015**: Cancelling, Back, invalid input and a failed write MUST leave both the saved and the active configuration unchanged, and a failed write MUST be reported to the operator.
- **FR-016**: Unrelated saved settings MUST be preserved by a backend change.
- **FR-017**: Confirming a staged edit MUST be rejected if the saved STT settings changed after the form (or Local confirmation) was opened, unless they already equal the candidate (then it is a no-op). This MUST cover a concurrent change made in the same Pi process, including by `configure_wa_stt`. A rejected stale edit MUST save nothing, MUST preserve the newer saved settings (not the snapshot from when the form opened), MUST NOT restore superseded values, and MUST ask the operator to reopen the entry. Detection of changes made by another process is not promised; no change to `configure_wa_stt` and no cross-process merging is introduced.
- **FR-018**: Saving a candidate identical to the current saved settings MUST be a no-op with no write and no "changed" confirmation. Selecting Local MUST be a no-op only when no remote field is saved; if any remote field is saved, including a valid language-only value or an invalid one, selecting Local MUST clear all of them in one save. Every change MUST require explicit operator confirmation.

**Authority and availability**

- **FR-019**: The control MUST work while WhatsApp is disconnected or explicitly Off and MUST NOT connect WhatsApp or change the Off state.
- **FR-020**: The control MUST NOT require a configured WhatsApp owner.
- **FR-021**: The control MUST preserve the terminal menu's existing request-authority and currentness checks; a request that has expired or lost authority MUST NOT save, MUST tell the operator, and MUST NOT be silently renewed by navigation.
- **FR-022**: `configure_wa_stt`, its schema, visibility and authorization MUST remain unchanged.

**Side-effect boundaries**

- **FR-023**: Saving MUST NOT itself read the API-key value, contact or probe the provider, upload audio, or start a managed STT server, including while WhatsApp is connected and a trusted managed STT server matching the saved profile is declared. Existing retirement of an already-running managed server and existing cancellation behavior MAY still occur as a consequence of a saved change.
- **FR-024**: Saving a Remote STT profile MUST succeed even if the provider is unreachable or the key variable is unset or empty; such problems surface only when a voice note is transcribed.

**Runtime effect**

- **FR-025**: After a successful save, the next eligible voice note MUST use the saved settings without a Pi restart or WhatsApp reconnect, subject to existing backend availability and failure rules.
- **FR-026**: A voice note already being transcribed MUST NOT switch backends mid-operation and MUST NOT be retried on another backend; existing cancellation and managed-server retirement behavior is unchanged.
- **FR-027**: When Remote STT is configured and fails, the failure MUST be reported under existing rules and the system MUST NOT silently fall back to Local; likewise Local MUST NOT silently fall back to Remote.

**Presentation**

- **FR-028**: All new labels, prompts, confirmations and errors MUST be available in every shipped locale and MUST follow the menu's existing localization conventions.
- **FR-029**: Confirmation and error messages MUST be bounded and metadata-only: they may name fields and the key-variable name but MUST NOT echo the key, provider response bodies or audio content.

### Key Entities

- **Transcription backend**: Which engine transcribes incoming voice notes. Displayed as **Local** (no remote profile), **Remote STT** (complete valid profile) or **Invalid Remote STT configuration** (partial/malformed saved data); derived from the saved settings.
- **Remote STT profile**: The saved endpoint, model, API-key environment-variable name and optional remote language. Holds the variable **name** only, never the key. Exists only while Remote STT is the chosen backend.
- **Local transcription language**: The existing, independent local-language preference; unaffected by this feature.
- **Menu request authority**: The existing captured identity/currentness of a terminal menu request that must still hold at commit time.
- **In-flight transcription**: A voice note already assigned to a backend; never switches or retries on another backend (existing cancellation/retirement still applies).
- **Staged edit baseline**: The saved STT settings as they were when the form was opened; used to detect a stale edit at confirmation.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An operator can switch from Local to Remote STT, or back, from the terminal menu with no external tool or model prompt, in 100% of acceptance runs with WhatsApp disconnected, Off, and with no owner configured.
- **SC-002**: In 100% of acceptance runs of cancel, invalid input, expired request and injected write failure, the saved and active configurations are identical before and after. In 100% of same-process stale-edit runs, the form is rejected and the saved and active configurations equal the newer settings written meanwhile, not the snapshot from when the form opened.
- **SC-003**: For a matrix of complete Remote STT candidates (valid and invalid endpoint/model/variable/language), the menu and `configure_wa_stt` agree on accept/reject in 100% of cases; incomplete or all-blank forms are rejected by the menu in 100% of cases.
- **SC-004**: Across all acceptance runs, 0 prompts, summaries or messages contain a key value, a URL-embedded credential or a terminal control character, and 0 key reads, provider contacts, audio uploads, WhatsApp connection attempts or managed-server starts are caused by a save, in both the Off and the connected-with-matching-managed-provider scenarios.
- **SC-005**: In 100% of runs, the first eligible voice note after a save uses the saved backend without restart or reconnect (subject to existing availability rules), and a note in flight at save time is never processed or retried on a different backend.
- **SC-006**: In 100% of Remote STT failure runs, no Local transcription is attempted for the same note.
- **SC-007**: Every new operator-visible string is present in all shipped locales, and no existing configure_wa_stt, TTS, phone-menu or model-tool behavior changes in the existing regression suites.

## Assumptions

- "Local" means the existing local transcription path (including its managed or CLI/native variants as already resolved); this feature selects only between Local and Remote STT, not among local variants.
- The backend is derived from the saved settings: a complete remote profile means Remote STT; none means Local. No new persisted "backend" field is introduced.
- Multi-field edits are staged in the menu and committed by one explicit confirmation, consistent with how other staged speech settings behave; Back or cancel before confirmation discards them.
- Today a save while connected can start a matching managed STT server (and read the key variable) as a side effect; this feature removes that side effect for saves from this menu. Starting such a server remains with existing mechanisms (for example explicit Connect/retry); how planning achieves this without changing `configure_wa_stt` is a design decision for `/speckit.plan`.
- The same persisted-setting boundaries as `configure_wa_stt` apply: endpoint, model and variable name only; credentials stay in the process environment, never in saved settings.
- Existing last-writer concurrency, atomic write and revision/currentness behavior of settings persistence are reused unchanged.
- Existing environment-only boundaries (command, model path, plain-HTTP authorization, managed-server descriptors) are unchanged and not editable from this menu.
- Phone menus, TTS settings and model-tool visibility are out of scope and unchanged; the existing owner/local-request authorization for `configure_wa_stt` remains the only path for model-initiated changes.
- Documentation and changelog updates are expected as part of delivery, but their content is decided during planning.
