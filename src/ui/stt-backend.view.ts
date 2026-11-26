import type { ExtensionCommandContext } from '@mariozechner/pi-coding-agent';
import type { SttConfig } from '../services/audio-transcriber.js';
import {
    buildRemoteCandidate, describeSttConfig, isSttFieldInputValid, StaleSttConfigError, STT_FIELDS,
    type RemoteSttDraft, type SttBackendDescription, type SttBackendKind, type SttField
} from '../services/stt-config-validation.js';
import { t } from '../i18n.js';
import { expireSettingsRequest, isSettingsClosed } from './whatsapp-settings.view.js';

/** Narrow session port: the menu never reads environment values or the API key. */
export interface SttSettingsSession {
    getSttConfig(): SttConfig;
    getSttConfigRevision(): number;
    replaceSttConfig(candidate: SttConfig, expectedRevision: number, current?: () => boolean): Promise<'saved' | 'unchanged'>;
}
export interface SttSettingsActions { current(): boolean }

type Key = Parameters<typeof t>[0];
const STATE_KEYS: Record<SttBackendKind, Key> = { local: 'voice.sttStateLocal', remote: 'voice.sttStateRemote', invalid: 'voice.sttStateInvalid' };
const ROW_KEYS: Record<SttField, Key> = { endpoint: 'voice.sttEndpointRow', model: 'voice.sttModelRow', env: 'voice.sttEnvRow', language: 'voice.sttLanguageRow' };
const EDIT_KEYS: Record<SttField, Key> = { endpoint: 'voice.sttEditEndpoint', model: 'voice.sttEditModel', env: 'voice.sttEditEnv', language: 'voice.sttEditLanguage' };
const PROMPT_KEYS: Record<SttField, Key> = { endpoint: 'voice.sttEndpointPrompt', model: 'voice.sttModelPrompt', env: 'voice.sttEnvPrompt', language: 'voice.sttLanguagePrompt' };
const NAME_KEYS: Record<SttField, Key> = { endpoint: 'voice.sttFieldEndpoint', model: 'voice.sttFieldModel', env: 'voice.sttFieldEnv', language: 'voice.sttFieldLanguage' };
const RAW_KEYS: Record<SttField, keyof SttConfig> = { endpoint: 'sttEndpoint', model: 'sttModel', env: 'sttEnv', language: 'sttLanguage' };

export const sttStateLabel = (kind: SttBackendKind): string => t(STATE_KEYS[kind]);
/** Advanced-list entry label; recomputed on every render (FR-002). */
export const sttBackendEntryLabel = (config: SttConfig): string => t('voice.sttBackendEntry', { state: sttStateLabel(describeSttConfig(config).kind) });

const fieldNames = (fields: readonly SttField[]) => fields.map(field => t(NAME_KEYS[field])).join(', ');

function rowValue(description: SttBackendDescription, field: SttField): string {
    const state = description.fields[field];
    if (state.state === 'unset') return t(field === 'language' ? 'voice.sttLanguageUnset' : 'voice.sttNotSet');
    if (state.state === 'invalid') return t('voice.sttInvalidValue');
    if (state.hidden) return t('voice.sttHidden');
    return field === 'language' && state.display === 'auto' ? t('voice.sttLanguageAuto') : state.display;
}
const rows = (description: SttBackendDescription) => STT_FIELDS.map(field => t(ROW_KEYS[field], { value: rowValue(description, field) }));

function screenTitle(description: SttBackendDescription): string {
    const head = t('voice.sttBackendEntry', { state: sttStateLabel(description.kind) });
    const detailed = description.kind !== 'local' || description.fields.language.state === 'valid';
    return detailed ? [head, ...rows(description)].join('\n') : head;
}

const draftConfig = (draft: RemoteSttDraft): SttConfig => ({ sttEndpoint: draft.endpoint, sttModel: draft.model, sttEnv: draft.env, sttLanguage: draft.language });

