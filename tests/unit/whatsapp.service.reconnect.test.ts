import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetI18n } from '../../src/i18n.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WhatsAppService as ServiceUnderTest } from '../../src/services/whatsapp.service.ts';

let profileRoot: string;
const liveServices = new Set<ServiceUnderTest>();

async function settleStartedReconnect() {
    // Advancing fake timers does not itself await the real filesystem lease work.
    const result = vi.mocked(ServiceUnderTest.prototype.start).mock.results.at(-1);
    if (result?.type === 'return') await result.value.catch(() => {});
}

const baileysMocks = vi.hoisted(() => {
    const sockets: any[] = [];

    const createSocket = () => {
        const handlers = new Map<string, (event: any) => Promise<void>>();
        const socket = {
            handlers,
            ev: {
                on: vi.fn((event: string, handler: (event: any) => Promise<void>) => {
                    handlers.set(event, handler);
                }),
                removeAllListeners: vi.fn()
            },
            end: vi.fn(),
            logout: vi.fn().mockResolvedValue(undefined)
        };
        sockets.push(socket);
        return socket;
    };

    return {
        sockets,
        makeWASocket: vi.fn(() => createSocket()),
        fetchLatestWaWebVersion: vi.fn(),
        makeCacheableSignalKeyStore: vi.fn((_keys: any, _logger: any) => _keys),
        reset() {
            sockets.length = 0;
            this.makeWASocket.mockReset().mockImplementation(() => createSocket());
            this.fetchLatestWaWebVersion.mockReset().mockResolvedValue({ version: [2, 3000, 1056000000], isLatest: true });
            this.makeCacheableSignalKeyStore.mockReset().mockImplementation((_keys: any, _logger: any) => _keys);
        }
    };
});

vi.mock('baileys', () => ({
    makeWASocket: baileysMocks.makeWASocket,
    fetchLatestWaWebVersion: baileysMocks.fetchLatestWaWebVersion,
    makeCacheableSignalKeyStore: baileysMocks.makeCacheableSignalKeyStore,
    DisconnectReason: {
        loggedOut: 401,
        badSession: 500,
        connectionReplaced: 440
    }
}));

const createSessionManager = () => ({
    getAuthStateDir: vi.fn().mockReturnValue(join(profileRoot, 'auth')),
    getAuthState: vi.fn().mockResolvedValue({
        state: { creds: {}, keys: {} },
        saveCreds: vi.fn().mockResolvedValue(undefined)
    }),
    markAuthStateAvailable: vi.fn().mockResolvedValue(undefined),
    getStatus: vi.fn().mockReturnValue('connected'),
    setStatus: vi.fn().mockResolvedValue(undefined),
    deleteAuthState: vi.fn().mockResolvedValue(undefined),
    isAllowed: vi.fn().mockReturnValue(true),
    isConversationAllowed: vi.fn().mockReturnValue(true)
});

const unexpectedClose = {
    connection: 'close',
    lastDisconnect: { error: { message: 'connection lost', output: { statusCode: 408 } } }
};

const versionRejected = {
    connection: 'close',
    lastDisconnect: { error: { message: 'Connection Failure', output: { statusCode: 405 } } }
};

