/**
 * Production-entry regression for the terminal Transcription backend menu (specs/049).
 * Real SessionManager, ManagedSpeechService, AudioService, MenuHandler and views; only boundaries are faked:
 * the managed-speech worker (fork), the WhatsApp transport, recents, media download, FFmpeg conversion and fetch.
 * FFmpeg is never required: AudioService.convertToWav is replaced with a synthetic WAV writer.
 */
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY_NAME = 'SYNTHETIC_STT_KEY';
const KEY_VALUE = 'synthetic-key-not-a-credential';
const ACTOR = '15550000001@s.whatsapp.net';

type Sent = { type: string; id?: number };
const h = vi.hoisted(() => ({
    workers: [] as Array<{ sent: Array<{ type: string; id?: number }> }>,
    whatsapp: { status: 'connected', callbacks: {} as Record<string, (...args: any[]) => any>, start: 0 },
    // Assigned at module scope once node:events is initialized.
    fork: undefined as undefined | ((...args: unknown[]) => unknown),
    /** Ordered boundary events: worker sends/replies and fetch uploads. */
    events: [] as string[],
    /** Calls into Local (whisper.cpp) transcriber selection; mocked to return null so nothing native loads. */
    localCreates: 0
}));

vi.mock('node:child_process', async importOriginal => ({ ...await importOriginal<typeof import('node:child_process')>(), fork: (...args: unknown[]) => h.fork!(...args) }));
vi.mock('baileys', async importOriginal => ({
    ...await importOriginal<typeof import('baileys')>(),
    downloadContentFromMessage: async () => (async function* () { yield Buffer.from('synthetic-ogg'); })()
}));
vi.mock('../../src/services/whisper-cpp-audio.transcriber.ts', async importOriginal => ({
    ...await importOriginal<typeof import('../../src/services/whisper-cpp-audio.transcriber.ts')>(),
    tryCreateWhisperCppAudioTranscriber: () => { h.localCreates++; return null; }
}));
vi.mock('../../src/services/whatsapp.service.ts', () => ({ WhatsAppService: vi.fn(function () {
    const capture = (name: string) => vi.fn((callback: (...args: any[]) => any) => { h.whatsapp.callbacks[name] = callback; });
    return {
        setVerboseMode: vi.fn(), setStatusCallback: capture('status'), setIncomingMessageRecorder: vi.fn(), setMessageCallback: capture('message'),
        setGroupBinding: vi.fn(), setRecentsService: vi.fn(), setFullHistorySync: vi.fn(), getBoundGroupJid: vi.fn(() => null),
        getEffectiveStatus: vi.fn(() => h.whatsapp.status), getStatus: vi.fn(() => h.whatsapp.status), isVerbose: vi.fn(() => false),
        start: vi.fn(async () => { h.whatsapp.start++; }), stop: vi.fn(async () => undefined),
        sendMessage: vi.fn(async () => ({ success: true, messageId: 'OUT', attempts: 1 })), sendContent: vi.fn(async () => ({ success: true, messageId: 'OUT', attempts: 1 })),
        resolveOutboundRecipientJid: vi.fn((jid: string) => jid), canonicalConversation: vi.fn((jid: string) => jid),
        resolveIncomingActor: vi.fn((key: { fromMe?: boolean; remoteJid?: string }) => key.fromMe === false ? key.remoteJid : undefined),
        getQuotedMessage: vi.fn(), getAccountScope: vi.fn(() => 'fixture-account'), getSessionContext: vi.fn(() => ({ accountScope: 'fixture-account', generation: 1 })),
        isSessionContextCurrent: vi.fn(() => true), markIncomingProcessing: vi.fn(), getLastRemoteJid: vi.fn(() => ACTOR), getOperatorJid: vi.fn(() => ''),
        markRead: vi.fn(), sendPresence: vi.fn(async () => undefined)
    };
}) }));
vi.mock('../../src/services/recents.service.ts', () => ({ RecentsService: vi.fn(function () {
    return { ensureInitialized: vi.fn(async () => undefined), recordMessage: vi.fn(async () => undefined), getArchiveState: vi.fn(() => ({ enabled: false })) };
}) }));

