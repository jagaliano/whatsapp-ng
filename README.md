<p align="center">
  <img src="https://raw.githubusercontent.com/jagaliano/whatsapp-ng/main/assets/whatsapp-ng-lockup.png" alt="whatsapp-ng" width="600">
</p>

# whatsapp-ng

Use WhatsApp to talk to your [Pi](https://pi.dev) agent: send tasks, share files and voice notes, receive answers, and control the running session from your phone.

## Features

- **Manual WhatsApp connection:** pair by QR code, keep the saved login, and reconnect when needed or on startup.
- **Allowed contacts:** choose who can interact with Pi; add names and aliases, inspect ignored senders, and print contact identifiers from the menu.
- **Allowed groups:** allow specific group JIDs with aliases, then choose mention/reply triggers or all-message handling. Other groups do not trigger the agent.
- **Recents and history:** browse conversations offline, inspect message details and send native quoted replies.
- **Processing acknowledgement:** admitted WhatsApp requests get a best-effort ⏳ reaction, including while queued. Cleanup follows processing; explicit reactions suppress future automatic updates. See [limits and lifecycle](docs/reference.md#processing-acknowledgement).
- **Reliable messaging:** stable message IDs, bounded pre-transmission retries and explicit uncertain outcomes instead of blind resends.
- **Terminal menu:** manage connection, contacts, groups, history, reply delivery, voice settings and the authorized phone owner through `/whatsapp`.
- **Phone controls:** select models and thinking levels, stop work, compact context or start a new shared session from the owner's phone.
- **Group-only mode:** bind Pi to one WhatsApp group with `--whatsapp-group <jid>`.
- **Media support:**
  - **Images:** forward incoming WhatsApp images to Pi for analysis with a vision-capable model.
  - **Audio transcription:** local Whisper.cpp/CrispASR/native Whisper, or an OpenAI-compatible STT API such as OpenAI, Groq, Mistral or a self-hosted server. Configure the model, endpoint and credential-variable name independently of Pi's chat model; FFmpeg prepares the audio.
  - **Documents:** save documents for agent access, with bounded text previews for readable PDFs and optional local OCR for scans.
  - **Outgoing attachments:** explicitly send documents, images, audio, voice notes and video, with optional native quotes.
- **Spoken replies:** WhatsApp voice notes through Fish Audio, OpenAI-compatible speech APIs, local CrispASR or unofficial Microsoft Edge voices. Choose STT and TTS independently, with text/voice/both/Mirror modes, per-chat preferences and separate group consent.

Providers must implement the matching speech API. OpenRouter or another gateway's chat/audio-input support alone does not establish STT/TTS compatibility. See [transcription](#remote) and [speech configuration](#speech-replies-opt-in).

**All allowed chats share one Pi session and its context. Only allow people and groups you trust with that shared access.**

## Install and connect

With Pi already installed, install the stable channel:

```bash
pi install npm:whatsapp-ng@latest
```

Check the channel with `npm view whatsapp-ng@latest version`; `next` is independent. See [security and qualification limits](SECURITY.md).

Restart Pi, then:

1. Open `/whatsapp` → **Connection** → **Connect WhatsApp** and scan the QR code.
2. Add contacts under **Chats / Owner → Allowed contacts**, or groups under **Groups → Allowed groups**.
3. Send a message from an allowed chat. Pi answers in that conversation.

The login is saved. **Connection → Auto-connect on startup → Enabled** saves a default-off preference for TUI/RPC sessions using that profile, including reload/new sessions and extension-enabled subagents. It requires saved credentials and does not immediately connect/disconnect. Print/JSON runs require the explicit online flag.

Only one process may own a profile. Explicit **Off** overrides auto-connect across reload/session replacement in that process; a fresh process follows the saved preference. See the [startup contract](docs/reference.md#startup-connection-preference) for locking and concurrent writes.

The flag explicitly requests connection even when the saved preference is disabled:

```bash
pi --whatsapp-ng-online
```

<a id="auth-adoption-and-recovery"></a>

Use `--whatsapp-group <jid>` to bind the extension to one group. Stop any other instance using the same WhatsApp profile before connecting. For an existing installation with an older data directory, use the [migration guide](docs/reference.md#migration-and-recovery) rather than pairing again or deleting its data.

<a id="pdf-previews-and-ocr"></a>

## Optional system tools

Text chat needs no additional media tools. Install the tools below only for the features you use, following their instructions for **macOS, Linux or Windows**. System executables and model/language data are not bundled; availability depends on the tool's supported platforms.

| Tool | Needed for |
| --- | --- |
| [FFmpeg](https://ffmpeg.org/download.html) | Audio conversion, video processing and outgoing image/video preparation. Required for voice-note transcription and spoken replies, even with a remote speech API. |
| [Whisper.cpp](https://github.com/ggml-org/whisper.cpp) with a GGML model | Local transcription through `whisper-cli`. Not needed for remote transcription or when using a compatible native addon. |
| [CrispASR](docs/crispasr.md) with a compatible model | Optional beta/experimental local speech toolkit: a Whisper-compatible transcription CLI, or a separately managed STT/TTS server with broader model choices. |
| [Tesseract](https://tesseract-ocr.github.io/tessdoc/Installation.html) with language data | Local OCR of scanned PDFs. PDFs with readable text do not require OCR. |

For local CLI transcription, choose Whisper.cpp **or** CrispASR; you do not need both. The included `whisper-cpp-node` addon offers an alternative backend on compatible **macOS/Windows** builds, not Linux. It includes its own Whisper engine and still needs a model, but no separate CLI. Setting an explicit CLI path disables native-addon fallback.

Make executables available on `PATH` to the process running Pi, or set `FFMPEG_PATH`, `WHISPER_CLI_PATH` or `CRISPASR_CLI_PATH` for an executable elsewhere. Point `WHISPER_MODEL_PATH` or `CRISPASR_MODEL_PATH` to your existing model. Services may have a different environment from your terminal. See [PDF/OCR setup and manual checks](docs/reference.md#pdf-previews-and-ocr) for scanned documents.

## Audio transcription

Choose local transcription or a compatible remote API. FFmpeg is required for both.

### Local

Install `whisper-cli` and point `WHISPER_MODEL_PATH` to your existing GGML model. Choose the local recognition language in terminal **Voice → Advanced speech settings → Local transcription language**, or keep using `WHISPER_LANGUAGE`/`CRISPASR_LANGUAGE`. Nonblank `CRISPASR_LANGUAGE` wins over nonblank `WHISPER_LANGUAGE`, then the saved `localSttLanguage`, then `auto`. This local preference is separate from remote `sttLanguage`; environment values are not imported into config.

The terminal language editor shows the effective value and its source, with separate **Set** and **Clear** actions. Blank Set input is rejected. Saved values use the remote language-code syntax (including explicit `auto`), but this does not guarantee that every backend supports every accepted language.

Local transcription runs on CPU. Without a model override, the base model downloads on first use. When neither CLI is available and no explicit CLI path is set, compatible macOS/Windows builds can use the included native addon instead; Linux requires a CLI.

[CrispASR](docs/crispasr.md) is another supported local CLI/server option. See the [speech reference](docs/reference.md#speech-configuration) for discovery order and environment variables.

### Local CrispASR speech servers (beta)

CrispASR offers local STT/TTS model families, cache/download options and build-dependent CPU/CUDA/Metal/Vulkan support. Direct CLI integration remains CPU-only Whisper; other models use compatible HTTP endpoints. Loopback HTTP is allowed; non-loopback HTTP requires an explicit unencrypted-transport opt-in. See the [model choices and compatibility limits](docs/crispasr.md).

Optional managed startup uses trusted `CRISPASR_STT_CMD` / `CRISPASR_TTS_CMD` JSON descriptors. Matching servers start on WhatsApp connection; Off/disconnect/reload/session replacement retire only owned processes. Unset descriptors preserve manually operated servers. Management supports macOS/Linux, not Windows, and does not enable speech or grant consent. Follow the [complete Spanish Whisper Turbo + Chatterbox setup](docs/crispasr.md#complete-example-spanish-whisper-turbo-and-chatterbox) for model preparation, CMDs, client settings and credentials.

### Remote

Use any provider or self-hosted server implementing the OpenAI-compatible **`/audio/transcriptions`** API. This is not tied to Groq or to Pi's model provider; chat API compatibility alone does not guarantee transcription support.

After WhatsApp first connects, ask Pi to call `configure_wa_stt` from a verified local terminal/RPC request or the configured WhatsApp owner's chat. Other allowed contacts cannot change or clear these settings. To configure STT without connecting, use terminal `/whatsapp` → **Voice → Advanced speech settings → Transcription backend**. It works while WhatsApp is Off and never asks for the key value. For the tool call, replace these placeholders with your provider's base URL, transcription model and API-key environment-variable name:

```json
{
  "sttEndpoint": "https://speech.example.com/v1",
  "sttModel": "your-transcription-model",
  "sttEnv": "STT_API_KEY"
}
```

Set `STT_API_KEY` securely in the environment that launches Pi, then restart Pi. **Pass only the variable's name to the tool, never the key itself.** Optional `sttLanguage` selects a language; omit it or use `auto` for server detection.

Configuring remote transcription authorizes sending admitted voice-note audio to that endpoint. The provider's billing and retention policies apply. Failures are reported without silently switching providers or falling back to local transcription.

Updates preserve omitted settings. Call `configure_wa_stt({})` to return to local transcription. See [endpoint and request details](docs/reference.md#remote-speech-endpoints) for local servers and transport limits.

## Speech replies (opt-in)

Open `/whatsapp` → **Voice → Set up replies for a chat**, select a known chat and choose a reply mode. Review the required speech/group consent; the saved status shows whether automatic replies are paused. Backend, voice, speed, format, shared defaults and the independent local transcription language live under **Advanced speech settings**:

| Mode | Output |
| --- | --- |
| Text | Text only. |
| Voice | A voice note when the answer is suitable for speech. |
| Voice + text | Both formats. |
| Mirror | Voice for verified audio input; text otherwise. |

Provide normal replies without a send tool. While an approved spoken final remains eligible, `send_wa_message` refuses owning-chat text, including model-issued native quotes. An already-covering attachment in legacy caption/tool-only mode still permits explicit explanation. Other-chat sends and manual replies remain available; select Text mode for intentional model-issued same-chat text.

Backends include Fish, OpenAI-compatible speech APIs and the unofficial Microsoft Edge speech service. A compatible [CrispASR TTS server](docs/crispasr.md#tts-server), such as the Kokoro example, can provide local synthesis through the same endpoint client. Edge requires no configured API key but is an online service, not offline synthesis. The transcription and speech backends are independent. Compatible servers with a built-in voice, including Chatterbox, can explicitly use [`ttsUseServerVoice: true`](docs/crispasr.md#built-in-server-voice); this omits `voice`, not a substitute voice ID.

Chat setup enables shared speech only after the required terminal confirmation. That review explains retained defaults and other chat overrides that become eligible again; paused chats stay paused and groups need separate opt-in. Changing the endpoint requires new approval; backend configuration alone, including `configure_wa_tts`, does not enable speech or grant consent.

Voice settings include per-chat pause controls and a confirmed preview. Speech uses a cleaned plain-text copy without changing the displayed answer. Long/code-heavy replies, tables and links that would lose their address remain complete text. See the [speech reference](docs/reference.md#speech-replies) for formatting, fields and failure behavior.

<a id="settings-off-and-diagnostic-privacy"></a>

## Chats and replies

The `/whatsapp` menu groups settings into **Connection**, **Chats / Owner**, **Replies**, **Voice**, **Groups** and **Advanced**. Child **Back to …** options name their destination; the root has **Close settings**. **Esc closes settings** appears on selection/input/editor titles; cancelling a selection/input/editor closes the settings request without saving that action. Declining a confirmation changes nothing; message-detail overlays retain their own close gesture. See the [terminal and phone menu diagrams](docs/menu-diagrams.md), and [Off behavior and diagnostic privacy](docs/reference.md#off-and-diagnostics) for shutdown and log retention.

- **Contacts:** add phone numbers in `+E164` format; use aliases to identify them.
- **Groups:** add the group JID. By default, the agent responds to actual WhatsApp mentions of its account or replies to that account's messages. Change this under **Groups → Group replies**.
- **Recents:** browse conversations, inspect messages, reply manually or allow a new chat.
- **Replies:** choose whether attachments are followed by a final explanation. Optional elapsed/tool-count stats, file-path summaries, interim text and live activity are off by default.
- **Optional outputs:** separately approve individual tools’ inline images, forward future terminal answers to the private owner, or enable **Background answers** to the owner (default destination) or one allowed group after disclosure. All are off by default. Background forwarding is text-only, requires custom-message or exact host-reported extension-input provenance (including live-session cron), and never grants control authority; see [eligibility and limits](docs/reference.md#background-answers).
- **Owner:** explicitly choose the person authorized to use phone controls. An allowed contact or paired device is not automatically an owner.
- **Advanced → Extension language:** save `en`, `pt-BR`, `es` or `fr`, see the effective source, and restart Pi to apply it to existing translated tool/command/UI metadata. `WHATSAPP_NG_LOCALE` and `--whatsapp-ng-locale` retain priority; static English `registerFlag` descriptions are unchanged. Phone presentation uses the startup locale and cannot change these terminal-only preferences.

CLI/model paths, managed-server commands and plain-HTTP authorization remain environment-only: `FFMPEG_PATH`, `WHISPER_CLI_PATH`, `CRISPASR_CLI_PATH`, `WHISPER_MODEL_PATH`, `CRISPASR_MODEL_PATH`, `CRISPASR_STT_CMD`, `CRISPASR_TTS_CMD` and `WHATSAPP_NG_ALLOW_PLAIN_HTTP` have no persisted settings path. See [preference storage and the security boundary](docs/reference.md#preference-persistence-and-environment-only-boundary).

WhatsApp `@lid` identifiers are not phone numbers. Select known conversations in the menu rather than constructing a recipient from displayed digits. See the [WhatsApp ID guide](docs/whatsapp-ids.md) for person, LID, group and other JID types, how to find them and where to use them.

## Phone controls

Allowed people can use `/help` and `/status`. State-changing commands require the configured owner and affect the shared Pi session.

| Command | Action |
| --- | --- |
| `/model [provider/model or search]` | Select an exact authenticated model, or search providers/models and confirm a match. |
| `/think [level]` | Change thinking level. |
| `/stop`, `/abort` | Stop current work and withdraw queued WhatsApp input. |
| `/compact [focus]` | Compact session context. |
| `/new` | Confirm a new Pi session, keeping login, settings and history. |
| `/voice [text\|voice\|both\|mirror]` | Change this chat's mode within existing speech approvals. |
| `/replies` | Change reply delivery and optional reporting. |
| `/reload` | Owner, private chat only: confirm Pi's standard reload of extensions, skills and prompts while Pi is idle and WhatsApp is connected. WhatsApp reconnects the same account and acknowledges in that chat; the acknowledgment confirms WhatsApp recovery, not that every extension loaded. |
| `/off` | Confirm WhatsApp shutdown without logging out. Re-enable from the terminal Connection menu. |
| `/quit` | Confirm graceful Pi shutdown. |

`/model` browses authenticated models; `/model anthropic` or `/model anthropic/opus` searches case-insensitively with fuzzy matching. Search results require numbered confirmation, even for one match; exact `provider/model` selects directly. Pagination preserves the search, and no match leaves the current model unchanged. Private filesystem identifiers are available through browsing, not fuzzy search.

`/help` groups commands with short explanations; `/status` separates shared Pi/WhatsApp settings from this chat’s automatic replies and voice mode. Menus show friendly labels and the current choice; reporting toggles show their state. Reply with a number within five minutes, quoting the menu in groups. Ordinary text cancels the menu. The complete `/replies` reporting disclosure is in the numbered text menu, not the shortened poll title. Phone presentation uses the startup locale (English, pt-BR, Spanish or French), whether from an override or the saved terminal preference after restarting Pi; command arguments and model identifiers stay unchanged. See [phone menus](docs/reference.md#phone-menus). Native polls are experimental and require `--whatsapp-ng-native-polls`. Configuration changes require idle Pi; stop active work explicitly rather than interrupting it through a settings change.

## LLM-Callable Tools

In a new Pi session, these tools appear for the model on the first successful WhatsApp connection. Use `/whatsapp` → **Connection → Connect WhatsApp**, or let auto-connect run. A disconnect leaves the tools active, and reconnecting does not re-enable tools you turned off. Explicit **Off** hides only the three send tools; **Connect WhatsApp** restores the ones Off hid.

Before the first connection, the model cannot read local WhatsApp history or change speech settings by default. The terminal `/whatsapp` menu still offers Recents, pairing and **Voice** settings. To make specific tools available at startup, name them with `--tools`. See [tool availability](docs/reference.md#tool-availability) for selection and resumed sessions.

| Tool | Direction | Description |
| --- | --- | --- |
| `send_wa_message` | Outbound | Send text to a contact/group, optionally quoting a retained message. Omit `jid` only when the current turn has one owning conversation; idle manual calls retain the last-conversation/operator fallback. |
| `send_wa_media` | Outbound | Explicitly send a local document, image, audio file, voice note or video, with optional caption and native quote. Uses the same recipient-ownership rules as text. |
| `send_reaction` | Outbound | React to an unambiguous retained message. Optional `fromMe` and `participant` fields disambiguate its key; compound emoji are supported. |
| `list_wa_conversations` | Read-only | List local recent conversations. Supports `onlyIncoming`, `onlyAllowed`, `limit` and local `scope`; returns available scope IDs. |
| `get_wa_conversation_history` | Read-only | Read messages for `senderNumber` (`+E164`, raw phone digits or a JID). Supports `limit`, local `scope` and opaque `cursor` / `nextCursor` pagination. |
| `check_wa_new_messages` | Read-only | List conversations whose latest message is incoming. Supports `sinceTimestamp` (milliseconds since epoch) and local `scope`. |
| `request_wa_history` | Network request / local status | `{mode:"request",jid,count?}` explicitly requests up to 100 older messages for an allowed connected chat; `{mode:"status",requestId?}` reads retained request status locally. |
| `configure_wa_stt` | Guarded configuration | Owner/local-only: set or update `sttEndpoint`, `sttModel`, `sttEnv` and optional `sttLanguage`. Pass the key's environment-variable name, never its value; `{}` selects local transcription. |
| `configure_wa_tts` | Guarded configuration | Update speech backend settings for an authorized local/owner request. Does not grant consent, enable speech or synthesize immediately. |

File uploads must be explicit and under the current workspace or extension media directory. Documents, images and videos may be up to the configured outbound limit (default **25 MiB**, maximum **512 MiB**, terminal **Advanced → Media limits**); audio and voice notes stay at 25 MiB. See [media size limits](docs/reference.md#media-size-limits). Mentioning a file path does not upload it. Native quotes require a retained, unambiguous message in the same chat.

The three read-only inbox tools use the selected local archive under `~/.pi/agent/extensions/whatsapp-ng/archive/`. By default they become available after the first connection, then work offline. They never fetch network history or mark messages as read. The list/history tools default to, and cap at, 20 items; `check_wa_new_messages` returns all matching conversations. Only an explicit `request_wa_history` request fetches older messages; availability depends on WhatsApp and the linked devices.

## Data and privacy

Settings, login, history and received images/videos live under `~/.pi/agent/extensions/whatsapp-ng/`. Received documents are saved under the Pi process's working directory in `.pi-data/whatsapp/documents/`, where Git or indexers may see them. Received files have no automatic retention, so large inbound limits can fill the disk. Recents remain readable offline. Archive retention is bounded to 1,000 messages per conversation, 30 days and 100 MiB per account partition; it does not erase Pi transcripts, logs or downloaded media.

- Allowed chats share model context; routing is not privacy isolation.
- Images may reach Pi's vision model. Remote transcription and speech send content to the selected service.
- A successful send means API acceptance, not proof of delivery or reading. An unknown outcome may still arrive; do not automatically resend it.
- **Connection → Turn WhatsApp off** (or `/off`) keeps your login. **Advanced → Log out and delete saved login** resets the current authentication profile. Do not delete login or history to resolve a lock.
- This uses an unofficial WhatsApp transport. Protocol changes or account policies can disrupt it.

See the [operating reference](docs/reference.md) for migration, recovery, media formats, history and diagnostics. [Security reports](SECURITY.md) must not include credentials or private conversation dumps.

## Development

The development baseline is Node 26.x and Pi 1.12.0.

```bash
git clone https://github.com/jagaliano/whatsapp-ng.git
cd whatsapp-ng
npm ci --ignore-scripts --legacy-peer-deps --no-audit --no-fund
npm test -- --maxWorkers=2
npm run lint
npm run typecheck
pi --no-extensions -e ./whatsapp-ng.ts
```

Use the [release guide](docs/releases.md) for versioning, artifact checks and separately authorized publication. The checkout version is in `package.json`; registry tags must be queried explicitly. Preparation does not bump/publish a version or activate the default-off OIDC workflow.

Use a disposable HOME/Pi agent directory and credential-free environment for validation; the isolated setup in `scripts/release.mjs` is the reference. A deliberate source launch with your normal HOME shares saved settings/auth and may auto-connect. Do not run a second same-profile owner.

System tools must be installed separately. Add `--verbose` for extension diagnostics, not message bodies or protocol-key traces. See [dependencies and platform checks](DEPENDENCIES.md), the source-only [manual acceptance guide](https://github.com/jagaliano/whatsapp-ng/blob/main/tests/manual/prerelease-acceptance.md), and [design records](https://github.com/jagaliano/whatsapp-ng/tree/main/specs). Package search is not exact availability: see [discovery checks](docs/releases.md#package-discovery).

## Support and license

Report bugs through [GitHub issues](https://github.com/jagaliano/whatsapp-ng/issues). See the [changelog](CHANGELOG.md) and [MIT license](LICENSE).

<a id="fork-and-legacy-names"></a>

Based on [Rapha Castelloes' original project](https://github.com/RaphaCastelloes/whatsapp-pi), maintained by José Antonio Galiano Sandoval. Older names and paths are listed in the [migration reference](docs/reference.md#historical-identifiers).

<a id="upstream-license-evidence"></a>
Original license evidence refers to the [upstream npm package at 1.0.70](https://www.npmjs.com/package/whatsapp-pi/v/1.0.70) and the advisory [upstream notice inquiry](https://github.com/RaphaCastelloes/whatsapp-pi/issues/17); no new upstream response is claimed.

The local speech overview is adapted from [CrispStrobe/CrispASR](https://github.com/CrispStrobe/CrispASR) and its contributors' documentation; see the [guide's credits and upstream references](docs/crispasr.md#credits-and-upstream-references).
