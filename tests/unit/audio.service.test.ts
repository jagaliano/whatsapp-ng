import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetI18n } from '../../src/i18n.ts';
import { join } from 'node:path';

const mocks = vi.hoisted(() => ({
    downloadContentFromMessage: vi.fn(),
    existsSync: vi.fn(),
    execFile: vi.fn(),
    homedir: vi.fn(),
    mkdir: vi.fn().mockResolvedValue(undefined),
    writeFile: vi.fn().mockResolvedValue(undefined),
    mkdtemp: vi.fn(),
    chmod: vi.fn().mockResolvedValue(undefined),
    rm: vi.fn().mockResolvedValue(undefined),
    createRemote: vi.fn(),
    createLocal: vi.fn(),
    ffmpeg: vi.fn(() => ['ffmpeg'])
}));

vi.mock('baileys', () => ({
    downloadContentFromMessage: mocks.downloadContentFromMessage
}));

vi.mock('node:child_process', () => ({
    execFile: mocks.execFile
}));

vi.mock('node:fs', async (importOriginal) => ({
    ...await importOriginal<typeof import('node:fs')>(),
    existsSync: mocks.existsSync
}));

vi.mock('node:os', () => ({
    homedir: mocks.homedir
}));

vi.mock('node:fs/promises', () => ({
    mkdir: mocks.mkdir,
    writeFile: mocks.writeFile,
    mkdtemp: mocks.mkdtemp,
    chmod: mocks.chmod,
    rm: mocks.rm
}));

vi.mock('../../src/services/remote-audio.transcriber.ts', () => ({
    createRemoteAudioTranscriber: mocks.createRemote,
    REMOTE_STT_MAX_BYTES: 25 * 1024 * 1024
}));

vi.mock('../../src/services/whisper-cpp-audio.transcriber.ts', () => ({
    tryCreateWhisperCppAudioTranscriber: mocks.createLocal
}));

vi.mock('../../src/services/ffmpeg-path.ts', () => ({
    getFfmpegCommands: mocks.ffmpeg
}));

const createStream = (...chunks: Buffer[]) => (async function* () {
    for (const chunk of chunks) {
        yield chunk;
    }
})();

const logger = {
    log: vi.fn(),
    error: vi.fn()
};

const whisperTranscriber = {
    transcribe: vi.fn()
};

let AudioService: typeof import('../../src/services/audio.service.ts').AudioService;

const setupService = () => new AudioService(logger as any, whisperTranscriber as any, () => ({}), undefined, () => ({}));

