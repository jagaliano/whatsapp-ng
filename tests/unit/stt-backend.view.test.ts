import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetI18n } from '../../src/i18n.ts';
import { showSttBackendSettings } from '../../src/ui/stt-backend.view.ts';
import { StaleSttConfigError } from '../../src/services/stt-config-validation.ts';
import { withSettingsRequest } from '../../src/ui/whatsapp-settings.view.ts';
import type { SttConfig } from '../../src/services/audio-transcriber.ts';

const remote = { sttEndpoint: 'https://speech.example.test/v1', sttModel: 'fixture-model', sttEnv: 'FIXTURE_STT_KEY' };
const other = { sttEndpoint: 'https://other.example.test/v1', sttModel: 'other-model', sttEnv: 'OTHER_STT_KEY' };
const KEY_SENTINEL = 'sk-synthetic-sentinel-never-shown';
const L = {
    local: 'Local', remote: 'Remote STT', back: 'Back to Advanced speech settings', draftBack: 'Back to Transcription backend',
    endpoint: 'Edit endpoint', model: 'Edit model', env: 'Edit key variable name', language: 'Edit remote language', save: 'Save'
};
const KEYS = ['sttEndpoint', 'sttModel', 'sttEnv', 'sttLanguage'] as const;

type Step = string | ((title: string, options: string[]) => string | undefined);
/** Fake session implementing the replaceSttConfig contract: authority → equality → staleness → commit. */
function setup(selects: Step[], inputs: Array<string | undefined> = [], confirms: boolean[] = [], initial: SttConfig = {}) {
    let config: SttConfig = { ...initial }; let revision = 0; let current = true; const writes: SttConfig[] = [];
    const session = {
        getSttConfig: () => ({ ...config }), getSttConfigRevision: () => revision,
        replaceSttConfig: vi.fn(async (candidate: SttConfig, expected: number, guard: () => boolean = () => true) => {
            if (!guard()) throw new Error('Settings request expired');
            if (KEYS.every(key => config[key] === candidate[key])) return 'unchanged' as const;
            if (expected !== revision) throw new StaleSttConfigError();
            writes.push({ ...candidate }); config = { ...candidate }; revision++; return 'saved' as const;
        })
    };
    const tool = (next: SttConfig) => { config = { ...next }; revision++; };
    const actions = { current: () => current };
    const ctx = { cwd: '/fixture', ui: {
        select: vi.fn(async (title: string, options: string[]) => {
            const step = selects.shift();
            if (step === undefined) return options.at(-1);
            return typeof step === 'function' ? step(title, options) : step;
        }),
        input: vi.fn(async (_title: string, _prefill?: string) => inputs.shift()),
        confirm: vi.fn(async (_title: string, _message: string) => confirms.shift() ?? false),
        notify: vi.fn()
    } };
    const shown = () => [...ctx.ui.select.mock.calls.flatMap(([title, options]) => [title, ...options]),
        ...ctx.ui.input.mock.calls.flatMap(call => call.map(String)), ...ctx.ui.confirm.mock.calls.flat(), ...ctx.ui.notify.mock.calls.map(([text]) => text)].join('\n');
    return { session, actions, ctx, tool, writes, config: () => config, revision: () => revision, expire: () => { current = false; }, shown };
}
const run = (h: ReturnType<typeof setup>) => showSttBackendSettings(h.ctx as any, h.session, h.actions);
const titles = (h: ReturnType<typeof setup>) => h.ctx.ui.select.mock.calls.map(([title]) => title);

beforeEach(() => { resetI18n(); vi.unstubAllEnvs(); vi.stubEnv('WHATSAPP_NG_LOCALE', 'en'); vi.stubEnv('FIXTURE_STT_KEY', KEY_SENTINEL); });

