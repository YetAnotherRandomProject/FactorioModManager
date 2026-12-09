/**
 * Réglages des mods et apports des mods à la carte, lus par le serveur avec `--dump-data`
 * (voir crates/fmm-server/src/modinfo.rs).
 */
import { api } from './live.svelte.ts';
import { i18n } from '#lib/i18n/index.ts';

export type SettingScope = 'startup' | 'runtime-global' | 'runtime-per-user';
export type SettingKind = 'bool' | 'int' | 'double' | 'string' | 'color';
export interface Color {
	r: number;
	g: number;
	b: number;
	a?: number;
}
export type SettingValue = boolean | number | string | Color;
/** Texte par langue (`en`, `fr`). */
export type Loc = Record<string, string>;

export interface SettingDef {
	name: string;
	kind: SettingKind;
	scope: SettingScope;
	default: SettingValue;
	min?: number;
	max?: number;
	allowed?: (string | number)[];
	allow_blank: boolean;
	hidden: boolean;
	order: string;
	mod_name: string | null;
	label: Loc;
	description: Loc;
	values?: Record<string, Loc>;
}

export interface AutoplaceDef {
	name: string;
	category: string;
	richness: boolean;
	order: string;
	mod_name: string | null;
	label: Loc;
	planets: string[];
}

export interface PresetDef {
	name: string;
	order: string;
	default: boolean;
	basic: Record<string, unknown> | null;
	advanced: Record<string, unknown> | null;
	mod_name: string | null;
	label: Loc;
	description: Loc;
}

export interface PlanetDef {
	name: string;
	order: string;
	mod_name: string | null;
	label: Loc;
}

export interface Inspection {
	key: string;
	version: string;
	settings: SettingDef[];
	autoplace: AutoplaceDef[];
	presets: PresetDef[];
	planets: PlanetDef[];
	map_gen_defaults: Record<string, unknown>;
	map_settings_defaults: Record<string, unknown>;
	at: number;
}

export type Values = Record<SettingScope, Record<string, SettingValue>>;
/** Modifications : valeur, ou null pour revenir au défaut du mod. */
export type Edits = Partial<Record<SettingScope, Record<string, SettingValue | null>>>;

export interface SaveForm {
	key: string | null;
	inspection: Inspection | null;
	job: number | null;
	values: Values;
	source: 'upload' | 'save' | null;
	live: Record<string, SettingValue> | null;
	pending_runtime: Record<string, SettingValue>;
	running: boolean;
	changed?: string[];
	applied_live?: boolean;
	live_errors?: string[];
	restart_needed?: boolean;
}

/** Texte dans la langue de l'interface, sinon en anglais, sinon `fallback`. */
export function loc(l: Loc | undefined, fallback: string): string {
	return l?.[i18n.locale] || l?.en || Object.values(l ?? {})[0] || fallback;
}

export function sameValue(a: SettingValue | undefined, b: SettingValue | undefined): boolean {
	if (typeof a === 'object' && typeof b === 'object') return a.r === b.r && a.g === b.g && a.b === b.b && (a.a ?? 1) === (b.a ?? 1);
	return a === b;
}

interface ApiJob {
	id: number;
	status: 'running' | 'done' | 'error';
	progress: number | null;
	message: string;
}

/** Suit une tâche du serveur ; `onProgress` reçoit son message. Lève son erreur si elle échoue. */
export async function waitServerJob(id: number, onProgress?: (message: string, progress: number | null) => void): Promise<void> {
	for (let missing = 0; ; ) {
		await new Promise((r) => setTimeout(r, 1200));
		const { jobs } = await api<{ jobs: ApiJob[] }>('/jobs');
		const j = jobs.find((x) => x.id === id);
		if (!j) {
			if (++missing > 3) return;
			continue;
		}
		onProgress?.(j.message, j.progress);
		if (j.status === 'done') return;
		if (j.status === 'error') throw new Error(j.message || 'error');
	}
}

type Started = { key: string; inspection?: Inspection; job?: number };

async function finish(r: Started, onProgress?: (m: string, p: number | null) => void): Promise<Inspection> {
	if (r.inspection) return r.inspection;
	if (r.job !== undefined) await waitServerJob(r.job, onProgress);
	return api<Inspection>(`/inspect/${r.key}`);
}

export function saveForm(id: string): Promise<SaveForm> {
	return api<SaveForm>(`/saves/${id}/mod-settings/form`);
}

/** Fait lire les mods de la save par le jeu (une fois par jeu de mods, puis en cache). */
export async function inspectSave(id: string, onProgress?: (m: string, p: number | null) => void): Promise<Inspection> {
	return finish(await api<Started>(`/saves/${id}/mod-settings/inspect`, { method: 'POST' }), onProgress);
}

export function putSaveValues(id: string, edits: Edits): Promise<SaveForm> {
	return api<SaveForm>(`/saves/${id}/mod-settings/values`, { method: 'PUT', json: edits });
}

/** Nouvelle partie : lit les mods choisis (installe le jeu et télécharge les mods si besoin). */
export async function inspectGame(
	body: { version: string; mods: { name: string; version: string; enabled: boolean }[]; startup?: Record<string, SettingValue> },
	onProgress?: (m: string, p: number | null) => void
): Promise<Inspection> {
	return finish(await api<Started>('/games/inspect', { method: 'POST', json: body }), onProgress);
}

export interface ExchangeResult {
	map_gen_settings: Record<string, unknown>;
	map_settings: Record<string, unknown>;
}

/** Nouvelle partie : fait décoder une chaîne d'échange de carte par le jeu, avec les mods choisis. */
export async function decodeExchange(
	body: { version: string; mods: { name: string; version: string; enabled: boolean }[]; exchange: string },
	onProgress?: (m: string, p: number | null) => void
): Promise<ExchangeResult> {
	const r = await api<{ key: string; result?: ExchangeResult; job?: number }>('/games/exchange', { method: 'POST', json: body });
	if (r.result) return r.result;
	if (r.job !== undefined) await waitServerJob(r.job, onProgress);
	return api<ExchangeResult>(`/exchange/${r.key}`);
}
