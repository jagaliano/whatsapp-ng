# Operating reference

Practical details for [whatsapp-ng](../README.md): speech configuration, sending files, history, diagnostics and migration. For setup, start with the [README](../README.md#install-and-connect).

## Speech configuration

FFmpeg converts incoming audio to 16 kHz mono WAV before transcription. Remote STT takes precedence when configured; otherwise the extension uses local transcription.

### Local transcription

| Setting | Meaning |
| --- | --- |
| `WHISPER_CLI_PATH` | Explicit Whisper.cpp-compatible executable. Otherwise discovery searches `PATH`. |
| `WHISPER_MODEL_PATH` | Existing GGML model file. An invalid explicit path fails without downloading a substitute. |
| `WHISPER_LANGUAGE` | Nonblank local recognition-language override. |
| `localSttLanguage` | Optional terminal-saved local language in `config.json`; used after environment aliases and before `auto`. |
| `CRISPASR_CLI_PATH` | Takes precedence over `WHISPER_CLI_PATH` when nonempty. |
| `CRISPASR_MODEL_PATH`, `CRISPASR_LANGUAGE` | Take precedence over the corresponding `WHISPER_*` settings for local backends. |
| `FFMPEG_PATH` | Explicit FFmpeg executable; otherwise uses `PATH`. |

Without an explicit CLI path, discovery searches all `PATH` directories for `whisper-cli` before `crispasr`. An explicit path is authoritative even if invalid. Set variables in the environment that launches Pi and restart it; `/reload` cannot import changed shell exports.

Local language resolution is nonblank `CRISPASR_LANGUAGE` → nonblank `WHISPER_LANGUAGE` → valid saved `localSttLanguage` → `auto`. A winning environment value keeps its existing behavior, including when invalid; it is never replaced by the other alias or the saved preference. Terminal **Voice → Advanced speech settings → Local transcription language** shows the effective value/source and any overridden saved value. Set and Clear are separate actions; blank or option-like Set input is rejected. Saved values accept `auto` or the same syntax as remote `sttLanguage`, without asserting backend language support. This field is independent of remote `sttLanguage` and is not exposed through `configure_wa_stt`, model tools or phone commands. Environment values are never imported into config.

Each local transcription resolves one options snapshot: language/source and model path/winning override source. CLI selection and its child `LD_LIBRARY_PATH` are captured when the local backend is selected. Backends do not reread these environment values during execution, so mid-operation environment changes affect only later operations (or a later CLI re-selection). Set and Clear retry a cached unavailable local selection without replacing a working transcriber, freeing a native context during inference or re-probing FFmpeg. Remote STT still initializes no local backend or model.

Without a model override, missing `ggml-base.bin` downloads into `whisper/models/` under the extension data root. The **CLI path** uses private temporary files and atomic publication for downloads. Local CLI preparation and transcription share a 10-minute budget; cancellation/session changes abort preparation and terminate the child before scratch cleanup. Both local backends run CPU-only.

The included `whisper-cpp-node` addon supplies an alternative native backend on compatible **macOS/Windows** builds, not Linux, and still needs a model. It is used only when no CLI is available and neither explicit CLI path is set. Its model downloader writes directly to the final file and lacks the CLI's atomic-publication, cancellation and timeout guarantees; interruption can leave a partial model. Its in-process transcription also lacks the CLI child-termination guarantee. Supply an existing model to avoid this downloader.

See [CrispASR setup](crispasr.md) for CLI/server configuration, language behavior and its licensing requirements.

### Remote speech endpoints

`configure_wa_stt` requires a current verified local terminal/RPC request or the configured transport-verified owner, not merely an allowed chat. Set `sttEndpoint`, `sttModel` and credential-variable **name** `sttEnv`; omitted fields are preserved and authorized `{}` selects local transcription. Owner/account/session changes, allow-list revocation or cancellation invalidate pending commits; failed writes preserve active settings and the prior file. Vision/Pi credentials are never substituted. See [tool availability](#tool-availability) for when the model can call it.

Terminal `/whatsapp` → **Voice → Advanced speech settings → Transcription backend** edits the same four saved fields without a model or phone path. It works while WhatsApp is Off or disconnected and without a configured owner. The entry shows **Local**, **Remote STT** or **Invalid Remote STT configuration**; invalid saved fields are named without echoing their contents, and a model containing control characters is shown as hidden and never prefilled. The key value is never requested or shown.

- **Local** removes all four remote fields in one save, like authorized `configure_wa_stt({})`; the local transcription language is unchanged.
- **Remote STT** stages endpoint, model, key-variable name and optional remote language. Input is validated verbatim by the same rules as `configure_wa_stt` (no trimming); blank clears a field. Nothing is saved until **Save** is confirmed; Back, Esc, declined confirmations and invalid input save nothing.
- A menu save does not read the key, contact the provider, upload audio or start a managed server. It retires owned managed processes whose settings changed. A matching managed server starts on the next existing sync, for example the next voice note. A note already being transcribed is never moved to the newly saved backend, retried or sent to a fallback. If the save retires the managed server that note is using, the note is cancelled without a transcription.
- If the STT settings changed elsewhere in this Pi process after the screen opened (for example through `configure_wa_stt`), a save whose settings differ from the current ones is rejected, the newer settings are kept and the screen reopens with them; nothing is merged. If the save already matches the current settings, nothing is written and the menu reports that nothing changed. Separate Pi processes keep the existing [last-writer limitation](#preference-persistence-and-environment-only-boundary).

The client appends `/audio/transcriptions` to the base URL and posts multipart `file`, `model` and `response_format=json`, expecting a JSON `text` string. Optional `sttLanguage` sends a language code; unset/`auto` omits it for server detection. `null` or an empty string clears it without changing local language settings. Confirm that your chosen endpoint and model implement this API, not only OpenAI-compatible chat.

The remote STT client never initializes a local Whisper backend or downloads a model. An explicitly managed native server is a separate process and may automatically fetch auxiliary models/lexicons even with an existing primary-model path; see the [native download warning](crispasr.md#optional-managed-startup). Invalid configuration, missing credentials and provider errors fail without a backend fallback or automatic upload retry. Limits are 25 MiB input/upload, 1 MiB response, 60 seconds for conversion and 60 seconds for the remote request. Providers may impose stricter limits.

Both STT and TTS require HTTPS, except loopback HTTP (`127.0.0.0/8`, `[::1]`, `localhost`). Deliberately setting `WHATSAPP_NG_ALLOW_PLAIN_HTTP=1` in Pi's launch environment also permits non-loopback HTTP. **This sends audio/text and any Bearer key unencrypted and applies to both speech clients process-wide.** URL credentials, query strings, fragments and redirects remain forbidden.

Removing that opt-in makes saved LAN HTTP settings invalid without deleting them. Invalid saved TTS settings pause automatic replies, including text-only chats. Restore the intended environment and restart Pi to recover without erasing preferences. Voice Reset instead clears the backend, consent and chat overrides; it is not an endpoint-only repair.

Account/session changes prevent stale uploads before sending and best-effort abort in-flight requests. Already-uploaded content cannot be recalled. Private audio scratch files are cleaned on normal success/error, not abrupt process death; existing saved media is not deleted.

### Optional managed speech servers

`CRISPASR_STT_CMD` and `CRISPASR_TTS_CMD` optionally declare shell-free JSON launch descriptors in Pi's trusted process environment, not chat-editable settings. See the [descriptor format and examples](crispasr.md#optional-managed-startup). Unset/blank variables leave that service unmanaged.

- **Selection:** connected WhatsApp starts only the matching numeric-loopback endpoint/API model/protocol. Roles have separate ports/lifetimes; chat settings cannot retarget trusted commands. Startup defaults to 180 seconds, maximum 300; request budgets are unchanged. Preparing TTS while disabled grants no consent or inference request. Native warmup follows launch flags (`--no-warmup` in the guide).
- **Proof:** each role holds an exclusive lease under `managed-speech/`. Every admission requires a live owned child, OS listener-PID proof and matching health/backend/loaded-model metadata. Foreign listeners, unknown locks and mismatches fail closed without adoption, killing or provider fallback.
- **Failure:** transient startup probes wait within budget; transient request admission refuses only that request, without upload/retry/restart. Confirmed ownership/model/backend loss retires the role. Startup failures remain failed across messages/settings toggles; fix the cause, then Off/Connect or use a fresh runtime. Malformed descriptors refuse numeric-loopback selections for that role; see the guide's recovery rules. Environment changes require restarting Pi, not `/reload`.
- **Lifecycle:** Off, disconnect, committed session replacement, reload/shutdown and relevant backend changes retire owned processes and requests. `/stop` or a canceled switch retains the connected server. Replacement/shutdown fences new startup before draining. Parent IPC loss/SIGHUP triggers a watchdog: three seconds TERM, two KILL, owned non-daemonized process group only.
- **Platforms:** macOS uses `lsof`, Linux procfs; Windows management is refused without changing manually operated endpoints. Daemonizing wrappers, simultaneous watchdog/OS failure and damaged locks need operator inspection. This is cooperative ownership, not a hostile-same-user sandbox or all-platform/model qualification.

### Speech replies

Use terminal `/whatsapp` → **Voice → Set up replies for a chat**: select a known chat, choose Text/Voice/Voice + text/Mirror and review required consent. Mirror speaks for verified voice-note input and uses text otherwise; transcription setup remains separate. The saved status reports the effective mode and any existing pause; choosing a mode never silently resumes a paused chat.

Enabling shared speech requires destination-specific confirmation, including when an approved destination is still disabled. The review shows the shared default and retained spoken-override/group counts that become eligible again. Groups require their own opt-in. STT/backend configuration grants no TTS consent. Changing endpoint/protocol invalidates approval and keeps spoken modes text-only until approved through setup. **Turn speech off everywhere (revoke consent)** disables speech and revokes approval but retains per-chat overrides/group opt-ins; re-enabling can reactivate them, not the previous shared default.

**Advanced speech settings** contains the independent local transcription language, the [Transcription backend](#remote-speech-endpoints) entry, the TTS backend, the active provider's voice control, speed/format, shared default (chat overrides remain) and a separately confirmed fixed-phrase preview. Remote setup stages an explicit protocol, endpoint/model/key-variable name and a named voice/reference or compatible server-default choice before saving atomically. Cancelling discards that staged action. Saving a matching trusted managed-server configuration can still start its declared local process; it is not a synthesis/preview request.

Child **Back to …** options name the destination and return there with refreshed options and the original request authority; the root exit is **Close settings**. Selection/input/editor titles state **Esc closes settings**. Cancelling select/input/editor closes the settings request without a validation error/retry; confirmations cannot distinguish Esc from No and retain no-change behavior. Message-detail overlays retain their local close gesture. Connect/Off/logout end with their outcome rather than renewing expired menu authority.

Phone `/voice mirror` and other mode changes require the configured, verified owner, not merely an allowed contact. Choose or review that person in terminal `/whatsapp` → **Chats / Owner → Owner**, preferably by selecting the known chat. **Voice → Set up replies for a chat** is the separate speech setup route. An authorized phone `/voice` refusal lists missing shared enablement, destination approval and/or group opt-in without disclosing backend details; phone commands never grant those permissions. An owner denial can mean no owner is configured or the actor does not match through verified identity evidence; never reconstruct a phone number from LID digits or bypass approval to resolve it.

`configure_wa_tts` accepts verified local requests or the configured verified owner. It preserves omitted fields, clears `null`/blank fields, and `{}` selects Edge while preserving Edge preferences and reply modes. It never grants consent, enables speech or synthesizes immediately. See [tool availability](#tool-availability) for when the model can call it.

| Remote TTS field | Meaning |
| --- | --- |
| `ttsEndpoint` | Complete speech endpoint URL, subject to the transport policy above. |
| `ttsModel` | Exact provider model. |
| `ttsEnv` | API-key environment-variable name. |
| `ttsVoice` | Provider voice identifier/reference, required unless server-default voice is explicitly selected. |
| `ttsUseServerVoice` | `true` omits `voice` for a server supporting a built-in/default voice; requires explicit `openai-compatible` protocol and no named voice. |
| `ttsProtocol` | `fish` or `openai-compatible`. |
| `ttsFormat` | `mp3`, `wav` or `opus`. |
| `ttsSpeed` | Speaking speed from 0.5 to 2. |

Fish requires an existing voice reference and a supported model header; no paid default voice is assumed. OpenAI-compatible/OpenRouter endpoints must support the requested speech API/model. Edge uses separate `edgeVoice`, `edgeLocale` and `edgeSpeed` preferences; its default is `en-US-AndrewMultilingualNeural` / `en-US`. It is an unofficial online service with no availability guarantee; failures do not silently switch providers.

Server-default voice is an explicit configuration choice, not a fallback for an invalid/missing voice. Selecting it clears an inherited named voice; selecting a named voice clears the inherited default choice. Changing endpoint/effective provider or model requires selecting server default again. `{}` resets it with the other remote fields. The server chooses the actual voice and language; no cloning-consent field is added, and destination/group speech approval remains separate. See the [Chatterbox built-in voice example](crispasr.md#built-in-server-voice).

Preparation permits one active job, five pending, 2,000 spoken Unicode characters, 8 MiB audio and a 180-second synthesis budget including queue wait. This is an upper bound, not a guarantee that maximum-length replies complete. Edge retains separate 60-second connection/inactivity limits; output uses the separately bounded FFmpeg/Ogg-Opus voice-note path. STT deadlines are unchanged.

Speech uses a plain-text copy; displayed/saved answers stay unchanged:
- Remove balanced emphasis, headings, bullets, quote escapes and standalone horizontal divider lines (such as `────`), keeping paragraph breaks. Ordinary quotes, dates, approximation tildes and meaningful inline dashes remain; heading candidates above 1,024 characters stay literal.
- Voice/audio Mirror retains complete text if a Markdown link would lose its HTTP(S) destination. Voice + text may speak labels only after the full text is accepted; failed/unknown text is not retried or omitted. URL-shaped labels keep their addresses.
- Inline labels up to 80 characters (`config.json`, `/whatsapp`, `--verbose`, `Voice settings`) are eligible. Command-like multiword snippets, fences, tables, ambiguous/unclosed code and overlong answers retain complete text.
- Automatic finals must fit 4,000 raw UTF-16 code units before parsing; cleaned speech must fit 2,000 Unicode code points. Removing decorative rules may make an otherwise overlong raw answer fit the spoken limit. No summarization, truncation, fetching or extra model call.

A definite pre-transmission voice failure can fall back to the full text once. Voice + text does not resend its text. Unknown delivery never triggers another voice send or speculative text fallback. Already-issued uploads cannot be recalled; their snapshots remain owned until settlement.

The preview shows the recipient and fixed public phrase before confirmation. It sends one voice note, not a conversation excerpt, and does not enable ongoing speech. Pausing a chat invalidates queued automatic replies; re-enabling does not replay them. Malformed saved preferences require explicit repair rather than silent reset.

## Text display formatting

Text messages convert Markdown headings, bold, strike and restricted HTTP(S) links to WhatsApp formatting. Pipe tables are also converted. A valid 2–4 column table of supported Latin/Greek/Cyrillic characters that fits 28 columns becomes a monospace box. A table that is wider, has more columns or contains emoji/CJK becomes one `*Header*: value · *Header*: value` line per row, with headers in WhatsApp bold. Malformed, unsafe or unstable tables, code blocks, indented lines and media captions keep the previous formatting, and output above 65,536 UTF-16 units leaves the whole message unformatted. Each box starts with a fixed `---` line inside its monospace block. Without it, iPhone and WhatsApp Web rendered the box's top border misaligned when it was the block's first line (cause unconfirmed; Android untested). Box alignment still depends on the client font and is not guaranteed. Speech still uses the original answer, so tables stay text-only.

## Files and native replies

`send_wa_media` requires a local `path` and `type` (`document`, `image`, `audio` or `video`). Optional fields are `jid`, `caption`, `voiceNote` (audio only) and `quote`.

```json
{"path":"reports/example.pdf","type":"document","jid":"15550000001@s.whatsapp.net","caption":"Requested report"}
```

- Files must resolve under Pi's current workspace or the extension's `whatsapp-medias` directory. URLs/base64, symlink escapes, nonregular/empty files and credential-like paths are rejected. This upload policy is not an OS sandbox or a general secret scanner.
- Documents, images and videos: the source, private snapshot and converted output must each fit the configured outbound limit (default 25 MiB, maximum 512 MiB; see [media size limits](#media-size-limits)). A file that is 25 MiB or smaller when the send starts is prepared as a small transfer and stays capped at 25 MiB, even if the configured limit is higher. If it grows during copying, or conversion makes it larger than 25 MiB, it is refused with a separate message; raising the limit does not help. Send a converted video as a document, or retry once a growing file is complete. Audio and voice notes keep a 25 MiB limit. Only owned temporary snapshots are removed; user originals remain untouched.
- Documents preserve filename/MIME metadata, with `application/octet-stream` for unknown extensions. Images support JPEG and PNG signatures.
- Images/audio/video require system FFmpeg for preparation or inspection. Compatible MP3, AAC-in-MP4 and Ogg/Opus audio send directly; other supported audio converts to AAC/M4A. Voice notes use Ogg/Opus with the PTT flag. Audio captions are rejected.
- Compatible MP4/H.264/yuv420p with optional AAC audio sends directly. Other supported MP4/MOV, AVI and Matroska/WebM containers convert to MP4/H.264/AAC. Codec availability depends on your FFmpeg build. Text playlists and network inputs are rejected.
- Copying the private snapshot has its own 5-minute budget. Probe, conversion and thumbnails then share the existing 60-second budget, so large images/videos may be refused; send large files as documents. Cancellation terminates and awaits owned subprocesses before cleanup. Baileys receives a 60-second media-upload inactivity timeout (not a wall-clock deadline) but has no caller abort signal.
- The caller waits up to 60 seconds after transmission starts, or 10 minutes for documents/images/videos above 25 MiB. A caller timeout returns `delivery: "unknown"`; the upload may continue and the snapshot is kept until the transport settles. Baileys itself may retry the upload on another WhatsApp upload host; whatsapp-ng adds no resend or retry.

Before transmission, an abort prevents sending. After transmission starts, failure/abort can return `delivery: "unknown"`: it may still arrive, so do not automatically retry. Snapshots remain alive until the underlying consumer settles. Mentioning a path in an answer never uploads it.

### Media size limits

Terminal **Advanced → Media limits** sets two independent per-file limits for documents, images and videos: inbound and outbound. Each defaults to 25 MiB and accepts whole MiB from 1 to 512 (1 MiB = 1,048,576 bytes). Every inbound increase to a value above 25 MiB asks for confirmation, because every allowed contact and group can then send files that large. There are no per-chat limits and no phone command.

- **Audio is excluded.** Incoming and outgoing audio and voice notes stay at 25 MiB, remote transcription at 25 MiB and generated speech at 8 MiB. Media type follows the incoming message kind or the explicit outgoing `type`; an audio file sent as a document follows document rules and is not transcribed.
- **Inbound.** A declared size above the limit is refused before downloading. Actual bytes are counted during the download; more bytes than declared, or more than the limit, stop it. Files are written to a hidden partial name and renamed only when complete and still authorized. Truncated, cancelled, timed-out (10 minutes for files above 25 MiB or of unknown size, 60 seconds otherwise) or disk-failed downloads are reported as not received and their partial file is removed. If removal fails, the notice names the leftover file. The sender receives no automatic reply; refused files are not queued or fetched again.
- **Processing ceiling.** Files above a fixed 25 MiB are stored without PDF preview, OCR, image read-back or vision forwarding, and the assistant is told the location and actual size. Smaller files keep existing processing and receipt text. Automatic quoted-image analysis uses at most 25 MiB. This ceiling does not bound native decoder/OCR memory for smaller files.
- **Concurrency.** At most one inbound and one explicit outbound transfer above 25 MiB (or of unknown inbound size) run at a time; others are refused as busy. Outbound capacity is held until the transport settles, not until the caller times out. Messages in one incoming batch are processed in order, so a large download can delay later messages in that batch, including phone controls, up to its deadline.
- **Authority.** Off, session/account replacement and chat revocation stop inbound downloads. A file completed before authority ended but not yet handed to the assistant stays on disk, unreported. Lowering a limit affects new transfers only and deletes nothing.
- **Disk and memory.** An outbound file needs about two extra temporary copies (snapshot and Baileys' encrypted copy), more with conversion or concurrency. The OS temporary directory may be RAM-backed (for example tmpfs), so a 512 MiB send can use about 1 GiB of RAM there. The transfer path never holds a whole file in memory. Simulated-transport tests (real Baileys encryption/decryption, network mocked) measured well under 16 MiB of buffered transfer data per large transfer. JavaScript buffering inside the network libraries (the `fetch` response body and the upload socket) was not covered by those tests, so an end-to-end 16 MiB limit is not proven. Native processing, OS caches and temporary files are outside that measurement. Process exit can leave temporary files behind.
- **Configuration failures.** An invalid saved `mediaLimits` or unreadable configuration refuses non-audio transfers (including small explicit sends) until `mediaLimits` in `config.json` is repaired or removed; audio is unaffected. Limits are loaded per process: another process or an older version saving the configuration can overwrite or drop them.
- Application acceptance of a 512 MiB file is not WhatsApp acceptance, recipient delivery, codec support or proof that the network will finish in time.

Text and media support native quotes:

```json
{"message":"Reply to the selected message","jid":"15550000001@s.whatsapp.net","quote":{"messageId":"OBSERVED_MESSAGE_ID","conversationJid":"15550000001@s.whatsapp.net","fromMe":false}}
```

Targets must be retained, unambiguous messages from the same account/chat. Supply the observed group `participant` when needed. Missing, expired, deleted, unsupported or cross-chat targets fail rather than silently dropping the quote. Own-message group quotes with LID authors are unavailable with Baileys rc14; it would rewrite the author incorrectly.

Raw retry payloads remain memory-only for at most 500 messages/24 hours or earlier protocol expiry. Supported secret-free quote projections can survive restart. Legacy history and another account's records cannot manufacture quote payloads.

## Routing and optional output

All allowed chats share Pi's context. Replies use the uniquely owned consumed input, never merely the latest arriving chat. Ambiguous mixed-chat, unknown or transformed input fails closed; an explicit known recipient is required instead of guessing. Verified PN/LID aliases do not replace a reply's original transport address.

Automatic replies wait for tool results. Attachments do not suppress the final explanation by default; **Replies → Reply delivery** also offers legacy **Caption/tool only** behavior. An accepted, in-flight or uncertain explicit text send to the owning chat suppresses an automatic duplicate. Progress updates do not.

While the owning automatic final remains eligible, `send_wa_message` refuses owning-chat text (including explicit JIDs and native quotes) if the captured approved policy requests Voice, Voice + text or verified audio-Mirror. This early zero-attempt error directs the model to its normal final answer without synthesis, send coverage or outgoing history. An accepted, in-flight or uncertain attachment that already covers the final in legacy caption/tool-only mode still permits an explicit text explanation; otherwise that explanation would be lost.

Canonical aliases, gateway destinations and the actual transport recipient are rechecked. A late pre-transmission denial uses the sender's existing currentness error, may count a preflight attempt and may retain a failed archive intent; it is not the early zero-attempt guidance error. Other-chat sends remain available, but in protected frames also require the owning input's admission to stay current through preflight. Captured speech policy stays stable; consent/admission revocation still fences delivery. Terminal/idle/manual replies, text-only policies, non-audio Mirror and groups without speech opt-in remain available. Select Text mode for intentional model-issued same-chat quoted text. Normal speech-to-text fallback and unknown-delivery protections are unchanged.

Optional reporting is off by default:

- **Final stats:** elapsed time and observed tool success/failure counts, without arguments, results, reasoning or costs.
- **File paths:** up to 20 safe workspace-relative labels observed in successful `write`/`edit` calls. This is not a Git diff or complete change inventory.
- **Interim text:** completed tool-bearing assistant messages, at most four messages of 4 KiB each, not token deltas.
- **Live activity:** one coalesced tool-name/status message per owned input, without tool-result bodies.

Terminal **Replies → Optional outputs** separately enables approved tools' inline image results (up to four images/25 MiB aggregate per input) or future positively identified terminal/RPC final answers to the consented private owner. No arbitrary path discovery, screenshots or thinking streams are forwarded. Enabling midway never exports existing work or history.

### Background answers

In terminal **Replies → Optional outputs → Background answers**, choose **Owner’s private chat (default)**, **Allowed group…**, or **Off**. This is independent of owner-only terminal forwarding and image-tool approvals; no phone command or model tool enables it. Selecting a group lists allowed groups (only the bound group in group-only mode) and requires confirmation that all members can see potentially sensitive workspace/background results. Declining changes nothing. Configure a verified, allowed private owner and connect WhatsApp first; consent records that owner and account for either destination kind.

A run qualifies only when Pi reports a known custom/user start matching its first consumed input and every consumed input is either custom or an exactly proven extension-origin user message. For `sendUserMessage`, the consumed text/images must exactly match Pi's fresh, same-scope `input.source: 'extension'` observation; a missing, transformed, superseded, expired or reset proof fails closed. This one-use, latest-input proof is bounded to one record and five minutes, and is never issued to known pending or withdrawn WhatsApp inputs. This covers live-session cron bridge delivery and other extension-origin user messages, not cron identity inferred from prompt text. Cron headless user/project jobs and RPC-resume fallback are outside this extension-provenance path. Any terminal, WhatsApp, mixed-with-local/WhatsApp or unclassified consumed input excludes the whole run from **autonomous** forwarding. Existing WhatsApp-request routing and separately enabled terminal forwarding are unchanged. Autonomous eligibility is separate from router control origin: it grants no owner/configuration authority, and group membership grants none.

Only complete final text is projected, never thinking, tool activity, paths mentioned in text, intermediate tool-call messages or speech—even if that destination prefers Voice/Both/Mirror. Text above 64 KiB (UTF-8) stays entirely local with a notice; it is not truncated or split. Existing four-job capacity and duplicate/explicit-send suppression apply; excess jobs stay local, with no queue or retry.

Consent is captured at the run’s first consumed input and rechecked before egress together with connection/Off, account/session, owner/settings revisions, exact destination and group eligibility. Removed or paused groups, another bound group, and stale or malformed settings cannot authorize delivery. Changing destinations mid-run sends to neither old nor new destination; enabling, reconnecting or re-enabling does not replay earlier work. Failures or unknown delivery are not retried or redirected; acceptance is not proof of recipient delivery. Already-started transmission cannot be recalled. Sent text follows normal WhatsApp history retention; all allowed chats still share Pi’s context.

Allowed groups default to real WhatsApp mentions or replies to the authenticated account. Displayed `@number` text alone is not a mention. Other trigger modes and optional preceding text context are selected in terminal **Groups** settings. Context is off by default; when enabled it holds at most 20 live text messages per group, 2,000 characters each, for 30 minutes across at most 50 groups. Included text enters normal Pi context; it cannot grant owner authority.

### Processing acknowledgement

An admitted WhatsApp request gets a best-effort ⏳ reaction on its original message, including when queued while Pi is busy. Tool calls and intermediate assistant messages do not clear it. At run end (after final delivery has settled), failure or cancellation, the extension attempts to remove its ⏳. Combined/refused runs clear only the indicators for the inputs actually consumed; queued inputs remain independent. Withdrawn/expired inputs and session resets also release indicators.

This is WhatsApp-only, always on and process-local: no terminal indicator, success ✅ or setting. Phone-control commands, terminal work, ignored/disallowed traffic, imports, duplicates and registered outgoing echoes do not get an indicator. A recoverable-error retry does not add it again. Tracking is capped at 500 records (including unfinished reaction work); excess requests still reach Pi but have no indicator.

Explicit `send_reaction` calls—including removal—and observed, verified own-account reactions from another device supersede future automatic work on the same message. Neither the tool nor replies wait for indicator sends. WhatsApp has one reaction per account per message: a manual ⏳ is indistinguishable from the automatic echo and can still be cleared. An add or cleanup already in flight can arrive after an explicit/manual reaction and overwrite or erase it. Precedence is best-effort; there are no corrective retries.

Before egress the captured account/connection and admission must still be current. Off/logout/account changes discard or fence pending work rather than sending cleanup through a new connection. Reaction failures never change prompts or reply delivery and never cause fallback messages. A ⏳ can remain after a crash, disconnect, revoked admission or unknown reaction outcome; restart does not repair it. Reaction acceptance is not proof of recipient delivery. History reconciliation remains unchanged.

## History and storage

The data root is `~/.pi/agent/extensions/whatsapp-ng/`; archives are under `archive/`. Offline scope selection uses a stored profile/account marker. A different authenticated account selects a different partition. **Advanced → Local history scope** changes only the local view, not the live ingestion account.

Legacy recents import once into read-only `legacy-unassigned`, preserving an untouched `recents.json.pre-archive-backup`. Missing message keys/content remain unknown. Ignored live senders retain only up to 20 memory-only summaries for 24 hours, not durable quote/retry content.

Received images/videos are saved under `whatsapp-medias/` in the data root. Received documents are saved under the Pi process's working directory in `.pi-data/whatsapp/documents/` (which may differ from Pi's session directory and be visible to Git or indexers). Downloads have no automatic retention. Archive retention is 1,000 records per conversation, 30 days and 100 MiB per account partition including control metadata. Stored projections preserve visible text, observed identities, safe media metadata, quote links and lifecycle state, excluding media keys, download URLs, raw context, thumbnails, attachment bytes and auth material. View-once content is excluded; disappearing expiry takes precedence. These rules do not erase Pi transcripts, old logs or downloads.

Writes are serialized and atomically replaced with private files/directories. A writer lock rejects concurrent writers; archive stale-lock reclamation requires the recorded PID to be absent. Corrupt/future-version stores and filesystem failures degrade explicitly without resetting data. Preserve originals and investigate before recovery; never replace an archive while a writer is running.

Local inbox reads never access the socket and support known local `scope` IDs. `list_wa_conversations` and `get_wa_conversation_history` default to, and cap at, 20 entries; `check_wa_new_messages` returns all matching conversations. History pagination uses opaque `cursor` / `nextCursor` values. Explicit network backfill requires an allowed connected chat and a complete oldest-message anchor. Requests ask for 1–100 messages, one active request per chat. A request ID means pending work, not returned history.

Only an exactly correlated on-demand completion finishes a request. After 60 seconds without completion, status becomes unknown; disconnect/restart interrupts requests without resubmitting them. Status retention is 24 hours/100 requests. Authorized late chunks may import, but cannot bypass account, expiry or deletion protections. `--whatsapp-history-full` opts into broader initial sync; default sync remains limited. Imported messages never trigger Pi work or media processing.

Receipts, edits, revokes, removals and reactions update the same records. Acceptance is distinct from observed delivery/read/playback; missing receipts remain unknown and group receipts remain per participant. Before-base updates are bounded to 500 entries/24 hours, with incomplete knowledge reported after eviction.

Content-free deletion markers and persisted admission floors prevent covered deleted content from reappearing through delayed notifications/backfill. Pressure may reduce available history rather than silently remove that protection. Increasing retention never lowers a floor. No outbound edit/delete/admin tools are provided.

Replay protection is bounded to 5,000 entries/24 hours. Interrupted agent handoffs are not replayed on restart and can lose a request; retry manually with a fresh incoming message, not by resending uncertain outbound work. Raw-cache/archive limits are not durable job guarantees.

## PDF previews and OCR

PDF previews use LiteParse and its matching native package, loaded only when needed. Tesseract plus the required language data enables local OCR; PDFs with readable text do not need it. Parser failures retain the saved document and show a fallback notice. The 60-second deadline covers parsing, not native initialization.

Check languages with `tesseract --list-langs`. Use `eng`, `spa` or other installed language data as needed. Tesseract accepts images; LiteParse renders PDF pages before OCR. Neither path requires an OCR server.

To run the generated-image and scanned-PDF checks from a source checkout:

```bash
npm test -- tests/unit/tesseract.contract.test.ts tests/unit/incoming-pdf.contract.test.ts --maxWorkers=2
```

Tool-dependent tests can skip when binaries are absent; inspect the result rather than treating a skip as a successful OCR check.

## Startup connection preference

Terminal **Connection → Auto-connect on startup** persists a profile-wide `autoConnect` boolean in `~/.pi/agent/extensions/whatsapp-ng/config.json`, independently of connection status and Pi session entries. Missing, malformed or unreadable values do not enable automatic connection; only `true` does. Unrelated saves preserve malformed values until an explicit preference selection replaces them.

The preference applies to every **TUI/RPC session using that profile**, across workspaces, including reload and new sessions. Print/JSON sessions do not implicitly connect; an explicit `--whatsapp-ng-online` still requests connection in any mode, even with a saved `false`. Saved credentials are required. Without them, startup asks for manual Connect/QR pairing; it does not reset rejected credentials or start pairing. An occupied or unverified stale transport lock makes preference-based startup skip with one info notice and no retries. Explicit flag startup retains its existing retry policy.

Saving a preference does not immediately connect/disconnect or change an already-started connection attempt; disabling it is not Turn WhatsApp off. Explicit Off takes precedence through reload/session replacement in the **current process only**, not other Pi processes. A fresh TUI/RPC process follows the shared preference; disable it and omit the online flag to start disconnected. The setting is terminal/RPC-only and is not a new phone/model configuration tool. It does not enable speech, polls or unknown chats.

Cooperating writers and startup temp cleanup use private `config.json.lock`, waiting about two seconds before refusing an occupied lock:
- Refresh on-disk `autoConnect` during initialization and under the write lock. Unrelated/stale-instance saves preserve newer choices; stale explicit selections are rejected. Update memory only after atomic write success.
- This protects auto-connect, not every setting or noncooperating/manual writer. Never steal/delete a lock on timeout.
- Retained locks block writes/temp cleanup, not readable allow-list/owner/settings loading or auth metadata reconciliation; startup reports the lock distinctly.
- Failed preference re-reads disable auto-connect without dropping loaded reply settings or overwriting invalid data. A successful later read restores the preference. Release errors neither hide the original failure nor misreport a completed commit.
- After a crash, inspect ownership before explicit recovery; never remove another process's lock or active temp files.

## Extension locale

Terminal **Advanced → Extension language** saves `en`, `pt-BR`, `es` or `fr` as `locale` in `config.json`, with separate Set and Clear actions. It shows the effective value/source and any saved value overridden by an environment/flag source. **Restart Pi after Set or Clear.** This applies the saved locale to existing `t()`-built tool/command/UI metadata and terminal/phone presentation; static English `registerFlag` descriptions remain unchanged. Do not rely on phone `/reload` to apply it.

Resolution is nonblank `WHATSAPP_NG_LOCALE` → `--whatsapp-ng-locale` → valid saved `locale` → English. A present but blank flag keeps its existing English result without selecting the saved locale. An unsupported winning override also keeps English fallback rather than selecting the saved value. Initialization re-resolves on every extension-factory invocation, so removing an override cannot retain its stale value.

These preferences are terminal-only. Phone presentation uses the startup locale, has no locale/local-language controls and shows no restart notice. `configure_wa_stt`, `configure_wa_tts`, other model tools and phone commands expose neither field. UI shows only the effective language/locale and source names, not credentials, arbitrary environment contents or private model paths.

### Preference persistence and environment-only boundary

Only `localSttLanguage` and `locale` are added by this feature. Both persist through SessionManager's existing load, explicit serializer, revision checks, cooperative writer queue, atomic replacement and currentness callbacks. Input and loaded values are validated. Invalid saved JSON values are ignored for resolution but preserved semantically by unrelated saves, never automatically repaired; explicit Set replaces them and Clear removes them. Blank Set is not Clear. Failed commits and stale requests change neither memory nor disk.

Like other fields outside the specially refreshed auto-connect preference, these values inherit the existing multi-process **last-writer** limitation: the writer lock prevents torn writes but does not merge concurrent edits. Downgrading to an older version ignores the fields on load and drops them on that version's next config serialization. No migration, recovery or re-import is provided.

Program/command selection, model paths and transport-security authorization remain environment-only: `FFMPEG_PATH`, `WHISPER_CLI_PATH`, `CRISPASR_CLI_PATH`, `WHISPER_MODEL_PATH`, `CRISPASR_MODEL_PATH`, `CRISPASR_STT_CMD`, `CRISPASR_TTS_CMD` and `WHATSAPP_NG_ALLOW_PLAIN_HTTP` are never persisted by these settings and have no new settings path. `PATH`/`LD_LIBRARY_PATH` selection also remains environmental. This preserves ROADMAP R2's no-persisted-command-writer boundary; the feature does not install, download or launch any CLI, model or server.

## Phone menus

`/help` groups commands under **Information**, **Shared Pi session**, **This chat**, and **WhatsApp and process**, with an explanation and the existing argument form for each command. `/replies` is shared, whereas `/voice` changes only this chat’s mode within existing speech approvals. `/status` separates **Shared Pi and WhatsApp** (connection, busy/idle, model, thinking, context, reply delivery, final stats) from **This chat** (automatic replies, voice mode). These headings do not provide per-chat session isolation.

Numbered choices retain their original order and actions. A localized **(current)** suffix marks the current model on its page, thinking level, voice mode, attachment policy and final-stats state. Independent reporting toggles show their current state and the action they will take. Reply with the number within **five minutes**; in groups, quote the active menu. Ordinary text cancels it. There is no generic phone Back or new cancel command; `/new`, `/reload`, `/off` and `/quit` retain their **Cancel / Confirm** choices.

### Phone `/reload`

Owner-only and private-chat-only (every group, including the bound group in group-only mode, is refused). Confirmation is refused while Pi is busy or has pending input, or while WhatsApp is not fully connected on the same account; cancelled, expired (15 s after confirmation) or replayed requests do nothing. An accepted request runs Pi's standard reload, preserving the conversation, login and preferences. Only the shutdown of that exact reload hands over a one-use, process-local authorization (profile, account, Pi session, owner, chat; 30 s; at most 10). After WhatsApp initialization the new runtime consumes it, revalidates owner, allowed chat, profile and session, cancels pending saved auto-connect retries, and makes one reconnect that joins any already-started attempt, then acknowledges once. Explicit Off, changed authorization, expiry, process restart or an ordinary terminal reload never reconnect or reply. A failed reconnect is not retried; reconnect from the terminal. Reload failures keep Pi's terminal diagnostics; phone failure notices are best effort.

Short menu titles and optional poll names are limited to 120 characters. Explanatory/shared-session guidance and the complete `/replies` disclosure are in the same numbered text message’s body, not the truncated title. The body is limited to 1,000 characters and never silently shortened; shipped translations including the invalid-settings note fit this limit. Optional polls still mirror the numbered option labels and require `--whatsapp-ng-native-polls`.

The startup locale selects `en`, `pt-BR`, `es` or `fr` through the override/saved-value order in [Extension locale](#extension-locale); missing/unsupported values use English. Phone `/reload` is not a substitute for restarting Pi after a locale save. This is process-wide presentation, not automatic language detection or a per-chat setting. Command names, accepted argument tokens and model identifiers are unchanged; private model identifiers stay hidden and long model labels retain the existing display cap. Selection still uses the complete identifier.

## Off and diagnostics

**Connection → Turn WhatsApp off** and owner `/off` require confirmation. They stop shared Pi work, withdraw known queued WhatsApp input, cancel pending speech/reporting/forwarding and close transport without deleting login/history/preferences. Terminal access to recents, configuration and status remains available; network history requests are blocked. See [tool availability](#tool-availability) for what the model can access. Off survives session replacement/reload in that process. Terminal Connect restores previously active outbound tools without replaying old work; a fresh process follows its saved auto-connect preference and startup flags.

Already-issued effects cannot be recalled. Off does not purge unrelated Pi follow-ups or prior context. Numbered phone menus expire after five minutes, bind the verified owner/chat/session, and require quoted numeric replies in groups. Native polls require explicit experimental opt-in. Stop/abort does not constitute a durable queue purge.

Diagnostics rotate `whatsapp-ng.runtime.log` at 5 MiB with one `.1` backup. New files are private (`0600`); logs contain extension metadata, not message bodies, transcripts, media, raw errors or protocol-key traces. `--verbose` does not enable Baileys protocol logging. Historical `whatsapp-ng.log` is untouched and may contain older private content. **Advanced → Privacy and logs** explains the policy without reading logs.

### Tool availability

New Pi sessions start with all nine WhatsApp model tools inactive by default. The first successful connection activates them together without changing other tools. Saved credentials and connection attempts alone do not activate them. Until then, the model cannot read local history or change speech settings; pairing, connecting, viewing Recents and configuring speech through terminal `/whatsapp` still work.

Disconnects, including logout or rejected credentials after a connection, leave the active set alone; reconnecting in the same runtime does not undo an operator's tool changes. Explicit **Off** withdraws only active `send_wa_message`, `send_wa_media` and `send_reaction`, and a late connection cannot activate tools while Off. Off survives a new session in the same Pi process. Choosing **Connect WhatsApp** restores the send tools Off withdrew immediately, even if that connection fails. In a new session started while Off, the other six wait for a successful connection unless Pi selected or restored them separately.

- **Startup selection:** Tools named with `--tools` can be active from startup. A plain list such as `--tools read,send_wa_media` leaves omitted tools unavailable even after connecting. Use `--exclude-tools send_reaction` to keep a tool unavailable without replacing the default selection. A `-name` entry in `--tools` changes only the startup selection, so a connection can activate that tool.
- **Resume or reload:** Pi can restore previously active tools even before WhatsApp connects, including tools recorded before this feature. A reload or session replacement starts a new extension runtime: its first connection may re-enable tools you disabled in the old runtime.
- **`/tree`:** Returning to a point before activation restores that point's tool set. WhatsApp stays connected and automatic replies are unaffected, but a reconnect in the same runtime will not bring the tools back. Return to a later point where they were active, or reload and connect again.

## Migration and recovery

If the connection closes with `405` before login or before a QR code appears, WhatsApp may have rejected Baileys' bundled WhatsApp Web revision. On the existing reconnect schedule, subsequent attempts in the same extension runtime check the current revision from `https://web.whatsapp.com/sw.js` with a five-second timeout and no redirects. The lookup sends no account credentials or chat data. If it fails, the retry uses the bundled revision; `405` itself does not reset the saved login. If it persists, check reachability from Pi's network and inspect `whatsapp-ng.runtime.log` for the revision lookup outcome instead of deleting auth or history.

Stop **every owning Pi process and service**, not just the WhatsApp connection, before moving an older installation. Preserve its state. Do not run competing clients, copy credentials, or delete auth/history to switch packages.

Disable or remove the old extension/package before starting the new one; do not delete its data. For a Pi-managed installation, check `pi list` and disable the old resource through `pi config`, or remove its exact source with `pi remove <source>`. Check project-local installations too.

With the new package installed and enabled, supply the actual old root explicitly:

```bash
pi --whatsapp-ng-migrate-from "/absolute/path/to/old-data-root"
```

From a source checkout, use its entry instead:

```bash
pi --no-extensions -e ./whatsapp-ng.ts --whatsapp-ng-migrate-from "/absolute/path/to/old-data-root"
```

The new destination must not exist, even empty. Migration checks locks and directory identity, then atomically renames the entire root on the same filesystem. Settings, default/group auth, media, archive identities and relative profile bindings move together; credentials are not copied, merged or regenerated. There is no automatic old-root probing or cross-filesystem copy fallback.

Private migration requests/locks live beside the root. Interrupted moves resume only when directory identity proves the destination is the original source. Unknown metadata, symlinks, runtime locks and destination/log conflicts fail closed. Remove the migration flag after completion. Session replacement/reload does not replay migration; a failed attempt requires a fresh process and explicit recovery if a stale migration lock remains.

Each canonical auth directory has sibling `.transport-lock` and `.auth-profile.json` controls. The transport lease protects cooperating local clients before auth/socket work and through pending credential I/O. Old clients ignoring it, copied profiles and distributed filesystems are outside that protection.

Do not delete locks merely because a PID looks dead. Stop all owners and establish that none remains before explicitly removing a single stale transport lock. Interrupted/malformed profile metadata requires separate investigation of preserved originals, not a reset. Logout resets the current profile and prevents automatic resurrection from old originals; initialized profiles are never merged and group auth never borrows default credentials.

Storage/auth directories use `0700`; config, credentials, controls and new archives use `0600`. Additional Baileys key files can have umask-derived modes inside the private auth directory. Permissions are not encryption.

Switchback requires stopping this instance and restoring the previous package/source configuration deliberately. Preserve the new archive: old code and its old recents snapshot will omit post-migration messages. There is no lossless automatic downgrade/exporter.

### Historical identifiers

Legacy project identifier: `whatsapp-pi`. These names explain links in old design records; they are not installation targets.

| Historical label | Original name/path | Current counterpart |
| --- | --- | --- |
| `<legacy-entrypoint>` | `whatsapp-pi.ts` | `whatsapp-ng.ts` |
| Legacy online flag | `--whatsapp-pi-online` | `--whatsapp-ng-online` |
| `<legacy-current-data-root>` | `~/.pi/agent/extensions/whatsapp-pi` | `~/.pi/agent/extensions/whatsapp-ng` |
| `<legacy-previous-data-root>` | `~/.pi/agent/extension/whatsapp-pi` | Explicit migration source only |
| `<legacy-original-data-root>` | `~/.pi/whatsapp-pi` | Explicit migration source only |

The [licensing record](../LICENSING.md) retains attribution and the accepted license basis; [design records](../specs/README.md) retain dated decisions and validation. They are not additional setup steps.