describe('Transcription backend screen (US1)', () => {
    it('shows the state and field rows for a saved Remote STT profile', async () => {
        const h = setup([], [], [], { ...remote, sttLanguage: 'auto' });
        await run(h);
        expect(titles(h)[0]).toBe(['Transcription backend: Remote STT', 'Endpoint: https://speech.example.test/v1', 'Model: fixture-model',
            'Key variable name: FIXTURE_STT_KEY', 'Remote language: auto (provider detection)'].join('\n'));
        expect(h.ctx.ui.select.mock.calls[0][1]).toEqual([L.local, L.remote, L.back]);
    });

    it('shows only the state line for Local with nothing saved', async () => {
        const h = setup([]); await run(h);
        expect(titles(h)[0]).toBe('Transcription backend: Local');
    });

    it('confirms Local with the field count and saves {} once against the baseline', async () => {
        const h = setup([L.local], [], [true], { ...remote, sttLanguage: 'en' });
        await run(h);
        expect(h.ctx.ui.confirm).toHaveBeenCalledOnce();
        expect(h.ctx.ui.confirm.mock.calls[0][1]).toContain('(4 fields)');
        expect(h.ctx.ui.confirm.mock.calls[0][1]).toContain('local transcription language is not changed');
        expect(h.session.replaceSttConfig).toHaveBeenCalledExactlyOnceWith({}, 0, h.actions.current);
        expect(h.config()).toEqual({}); expect(h.ctx.ui.notify).toHaveBeenCalledWith('Transcription backend saved: Local.', 'info');
        expect(titles(h)[1]).toBe('Transcription backend: Local');
    });

    it('declining the Local confirmation saves nothing and does not call the guarded save', async () => {
        const h = setup([L.local], [], [false], remote);
        await run(h);
        expect(h.session.replaceSttConfig).not.toHaveBeenCalled(); expect(h.config()).toEqual(remote);
    });

    it('Local from a Local snapshot skips confirmation but still calls the guarded save; only unchanged gives the no-change notice', async () => {
        const h = setup([L.local]);
        await run(h);
        expect(h.ctx.ui.confirm).not.toHaveBeenCalled();
        expect(h.session.replaceSttConfig).toHaveBeenCalledExactlyOnceWith({}, 0, h.actions.current);
        expect(h.writes).toEqual([]);
        expect(h.ctx.ui.notify).toHaveBeenCalledExactlyOnceWith('Already using Local transcription; nothing changed.', 'info');
    });

    it('Local with a valid language-only value displays Local, shows the language row and clears it', async () => {
        const h = setup([L.local], [], [true], { sttLanguage: 'pt-BR' });
        await run(h);
        expect(titles(h)[0]).toBe('Transcription backend: Local\nEndpoint: not set\nModel: not set\nKey variable name: not set\nRemote language: pt-BR');
        expect(h.ctx.ui.confirm.mock.calls[0][1]).toContain('(1 fields)');
        expect(h.writes).toEqual([{}]);
    });

    it('stale Local regression: screen shows Local, the tool saves Remote STT, Local is rejected and the newer profile is kept', async () => {
        const h = setup([(_title, _options) => { h.tool(other); return L.local; }]);
        await run(h);
        expect(h.session.replaceSttConfig).toHaveBeenCalledExactlyOnceWith({}, 0, h.actions.current);
        expect(h.ctx.ui.confirm).not.toHaveBeenCalled();
        expect(h.writes).toEqual([]); expect(h.config()).toEqual(other); expect(h.revision()).toBe(1);
        expect(h.ctx.ui.notify).toHaveBeenCalledExactlyOnceWith('Transcription settings changed elsewhere; nothing saved. Reopen this entry.', 'warning');
        expect(h.ctx.ui.notify).not.toHaveBeenCalledWith('Already using Local transcription; nothing changed.', 'info');
        expect(titles(h)[1].split('\n')[0]).toBe('Transcription backend: Remote STT');
    });

    it('re-renders with a fresh baseline after a stale rejection so the next Local succeeds', async () => {
        const h = setup([(_title, _options) => { h.tool(other); return L.local; }, L.local], [], [true]);
        await run(h);
        expect(h.session.replaceSttConfig.mock.calls.map(call => call[1])).toEqual([0, 1]);
        expect(h.config()).toEqual({});
    });

    it('switches Local → Remote STT through the draft with exactly one guarded save', async () => {
        const h = setup([L.remote, L.endpoint, L.model, L.env, L.save], [remote.sttEndpoint, remote.sttModel, remote.sttEnv], [true]);
        await run(h);
        expect(h.session.replaceSttConfig).toHaveBeenCalledExactlyOnceWith(remote, 0, h.actions.current);
        expect(h.config()).toEqual(remote);
        expect(h.ctx.ui.notify).toHaveBeenCalledWith('Transcription backend saved: Remote STT.', 'info');
        expect(titles(h).some(title => title.startsWith('Remote STT — not saved until you choose Save'))).toBe(true);
    });

    it('Back from the screen and from the draft leaves everything untouched', async () => {
        const h = setup([L.remote, L.model, L.draftBack, L.back], ['changed-model'], [], remote);
        await run(h);
        expect(h.session.replaceSttConfig).not.toHaveBeenCalled(); expect(h.config()).toEqual(remote);
    });

    it('never asks for or displays a key value', async () => {
        const h = setup([L.remote, L.save], [], [true], remote);
        await run(h);
        expect(h.shown()).not.toContain(KEY_SENTINEL);
        expect(h.ctx.ui.confirm.mock.calls[0][1]).toContain('Saving does not read the key or contact the provider.');
    });
});

