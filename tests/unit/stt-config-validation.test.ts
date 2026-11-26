import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildRemoteCandidate, classifySttConfig, describeSttConfig, isSttFieldInputValid } from '../../src/services/stt-config-validation.js';
import type { SttConfig } from '../../src/services/audio-transcriber.js';

const valid = { sttEndpoint: 'https://speech.example.test/openai/v1/', sttModel: 'fixture-model', sttEnv: 'FIXTURE_STT_KEY' };
const json = (value: unknown) => value as string;

afterEach(() => vi.unstubAllEnvs());

describe('classifySttConfig', () => {
    it.each([
        ['nothing saved', {}, 'local', false],
        ['valid language only', { sttLanguage: 'pt-BR' }, 'local', true],
        ['auto language only', { sttLanguage: 'auto' }, 'local', true],
        ['invalid language only', { sttLanguage: 'Portuguese' }, 'invalid', true],
        ['blank strings only', { sttEndpoint: '', sttModel: '', sttEnv: '' }, 'local', true],
        ['blank language only', { sttLanguage: '' }, 'local', true],
        ['partial profile', { sttEndpoint: valid.sttEndpoint }, 'invalid', true],
        ['complete profile', valid, 'remote', true],
        ['complete profile with invalid language', { ...valid, sttLanguage: 'english' }, 'invalid', true]
    ] as const)('%s → %s', (_name, config, kind, hasRemoteFields) => {
        expect(classifySttConfig(config as SttConfig).kind).toBe(kind);
        expect(describeSttConfig(config as SttConfig).hasRemoteFields).toBe(hasRemoteFields);
    });

    it.each([
        ['non-string endpoint', { sttEndpoint: json(42) }, 'endpoint'],
        ['null endpoint', { sttEndpoint: json(null) }, 'endpoint'],
        ['unparseable endpoint', { sttEndpoint: 'not a url' }, 'endpoint'],
        ['credentials', { sttEndpoint: 'https://user:secret@speech.example.test/v1' }, 'endpoint'],
        ['query', { sttEndpoint: 'https://speech.example.test/v1?key=secret' }, 'endpoint'],
        ['fragment', { sttEndpoint: 'https://speech.example.test/v1#x' }, 'endpoint'],
        ['plain http without opt-in', { sttEndpoint: 'http://speech.example.test/v1' }, 'endpoint'],
        ['over-length endpoint', { sttEndpoint: 'https://speech.example.test/' + 'a'.repeat(2048) }, 'endpoint'],
        ['blank model', { sttModel: '   ' }, 'model'],
        ['model with newline', { sttModel: 'a\nb' }, 'model'],
        ['model with NUL', { sttModel: 'a\0b' }, 'model'],
        ['over-length model', { sttModel: 'm'.repeat(257) }, 'model'],
        ['env with space', { sttEnv: ' KEY' }, 'env'],
        ['env with control', { sttEnv: 'KEY\u001b' }, 'env'],
        ['env starting with digit', { sttEnv: '1KEY' }, 'env'],
        ['over-length env', { sttEnv: 'K'.repeat(129) }, 'env'],
        ['bad language', { sttLanguage: ' en' }, 'language']
    ] as const)('rejects %s by field name only', (_name, patch, field) => {
        const config = { ...valid, ...patch } as SttConfig;
        expect(classifySttConfig(config).kind).toBe('invalid');
        const description = describeSttConfig(config);
        expect(description.invalidFields).toContain(field);
        expect(description.fields[field]).toEqual({ state: 'invalid' });
        expect(JSON.stringify(description)).not.toContain('secret');
    });

    it('honours the plain-HTTP opt-in and loopback exactly as the runtime does', () => {
        vi.stubEnv('WHATSAPP_NG_ALLOW_PLAIN_HTTP', '');
        expect(classifySttConfig({ ...valid, sttEndpoint: 'http://127.0.0.1:8096/v1' }).kind).toBe('remote');
        expect(classifySttConfig({ ...valid, sttEndpoint: 'http://speech.example.test/v1' }).kind).toBe('invalid');
        vi.stubEnv('WHATSAPP_NG_ALLOW_PLAIN_HTTP', '1');
        expect(classifySttConfig({ ...valid, sttEndpoint: 'http://speech.example.test/v1' }).kind).toBe('remote');
    });

    it('accepts runtime-valid padded endpoint and model values verbatim', () => {
        expect(classifySttConfig({ ...valid, sttEndpoint: ' https://speech.example.test/v1' }).kind).toBe('remote');
        expect(classifySttConfig({ ...valid, sttModel: ' padded-model ' }).kind).toBe('remote');
        expect(classifySttConfig({ ...valid, sttLanguage: 'auto' }).kind).toBe('remote');
    });
});