/** While true, `checked` replies are queued in `heldChecks` until a test releases them. */
let holdChecks = false; const heldChecks: Array<() => void> = [];
const reply = (worker: EventEmitter, message: { type: string; id?: number; ok?: boolean }) => { h.events.push(`reply:${message.type}`); worker.emit('message', message); };
/** Fake managed-speech worker: answers both protocol messages; without `checked`, gate() would wait for its probe timeout. */
class FakeWorker extends EventEmitter {
    connected = true; exitCode: number | null = null; signalCode: string | null = null; sent: Sent[] = [];
    send(message: Sent, callback?: (error: Error | null) => void) {
        this.sent.push(message); h.events.push(`send:${message.type}`); callback?.(null);
        if (message.type === 'start') setImmediate(() => reply(this, { type: 'ready' }));
        else if (message.type === 'check') {
            const answer = () => reply(this, { type: 'checked', id: message.id, ok: true });
            if (holdChecks) heldChecks.push(answer); else setImmediate(answer);
        }
        else if (message.type === 'stop') setImmediate(() => { this.connected = false; this.exitCode = 0; this.emit('close'); });
        return true;
    }
}
const workers = h.workers as FakeWorker[];
h.fork = () => { const worker = new FakeWorker(); workers.push(worker); return worker; };

type Env = Record<string, string | undefined>;
/** A menu step or confirmation may run an action (e.g. a concurrent tool save) before answering. */
type Step = string | (() => Promise<string>);
type Answer = boolean | (() => Promise<boolean>);
interface Harness {
    pi: { tools: Map<string, any>; commands: Map<string, any>; handlers: Map<string, (event: unknown, ctx: unknown) => Promise<void>>; sendUserMessage: ReturnType<typeof vi.fn> };
    ctx: any; root: string; reads: { key: number }; fetch: ReturnType<typeof vi.fn>;
    saved(): Promise<Record<string, unknown>>; menu(steps: Step[], confirms?: Answer[], inputs?: string[]): Promise<void>; tool(params: Record<string, unknown>): Promise<{ isError: boolean }>; note(id: string): Promise<void>;
}

let home: string; let realEnv: NodeJS.ProcessEnv; let savedEnv: Env;
const harnesses: Harness[] = [];

