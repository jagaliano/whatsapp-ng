import type { SttConfig } from './audio-transcriber.js';
import { allowsPlainHttp } from './endpoint-policy.js';
import { isSttLanguageSyntax } from './local-stt-options.js';

/** Remote STT fields in display/report order. */
export type SttField = 'endpoint' | 'model' | 'env' | 'language';
export type SttBackendKind = 'local' | 'remote' | 'invalid';
export type SttFieldState = { state: 'unset' } | { state: 'invalid' } | { state: 'valid'; display: string; hidden: boolean; prefill?: string };
export interface SttClassification { kind: SttBackendKind; fields: Record<SttField, 'unset' | 'valid' | 'invalid'> }
export interface SttBackendDescription {
    kind: SttBackendKind;
    /** Any raw field present, including '' or a valid language-only value. */
    hasRemoteFields: boolean;
    fields: Record<SttField, SttFieldState>;
    /** Field names only; values are never echoed. */
    invalidFields: SttField[];
}
/** Raw menu draft values; never display text and never trimmed. */
export interface RemoteSttDraft { endpoint?: string; model?: string; env?: string; language?: string }
export type RemoteCandidateResult = { ok: true; config: SttConfig } | { ok: false; missing: SttField[]; invalid: SttField[] };

/** Saved STT settings changed after a terminal form captured its baseline; nothing was written. */
export class StaleSttConfigError extends Error {
    constructor() { super('Transcription settings changed elsewhere'); this.name = 'StaleSttConfigError'; }
}

export const STT_FIELDS: readonly SttField[] = ['endpoint', 'model', 'env', 'language'];
const REQUIRED: readonly SttField[] = ['endpoint', 'model', 'env'];
const KEYS: Record<SttField, keyof SttConfig> = { endpoint: 'sttEndpoint', model: 'sttModel', env: 'sttEnv', language: 'sttLanguage' };
/** C0, DEL and C1 controls are never rendered or prefilled. */
function hasControlCharacter(value: string): boolean {
    for (const character of value) {
        const code = character.codePointAt(0)!;
        if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
    }
    return false;
}

function parseEndpoint(value: unknown): URL | undefined {
    if (typeof value !== 'string' || value.length > 2048) return undefined;
    let endpoint: URL;
    try { endpoint = new URL(value); } catch { return undefined; }
    if (!allowsPlainHttp(endpoint) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) return undefined;
    return endpoint;
}

/** Per-field runtime predicates, identical to the transcriber factory's rules. */
function isValid(field: SttField, value: unknown): boolean {
    switch (field) {
        case 'endpoint': return parseEndpoint(value) !== undefined;
        case 'model': return typeof value === 'string' && !!value.trim() && value.length <= 256 && !/[\r\n\0]/.test(value);
        case 'env': return typeof value === 'string' && value.length <= 128 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(value);
        case 'language': return value === undefined || value === '' || isSttLanguageSyntax(value);
    }
}

const isBlank = (value: unknown) => value === undefined || value === '';

/** One typed field, verbatim; used by the menu before a value enters the draft. */
export function isSttFieldInputValid(field: SttField, value: string): boolean {
    return isValid(field, value);
}

/** Complete STT validation shared by the runtime factory and the terminal menu. */
export function classifySttConfig(config: SttConfig): SttClassification {
    const raw = config as Record<keyof SttConfig, unknown>;
    const fields = Object.fromEntries(STT_FIELDS.map(field => {
        const value = raw[KEYS[field]];
        if (isBlank(value)) return [field, 'unset'];
        return [field, isValid(field, value) ? 'valid' : 'invalid'];
    })) as SttClassification['fields'];
    if (fields.language === 'invalid') return { kind: 'invalid', fields };
    if (REQUIRED.every(field => isBlank(raw[KEYS[field]]))) return { kind: 'local', fields };
    return { kind: REQUIRED.every(field => fields[field] === 'valid') ? 'remote' : 'invalid', fields };
}

/** Display-safe description; display text is never converted back into a draft value. */
export function describeSttConfig(config: SttConfig): SttBackendDescription {
    const raw = config as Record<keyof SttConfig, unknown>;
    const classification = classifySttConfig(config);
    const fields = Object.fromEntries(STT_FIELDS.map(field => {
        const state = classification.fields[field];
        if (state !== 'valid') return [field, { state }];
        const value = raw[KEYS[field]] as string;
        const safe = !hasControlCharacter(value);
        if (field === 'endpoint') {
            const endpoint = parseEndpoint(value)!;
            return [field, { state, display: endpoint.origin + endpoint.pathname, hidden: false, ...(safe ? { prefill: value } : {}) }];
        }
        return [field, safe ? { state, display: value, hidden: false, prefill: value } : { state, display: '', hidden: true }];
    })) as Record<SttField, SttFieldState>;
    return {
        kind: classification.kind,
        hasRemoteFields: STT_FIELDS.some(field => raw[KEYS[field]] !== undefined),
        fields,
        invalidFields: STT_FIELDS.filter(field => classification.fields[field] === 'invalid')
    };
}

/** Builds a complete Remote STT candidate from raw draft values without trimming or normalization. */
export function buildRemoteCandidate(draft: RemoteSttDraft): RemoteCandidateResult {
    const config: SttConfig = { sttEndpoint: draft.endpoint, sttModel: draft.model, sttEnv: draft.env, ...(draft.language === undefined ? {} : { sttLanguage: draft.language }) };
    const missing = REQUIRED.filter(field => draft[field] === undefined);
    const classification = classifySttConfig(config);
    const invalid = STT_FIELDS.filter(field => classification.fields[field] === 'invalid');
    if (missing.length || invalid.length || classification.kind !== 'remote') return { ok: false, missing, invalid };
    return { ok: true, config: { sttEndpoint: draft.endpoint, sttModel: draft.model, sttEnv: draft.env, ...(draft.language === undefined ? {} : { sttLanguage: draft.language }) } };
}