describe('WhatsAppService reconnect behaviour', () => {
    beforeEach(() => {
        profileRoot = mkdtempSync(join(tmpdir(), 'wa-reconnect-'));
        resetI18n();
        baileysMocks.reset();
        const start = ServiceUnderTest.prototype.start;
        vi.spyOn(ServiceUnderTest.prototype, 'start').mockImplementation(function (this: ServiceUnderTest, options) {
            liveServices.add(this);
            return start.call(this, options);
        });
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(async () => {
        await Promise.allSettled([...liveServices].map(service => service.stop()));
        liveServices.clear();
        vi.useRealTimers();
        rmSync(profileRoot, { recursive: true, force: true });
        vi.restoreAllMocks();
    });

    it('reuses an in-flight start instead of creating concurrent sockets', async () => {
        const { WhatsAppService } = await import('../../src/services/whatsapp.service.ts');
        const sessionManager = createSessionManager();
        let resolveAuthState!: (value: any) => void;
        sessionManager.getAuthState.mockReturnValueOnce(new Promise(resolve => {
            resolveAuthState = resolve;
        }));
        const service = new WhatsAppService(sessionManager as any);

        const firstStart = service.start();
        const secondStart = service.start();
        resolveAuthState({ state: { creds: {}, keys: {} }, saveCreds: vi.fn().mockResolvedValue(undefined) });
        await Promise.all([firstStart, secondStart]);

        expect(baileysMocks.makeWASocket).toHaveBeenCalledOnce();
        await service.stop();
    });

    it('retries after start() fails during auto-reconnect', async () => {
        vi.useFakeTimers();
        const { WhatsAppService } = await import('../../src/services/whatsapp.service.ts');
        const sessionManager = createSessionManager();
        const service = new WhatsAppService(sessionManager as any);

        await service.start();
        expect(baileysMocks.makeWASocket).toHaveBeenCalledTimes(1);

        baileysMocks.makeWASocket.mockImplementationOnce(() => {
            throw new Error('socket initialization error');
        });

        await baileysMocks.sockets[0].handlers.get('connection.update')!(unexpectedClose);

        await vi.advanceTimersByTimeAsync(5_001);
        await settleStartedReconnect();
        expect(baileysMocks.makeWASocket).toHaveBeenCalledTimes(2);

        await vi.advanceTimersByTimeAsync(10_001);
        await settleStartedReconnect();
        expect(baileysMocks.makeWASocket).toHaveBeenCalledTimes(3);
        expect(baileysMocks.fetchLatestWaWebVersion).not.toHaveBeenCalled();

        await service.stop();
    });

    it('uses the live Web revision on the next attempt after a 405, without deleting login', async () => {
        vi.useFakeTimers();
        const sessionManager = createSessionManager();
        const service = new ServiceUnderTest(sessionManager as unknown as ConstructorParameters<typeof ServiceUnderTest>[0]);
        const onQr = vi.fn();
        service.setQRCodeCallback(onQr);

        await service.start();
        expect(baileysMocks.fetchLatestWaWebVersion).not.toHaveBeenCalled();
        await baileysMocks.sockets[0].handlers.get('connection.update')!({
            ...versionRejected,
            lastDisconnect: { error: { ...versionRejected.lastDisconnect.error, message: 'bad-request' } }
        });
        await vi.advanceTimersByTimeAsync(5_001);
        await settleStartedReconnect();

        expect(baileysMocks.fetchLatestWaWebVersion).toHaveBeenCalledExactlyOnceWith({
            redirect: 'error', signal: expect.any(AbortSignal)
        });
        expect(baileysMocks.makeWASocket).toHaveBeenLastCalledWith(expect.objectContaining({ version: [2, 3000, 1056000000] }));
        expect(sessionManager.deleteAuthState).not.toHaveBeenCalled();
        await baileysMocks.sockets[1].handlers.get('connection.update')!({ qr: 'synthetic-qr' });
        expect(onQr).toHaveBeenCalledExactlyOnceWith('synthetic-qr');
    });

    it.each([
        { version: [2, 3000, 1043857760], isLatest: false },
        { version: [2, 3000, Number.MAX_SAFE_INTEGER], isLatest: true }
    ])('keeps the bundled revision when the lookup returns no usable live version (%j)', async result => {
        vi.useFakeTimers();
        baileysMocks.fetchLatestWaWebVersion.mockResolvedValueOnce(result);
        const sessionManager = createSessionManager();
        const service = new ServiceUnderTest(sessionManager as unknown as ConstructorParameters<typeof ServiceUnderTest>[0]);
        await service.start();
        await baileysMocks.sockets[0].handlers.get('connection.update')!(versionRejected);
        await vi.advanceTimersByTimeAsync(5_001);
        await settleStartedReconnect();

        expect(baileysMocks.fetchLatestWaWebVersion).toHaveBeenCalledOnce();
        expect(baileysMocks.makeWASocket).toHaveBeenCalledTimes(2);
        expect(baileysMocks.makeWASocket).toHaveBeenLastCalledWith(expect.not.objectContaining({ version: expect.anything() }));
        expect(sessionManager.deleteAuthState).not.toHaveBeenCalled();
    });

    it.each(['stop', 'logout'] as const)('does not open a socket if %s is called during the live version lookup', async action => {
        vi.useFakeTimers();
        const sessionManager = createSessionManager();
        const service = new ServiceUnderTest(sessionManager as unknown as ConstructorParameters<typeof ServiceUnderTest>[0]);
        let beginLookup!: () => void;
        let finishLookup!: (result: { version: number[]; isLatest: boolean }) => void;
        const lookupStarted = new Promise<void>(resolve => { beginLookup = resolve; });
        const lookupResult = new Promise<{ version: number[]; isLatest: boolean }>(resolve => { finishLookup = resolve; });
        baileysMocks.fetchLatestWaWebVersion.mockImplementationOnce(() => { beginLookup(); return lookupResult; });

        await service.start();
        await baileysMocks.sockets[0].handlers.get('connection.update')!(versionRejected);
        await vi.advanceTimersByTimeAsync(5_001);
        await Promise.race([lookupStarted, settleStartedReconnect()]);
        expect(baileysMocks.fetchLatestWaWebVersion).toHaveBeenCalledOnce();
        const stopped = service[action]();
        finishLookup({ version: [2, 3000, 1056000000], isLatest: true });
        await stopped;

        expect(baileysMocks.makeWASocket).toHaveBeenCalledOnce();
        expect(sessionManager.deleteAuthState).toHaveBeenCalledTimes(action === 'logout' ? 1 : 0);
    });

    it('stop() cancels a pending reconnect timer', async () => {
        vi.useFakeTimers();
        const { WhatsAppService } = await import('../../src/services/whatsapp.service.ts');
        const sessionManager = createSessionManager();
        const service = new WhatsAppService(sessionManager as any);

        await service.start();
        await baileysMocks.sockets[0].handlers.get('connection.update')!(unexpectedClose);

        expect(baileysMocks.makeWASocket).toHaveBeenCalledTimes(1);

        await service.stop();

        await vi.advanceTimersByTimeAsync(30_000);
        expect(baileysMocks.makeWASocket).toHaveBeenCalledTimes(1);
    });

    it('stop() then start() re-enables auto-reconnect for the next drop', async () => {
        vi.useFakeTimers();
        const { WhatsAppService } = await import('../../src/services/whatsapp.service.ts');
        const sessionManager = createSessionManager();
        const service = new WhatsAppService(sessionManager as any);

        await service.start();
        await service.stop();

        await service.start();
        expect(baileysMocks.makeWASocket).toHaveBeenCalledTimes(2);

        await baileysMocks.sockets[1].handlers.get('connection.update')!(unexpectedClose);

        await vi.advanceTimersByTimeAsync(5_001);
        await settleStartedReconnect();
        expect(baileysMocks.makeWASocket).toHaveBeenCalledTimes(3);

        await service.stop();
    });

    it('logout() prevents auto-reconnect', async () => {
        vi.useFakeTimers();
        const { WhatsAppService } = await import('../../src/services/whatsapp.service.ts');
        const sessionManager = createSessionManager();
        const service = new WhatsAppService(sessionManager as any);

        await service.start();
        expect(baileysMocks.makeWASocket).toHaveBeenCalledTimes(1);

        await service.logout();

        await vi.advanceTimersByTimeAsync(30_000);
        expect(baileysMocks.makeWASocket).toHaveBeenCalledTimes(1);
        expect(sessionManager.deleteAuthState).toHaveBeenCalledOnce();
    });
});