/** Loads the production entry with a fresh module graph rooted in a disposable HOME. */
async function load(options: { managed?: { endpoint: string; model: string }; config?: Record<string, unknown>; off?: boolean } = {}): Promise<Harness> {
    const root = join(home, '.pi', 'agent', 'extensions', 'whatsapp-ng');
    const fromTemp = relative(tmpdir(), root);
    if (!fromTemp || fromTemp === '..' || fromTemp.startsWith(`..${sep}`) || isAbsolute(fromTemp)) throw new Error('Isolation failure: fixture root is not temporary');
    // os.homedir() reads the real environment block, so HOME must be mutated on the real process.env;
    // replacing process.env with a copy leaves the storage root at the operator's real HOME.
    const settings: Env = { HOME: home, USERPROFILE: home, WHATSAPP_NG_LOCALE: 'en', WHATSAPP_NG_ALLOW_PLAIN_HTTP: undefined, [KEY_NAME]: KEY_VALUE, CRISPASR_STT_CMD: undefined, CRISPASR_TTS_CMD: undefined };
    if (options.managed) settings.CRISPASR_STT_CMD = JSON.stringify({ executable: process.execPath, args: ['--synthetic-never-run'], cwd: home,
        endpoint: options.managed.endpoint, backend: 'whisper', model: options.managed.model, loadedModel: 'synthetic-loaded-model', env: [], startupTimeoutMs: 5000 });
    for (const [name, value] of Object.entries(settings)) {
        if (!(name in savedEnv)) savedEnv[name] = realEnv[name];
        if (value === undefined) delete realEnv[name]; else realEnv[name] = value;
    }
    vi.resetModules();
    const { getDefaultStorageRoot } = await import('../../src/services/storage-path.ts');
    // Fail closed before any fixture write or entry import: the resolved root must be exactly the temporary fixture root.
    if (getDefaultStorageRoot() !== root) throw new Error('Isolation failure: resolved storage root is not the temporary fixture root');
    await mkdir(root, { recursive: true, mode: 0o700 });
    await writeFile(join(root, 'config.json'), JSON.stringify({ allowList: [{ number: '+15550000001', name: 'Fixture' }], status: 'disconnected', ...options.config }), { mode: 0o600 });
    // Counting proxy over the real env, installed before the entry loads: ManagedSpeechService captures process.env at construction.
    const reads = { key: 0 };
    process.env = new Proxy(realEnv, { get(target, property, receiver) { if (property === KEY_NAME) reads.key++; return Reflect.get(target, property, receiver); } }) as NodeJS.ProcessEnv;
    const fetch = vi.fn(async () => { h.events.push('fetch'); return Response.json({ text: 'synthetic transcription' }); }); vi.stubGlobal('fetch', fetch);
    const { AudioService } = await import('../../src/services/audio.service.ts');
    vi.spyOn(AudioService.prototype as any, 'convertToWav').mockImplementation(async (_input: unknown, output: unknown) => { await writeFile(output as string, Buffer.from('RIFF-synthetic-WAVE'), { mode: 0o600 }); });
    const { resetI18n } = await import('../../src/i18n.ts'); resetI18n();
    const register = (await import('../../whatsapp-ng.ts')).default;
    const pi = { flags: new Map(), handlers: new Map(), commands: new Map(), tools: new Map(), sendUserMessage: vi.fn(),
        registerFlag: vi.fn(), on: vi.fn((name: string, handler: any) => pi.handlers.set(name, handler)), registerCommand: vi.fn((name: string, command: any) => pi.commands.set(name, command)),
        registerTool: vi.fn((tool: any) => pi.tools.set(tool.name, tool)), getFlag: vi.fn(() => false), appendEntry: vi.fn(), exec: vi.fn(async () => ({ code: 0 })),
        getActiveTools: vi.fn(() => []), setActiveTools: vi.fn(), getAllTools: vi.fn(() => []) };
    await register(pi as never);
    let selects: Step[] = []; let confirms: Answer[] = []; let inputs: string[] = [];
    const ctx = { mode: 'tui', cwd: home, hasUI: true, isIdle: vi.fn(() => true), hasPendingMessages: vi.fn(() => false), compact: vi.fn(), abort: vi.fn(),
        sessionManager: { getEntries: vi.fn(() => []) },
        ui: { setStatus: vi.fn(), notify: vi.fn(), editor: vi.fn(async () => undefined), custom: vi.fn(async () => undefined),
            select: vi.fn(async (_title: string, choices: string[]) => {
                const step = selects.shift(); const wanted = typeof step === 'function' ? await step() : step;
                if (wanted !== undefined) { expect(choices, `menu step ${wanted}`).toContain(wanted); return wanted; }
                return choices.includes('Close') ? 'Close' : choices.at(-1);
            }),
            confirm: vi.fn(async () => { const answer = confirms.shift(); return typeof answer === 'function' ? answer() : answer ?? false; }), input: vi.fn(async () => inputs.shift()) } };
    await pi.handlers.get('session_start')!({ reason: 'startup' }, ctx);
    if (options.off) {
        selects = ['Connection', 'Turn WhatsApp off']; confirms = [true];
        await pi.commands.get('whatsapp').handler('', ctx);
        h.whatsapp.status = 'disconnected';
    }
    const harness: Harness = { pi: pi as never, ctx, root, reads, fetch,
        saved: async () => JSON.parse(await readFile(join(root, 'config.json'), 'utf8')),
        tool: async params => {
            // Verified local provenance, as in the existing extension fixture; idle tool calls are refused.
            await pi.handlers.get('agent_start')!({}, ctx);
            await pi.handlers.get('input')!({ source: 'interactive', text: 'Configure STT' }, ctx);
            await pi.handlers.get('message_start')!({ message: { role: 'user', content: 'Configure STT' } }, ctx);
            await pi.handlers.get('message_start')!({ message: { role: 'assistant', content: [] } }, ctx);
            return pi.tools.get('configure_wa_stt').execute(`tool-${Date.now()}`, params, new AbortController().signal);
        },
        menu: async (steps, nextConfirms = [], nextInputs = []) => {
            selects = [...steps]; confirms = [...nextConfirms]; inputs = [...nextInputs];
            await pi.commands.get('whatsapp').handler('', ctx);
            expect(selects, 'unused menu steps').toEqual([]);
        },
        note: async id => {
            await h.whatsapp.callbacks.message({ key: { id, remoteJid: ACTOR, fromMe: false }, pushName: 'Fixture', messageTimestamp: 1_700_000_000,
                message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', seconds: 1, ptt: true, fileLength: 13 } }, sessionContext: { accountScope: 'fixture-account', generation: 1 } });
        } };
    harnesses.push(harness);
    return harness;
}

/** Menu path and inputs that save a complete Remote STT profile from a Local screen. */
const remoteProfile = (endpoint: string, model = 'synthetic-api-model') => ({
    steps: ['Voice', 'Advanced speech settings', 'Transcription backend: Local', 'Remote STT', 'Edit endpoint', 'Edit model', 'Edit key variable name', 'Save'],
    inputs: [endpoint, model, KEY_NAME]
});
const MANAGED = { endpoint: 'http://127.0.0.1:18096/v1', model: 'synthetic-api-model' };

beforeEach(async () => {
    realEnv = process.env; savedEnv = {}; home = await mkdtemp(join(tmpdir(), 'wa-stt-backend-entry-'));
    workers.length = 0; h.events.length = 0; h.localCreates = 0; holdChecks = false; heldChecks.length = 0; h.whatsapp.status = 'connected'; h.whatsapp.callbacks = {}; h.whatsapp.start = 0;
    delete (globalThis as any).__whatsappNgRetiredInputs; delete (globalThis as any).__whatsappNgPhoneOffProfiles; delete (globalThis as any).__whatsappNgShutdown;
    vi.stubGlobal('__whatsappNgMigrationStarts', new Map());
    vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
    if (harnesses.splice(0).length) await Promise.resolve((globalThis as any).__whatsappNgShutdown?.stop?.()).catch(() => {});
    process.env = realEnv;
    for (const [name, value] of Object.entries(savedEnv)) { if (value === undefined) delete realEnv[name]; else realEnv[name] = value; }
    vi.unstubAllGlobals(); vi.restoreAllMocks();
    await rm(home, { recursive: true, force: true });
});

describe('Transcription backend menu through the production entry (FFmpeg-independent)', () => {
    it('harness: answers start and check, and loads with Local transcription and no worker', async () => {
        const harness = await load({ managed: MANAGED });
        expect(workers).toHaveLength(0); expect(harness.reads.key).toBe(0); expect(harness.fetch).not.toHaveBeenCalled();
        const worker = new FakeWorker(); const messages: unknown[] = []; worker.on('message', message => messages.push(message));
        worker.send({ type: 'start' }); worker.send({ type: 'check', id: 7 });
        await new Promise(resolve => setImmediate(resolve));
        expect(messages).toEqual([{ type: 'ready' }, { type: 'checked', id: 7, ok: true }]);
        // Positive control for the Local spy: a Local-config note selects Local (mocked unavailable; nothing native loads).
        h.events.length = 0; await harness.note('LOCAL-CONTROL');
        expect(h.localCreates).toBe(1); expect(harness.fetch).not.toHaveBeenCalled();
    });

    it('connected save with a matching managed provider starts nothing; the next note starts the worker via the existing gate', async () => {
        const harness = await load({ managed: MANAGED });
        const { steps, inputs } = remoteProfile(MANAGED.endpoint);
        await harness.menu(steps, [true], inputs);
        expect(await harness.saved()).toMatchObject({ sttEndpoint: MANAGED.endpoint, sttModel: MANAGED.model, sttEnv: KEY_NAME });
        // Save boundary: no fork, no worker message, zero key reads, no fetch, no failure notice, still connected.
        expect(workers).toHaveLength(0); expect(harness.reads.key).toBe(0); expect(harness.fetch).not.toHaveBeenCalled();
        expect(harness.ctx.ui.notify).toHaveBeenCalledWith('Transcription backend saved: Remote STT.', 'info');
        expect(harness.ctx.ui.notify.mock.calls.filter(([, level]) => level === 'warning' || level === 'error')).toEqual([]);
        expect(h.whatsapp.status).toBe('connected'); expect(h.whatsapp.start).toBe(0);
        harness.reads.key = 0;
        // Next note: the existing AudioService remote gate syncs managed speech, which starts the worker.
        // Hold the `checked` reply so the upload is observably blocked on the probe, not merely ordered after it.
        holdChecks = true;
        const pending = harness.note('NOTE-1');
        await vi.waitFor(() => expect(h.events).toContain('send:check'));
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(h.events).toEqual(['send:start', 'reply:ready', 'send:check']);
        expect(harness.fetch).not.toHaveBeenCalled();
        holdChecks = false; for (const release of heldChecks.splice(0)) release();
        await pending;
        expect(workers).toHaveLength(1);
        expect(workers[0].sent.map(message => message.type).slice(0, 2)).toEqual(['start', 'check']);
        expect(h.events).toEqual(['send:start', 'reply:ready', 'send:check', 'reply:checked', 'fetch']);
        expect(harness.reads.key).toBeGreaterThan(0);
        expect(harness.fetch).toHaveBeenCalledOnce();
        expect(String(harness.fetch.mock.calls[0][0])).toBe(`${MANAGED.endpoint}/audio/transcriptions`);
        expect(harness.pi.sendUserMessage).toHaveBeenCalledOnce();
        expect(JSON.stringify(harness.pi.sendUserMessage.mock.calls[0])).toContain('synthetic transcription');
    });

    it('saves while Off and while disconnected without an owner, connection attempt, fork, key read or fetch', async () => {
        for (const off of [true, false]) {
            const harness = await load({ managed: MANAGED, off });
            if (!off) h.whatsapp.status = 'disconnected';
            const startsBefore = h.whatsapp.start;
            const { steps, inputs } = remoteProfile(MANAGED.endpoint);
            await harness.menu(steps, [true], inputs);
            expect(await harness.saved()).toMatchObject({ sttEndpoint: MANAGED.endpoint, sttEnv: KEY_NAME });
            expect((await harness.saved()).operatorJid ?? '').toBe('');
            expect(h.whatsapp.start).toBe(startsBefore); expect(h.whatsapp.status).toBe('disconnected');
            expect(workers).toHaveLength(0); expect(harness.reads.key).toBe(0); expect(harness.fetch).not.toHaveBeenCalled();
            await (globalThis as any).__whatsappNgShutdown?.stop?.(); harnesses.length = 0;
            await rm(join(home, '.pi'), { recursive: true, force: true });
        }
    });

    it.each([
        ['Local', ['Voice', 'Advanced speech settings', 'Transcription backend: Remote STT', 'Local'], [] as string[]],
        ['profile B', ['Voice', 'Advanced speech settings', 'Transcription backend: Remote STT', 'Remote STT', 'Edit endpoint', 'Save'], ['https://other.example.test/v1']]
    ] as const)('a menu save to %s retires the running worker and cancels its pending managed work, without a new fork, probe or key read', async (target, steps, inputs) => {
        const harness = await load({ managed: MANAGED, config: { sttEndpoint: MANAGED.endpoint, sttModel: MANAGED.model, sttEnv: KEY_NAME } });
        await harness.note('WARM-UP');
        expect(workers).toHaveLength(1); expect(harness.fetch).toHaveBeenCalledOnce(); const worker = workers[0];
        // In-flight managed work: a second note is admitted but blocked on its held probe.
        holdChecks = true;
        const inFlight = harness.note('IN-FLIGHT');
        await vi.waitFor(() => expect(worker.sent.filter(message => message.type === 'check')).toHaveLength(2));
        const readsBefore = harness.reads.key; const sentBefore = worker.sent.length;
        await harness.menu([...steps], [true], [...inputs]);
        await vi.waitFor(() => expect(worker.sent.map(message => message.type)).toContain('stop'));
        await inFlight;
        // The pending probe was rejected by retirement: no upload, no transcription delivered for the in-flight note.
        expect(harness.fetch).toHaveBeenCalledOnce();
        expect(JSON.stringify(harness.pi.sendUserMessage.mock.calls).split('synthetic transcription')).toHaveLength(2);
        expect(heldChecks).toHaveLength(1);
        expect(worker.sent.slice(sentBefore).map(message => message.type)).toEqual(['stop']);
        expect(workers).toHaveLength(1); expect(harness.reads.key).toBe(readsBefore);
        const saved = await harness.saved();
        if (target === 'Local') for (const key of ['sttEndpoint', 'sttModel', 'sttEnv']) expect(saved).not.toHaveProperty(key);
        else expect(saved).toMatchObject({ sttEndpoint: 'https://other.example.test/v1', sttModel: MANAGED.model, sttEnv: KEY_NAME });
    });

    it('saves an unreachable profile with an unset key; the failure appears only on the next note, without Local fallback', async () => {
        const harness = await load();
        delete realEnv[KEY_NAME];
        const { steps, inputs } = remoteProfile('https://unreachable.example.test/v1');
        await harness.menu(steps, [true], inputs);
        // The save succeeds: persisted verbatim, saved notice, no warning/error, no key read, fetch, fork or Local selection.
        expect(await harness.saved()).toMatchObject({ sttEndpoint: 'https://unreachable.example.test/v1', sttModel: 'synthetic-api-model', sttEnv: KEY_NAME });
        expect(harness.ctx.ui.notify).toHaveBeenCalledWith('Transcription backend saved: Remote STT.', 'info');
        expect(harness.ctx.ui.notify.mock.calls.filter(([, level]) => level === 'warning' || level === 'error')).toEqual([]);
        expect(harness.reads.key).toBe(0); expect(harness.fetch).not.toHaveBeenCalled(); expect(workers).toHaveLength(0); expect(h.localCreates).toBe(0);
        // Next note: the remote transcriber reports the missing key; Local is never selected and nothing is uploaded.
        await harness.note('NOTE-FAIL');
        expect(harness.fetch).not.toHaveBeenCalled(); expect(h.localCreates).toBe(0);
        const delivered = JSON.stringify(harness.pi.sendUserMessage.mock.calls);
        expect(delivered).not.toContain('synthetic transcription'); expect(delivered).toContain('Remote STT API key unavailable');
    });

    it('keeps the tool path starting managed speech on its existing sync while connected', async () => {
        const harness = await load({ managed: MANAGED });
        const result = await harness.tool({ sttEndpoint: MANAGED.endpoint, sttModel: MANAGED.model, sttEnv: KEY_NAME });
        expect(result.isError).toBe(false);
        expect(workers).toHaveLength(1); expect(workers[0].sent[0].type).toBe('start'); expect(harness.reads.key).toBeGreaterThan(0);
    });

    it('real SessionManager: a Remote form opened before a tool save cannot overwrite the tool\'s newer endpoint', async () => {
        const A = { sttEndpoint: 'https://speech-a.example.test/v1', sttModel: 'synthetic-api-model', sttEnv: KEY_NAME };
        const newer = 'https://speech-newer.example.test/v1';
        const harness = await load({ config: A });
        await harness.menu(['Voice', 'Advanced speech settings', 'Transcription backend: Remote STT', 'Remote STT', 'Edit model',
            async () => { expect((await harness.tool({ sttEndpoint: newer })).isError).toBe(false); return 'Save'; },
            'Back to Advanced speech settings'], [true], ['form-model']);
        expect(harness.ctx.ui.notify).toHaveBeenCalledWith('Transcription settings changed elsewhere; nothing saved. Reopen this entry.', 'warning');
        const saved = await harness.saved();
        expect(saved).toMatchObject({ ...A, sttEndpoint: newer }); expect(saved.sttModel).toBe(A.sttModel);
        // The active in-memory settings (read by the re-rendered screen) equal the tool's values, not the form's.
        const lastTitle = (harness.ctx.ui.select.mock.calls.map(([title]: [string]) => title) as string[]).filter(title => title.startsWith('Transcription backend')).at(-1)!;
        expect(lastTitle).toContain(`Endpoint: ${newer}`); expect(lastTitle).toContain(`Model: ${A.sttModel}`);
        expect(workers).toHaveLength(0); expect(harness.fetch).not.toHaveBeenCalled();
    });

    it('real SessionManager: Local confirmed after the tool cleared the settings is unchanged and leaves the file untouched', async () => {
        const A = { sttEndpoint: 'https://speech-a.example.test/v1', sttModel: 'synthetic-api-model', sttEnv: KEY_NAME };
        const harness = await load({ config: A });
        const file = join(harness.root, 'config.json'); let afterTool: { content: string; mtimeMs: number } | undefined;
        await harness.menu(['Voice', 'Advanced speech settings', 'Transcription backend: Remote STT', 'Local', 'Back to Advanced speech settings'], [async () => {
            expect((await harness.tool({})).isError).toBe(false);
            afterTool = { content: await readFile(file, 'utf8'), mtimeMs: (await stat(file)).mtimeMs };
            return true;
        }]);
        expect(harness.ctx.ui.notify).toHaveBeenCalledWith('Already using Local transcription; nothing changed.', 'info');
        expect(harness.ctx.ui.notify).not.toHaveBeenCalledWith('Transcription settings changed elsewhere; nothing saved. Reopen this entry.', 'warning');
        expect(afterTool).toBeDefined();
        expect(await readFile(file, 'utf8')).toBe(afterTool!.content); expect((await stat(file)).mtimeMs).toBe(afterTool!.mtimeMs);
        for (const key of ['sttEndpoint', 'sttModel', 'sttEnv']) expect(JSON.parse(afterTool!.content)).not.toHaveProperty(key);
        expect(workers).toHaveLength(0);
    });
});
