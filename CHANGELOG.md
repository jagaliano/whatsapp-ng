# Changelog

## 1.1.16 — 2027-01-01

- Keep the nine WhatsApp model tools inactive by default until the first successful connection. Disconnects keep the active selection; explicit Off still hides only the send tools. Headless runs that need WhatsApp tools without connecting must name them with `--tools`. See [tool availability](docs/reference.md#tool-availability) and [spec 050](specs/050-connect-activated-tools/spec.md).

- Align the SDK/AI/TUI development cohort and lockfile with Pi 1.12.0, so the suite runs against the current host release. Runtime host peers stay wildcard and the `typebox` 1.3.27 alias is unchanged. See [Pi 1.12.0 alignment](DEPENDENCIES.md#pi-1120-alignment).

- Refresh the project’s Spec Kit Pi integration from 1.4.3 to 1.5.1 and its `git` extension from 1.0.0 to 1.0.11. The Bash scripts and prompts pick up the upstream fixes, new specs and plans get today’s date filled in, and the extension’s feature-branch scripts are renamed to `create-new-feature-branch.*` (the legacy `.devin` workflow follows). The extension update re-enabled all Git hooks; they were set back to disabled. `AGENTS.md` and the constitution are unchanged by this refresh.

- Refresh two transitive production dependencies in the maintainer lockfile: `ws` from `8.23.1` to `8.23.4` ([GHSA-rx28-c24h-x234](https://github.com/advisories/GHSA-rx28-c24h-x234), [GHSA-w7p6-25gg-jppr](https://github.com/advisories/GHSA-w7p6-25gg-jppr), [GHSA-8862-65x6-997w](https://github.com/advisories/GHSA-8862-65x6-997w), [GHSA-25qv-j4h4-x525](https://github.com/advisories/GHSA-25qv-j4h4-x525)) and `axios` from `1.20.0` to `1.23.0` ([GHSA-6746-99mh-37fc](https://github.com/advisories/GHSA-6746-99mh-37fc), [GHSA-26pv-57r2-4g6r](https://github.com/advisories/GHSA-26pv-57r2-4g6r)). Declared dependency ranges are unchanged. Existing consumer lockfiles need a separate refresh.

## 1.1.15 — 2026-12-05

- Recover from WhatsApp Web handshake `405` by checking the current web revision on existing transport retries. Bound the lookup to five seconds, preserve the bundled fallback, and do not treat `405` as revoked credentials. See [migration and recovery](docs/reference.md#migration-and-recovery).
- Refresh the maintainer lockfile's transitive `ws` from `8.22.0` to `8.23.1` to address [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr). Existing consumer lockfiles need a separate refresh.

## 1.1.14 — 2026-11-25

- Add a terminal-only **Voice → Advanced speech settings → Transcription backend** entry ([spec 049](specs/049-stt-backend-menu/spec.md)). It shows Local, Remote STT or Invalid Remote STT configuration; **Local** clears all four remote STT fields; **Remote STT** stages endpoint, model, key-variable name and optional remote language, validated verbatim with the same rules as `configure_wa_stt`. It works while WhatsApp is Off or disconnected and without an owner. Saving never asks for, reads or shows the key, contacts the provider, uploads audio or starts a managed server; it retires changed owned processes, and a matching managed server starts on the next existing sync. If the settings changed elsewhere since the screen opened, a differing save is rejected and a matching one is a no-op ([details](docs/reference.md#remote-speech-endpoints)). `configure_wa_stt`, `configure_wa_tts` and phone menus are unchanged.

- Refresh the project’s Spec Kit Pi integration from 1.4.0 to 1.4.3. The task and analysis prompts now cite and check canonical data-model field constraints, and the Bash template resolver supports bounded preset section replacement. Update the bundled `speckit` workflow to 1.0.2; it still prompts for review unless a verdict is supplied explicitly. Keep the custom plan template, hand-maintained `AGENTS.md`, disabled Git hooks, and Pi SDK unchanged.

## 1.1.13 — 2026-11-16

- Add terminal-only saved `localSttLanguage` and `locale` preferences for environments where services do not inherit terminal variables. Local language keeps nonblank `CRISPASR_LANGUAGE` → `WHISPER_LANGUAGE` → saved value → `auto`; locale keeps `WHATSAPP_NG_LOCALE` → `--whatsapp-ng-locale` → saved value → English, with existing invalid/blank override behavior. Voice and Advanced settings show effective values/sources and provide separate Set/Clear actions; locale changes require restarting Pi and do not localize static English flag descriptions. Local backends receive per-operation language/model snapshots and selection-time CLI/library environments without rereading environment variables during execution; Set/Clear retries cached unavailable local selection without disturbing working transcribers, native contexts or FFmpeg. Paths, managed-server commands and plain-HTTP authorization remain environment-only. Includes four-locale strings, persistence/precedence/snapshot/bootstrap regressions and isolated production-entry coverage; native-model and live WhatsApp qualification are not claimed. See [048](specs/048-persisted-local-preferences/tasks.md).

## 1.1.12 — 2026-11-14

- Add two independent, persisted per-file limits for non-audio media (inbound and outbound), each defaulting to 25 MiB and configurable from 1 to 512 MiB in terminal **Advanced → Media limits**, with confirmation for every inbound increase above 25 MiB. Inbound documents/images/videos now stream to a private partial file with declared/actual size checks, deadlines (10 minutes large/unknown, 60 seconds small), authority checks, one large transfer at a time and explicit oversize/busy/interrupted/cleanup-failure notices. Files above 25 MiB are stored without automatic PDF/OCR/vision processing. Explicit sends use the captured limit (files that are 25 MiB or smaller at the start of a send stay capped at 25 MiB through copying and conversion, with a separate message), a 5-minute snapshot-copy bound, a 10-minute caller wait above 25 MiB and one large transfer at a time, held until transport settlement. Audio (25 MiB), remote transcription (25 MiB), generated speech (8 MiB) and the automatic tool-image aggregate (4 images/25 MiB) are unchanged; tool images also respect the outbound per-file limit. Invalid saved limits refuse non-audio transfers. Approved small-file safety changes: files whose actual size differs from the declared size are refused as interrupted instead of saved, declared-small downloads get a new 60-second deadline, and Off/session/chat revocation cancels inbound downloads; small-file receipt text and processing eligibility are unchanged. Docs correct the received-document location. Source and synthetic evidence in [047](specs/047-media-size-limits/tasks.md). Source-checkout live document checks passed for a 404.89 MiB outbound file (recipient confirmed a complete download) and a 244.18 MiB inbound file (saved byte count and SHA-256 matched the original). Exact 512 MiB live delivery, installed-artifact acceptance and end-to-end network-buffer memory bounds remain unverified.

- Improve readability of wide Markdown tables by making labeled-fallback headers WhatsApp bold (`*Header*: value`). Labels already containing `*` remain plain; narrow boxes, captions, values and legacy fallback are unchanged. Source/synthetic checks and operator-confirmed iPhone/WhatsApp Web acceptance are recorded in [046 T045](specs/046-whatsapp-table-rendering/tasks.md#t045-operator-acceptance-2026-11-14); Android remains untested.

## 1.1.11 — 2026-11-13

- Render Markdown pipe tables in WhatsApp text messages without images or new dependencies: narrow supported tables become a 28-column monospace box with delimiter alignment, while wider, five-plus-column or emoji/CJK tables become labeled `Header: value · …` lines when that preserves data and stays stable. Malformed, unsafe or unstable candidates keep the previous projection; the unclosed-code and new 65,536-unit output guards return the original message. Media captions opt out of table extraction, and speech eligibility is unchanged. Unit, mocked-entry and isolated production-entry RPC tests in [046](specs/046-whatsapp-table-rendering/tasks.md). Each box block starts with a fixed `---` line, because iPhone and WhatsApp Web misaligned a box border that was the block's first line (cause unconfirmed, Android untested). Operator acceptance passed on iPhone and WhatsApp Web on 2026-11-13; alignment still depends on the client font.

## 1.1.10 — 2026-11-12

- Use the supplied square whatsapp-ng logo for the Pi package gallery, preserving its original SVG and bundling a 1024 × 1024 PNG. Keep the README banner unchanged and require both gallery assets in release packaging checks. Gallery indexing and cache refresh remain external.

- Add owner-only phone `/reload` in private chats: confirmation menu, idle/pending/connection refusals, Pi's standard reload, and a bounded one-use reload handoff that the new runtime revalidates before one same-account reconnect (cancelling pending saved auto-connect retries) and one acknowledgment. Explicit Off, changed authorization, expiry and ordinary terminal reload never reconnect or reply; no retries or resends. Localized in English, pt-BR, Spanish and French. Review fixes: a phone mutation started after confirmation blocks the reload, explicit Off then Connect voids the pending acknowledgment, and a different account is refused before any acknowledgment or reply. Only the exact socket that the reload itself started is retired, never an auto-connect or operator connection. Router, locale and production-entry RPC race tests in [045](specs/045-phone-reload/tasks.md); tests-first deviations are recorded in its plan. Operator live acceptance pending.

## 1.1.9 — 2026-11-11

- Replace the generic WhatsApp image with the supplied whatsapp-ng lockup in the README and Pi package-gallery metadata. Retain the original SVG and a 1960 × 600 PNG rendering, bundle both, and require those exact reviewed assets in release checks. Gallery indexing/refresh remains external and is not guaranteed by package publication.

- Add default-off terminal **Replies → Optional outputs → Background answers**: text-only final answers from custom-message or exactly proven extension-origin runs (including live-session cron delivery) to the verified owner or one allowed group after explicit group disclosure. Keep autonomous eligibility separate from control origin/owner authority and preserve WhatsApp routing and independent owner-only terminal forwarding. Recheck first-input consent, exact destination, owner/account/session and group eligibility; retain 64 KiB/four-job bounds, duplicate suppression and no replay/retry/fallback. Localize the panel in English, pt-BR, Spanish and French. Source/synthetic evidence and operator-confirmed private-owner live-session cron ON/Off checks are recorded in [044](specs/044-autonomous-answer-forwarding/tasks.md#validation-evidence); group delivery and broader live/platform acceptance remain unverified.

## 1.1.8 — 2026-11-09

- Scope the existing Node globals to fixture `.mjs` linting as well as TypeScript, retaining undefined-name checks and avoiding browser/global leakage. Update intake test mocks to the installed Vitest function-signature API. Intentional lazy-UI `Reflect.get` policy findings remain a separate review, not a runtime change.

- Add WhatsApp-only, always-on best-effort ⏳ reactions for admitted/queued requests, with per-message run-end/withdrawal cleanup, an independent 500-record bound and account/admission/Off fencing. Explicit and verified own-account reactions suppress future automatic work without waiting or retries; already-in-flight races, indistinguishable manual ⏳ and crash leftovers remain documented limits. Preserve routing, history reconciliation and reply delivery. Synthetic production-entry validation is separate from pending operator live confirmation.

- Reclaim a stale transport lock instead of refusing to start forever: when `.transport-lock` already exists, read its payload and, only if the recorded `pid` is provably gone and the file is unchanged, unlink it and retry the exclusive open (bounded to three attempts). Unknown, corrupt or self-owned payloads and live owners still raise `WHATSAPP_NG_PROFILE_IN_USE`, so a concurrent or unverifiable owner is never stolen; a crash now self-heals on the next start rather than requiring a manual lock deletion. Regression coverage uses synthetic profiles for dead, live and self-owned owners.

## 1.1.7 — 2026-11-08

- Polish WhatsApp phone presentation in English, pt-BR, Spanish and French: group `/help` commands with explanations, split `/status` into shared and this-chat settings, add friendly choices/current markers and clear numbered-reply, five-minute expiry, group-quoting and cancellation guidance. Keep the complete `/replies` disclosure and shared-session guidance in a bounded, unabridged text-menu body rather than truncated titles. Preserve commands, arguments, actions, authorization, consent meaning, confirmations, routing, delivery, optional polls and terminal menus. Synthetic four-locale unit/encrypted-poll/production-entry RPC coverage is separate from pending operator visual/live acceptance.

## 1.1.6 — 2026-11-08

- Polish terminal `/whatsapp` wording and translations (English, pt-BR, Spanish and French): distinguish sending-number edits from contact removal, name identifiers and saved-login deletion, use **Close settings** at the root and contextual **Back to …** exits, and explain Esc on menu/input/editor headings. Keep hierarchy, eligibility, actions, authority and save/close outcomes unchanged; retain consent/disclosure text and the privacy notice. Align only terminal-path citations in phone guidance and the pairing welcome with localized labels. Validated with source tests, lint/typecheck and synthetic four-locale production-entry RPC; visual/live acceptance remains separate.

- Make release preparation accurate after a version is published: prove version absence with an `E404`-only registry lookup, run the publish dry-run only while the version is absent, and record `dryRun: verified|skipped-existing-version` in the prepared receipt. Every other preparation gate, and publication's own absence proof, is unchanged; a CI push or release-tag run at an already-published version no longer fails on npm's immutability error.

- Fold the release-gate decision record into the release procedure: the conditional dry-run, its receipt field and the dated `v1.1.5` tag-immutability exception are recorded in `docs/releases.md`, with regression coverage in `tests/unit/release-script.test.ts`.

## 1.1.5 — 2026-11-07

- Add source-reviewed Mermaid maps of terminal and phone menus, including conditional actions, navigation returns and separate consent boundaries; leave README linking for later review.

- Upgrade the local Spec Kit record from 1.2.7 to 1.3.2 for install metadata, integration manifests and the bundled `speckit` workflow (1.0.0 to 1.0.1), and clear the reported managed-file drift. The customized plan template keeps this project's five-principle Constitution Check, so its manifest hash now records the reviewed file; shared scripts and templates stay at their installed (rendered) content, which differs from 1.3.2's raw copies only by command-name placeholders.

- Point the ignored local feature pointer at `specs/040-speech-and-settings` instead of the superseded 035 storage-path migration record, and repair five broken relative links inside historical specification records. No runtime behaviour changes.

- Align the SDK/AI/TUI development cohort and lockfile with Pi 1.5.0 while keeping wildcard runtime host peers and the `typebox` 1.3.27 alias; the manifest contract test now pins those aliases so cohort drift fails the suite. Development baseline statements in the README, `AGENTS.md`, `SECURITY.md` and `DEPENDENCIES.md` follow the new cohort. Validation on macOS/Node 26.13.0 passed 1633 tests/86 files with two workers and no skips, lint and typecheck, and `npm ci` reproduced the lock unchanged. Dated 1.4.0 evidence is retained as history rather than re-dated.

- Describe macOS validation without architecture qualifiers; Linux platform labels stay as recorded.

## 1.1.4 — 2026-11-02

- Scope specification records to features and behaviour changes, consolidate the 1.1.x speech/settings history without upgrading dated evidence, and refresh Spec Kit's Bash workflow. Disable automatic Git initialization, branch creation and commit hooks; Git and publication actions still require explicit authorization.

- Keep local release preparation compatible with npm 11 and npm 12 pack JSON while rejecting ambiguous or malformed package results; preserve artifact, authentication and one-shot publication checks.

- Make Voice chat-first, separate advanced provider controls, support explicit compatible server-default voices in the menu and explain shared enablement/retained overrides. Make settings Back/Cancel consistent and preserve the original request authority across nested dialogs; identify missing phone speech permissions without granting them or sending previews.

- Correct owner-authorization and pairing guidance to the grouped terminal **Chats / Owner → Owner** menu, including localized Owner/Recents paths. Preserve verified-owner checks and separate speech destination/group approval; no automatic owner assignment or saved-setting change.

## 1.1.3 — 2026-10-31

- Remove standalone Unicode horizontal divider lines from the spoken copy of replies, preserving paragraph breaks, original displayed text and code/link/table safeguards. Dates, names, approximation signs and meaningful dashes are unchanged; no provider or transcription-accuracy claim.

## 1.1.2 — 2026-10-31

- Raise the shared speech synthesis budget, including queue wait, from 60 to 180 seconds for slower providers. Preserve cancellation, the 2,000-character/8 MiB/queue limits, separate Edge connection/inactivity limits and STT budgets; this does not guarantee that every maximum-length reply completes.

- Protect eligible approved Voice/Both/audio-Mirror finals from accidental same-chat text-tool sends, including aliases and native quotes. Refuse before sending and direct the model to its normal final answer; retain explicit explanations once a legacy caption/tool-only attachment already covers the final. Preserve consent, manual sends, fallback and duplicate/unknown-delivery safety; clarify late-fence outcomes and whole-reply diagnostics.
- Refresh the maintainer lock from `follow-redirects` 1.16.1 to patched 1.16.2 within the existing Axios range, with no direct-dependency or unrelated resolution changes. Fresh source/consumer audits remain separate from existing consumer locks, host SDK/native-binary exposure and newly disclosed development-tool findings.

## 1.1.1 — 2026-10-30

- Add explicit `ttsUseServerVoice` for compatible OpenAI-style servers such as Chatterbox: omit the HTTP voice field to use the server's built-in voice without requiring a separate voice pack. Preserve strict named-voice defaults, Fish/Edge validation, atomic settings and separate speech consent; reselect the default after endpoint/provider/model changes.

- Add optional connection-time CrispASR server management through trusted shell-free JSON descriptors: independent STT/TTS startup, owned listener/model checks, request fencing, exclusive endpoint leases and parent-IPC watchdog cleanup. Preserve unmanaged providers, consent and request budgets. Correct `/stop`, terminal HUP, transient probes and teardown fencing after Opus review. Local macOS Whisper/Kokoro STT, TTS and combined pipelines produced expected results, with maintainer-accepted native auxiliary resources; Windows management and broader platform/WhatsApp qualification remain open.

- Clarify operator-owned speech setup, shorten current guides/plans and refresh dated SDK risk disclosures without changing dependencies or broadening platform/live-support claims.

## 1.1.0 — 2026-10-29

The maintainer approved promoting the prepared, unpublished RC2 source to stable `1.1.0` under `latest`. The release adds the outcomes below to published RC1; broader platform/live qualification and the documented inherited SDK findings are unchanged. `next` is not advanced by this promotion.

- Add a default-off **Connection → Auto-connect on startup** preference for TUI/RPC, persisted as a strict `autoConnect` boolean. Serialize config writes/cleanup and preserve newer cross-process selections; keep print/JSON opt-in and skip occupied-profile retry noise. Reuse saved credentials and the explicit online flag; changes are future-only, and Off survives reload/session replacement in its process. Back from this setting returns to Connection without changing the preference. No new tool, dependency or automatic pairing.

- Add case-insensitive fuzzy `/model` search across authenticated provider/model identifiers. Require explicit selection for search results, retain filters through pagination, and preserve exact selection, owner/group authorization, idle guards and private-identifier redaction. No dependency changes.

- Refresh maintainer guidance, startup/Back acceptance, version availability and package discovery explanations; preserve dated source/live/artifact limits and the inherited development-audit findings. Publication is deliberate; no publishing-automation activation.

### Earlier development notes shipped in RC1

The published RC1 artifact retained these notes under “Unreleased”. They are preserved as historical development context, not new 1.1.0 work or current publication/bootstrap status. See the release guide for current preparation and separate publishing gates.

- Prepare PR/main validation and default-off tag-triggered GitHub/npm OIDC publishing. Require exact version-tag/main ancestry, protected-environment approval and the same checksummed candidate; reject rerun publication and token fallback, retain attempt evidence, and verify registry integrity/tags. First publication still needs a separately approved manual bootstrap; no tokens, environment settings, tags or releases are created automatically.

- Add dependency-free local release commands for explicit version/lockfile updates, clean-commit validation and tarball preparation, plus separately confirmed publication of the checksummed artifact. Keep prereleases on `next`, reserve `latest` for explicit stable versions, and retain publication-attempt evidence instead of retrying uncertain outcomes. No automatic commits, tags, pushes or release promotion.

- Clean a separate spoken copy of automatic answers: remove ordinary emphasis/headings/bullets and quote escapes, allow short inline words/menu labels, preserve approximate values and bound heading parsing. Keep displayed text unchanged and command-like snippets/tables/overlong answers as complete text. Preserve link addresses through full-text fallback in Voice/Mirror; Voice + text speaks link labels only after its text send is accepted. No summarization or provider change.

- Restrict `configure_wa_stt` updates and resets to verified local requests or the configured WhatsApp owner. Recheck authority through atomic settings commit; denied, stale, cancelled and failed writes preserve disk and memory. This prevents other allowed chats from redirecting transcription uploads or selecting a different API-key environment variable through this tool.

- Permit loopback HTTP speech endpoints and explicitly opted-in non-loopback HTTP without relaxing URL/redirect guards or destination consent. Add CrispASR CLI/model/language aliases while retaining Whisper-first PATH discovery, plus optional remote-only STT language and a packaged [local speech guide](docs/crispasr.md). Preserve TTS wire bodies and existing backends; no binaries/models or new download machinery are bundled. Validate with **1194 tests/81 files**, no skips, lint/typecheck clean; clarify non-destructive HTTP opt-in recovery and isolate tests from the operator's exported opt-in.
- Retain full JID namespaces in model-facing sender/participant labels and require +E164 or a complete person JID for manual Owner entry, with localized validation. Preserve verified PN/LID voice preference matching and explicit-text duplicate suppression; do not guess aliases, migrate live settings or claim that a malformed Mirror key caused a voice failure.
- Group `/whatsapp` into Connection, Chats / Owner, Replies, Voice, Groups and Advanced. Share confirmed terminal/phone Off, make repeated Off inert, refresh connection options and close expired dialogs without applying stale choices. Cancel stale startup retries and restore only previously active outbound tools after reload/re-enable. Keep offline history, login and saved preferences.
- Replace body/error-payload diagnostics with private metadata-only runtime logs, best-effort 5 MiB rotation plus one backup and bounded records. Preserve historical logs; verbose no longer enables protocol traces. Keep ordinary error notices visible through the narrow startup/shutdown noise filter.
- Correct Sonnet-reviewed group/optional-output behavior: preserve questions on failed quoted-image downloads, retain final explanations after projected images in legacy mode, and avoid read receipts for ignored/paused input. Clarify image-tool consent, warn locally on oversized terminal answers and resolve source diagnostic warnings without changing live settings.
- Add default-off, individually approved tool-image projection for verified WhatsApp work and explicitly confirmed terminal/RPC final-text forwarding to the private owner/account only. Keep terminal screenshots local; reject paths/URLs, stale work, group/gateway retargeting and mid-task opt-in. Reuse bounded private snapshots, deferred settlement and uncertain-delivery suppression. Owner-confirmed private terminal forwarding/disable checks passed; automatic-image live checks remain open.
- Default allowed groups to verified mentions/replies, with terminal choices for mentions, replies or all messages. Add explicitly confirmed, bounded memory-only text context and retained same-group image references for text/audio requests. Preserve pauses, group-only binding and control authorization; stale queued admissions abort before usable inference. Owner-confirmed live group mention/reply testing passed; broader live paths remain unverified.
- Accept manual self-chat messages through authenticated own PN/LID identity, including text ending in `π`, without accepting registered outgoing echoes or turning ordinary own-direction messages to other chats into automatic work. Keep history/import/replay exclusions and make phone pause state explicit.
- Extend default-off final stats with independently selected successful write/edit file labels, completed interim assistant text and one throttled own-key edited activity message. Keep reporting bounded, input-time consented and withdrawable without suppressing final answers, exporting reasoning/tool bodies or reviving revoked work. Conservatively adapt assistant Markdown while preserving code and URL destinations; live rendering remains owner-controlled.
- Default native phone-control polls off behind explicit `--whatsapp-ng-native-polls`; numbered menus remain usable. Correct valid implicit self-chat references and raw LID/phone cryptographic author selection without relaxing owner checks. Exact Codex-high review: OK; 984 tests passed. The owner subsequently confirmed bounded self-chat navigation and a thinking acknowledgement; broader poll/client compatibility remains experimental.
- Add verified-owner phone controls for exact model/thinking, compact/new/stop, approved voice/reply preferences and confirmed Off/quit. Numbered menus work first; bounded native polls share the existing admitted intake. Handled controls never become model prompts.
- Preserve Off across session replacement/reload, withdraw outbound tools and retain terminal-only re-enable. Bound pending plus withdrawn follow-ups together without eviction/expiry reviving stopped work; redact explicit filesystem model identifiers from phone output.
- Refresh source validation to **1148 tests/79 files**, no skips, lint/typecheck clean. Correct the Opus-reviewed inline-code formatting defect, bound long-line parsing and preserve existing stats/phone controls when optional reporting settings are malformed. Correct the final-stats review's late opt-in timing defect with seven failing-before/passing-after regressions, including production-entry RPC/UI. Existing production-audit and live-speech evidence remain separately dated; C4 live-client, remaining C3 image, new Linux/Windows and clean-install qualification are not claimed.
- Make the completed **October 24, 2026 Tesseract 5.5.3/LiteParse 2.17.0 OCR checks** explicit: direct English raster recognition, scanned-PDF OCR, OCR-disabled behavior, corrupt-input fallback and worker cleanup passed. English/Spanish language data were present; a separate Spanish-accuracy benchmark is not claimed.
- Record the user-confirmed **Groq STT → Fish TTS** self-chat voice-note round trip; distinguish that playback evidence from the separate English/Spanish Edge synthesis checks. Use explicit Mexico City/UTC dates for the Edge result.
- Add persisted Voice/Owner settings, terminal-only destination consent, per-chat output/automatic-reply controls and a reviewed AI introduction. Existing chats remain text-only; group speech requires independent opt-in and paused work is not replayed.
- Add owner-authorized `configure_wa_tts` with atomic merge/removal, safe metadata and no immediate synthesis or consent grant. Verify native terminal/RPC provenance or the actual configured WhatsApp owner, never a rendered header or absent reply target; pairing no longer appoints the owner.
- Offer an explicitly confirmed, selected-allowed-chat fixed-phrase voice preview; preserve cancellation, no automatic unknown-delivery retry, and sender-owned snapshot settlement.
- Wire a final-output coordinator for text, voice, voice + text and metadata-driven mirror modes, selected from validated saved preferences and destination approval.
- Reserve finalization throughout synthesis, cancel stale/session-disconnected work, retain full-text fallbacks without another model call, and never resend uncertain voice uploads or duplicate the text in both mode. Keep generated snapshots until actual sender settlement, including archive-preflight/recording failures.
- Upgrade the exact Edge client pin to MIT `msedge-tts@2.1.1`, incorporating merged upstream PR #43 and its Bing/v2 signing fix. Align consent/result metadata with the new synthesis endpoint; old-endpoint approval is not reused. Real English/Spanish Andrew Multilingual checks produced complete Opus voice-note artifacts, closing the local Edge synthesis gate without changing Fish/WhatsApp settings. See [evidence and scope](DEPENDENCIES.md#edge-service-regression-october-23-2026).
- Add internal bounded speech backends: native-fetch Fish/OpenAI-compatible/OpenRouter and an explicitly approved MIT Edge client, with exact provider mapping, destination consent checks, owned worker cancellation, private intermediates and existing Ogg/Opus voice-note preparation. Speech stays off until explicitly enabled in the terminal Voice menu.
- Carry input kind and verified direct/group/self actor metadata through exact input consumption and frozen routing snapshots, with conservative mixed/unknown handling and runtime/account revalidation; keep metadata out of hashed prompt content.
- Deliver the final explanation after attachment sends by default; retain explicit-text duplicate suppression and a persisted terminal option for legacy caption/tool-only behavior.
- Track attachment, explicit text, progress and final delivery separately, claim each final response before transmission, and reject captured snapshots after session reset.
- Add policy-aware WhatsApp prompt guidance and fixed retry notices for mixed, verified conversation inputs without forwarding ambiguously owned model content.
- Clarify the Voice/Owner menu, backend-only `configure_wa_tts`, global versus chat-specific Mirror settings, and why LID digits must not be converted into a phone JID.

## 1.1.0-rc.1

Maintained continuation of the [upstream project](README.md#fork-and-legacy-names), preserving original history, attribution and MIT notices. The prerelease tag is `next`, not `latest`.

### Messaging foundation

- Process every eligible batch item; isolate failures and suppress bounded replay/owned-send echoes.
- Resolve PN/LID/device aliases without replacing transport identity; re-index late mappings and fence obsolete socket/account work.
- Preserve complete message keys, including group participants; support compound emoji and unambiguous reaction targets.
- Attribute shared-context replies through Pi input provenance and immutable routing snapshots. Ambiguous or terminal-only work fails closed rather than using a stale recipient.
- Distinguish pre-send failure, socket acceptance and delivery-unknown outcomes; do not automatically retry uncertain sends.

### Media and native replies

- Add explicit local document/image/audio/voice-note/video sending and native quoted replies in tools/UI.
- Validate file type, allowed roots, ancestry and descriptor stability; reject symlinks/FIFOs/secret paths and bound files to 25 MiB.
- Prepare codec conversions/thumbnails in owned processes with a shared 60-second budget; retain private snapshots until consumers settle.
- Keep raw retry content bounded and exclude view-once/disappearing payloads as applicable. Missing/expired/unsupported quote targets remain explicitly unavailable.
- Bound incoming image/video/document downloads to 25 MiB; avoid repeated buffer copies and save new files privately with collision-resistant, exclusive names.

### Conversation fidelity

- Add private, versioned, atomically replaced per-profile/account archives and offline scope selection/pagination.
- Preserve visible text/emoji, observed identities, safe quote/media metadata and lifecycle state without transport secrets or attachment bytes.
- Add explicit bounded history requests and local status tracking; imported history never triggers agent prompts or media processing.
- Reconcile receipts, edits, revocations and reactions, with bounded pending updates and deletion-protecting admission floors. Interrupted work is not automatically reissued.

### Authentication and namespace

- Add canonical-profile transport ownership, serialized lifecycle transitions, retired-auth I/O fences and pinned rc14 credential-shape validation.
- Gate explicit legacy-profile adoption by source/destination ownership; preserve originals, reject merging and retain private adoption/reset markers.
- Rename the entry, logger, flags, environment identifiers, scripts, service templates and session/shutdown state to the independent `whatsapp-ng` namespace.
- Add explicit-source, same-filesystem whole-state migration to `~/.pi/agent/extensions/whatsapp-ng`: preserve settings/auth/history/media/logs and relative archive/profile identities. Never merge an occupied destination, copy credentials or steal locks.
- Gate startup/storage/logging on migration completion, including shutdown; retain startup results across session replacement and extension recreation. Recover interrupted moves only by verified directory identity.
- Verify that moving the data directory preserves settings, saved authentication, media, conversation archives, profile metadata and private permissions.

### Dependencies and packaging

- Pin Baileys 7.0.0-rc14 and upgrade LiteParse from 2.15.1 to 2.17.0; retain lazy native PDF loading and bounded parsing/cleanup/fallback.
- Remove the FFmpeg npm binary/downloader dependency. Use user-installed FFmpeg through `FFMPEG_PATH` or `PATH`.
- Use wildcard host-provided Pi/TUI/TypeBox peers and align the SDK/AI/TUI development cohort and lockfile with Pi 1.4.0; retain the host's independent TypeBox 1.3.27 version and refresh test tooling.
- Include MIT terms, original/yearless upstream attribution, the owner's 2026 notice and private security reporting. No transport upgrade or protocol patch.

### Remote transcription

- Add provider-neutral `sttEndpoint`, `sttModel` and `sttEnv` settings for an OpenAI-compatible `/audio/transcriptions` endpoint. Persist the environment-variable name, never its key value.
- Keep local Whisper as the unconfigured default; configured remote mode skips local initialization/model downloads and never silently falls back after a configuration/provider error.
- Preserve omitted fields in STT configuration updates, reject invalid/incomplete combined settings before saving, and retain explicit empty-configuration clearing.
- Retain FFmpeg WAV conversion, add private collision-resistant audio scratch directories/cleanup, download/upload/response bounds, timeouts, redacted errors and account/session fencing with best-effort in-flight cancellation. No new dependency or live provider certification.

### Local transcription and documentation

- Use user-installed Whisper.cpp through `WHISPER_CLI_PATH` or `PATH`; remove repository build helpers and implicit vendor-directory lookup. Keep the independent Node binding fallback; npm still lists 0.2.12 as latest at the time of this update.
- Prefer an available CLI over the optional Node binding, so a working system install does not depend on the binding's Node ABI/build.
- Reuse an explicit `WHISPER_MODEL_PATH`, reject invalid/empty model overrides without a replacement download, support `WHISPER_LANGUAGE` (default `auto`), and use CPU mode.
- Bound CLI model preparation/transcription to ten minutes, abort on cancellation/session change, wait for child closure before cleanup, and publish downloaded models atomically from private temporary files.
- Replace the misleading Node-binding-only availability error with backend-neutral setup guidance; keep the obsolete local debug capture and generated Pi state out of version control.
- Refresh README/dependency guidance, index historical versus current specs and remove the redundant local strategy pointer. Historical decision/review records remain intact.

### Testing and known limits

- Recorded source validation passed 585 tests across 58 files with two workers and no skips, plus lint and typecheck on macOS with Pi 1.4.0. Direct Tesseract raster OCR and LiteParse 2.17.0 text/OCR/corrupt-file/worker-cleanup tests passed using system tools. Tests cover actual FFmpeg conversion, intercepted uploads, config persistence, credential handling, cleanup and session cancellation.
- Live direct-chat checks include media/native replies, saved-session reconnects, selected history/receipt behavior and a real WhatsApp voice note transcribed through Groq into Pi. These checks do not establish general recognition accuracy or compatibility with every provider.
- Earlier Linux package and storage-migration tests used Pi 1.3.0. The updated package needs fresh Linux testing; Windows, service installers and broader group/history/receipt behavior remain unverified. See [storage migration test results](specs/038-whatsapp-ng-namespace/validation.md) for the earlier evidence.
- Known Pi SDK/host Undici advisories remain outstanding. The latest recorded production-only npm audit reports zero findings but excludes host-supplied packages. See [dependency and security details](DEPENDENCIES.md#latest-audit-refresh).
- Published-package and host behavior remain subject to the limitations above; this prerelease is not a stable-support commitment.
