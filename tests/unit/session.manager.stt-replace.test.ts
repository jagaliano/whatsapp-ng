import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionManager, StaleSttConfigError } from '../../src/services/session.manager.ts';

const io = vi.hoisted(() => ({ failRename: false, renames: 0 }));
vi.mock('fs/promises', async importOriginal => {
    const actual = await importOriginal<typeof import('fs/promises')>();
    return { ...actual,
        rename: async (...args: Parameters<typeof actual.rename>) => {
            if (String(args[1]).endsWith('config.json')) io.renames++;
            if (io.failRename) throw Object.assign(new Error('fixture rename denied'), { code: 'EACCES' });
            return actual.rename(...args);
        }
    };
});

const remote = { sttEndpoint: 'https://speech.example.test/v1', sttModel: 'fixture-model', sttEnv: 'FIXTURE_STT_KEY' };
const other = { sttEndpoint: 'https://other.example.test/v1', sttModel: 'other-model', sttEnv: 'OTHER_STT_KEY' };
/** Fails the test instead of hanging when a queued operation deadlocks. */
const within = <T>(promise: Promise<T>, ms = 2000) => Promise.race([promise, new Promise<never>((_r, reject) => setTimeout(() => reject(new Error('deadlock: operation did not settle')), ms))]);

describe('SessionManager guarded STT replacement', () => {
    let dataDir: string; let path: string; let manager: SessionManager; let notifications: boolean[];
    const saved = async () => JSON.parse(await readFile(path, 'utf8'));
    beforeEach(async () => {
        io.failRename = false; io.renames = 0;
        dataDir = await mkdtemp(join(tmpdir(), 'whatsapp-ng-stt-replace-')); path = join(dataDir, 'config.json');
        manager = new SessionManager(dataDir); notifications = [];
        manager.setSpeechConfigCallback(startup => notifications.push(startup));
    });
    afterEach(async () => { vi.restoreAllMocks(); await rm(dataDir, { recursive: true, force: true }); });

    it('does not deadlock when called before initialization and initializes outside the queue', async () => {
        await writeFile(path, JSON.stringify({ finalAfterAttachments: false, localSttLanguage: 'pt-BR', sttLanguage: 'en' }));
        const fresh = new SessionManager(dataDir);
        await expect(within(fresh.replaceSttConfig(remote, 0))).resolves.toBe('saved');
        expect(fresh.getSttConfigRevision()).toBe(1);
    });

    it('saves once, bumps the revision, preserves unrelated settings and notifies without startup', async () => {
        await writeFile(path, JSON.stringify({ finalAfterAttachments: false, localSttLanguage: 'pt-BR', visionModel: 'fixture-vision' }));
        await manager.ensureInitialized(); io.renames = 0;
        expect(manager.getSttConfigRevision()).toBe(0);
        await expect(manager.replaceSttConfig({ ...remote, sttLanguage: 'auto' }, 0)).resolves.toBe('saved');
        expect(io.renames).toBe(1); expect(manager.getSttConfigRevision()).toBe(1);
        expect(manager.getSttConfig()).toEqual({ ...remote, sttLanguage: 'auto' });
        expect(await saved()).toMatchObject({ ...remote, sttLanguage: 'auto', finalAfterAttachments: false, localSttLanguage: 'pt-BR', visionModel: 'fixture-vision' });
        expect(notifications).toEqual([false]);
        await expect(manager.replaceSttConfig({}, 1)).resolves.toBe('saved');
        const file = await saved();
        for (const key of ['sttEndpoint', 'sttModel', 'sttEnv', 'sttLanguage']) expect(file).not.toHaveProperty(key);
        expect(file.localSttLanguage).toBe('pt-BR'); expect(manager.getSttConfig()).toEqual({});
        expect(manager.getSttConfigRevision()).toBe(2); expect(notifications).toEqual([false, false]);
    });

    it('leaves memory, file and revision unchanged when the atomic rename fails', async () => {
        await manager.replaceSttConfig(remote, 0); const before = await readFile(path, 'utf8');
        io.failRename = true;
        await expect(manager.replaceSttConfig(other, 1)).rejects.toThrow('fixture rename denied');
        expect(await readFile(path, 'utf8')).toBe(before); expect(manager.getSttConfig()).toEqual(remote);
        expect(manager.getSttConfigRevision()).toBe(1); expect(notifications).toEqual([false]);
    });

    it('refuses unreadable configuration without writing', async () => {
        await writeFile(path, 'broken-original');
        await expect(manager.replaceSttConfig(remote, 0)).rejects.toThrow('unreadable');
        expect(await readFile(path, 'utf8')).toBe('broken-original'); expect(notifications).toEqual([]);
    });

    it('rejects an expired request without writing', async () => {
        await manager.ensureInitialized(); io.renames = 0;
        await expect(manager.replaceSttConfig(remote, 0, () => false)).rejects.toThrow('Settings request expired');
        expect(io.renames).toBe(0); expect(manager.getSttConfig()).toEqual({}); expect(manager.getSttConfigRevision()).toBe(0);
    });

    it('keeps the tool path unchanged while bumping the shared revision and requesting startup', async () => {
        await manager.setSttConfig(remote);
        expect(manager.getSttConfig()).toEqual(remote); expect(manager.getSttConfigRevision()).toBe(1); expect(notifications).toEqual([true]);
        await expect(manager.setSttConfig({}, () => false)).rejects.toThrow('expired'); expect(manager.getSttConfigRevision()).toBe(1);
    });

    it('does not bump the STT revision for unrelated saves', async () => {
        await manager.replaceSttConfig(remote, 0);
        await manager.setFinalAfterAttachments(false);
        await manager.setLocalSttLanguage('en', manager.getLocalSttLanguageRevision());
        expect(manager.getSttConfigRevision()).toBe(1);
    });

    describe('stale Local no-op regression', () => {
        it('(a) a stale Local after the tool already cleared STT is unchanged, not stale, and writes nothing', async () => {
            await manager.setSttConfig(remote); const baseline = manager.getSttConfigRevision();
            await manager.setSttConfig({}); expect(manager.getSttConfigRevision()).toBe(baseline + 1);
            const before = await readFile(path, 'utf8'); const mtime = (await stat(path)).mtimeMs; io.renames = 0; notifications.length = 0;
            await expect(manager.replaceSttConfig({}, baseline)).resolves.toBe('unchanged');
            expect(io.renames).toBe(0); expect(notifications).toEqual([]);
            expect(manager.getSttConfigRevision()).toBe(baseline + 1);
            expect(await readFile(path, 'utf8')).toBe(before); expect((await stat(path)).mtimeMs).toBe(mtime);
        });

        it('(b) a stale Local after the tool switched to a different profile is rejected and keeps the newer profile', async () => {
            await manager.setSttConfig(remote); const baseline = manager.getSttConfigRevision();
            await manager.setSttConfig(other); const before = await readFile(path, 'utf8'); io.renames = 0; notifications.length = 0;
            await expect(manager.replaceSttConfig({}, baseline)).rejects.toBeInstanceOf(StaleSttConfigError);
            expect(io.renames).toBe(0); expect(notifications).toEqual([]);
            expect(manager.getSttConfig()).toEqual(other); expect(await readFile(path, 'utf8')).toBe(before);
        });

        it('(c) a stale Remote candidate equal to the newer settings is unchanged', async () => {
            const baseline = manager.getSttConfigRevision();
            await manager.setSttConfig(remote); io.renames = 0;
            await expect(manager.replaceSttConfig({ ...remote }, baseline)).resolves.toBe('unchanged');
            expect(io.renames).toBe(0);
        });

        it('(d) authority is checked before equality and staleness', async () => {
            await manager.setSttConfig(remote); const baseline = manager.getSttConfigRevision();
            await expect(manager.replaceSttConfig(remote, baseline, () => false)).rejects.toThrow('Settings request expired');
            await manager.setSttConfig(other);
            await expect(manager.replaceSttConfig(remote, baseline, () => false)).rejects.toThrow('Settings request expired');
            await expect(manager.replaceSttConfig(other, baseline, () => false)).rejects.toThrow('Settings request expired');
        });

        it('(e) Local with only a valid language saved clears it instead of being a no-op', async () => {
            await writeFile(path, JSON.stringify({ sttLanguage: 'en' }));
            await manager.ensureInitialized(); io.renames = 0;
            await expect(manager.replaceSttConfig({}, 0)).resolves.toBe('saved');
            expect(io.renames).toBe(1); expect(await saved()).not.toHaveProperty('sttLanguage');
        });

        it('(f) an A→B→A change while a form is open is stale for a different candidate', async () => {
            await manager.setSttConfig(remote); const baseline = manager.getSttConfigRevision();
            await manager.setSttConfig(other); await manager.setSttConfig(remote);
            await expect(manager.replaceSttConfig({ ...remote, sttLanguage: 'en' }, baseline)).rejects.toBeInstanceOf(StaleSttConfigError);
            expect(manager.getSttConfig()).toEqual(remote);
        });

        it('compares raw values strictly: blank strings are not equal to unset', async () => {
            await writeFile(path, JSON.stringify({ sttEndpoint: '', sttModel: '', sttEnv: '' }));
            await manager.ensureInitialized();
            await expect(manager.replaceSttConfig({}, 0)).resolves.toBe('saved');
            expect(await saved()).not.toHaveProperty('sttEndpoint');
        });
    });
});