describe('expiry through the shared settings request', () => {
    it('expires instead of saving when authority is lost', async () => {
        const h = setup([(_title, _options) => { h.expire(); return L.local; }], [], [], {});
        await withSettingsRequest(h.ctx as any, () => h.actions.current, async (scoped, current) => {
            await showSttBackendSettings(scoped, h.session, { current });
        });
        expect(h.writes).toEqual([]);
        expect(h.ctx.ui.notify).toHaveBeenCalledWith('Settings changed while this menu was open. Reopen /whatsapp.', 'info');
    });
});

describe('Remote STT draft editing (US2)', () => {
    it('editing only the model carries the raw endpoint, env and language byte-for-byte', async () => {
        const saved = { sttEndpoint: ' https://speech.example.test/v1/', sttModel: 'old-model', sttEnv: 'FIXTURE_STT_KEY', sttLanguage: 'en' };
        const h = setup([L.remote, L.model, L.save], ['new-model'], [true], saved);
        await run(h);
        expect(h.writes).toEqual([{ ...saved, sttModel: 'new-model' }]);
        expect(h.shown()).toContain('Endpoint: https://speech.example.test/v1/');
        const endpointInputs = h.ctx.ui.input.mock.calls.filter(([title]) => title.startsWith('Endpoint'));
        expect(endpointInputs).toEqual([]);
    });

    it('never prefills, shows or replaces a hidden runtime-valid model while another field is edited', async () => {
        const model = 'hidden\u001b[31mmodel';
        const saved = { ...remote, sttModel: model };
        const h = setup([L.remote, L.model, L.language, L.save], [undefined, 'fr'], [true], saved);
        await run(h);
        const modelPrompt = h.ctx.ui.input.mock.calls[0];
        expect(modelPrompt[0]).toBe('Model (saved value hidden; Esc keeps it)'); expect(modelPrompt[1]).toBe('');
        expect(h.writes).toEqual([{ ...saved, sttLanguage: 'fr' }]);
        expect(h.shown()).not.toContain('\u001b'); expect(h.shown()).toContain('Model: hidden (contains control characters)');
    });

    it('blank language clears it and auto is accepted', async () => {
        const h = setup([L.remote, L.language, L.save, L.remote, L.language, L.save], ['   ', 'auto'], [true, true], { ...remote, sttLanguage: 'en' });
        await run(h);
        expect(h.writes).toEqual([{ ...remote }, { ...remote, sttLanguage: 'auto' }]);
    });

    it.each([
        ['env', L.env, ' FIXTURE_STT_KEY'],
        ['endpoint', L.endpoint, ' https://speech.example.test/v1'],
        ['model', L.model, ' padded-model '],
        ['endpoint', L.endpoint, ' http://speech.example.test/v1'],
        ['endpoint', L.endpoint, ' https://user:secret@speech.example.test/v1'],
        ['endpoint', L.endpoint, ' https://speech.example.test/v1?key=secret'],
        ['language', L.language, ' en']
    ] as const)('padded %s %j: menu verdict equals the shared classifier, with no trimming', async (field, label, value) => {
        const { classifySttConfig } = await import('../../src/services/stt-config-validation.ts');
        const keys = { endpoint: 'sttEndpoint', model: 'sttModel', env: 'sttEnv', language: 'sttLanguage' } as const;
        const candidate = { ...remote, [keys[field]]: value };
        const expected = classifySttConfig(candidate).kind === 'remote';
        const h = setup([L.remote, label, L.save], [value], [true], remote);
        await run(h);
        if (expected) expect(h.writes).toEqual([candidate]);
        else {
            expect(h.writes).toEqual([]); expect(h.config()).toEqual(remote);
            expect(h.ctx.ui.notify).toHaveBeenCalledWith(expect.stringMatching(/^Invalid .+; draft unchanged\.$/), 'error');
        }
        expect(h.shown()).not.toContain('secret');
    });

    it('whitespace-only required input leaves the field empty and Save reports it missing', async () => {
        const h = setup([L.remote, L.env, L.save], ['   '], [], remote);
        await run(h);
        expect(h.session.replaceSttConfig).not.toHaveBeenCalled();
        expect(h.ctx.ui.notify).toHaveBeenCalledWith('Incomplete: key variable name. Nothing saved.', 'error');
    });

    it('an all-blank Save is incomplete, never a Local reset', async () => {
        const h = setup([L.remote, L.save], [], [], { sttLanguage: 'en' });
        await run(h);
        expect(h.session.replaceSttConfig).not.toHaveBeenCalled(); expect(h.config()).toEqual({ sttLanguage: 'en' });
        expect(h.ctx.ui.notify).toHaveBeenCalledWith('Incomplete: endpoint, model, key variable name. Nothing saved.', 'error');
    });

    it('a rejected field names the field and leaves the draft unchanged', async () => {
        const h = setup([L.remote, L.env, L.save], ['bad name'], [true], remote);
        await run(h);
        expect(h.ctx.ui.notify).toHaveBeenCalledWith('Invalid key variable name; draft unchanged.', 'error');
        expect(h.ctx.ui.notify).toHaveBeenCalledWith('No change; settings already match.', 'info');
        expect(h.writes).toEqual([]);
    });

    it('the confirmation only promises that saving reads no key and contacts no provider', async () => {
        const h = setup([L.remote, L.save], [], [false], remote);
        await run(h);
        const message = h.ctx.ui.confirm.mock.calls[0][1];
        expect(message).toContain('Saving does not read the key or contact the provider.');
        expect(message).not.toMatch(/only|transcrib|voice note/i); expect(message).toContain('Key variable name: FIXTURE_STT_KEY');
        expect(h.shown()).not.toContain(KEY_SENTINEL);
    });
});