/** Only invoked from terminal /whatsapp → Voice → Advanced speech settings. */
export async function showSttBackendSettings(ctx: ExtensionCommandContext, session: SttSettingsSession, actions: SttSettingsActions): Promise<void> {
    const local = sttStateLabel('local'); const remote = sttStateLabel('remote'); const back = t('menu.back.voiceAdvanced');

    /** Every proceeding save goes through the guarded session call; only its result decides the notice. */
    const commit = async (candidate: SttConfig, baseline: number): Promise<void> => {
        try {
            const result = await session.replaceSttConfig(candidate, baseline, actions.current);
            if (result === 'unchanged') ctx.ui.notify(t(candidate.sttEndpoint === undefined ? 'voice.sttAlreadyLocal' : 'voice.sttUnchanged'), 'info');
            else ctx.ui.notify(t('voice.sttSaved', { state: sttStateLabel(describeSttConfig(candidate).kind) }), 'info');
        } catch (error) {
            if (isSettingsClosed(error) || !actions.current()) expireSettingsRequest();
            if (error instanceof StaleSttConfigError) { ctx.ui.notify(t('voice.sttStale'), 'warning'); return; }
            ctx.ui.notify(t('voice.failed'), 'error');
        }
    };

    const editRemote = async (saved: SttConfig, description: SttBackendDescription, baseline: number): Promise<void> => {
        // Untouched valid fields carry their raw saved bytes; invalid or unset fields start empty.
        const draft: RemoteSttDraft = {};
        for (const field of STT_FIELDS) if (description.fields[field].state === 'valid') draft[field] = saved[RAW_KEYS[field]] as string;
        const edits = STT_FIELDS.map(field => t(EDIT_KEYS[field])); const save = t('voice.sttSave'); const draftBack = t('menu.back.sttBackend');
        while (actions.current()) {
            const current = describeSttConfig(draftConfig(draft));
            const selected = await ctx.ui.select([t('voice.sttDraftTitle'), ...rows(current)].join('\n'), [...edits, save, draftBack]);
            const field = STT_FIELDS[edits.indexOf(selected ?? '')];
            if (field) {
                const state = current.fields[field];
                const prompt = state.state === 'valid' && state.hidden ? t('voice.sttHiddenPrompt', { prompt: t(PROMPT_KEYS[field]) }) : t(PROMPT_KEYS[field]);
                const input = await ctx.ui.input(prompt, state.state === 'valid' ? state.prefill ?? '' : '');
                if (input === undefined) continue;
                // Blank clears; anything else is validated and stored verbatim (never trimmed).
                if (!input.trim()) { delete draft[field]; continue; }
                if (!isSttFieldInputValid(field, input)) { ctx.ui.notify(t('voice.sttFieldInvalid', { field: t(NAME_KEYS[field]) }), 'error'); continue; }
                draft[field] = input;
                continue;
            }
            if (selected !== save) return;
            const candidate = buildRemoteCandidate(draft);
            if (!candidate.ok) {
                if (candidate.missing.length) ctx.ui.notify(t('voice.sttIncomplete', { fields: fieldNames(candidate.missing) }), 'error');
                if (candidate.invalid.length) ctx.ui.notify(t('voice.sttInvalidFields', { fields: fieldNames(candidate.invalid) }), 'error');
                continue;
            }
            if (!await ctx.ui.confirm(t('voice.sttRemoteConfirmTitle'), [...rows(describeSttConfig(candidate.config)), '', t('voice.sttNoKeyRead')].join('\n'))) continue;
            await commit(candidate.config, baseline);
            return;
        }
    };

    while (actions.current()) {
        const saved = session.getSttConfig(); const baseline = session.getSttConfigRevision();
        const description = describeSttConfig(saved);
        const selected = await ctx.ui.select(screenTitle(description), [local, remote, back]);
        try {
            if (selected === local) {
                // The snapshot decides only whether to confirm; the guarded save always runs.
                if (description.hasRemoteFields) {
                    const count = STT_FIELDS.filter(field => saved[RAW_KEYS[field]] !== undefined).length;
                    if (!await ctx.ui.confirm(t('voice.sttLocalConfirmTitle'), t('voice.sttLocalConfirm', { count }))) continue;
                }
                await commit({}, baseline);
            } else if (selected === remote) await editRemote(saved, description, baseline);
            else return;
        } catch (error) { if (isSettingsClosed(error)) throw error; ctx.ui.notify(t('voice.failed'), 'error'); }
    }
}