describe('AudioService', () => {
    beforeEach(async () => {
        resetI18n();
        vi.clearAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        logger.log.mockClear();
        logger.error.mockClear();
        vi.spyOn(Date, 'now').mockReturnValue(1234567890);
        mocks.homedir.mockReturnValue('/home/test');
        mocks.downloadContentFromMessage.mockResolvedValue(createStream(Buffer.from('media')));
        mocks.existsSync.mockReturnValue(true);
        mocks.execFile.mockImplementation((...args: unknown[]) => {
            const callback = args.at(-1) as (error?: Error | null) => void;
            callback(null);
            return undefined;
        });
        whisperTranscriber.transcribe.mockResolvedValue('transcribed text');
        mocks.mkdtemp.mockImplementation(async (prefix: string) => `${prefix}fixture`);
        mocks.createRemote.mockReset().mockReturnValue(null);
        mocks.createLocal.mockReset().mockReturnValue(whisperTranscriber);
        ({ AudioService } = await import('../../src/services/audio.service.ts'));
    });

    it('gates a managed remote request before upload and preserves caller cancellation without local fallback', async () => {
        const config = { sttEndpoint: 'http://127.0.0.1:8096/v1', sttModel: 'fixture', sttEnv: 'FIXTURE_KEY' };
        const remote = { hostname: '127.0.0.1', origin: 'http://127.0.0.1:8096', transcribe: vi.fn().mockResolvedValue('managed text') };
        mocks.createRemote.mockReturnValue(remote); const controller = new AbortController();
        const gate = vi.fn(async () => ({ signal: controller.signal, isCurrent: () => !controller.signal.aborted }));
        const service = new AudioService(logger, undefined, () => config, gate);
        await expect(service.transcribe({})).resolves.toBe('managed text'); expect(gate).toHaveBeenCalledWith(config, undefined);
        expect(remote.transcribe.mock.calls[0][1].signal).toBe(controller.signal);
        mocks.downloadContentFromMessage.mockResolvedValue(createStream(Buffer.from('next'))); gate.mockRejectedValueOnce(new Error('Managed STT unavailable'));
        await expect(service.transcribe({})).resolves.toContain('Managed STT unavailable'); expect(remote.transcribe).toHaveBeenCalledTimes(1); expect(mocks.createLocal).not.toHaveBeenCalled();
    });

    it('defers media-directory creation until transcription, after startup migration', async () => {
        const service = setupService();
        expect(mocks.mkdir).not.toHaveBeenCalled();
        await service.transcribe({ id: 'fixture' } as any);
        expect(mocks.mkdir).toHaveBeenCalledWith(join('/home/test', '.pi', 'agent', 'extensions', 'whatsapp-ng', 'whatsapp-medias'), { recursive: true, mode: 0o700 });
    });

    it('returns trimmed transcription text for a successful audio transcription', async () => {
        mocks.downloadContentFromMessage.mockResolvedValue(
            createStream(Buffer.from('part-1'), Buffer.from('part-2'))
        );
        whisperTranscriber.transcribe.mockResolvedValue('  áudio transcrito  \n');

        const service = setupService();
        const audioMessage = { id: 'audio-1' };

        await expect(service.transcribe(audioMessage as any)).resolves.toBe('áudio transcrito');

        const mediaDir = join('/home/test', '.pi', 'agent', 'extensions', 'whatsapp-ng', 'whatsapp-medias');
        const scratchDir = join(mediaDir, 'audio-fixture');
        const inputPath = join(scratchDir, 'input.ogg');
        const wavPath = join(scratchDir, 'audio.wav');

        expect(mocks.downloadContentFromMessage).toHaveBeenCalledWith(audioMessage, 'audio');
        expect(mocks.writeFile).toHaveBeenCalledWith(inputPath, Buffer.concat([Buffer.from('part-1'), Buffer.from('part-2')]), { mode: 0o600, flag: 'wx' });
        expect(mocks.execFile).toHaveBeenCalledWith('ffmpeg', ['-y', '-i', inputPath, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath], { windowsHide: true, timeout: 60_000, signal: undefined }, expect.any(Function));
        expect(mocks.chmod).toHaveBeenCalledWith(wavPath, 0o600);
        expect(mocks.rm).toHaveBeenCalledWith(scratchDir, { recursive: true, force: true });
        expect(whisperTranscriber.transcribe).toHaveBeenCalledWith(wavPath, expect.objectContaining({
            local: expect.objectContaining({ language: 'auto', source: 'default', modelSource: 'default' })
        }));
        expect(logger.log).toHaveBeenCalledWith('[WhatsApp-NG] Audio download: 0 ms');
        expect(logger.log).toHaveBeenCalledWith('[WhatsApp-NG] Audio write file: 0 ms');
        expect(logger.log).toHaveBeenCalledWith('[WhatsApp-NG] Audio convert: 0 ms');
        expect(logger.log).toHaveBeenCalledWith('[WhatsApp-NG] Audio whisper: 0 ms');
        expect(logger.log).toHaveBeenCalledWith('[WhatsApp-NG] Audio total: 0 ms');
    });

    it.each(['https', 'http'])('selects remote settings lazily and announces the %s scheme without local fallback', async scheme => {
        const config = { sttEndpoint: `${scheme}://speech.example.test/v1`, sttModel: 'fixture', sttEnv: 'STT_KEY' };
        const remote = { hostname: 'speech.example.test', origin: `${scheme}://speech.example.test`, transcribe: vi.fn().mockResolvedValue('remote text') };
        const getConfig = vi.fn(() => config);
        const service = new AudioService(logger, undefined, getConfig);
        expect(getConfig).not.toHaveBeenCalled();
        expect(mocks.createLocal).not.toHaveBeenCalled();
        mocks.createRemote.mockReturnValue(remote);
        await expect(service.transcribe({})).resolves.toBe('remote text');
        expect(mocks.createRemote).toHaveBeenCalledWith(config);
        expect(mocks.createLocal).not.toHaveBeenCalled();
        expect(whisperTranscriber.transcribe).not.toHaveBeenCalled();
        expect(logger.log).toHaveBeenCalledWith(expect.stringContaining(`audio will be uploaded to ${scheme}://speech.example.test`));
        expect(mocks.execFile.mock.calls[0][1]).toContain('-fs');
        remote.transcribe.mockRejectedValue(new Error('Remote STT HTTP 401'));
        mocks.downloadContentFromMessage.mockResolvedValue(createStream(Buffer.from('next')));
        await expect(service.transcribe({})).resolves.toContain('Remote STT HTTP 401');
        expect(mocks.createLocal).not.toHaveBeenCalled();
        expect(mocks.rm).toHaveBeenCalledTimes(2);
    });

    it('fails closed on invalid remote settings before local initialization or media download', async () => {
        mocks.createRemote.mockImplementation(() => { throw new Error('Remote STT configuration invalid'); });
        await expect(new AudioService(logger).transcribe({})).resolves.toContain('Remote STT configuration invalid');
        expect(mocks.createLocal).not.toHaveBeenCalled();
        expect(mocks.downloadContentFromMessage).not.toHaveBeenCalled();
    });

    it('rejects oversized downloads and cleans up without conversion', async () => {
        mocks.downloadContentFromMessage.mockResolvedValue(createStream(Buffer.alloc(25 * 1024 * 1024 + 1)));
        await expect(setupService().transcribe({})).resolves.toContain('25 MiB limit');
        expect(mocks.execFile).not.toHaveBeenCalled();
        expect(mocks.writeFile).not.toHaveBeenCalled();
        expect(mocks.rm).toHaveBeenCalled();
    });

    it('checks account/session ownership again before the remote upload', async () => {
        let current = true;
        const remote = { hostname: 'speech.example.test', origin: 'https://speech.example.test', transcribe: vi.fn() };
        mocks.createRemote.mockReturnValue(remote);
        mocks.execFile.mockImplementation((...args: unknown[]) => {
            current = false;
            (args.at(-1) as (error: null) => void)(null);
        });
        await expect(new AudioService(logger).transcribe({}, { isCurrent: () => current })).resolves.toContain('session changed');
        expect(remote.transcribe).not.toHaveBeenCalled();
        expect(mocks.rm).toHaveBeenCalled();
    });

    it('does not download audio after an explicit cancellation', async () => {
        const controller = new AbortController();
        controller.abort();
        await setupService().transcribe({}, { signal: controller.signal });
        expect(mocks.downloadContentFromMessage).not.toHaveBeenCalled();
    });

    it('uses separate temporary directories even when timestamps collide', async () => {
        let id = 0;
        mocks.mkdtemp.mockImplementation(async (prefix: string) => `${prefix}${++id}`);
        mocks.downloadContentFromMessage.mockImplementation(async () => createStream(Buffer.from('audio')));
        await Promise.all([setupService().transcribe({}), setupService().transcribe({})]);
        expect(mocks.writeFile.mock.calls[0][0]).not.toBe(mocks.writeFile.mock.calls[1][0]);
        expect(mocks.rm).toHaveBeenCalledTimes(2);
    });

    it('returns fallback when transcription output is empty', async () => {
        whisperTranscriber.transcribe.mockResolvedValue('');

        const service = setupService();

        await expect(service.transcribe({ id: 'audio-2' } as any)).resolves.toBe('[Empty transcription]');
    });

    it('reports backend-neutral setup guidance when no transcriber is available', async () => {
        const service = new AudioService(logger as any, null);
        await expect(service.transcribe({ id: 'unavailable' })).resolves.toBe(
            '[Transcription error: Whisper.cpp unavailable: install whisper-cli on PATH or set WHISPER_CLI_PATH]'
        );
    });

    it('resolves one local snapshot per operation and preserves it across a mid-operation preference change', async () => {
        let saved = 'pt';
        const getSaved = vi.fn(() => saved);
        const service = new AudioService(logger, whisperTranscriber as any, () => ({}), undefined, () => ({ PATH: '/synthetic/bin' }), getSaved);
        whisperTranscriber.transcribe.mockImplementationOnce(async () => { saved = 'fr'; return 'first'; });
        await expect(service.transcribe({})).resolves.toBe('first');
        expect(whisperTranscriber.transcribe.mock.calls[0][1].local).toMatchObject({ language: 'pt', source: 'saved' });
        await expect(service.transcribe({})).resolves.toBe('transcribed text');
        expect(whisperTranscriber.transcribe.mock.calls[1][1].local).toMatchObject({ language: 'fr', source: 'saved' });
        expect(getSaved).toHaveBeenCalledTimes(2);
    });

    it('does not read the local environment or initialize a local backend for remote STT', async () => {
        const remote = { hostname: 'speech.example.test', origin: 'https://speech.example.test', transcribe: vi.fn().mockResolvedValue('remote text') };
        mocks.createRemote.mockReturnValue(remote);
        const getEnv = vi.fn(() => { throw new Error('local environment must not be read'); });
        const getSaved = vi.fn(() => 'pt');
        const service = new AudioService(logger, undefined, () => ({ sttEndpoint: 'https://speech.example.test/v1' }), undefined, getEnv, getSaved);
        await expect(service.transcribe({})).resolves.toBe('remote text');
        expect(getEnv).not.toHaveBeenCalled();
        expect(getSaved).not.toHaveBeenCalled();
        expect(mocks.createLocal).not.toHaveBeenCalled();
    });

    it('refreshes only a cached unavailable selection without replacing working backends or probing FFmpeg', async () => {
        const service = new AudioService(logger, null, () => ({}), undefined, () => ({}), () => undefined);
        expect(mocks.ffmpeg).toHaveBeenCalledTimes(1);
        service.refreshLocalSelection();
        await expect(service.transcribe({})).resolves.toBe('transcribed text');
        expect(mocks.createLocal).toHaveBeenCalledTimes(1);
        service.refreshLocalSelection();
        await expect(service.transcribe({})).resolves.toBe('transcribed text');
        expect(mocks.createLocal).toHaveBeenCalledTimes(1);
        expect(mocks.ffmpeg).toHaveBeenCalledTimes(1);
    });

    it('never dumps speech from a failed transcriber error into diagnostics', async () => {
        whisperTranscriber.transcribe.mockRejectedValueOnce(new Error('PRIVATE-C4-SPEECH-STDOUT'));
        await setupService().transcribe({ id: 'synthetic-audio' });
        expect(console.error).toHaveBeenCalledExactlyOnceWith('[AudioService] Transcription error:');
        expect(JSON.stringify(logger.log.mock.calls)).not.toContain('PRIVATE-C4-SPEECH-STDOUT');
    });
    it('returns formatted error when audio download fails', async () => {
        mocks.downloadContentFromMessage.mockRejectedValue(new Error('download failed'));

        const service = setupService();

        await expect(service.transcribe({ id: 'audio-4' } as any)).resolves.toBe(
            '[Transcription error: download failed]'
        );

        expect(console.error).toHaveBeenCalledExactlyOnceWith('[AudioService] Transcription error:');
    });

    describe('backend switches follow the saved settings per note (FFmpeg-independent)', () => {
        const remoteConfig = { sttEndpoint: 'https://speech.example.test/v1', sttModel: 'fixture', sttEnv: 'FIXTURE_KEY' };
        const remote = { hostname: 'speech.example.test', origin: 'https://speech.example.test', transcribe: vi.fn() };
        beforeEach(() => {
            remote.transcribe.mockReset().mockResolvedValue('remote text');
            mocks.createRemote.mockImplementation((config: { sttEndpoint?: string }) => config.sttEndpoint ? remote : null);
        });

        it('routes the next note to the newly saved backend without a new service, restart or reconnect', async () => {
            let saved: Record<string, string> = {};
            const service = new AudioService(logger, whisperTranscriber as any, () => saved, undefined, () => ({}));
            await expect(service.transcribe({})).resolves.toBe('transcribed text');
            saved = remoteConfig;
            await expect(service.transcribe({})).resolves.toBe('remote text');
            saved = {};
            await expect(service.transcribe({})).resolves.toBe('transcribed text');
            expect(whisperTranscriber.transcribe).toHaveBeenCalledTimes(2); expect(remote.transcribe).toHaveBeenCalledOnce();
        });
    });

    describe('in-flight notes and failures never switch or fall back (US5, FFmpeg-independent)', () => {
        const remoteConfig = { sttEndpoint: 'https://speech.example.test/v1', sttModel: 'fixture', sttEnv: 'FIXTURE_KEY' };
        const remote = { hostname: 'speech.example.test', origin: 'https://speech.example.test', transcribe: vi.fn() };
        const deferred = () => { let settle!: { resolve(value: string): void; reject(error: Error): void };
            const promise = new Promise<string>((resolve, reject) => { settle = { resolve, reject }; }); return { promise, ...settle }; };
        beforeEach(() => {
            remote.transcribe.mockReset().mockResolvedValue('remote text');
            mocks.createRemote.mockImplementation((config: { sttEndpoint?: string }) => config.sttEndpoint ? remote : null);
            mocks.downloadContentFromMessage.mockImplementation(async () => createStream(Buffer.from('media')));
        });

        it.each([['completes', 'remote text'], ['fails', 'Remote STT HTTP 503']] as const)(
            'a held Remote note that %s after a switch to Local stays on Remote; only the next note uses Local', async (outcome, expected) => {
                let saved: Record<string, string> = remoteConfig; const held = deferred();
                remote.transcribe.mockReturnValueOnce(held.promise);
                const service = new AudioService(logger, undefined, () => saved, undefined, () => ({}));
                const inFlight = service.transcribe({});
                await vi.waitFor(() => expect(remote.transcribe).toHaveBeenCalledOnce());
                saved = {};
                if (outcome === 'completes') held.resolve('remote text'); else held.reject(new Error('Remote STT HTTP 503'));
                await expect(inFlight).resolves.toContain(expected);
                expect(mocks.createLocal).not.toHaveBeenCalled(); expect(whisperTranscriber.transcribe).not.toHaveBeenCalled();
                expect(remote.transcribe).toHaveBeenCalledOnce();
                await expect(service.transcribe({})).resolves.toBe('transcribed text');
                expect(mocks.createLocal).toHaveBeenCalledOnce(); expect(whisperTranscriber.transcribe).toHaveBeenCalledOnce();
                expect(remote.transcribe).toHaveBeenCalledOnce();
            });

        it.each([['completes', 'transcribed text'], ['fails', 'synthetic local failure']] as const)(
            'a held Local note that %s after a switch to Remote stays on Local; only the next note uses Remote', async (outcome, expected) => {
                let saved: Record<string, string> = {}; const held = deferred();
                whisperTranscriber.transcribe.mockReturnValueOnce(held.promise);
                const service = new AudioService(logger, undefined, () => saved, undefined, () => ({}));
                const inFlight = service.transcribe({});
                await vi.waitFor(() => expect(whisperTranscriber.transcribe).toHaveBeenCalledOnce());
                saved = remoteConfig;
                if (outcome === 'completes') held.resolve('transcribed text'); else held.reject(new Error('synthetic local failure'));
                await expect(inFlight).resolves.toContain(expected);
                expect(remote.transcribe).not.toHaveBeenCalled(); expect(mocks.createRemote.mock.calls).toEqual([[{}]]);
                await expect(service.transcribe({})).resolves.toBe('remote text');
                expect(remote.transcribe).toHaveBeenCalledOnce(); expect(whisperTranscriber.transcribe).toHaveBeenCalledOnce();
            });

        it.each(['Remote STT HTTP 503', 'Remote STT request failed', 'Remote STT timed out'])(
            'a failing Remote request (%s) returns the existing error and never creates or calls Local', async message => {
                remote.transcribe.mockRejectedValueOnce(new Error(message));
                const service = new AudioService(logger, undefined, () => remoteConfig, undefined, () => ({}));
                await expect(service.transcribe({})).resolves.toBe(`[Transcription error: ${message}]`);
                expect(remote.transcribe).toHaveBeenCalledOnce();
                expect(mocks.createLocal).not.toHaveBeenCalled(); expect(whisperTranscriber.transcribe).not.toHaveBeenCalled();
            });

        it('an unset key fails in the real Remote transcriber before any upload, and Local is never created or called', async () => {
            const actual = await vi.importActual<typeof import('../../src/services/remote-audio.transcriber.ts')>('../../src/services/remote-audio.transcriber.ts');
            mocks.createRemote.mockImplementation(actual.createRemoteAudioTranscriber);
            vi.stubEnv('US5_UNSET_STT_KEY', ''); const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
            try {
                const service = new AudioService(logger, undefined, () => ({ ...remoteConfig, sttEnv: 'US5_UNSET_STT_KEY' }), undefined, () => ({}));
                await expect(service.transcribe({})).resolves.toBe('[Transcription error: Remote STT API key unavailable; check sttEnv]');
                expect(fetch).not.toHaveBeenCalled();
                expect(mocks.createLocal).not.toHaveBeenCalled(); expect(whisperTranscriber.transcribe).not.toHaveBeenCalled();
            } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
        });

        it('Local unavailable returns the existing unavailability result and makes no Remote request', async () => {
            mocks.createLocal.mockReturnValue(null); const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
            try {
                const service = new AudioService(logger, undefined, () => ({}), undefined, () => ({}));
                await expect(service.transcribe({})).resolves.toContain('Whisper.cpp unavailable');
                expect(mocks.createRemote.mock.calls).toEqual([[{}]]); expect(remote.transcribe).not.toHaveBeenCalled();
                expect(fetch).not.toHaveBeenCalled(); expect(mocks.downloadContentFromMessage).not.toHaveBeenCalled();
            } finally { vi.unstubAllGlobals(); }
        });
    });
});