describe('display safety for saved settings (US2)', () => {
    it.each([
        ['endpoint with credentials', { sttEndpoint: 'https://user:secret@speech.example.test/v1' }, 'Endpoint: invalid'],
        ['endpoint with query', { sttEndpoint: 'https://speech.example.test/v1?secret=1' }, 'Endpoint: invalid'],
        ['plain http without opt-in', { sttEndpoint: 'http://secret.example.test/v1' }, 'Endpoint: invalid'],
        ['env with control character', { sttEnv: 'SECRET\u001bKEY' }, 'Key variable name: invalid'],
        ['env with space', { sttEnv: 'SECRET KEY' }, 'Key variable name: invalid'],
        ['bad language', { sttLanguage: 'secret-language-value' }, 'Remote language: invalid'],
        ['model with CR', { sttModel: 'secret\rmodel' }, 'Model: invalid'],
        ['over-length model', { sttModel: 'secret'.repeat(50) }, 'Model: invalid']
    ])('(a) %s is invalid by name only and preserved until a valid Save or Local', async (_name, patch, row) => {
        const saved = { ...remote, ...patch };
        const h = setup([L.remote, L.draftBack], [], [], saved);
        await run(h);
        expect(titles(h)[0].split('\n')[0]).toBe('Transcription backend: Invalid Remote STT configuration');
        expect(titles(h)[0]).toContain(row);
        expect(h.shown()).not.toContain('secret'); expect(h.shown()).not.toContain('\u001b'); expect(h.shown()).not.toContain('\r');
        expect(h.config()).toEqual(saved); expect(h.session.replaceSttConfig).not.toHaveBeenCalled();
        const draftTitle = titles(h).find(title => title.startsWith('Remote STT —'))!;
        expect(draftTitle).toContain(row.replace('invalid', row.startsWith('Remote language') ? 'not set (provider detection)' : 'not set'));
    });

    it('(a) an invalid saved field must be re-entered before Save', async () => {
        const saved = { ...remote, sttEnv: 'bad name' };
        const h = setup([L.remote, L.save, L.env, L.save], ['NEW_KEY'], [true], saved);
        await run(h);
        expect(h.ctx.ui.notify).toHaveBeenCalledWith('Incomplete: key variable name. Nothing saved.', 'error');
        expect(h.writes).toEqual([{ ...remote, sttEnv: 'NEW_KEY' }]);
    });

    it('(b) a runtime-valid display-unsafe model keeps the Remote STT label, is hidden and keeps its raw bytes', async () => {
        for (const model of ['m\u001bodel', 'm\u0085odel', 'tab\tmodel']) {
            const saved = { ...remote, sttModel: model };
            const h = setup([L.remote, L.language, L.save], ['en'], [true], saved);
            await run(h);
            expect(titles(h)[0].split('\n')[0]).toBe('Transcription backend: Remote STT');
            expect(titles(h)[0]).toContain('Model: hidden (contains control characters)');
            expect(h.shown()).not.toContain(model);
            expect(h.ctx.ui.confirm.mock.calls[0][1]).toContain('Model: hidden (contains control characters)');
            expect(h.writes).toEqual([{ ...saved, sttLanguage: 'en' }]);
        }
    });
});