describe('describeSttConfig display safety', () => {
    it('shows only origin and path for a valid endpoint and keeps safe raw values as prefills', () => {
        const description = describeSttConfig({ ...valid, sttLanguage: 'en' });
        expect(description.kind).toBe('remote');
        expect(description.fields.endpoint).toEqual({ state: 'valid', display: 'https://speech.example.test/openai/v1/', hidden: false, prefill: valid.sttEndpoint });
        expect(description.fields.model).toEqual({ state: 'valid', display: 'fixture-model', hidden: false, prefill: 'fixture-model' });
        expect(description.fields.env).toEqual({ state: 'valid', display: 'FIXTURE_STT_KEY', hidden: false, prefill: 'FIXTURE_STT_KEY' });
        expect(description.fields.language).toEqual({ state: 'valid', display: 'en', hidden: false, prefill: 'en' });
        expect(description.invalidFields).toEqual([]);
    });

    it('hides a runtime-valid model containing display-unsafe control characters without marking it invalid', () => {
        for (const model of ['model\u001b[31m', 'model\u0085x', 'tab\tmodel', 'del\u007f']) {
            const description = describeSttConfig({ ...valid, sttModel: model });
            expect(description.kind).toBe('remote');
            expect(description.fields.model).toEqual({ state: 'valid', display: '', hidden: true });
            expect(JSON.stringify(description)).not.toContain(JSON.stringify(model).slice(1, -1));
        }
    });

    it('does not prefill a raw endpoint that contains control characters even though the URL parser accepts it', () => {
        const description = describeSttConfig({ ...valid, sttEndpoint: 'https://speech.example.test/v\t1' });
        expect(description.kind).toBe('remote');
        expect(description.fields.endpoint).toMatchObject({ state: 'valid', hidden: false });
        expect(description.fields.endpoint).not.toHaveProperty('prefill');
    });

    it('treats unset and blank fields as not set', () => {
        const description = describeSttConfig({ sttEndpoint: '', sttLanguage: 'auto' });
        expect(description.fields.endpoint).toEqual({ state: 'unset' });
        expect(description.fields.model).toEqual({ state: 'unset' });
        expect(description.fields.language).toMatchObject({ state: 'valid', display: 'auto' });
    });
});

describe('isSttFieldInputValid', () => {
    it('validates one typed field verbatim without trimming', () => {
        expect(isSttFieldInputValid('env', 'FIXTURE_KEY')).toBe(true);
        expect(isSttFieldInputValid('env', ' FIXTURE_KEY')).toBe(false);
        expect(isSttFieldInputValid('endpoint', ' https://speech.example.test/v1')).toBe(true);
        expect(isSttFieldInputValid('endpoint', 'https://user:pw@speech.example.test/v1')).toBe(false);
        expect(isSttFieldInputValid('model', ' padded ')).toBe(true);
        expect(isSttFieldInputValid('language', 'auto')).toBe(true);
        expect(isSttFieldInputValid('language', ' en')).toBe(false);
    });
});

describe('buildRemoteCandidate', () => {
    it('returns the raw values verbatim when complete and valid', () => {
        const draft = { endpoint: ' https://speech.example.test/v1', model: ' padded ', env: 'FIXTURE_KEY', language: 'auto' };
        expect(buildRemoteCandidate(draft)).toEqual({ ok: true, config: { sttEndpoint: ' https://speech.example.test/v1', sttModel: ' padded ', sttEnv: 'FIXTURE_KEY', sttLanguage: 'auto' } });
        expect(buildRemoteCandidate({ endpoint: valid.sttEndpoint, model: valid.sttModel, env: valid.sttEnv })).toEqual({ ok: true, config: valid });
    });

    it('reports missing required fields and never treats an all-blank draft as Local', () => {
        expect(buildRemoteCandidate({})).toEqual({ ok: false, missing: ['endpoint', 'model', 'env'], invalid: [] });
        expect(buildRemoteCandidate({ language: 'en' })).toEqual({ ok: false, missing: ['endpoint', 'model', 'env'], invalid: [] });
        expect(buildRemoteCandidate({ endpoint: valid.sttEndpoint, env: ' KEY' })).toEqual({ ok: false, missing: ['model'], invalid: ['env'] });
    });

    it('reports invalid fields by name only', () => {
        const result = buildRemoteCandidate({ endpoint: 'https://u:secret@speech.example.test/v1', model: 'm', env: ' KEY' });
        expect(result).toEqual({ ok: false, missing: [], invalid: ['endpoint', 'env'] });
        expect(JSON.stringify(result)).not.toContain('secret');
    });
});

describe('module boundaries', () => {
    it('does not import the transcriber factory', () => {
        const source = readFileSync(new URL('../../src/services/stt-config-validation.ts', import.meta.url), 'utf8');
        expect(source).not.toMatch(/remote-audio\.transcriber/);
        expect([...source.matchAll(/from '([^']+)'/g)].map(match => match[1]).sort()).toEqual(['./audio-transcriber.js', './endpoint-policy.js', './local-stt-options.js']);
    });
});