const FAILED = 'Could not apply this voice action. Check values, connection and permissions, then retry from a fresh menu. No automatic resend.';
const EXPIRED = 'Settings changed while this menu was open. Reopen /whatsapp.';
const wrapped = (h: ReturnType<typeof setup>) => withSettingsRequest(h.ctx as any, () => h.actions.current, async (scoped, current) => {
    await showSttBackendSettings(scoped, h.session, { current });
});

describe('cancel, failure and expiry leave configuration untouched (US4)', () => {
    it.each([
        ['Back on the screen', [L.back], [], []],
        ['Esc on the screen', [() => undefined], [], []],
        ['Back from the draft after edits', [L.remote, L.endpoint, L.draftBack, L.back], [other.sttEndpoint], []],
        ['Esc from the draft', [L.remote, L.model, () => undefined, L.back], ['changed-model'], []],
        ['cancelled field input', [L.remote, L.endpoint, L.draftBack, L.back], [undefined], []],
        ['declined Remote confirmation', [L.remote, L.model, L.save, L.draftBack, L.back], ['changed-model'], [false]],
        ['declined Local confirmation', [L.local, L.back], [], [false]],
        ['invalid field input', [L.remote, L.endpoint, L.draftBack, L.back], ['https://user:pw@speech.example.test/v1'], []]
    ] as Array<[string, Step[], Array<string | undefined>, boolean[]]>)('%s never calls the guarded save', async (_name, selects, inputs, confirms) => {
        const h = setup(selects, inputs, confirms, remote);
        await run(h);
        expect(h.session.replaceSttConfig).not.toHaveBeenCalled(); expect(h.config()).toEqual(remote); expect(h.revision()).toBe(0);
    });

    it('Esc inside the shared settings request closes quietly without saving or an expiry notice', async () => {
        const h = setup([L.remote, L.model, () => undefined], ['changed-model'], [], remote);
        await wrapped(h);
        expect(h.session.replaceSttConfig).not.toHaveBeenCalled(); expect(h.config()).toEqual(remote);
        expect(h.ctx.ui.notify).not.toHaveBeenCalledWith(EXPIRED, 'info');
    });

    it('a failed write reports a generic failure, changes nothing and returns to a rendered screen', async () => {
        const h = setup([L.remote, L.model, L.save], ['changed-model'], [true], remote);
        h.session.replaceSttConfig.mockRejectedValueOnce(new Error('EIO: synthetic write failure'));
        await run(h);
        expect(h.session.replaceSttConfig).toHaveBeenCalledOnce();
        expect(h.ctx.ui.notify).toHaveBeenCalledWith(FAILED, 'error');
        expect(h.shown()).not.toContain('EIO');
        expect(h.config()).toEqual(remote); expect(h.revision()).toBe(0); expect(h.writes).toEqual([]);
        expect(titles(h).at(-1)!.split('\n')[0]).toBe('Transcription backend: Remote STT');
    });

    it('authority lost during the guarded save expires the request: nothing saved, one notice, no further menu', async () => {
        const h = setup([L.remote, L.model, L.save, L.back], ['changed-model'], [true], remote);
        const replace = h.session.replaceSttConfig.getMockImplementation()!;
        h.session.replaceSttConfig.mockImplementationOnce(async (...args) => { h.expire(); return replace(...args); });
        await wrapped(h);
        const selectsBefore = h.ctx.ui.select.mock.calls.length;
        expect(h.writes).toEqual([]); expect(h.config()).toEqual(remote);
        expect(h.ctx.ui.notify.mock.calls.filter(([text]) => text === EXPIRED)).toHaveLength(1);
        expect(h.ctx.ui.notify).not.toHaveBeenCalledWith(FAILED, 'error');
        // Back is never offered again: the expired request does not renew by re-rendering.
        expect(h.ctx.ui.select).toHaveBeenCalledTimes(selectsBefore);
        expect(titles(h).filter(title => title.startsWith('Transcription backend'))).toHaveLength(1);
    });

    it('authority lost while a confirmation is open expires without calling the guarded save', async () => {
        const h = setup([L.local], [], [], remote);
        h.ctx.ui.confirm.mockImplementationOnce(async () => { h.expire(); return true; });
        await wrapped(h);
        expect(h.session.replaceSttConfig).not.toHaveBeenCalled(); expect(h.config()).toEqual(remote);
        expect(h.ctx.ui.notify.mock.calls.filter(([text]) => text === EXPIRED)).toHaveLength(1);
    });
});

describe('stale and no-op outcomes at the view (US4)', () => {
    it('Local confirmed after the tool already cleared the settings reports no change, not stale, with no write', async () => {
        const h = setup([L.local], [], [], remote);
        h.ctx.ui.confirm.mockImplementationOnce(async () => { h.tool({}); return true; });
        await run(h);
        expect(h.session.replaceSttConfig).toHaveBeenCalledExactlyOnceWith({}, 0, h.actions.current);
        expect(h.writes).toEqual([]); expect(h.revision()).toBe(1);
        expect(h.ctx.ui.notify).toHaveBeenCalledExactlyOnceWith('Already using Local transcription; nothing changed.', 'info');
    });

    it('Local confirmed after the tool saved a different profile is stale: newer profile kept, fresh screen and baseline', async () => {
        const h = setup([L.local, L.local], [], [true], remote);
        h.ctx.ui.confirm.mockImplementationOnce(async () => { h.tool(other); return true; });
        await run(h);
        expect(h.ctx.ui.notify).toHaveBeenCalledWith('Transcription settings changed elsewhere; nothing saved. Reopen this entry.', 'warning');
        expect(h.session.replaceSttConfig.mock.calls.map(call => call[1])).toEqual([0, 1]);
        // The re-render shows the tool's newer profile, not the form-open snapshot.
        expect(titles(h)[1]).toContain(`Endpoint: ${other.sttEndpoint}`);
        expect(h.writes).toEqual([{}]);
    });

    it('a stale Remote form cannot restore a superseded endpoint', async () => {
        const newer = { ...remote, sttEndpoint: 'https://newer.example.test/v1' };
        const h = setup([L.remote, L.model, (_title, _options) => { h.tool(newer); return L.save; }, L.back], ['changed-model'], [true], remote);
        await run(h);
        expect(h.session.replaceSttConfig).toHaveBeenCalledExactlyOnceWith({ ...remote, sttModel: 'changed-model' }, 0, h.actions.current);
        expect(h.config()).toEqual(newer); expect(h.writes).toEqual([]);
        expect(h.ctx.ui.notify).toHaveBeenCalledWith('Transcription settings changed elsewhere; nothing saved. Reopen this entry.', 'warning');
        expect(titles(h).at(-1)).toContain('Endpoint: https://newer.example.test/v1');
    });

    it('an identical Remote candidate reports no change with no write', async () => {
        const h = setup([L.remote, L.save], [], [true], remote);
        await run(h);
        expect(h.session.replaceSttConfig).toHaveBeenCalledExactlyOnceWith(remote, 0, h.actions.current);
        expect(h.writes).toEqual([]); expect(h.revision()).toBe(0);
        expect(h.ctx.ui.notify).toHaveBeenCalledExactlyOnceWith('No change; settings already match.', 'info');
    });
});
