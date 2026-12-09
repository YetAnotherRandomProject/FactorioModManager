/**
 * Données fictives et règles pures des écrans 6 (Nouvelle partie) et 11 (Headless). Aucun état
 * ici : l'état modifiable vit dans `src/routes/(app)/headless/headless.svelte.ts` et
 * `src/routes/(app)/new-game/draft.svelte.ts`.
 *
 * Cohérent avec `core.ts` : branches 2.1 (2.1.25 courante, 2.1.26 en attente) et 2.0 (épinglée
 * en 2.0.77), hôte x64. Le catalogue `RELEASES` couvre toutes
 * les branches publiées du headless Linux (0.13 à 2.2), y compris la 1.1 de « Archive 2023 ».
 */
import { BYTES, MOD_FILES, SAVES, SERVER, modFile } from './core.ts';
import type { BuiltinMod, Channel, ModFile, PackMod, Save } from './types.ts';
import { ago } from './util.ts';

const { MiB, GiB } = BYTES;

/* ================================================================== Versions */

/** Compare deux versions « a.b.c » (numériquement). */
export function compareVersions(a: string, b: string): number {
	const pa = a.split('.').map(Number);
	const pb = b.split('.').map(Number);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const d = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (d !== 0) return d;
	}
	return 0;
}

/** Version stricte « X.Y.Z » (`Version::parse_strict`). */
export function isStrictVersion(v: string): boolean {
	return /^\d{1,3}\.\d{1,3}\.\d{1,5}$/.test(v.trim());
}

/** Branche d'une version : « 2.1.26 » → « 2.1 ». */
export function branchOf(version: string): string {
	return version.split('.').slice(0, 2).join('.');
}

/* ================================================================== Headless */

/** Version publiée sur factorio.com (`latest-releases` + `/download/sha256sums/`). */
export interface ReleaseInfo {
	version: string;
	branch: string;
	channel: Channel;
	/** Faux : annoncée mais absente de `sha256sums` (on n'installe jamais sans hash). */
	sha256Known: boolean;
	/** Archive `.tar.xz` téléchargée. */
	archiveSize: number;
	/** Taille une fois extraite. */
	installedSize: number;
	releasedAt: number;
}

/** Taille d'archive et taille extraite (le headless a grossi avec les versions). */
function sizes(version: string): { archiveSize: number; installedSize: number } {
	const [major, minor, patch] = version.split('.').map(Number);
	if (major >= 2) return { archiveSize: Math.round((68 + (patch % 7)) * MiB), installedSize: Math.round((540 + (patch % 13)) * MiB) };
	if (major === 1) return { archiveSize: Math.round((52 + (patch % 5)) * MiB), installedSize: Math.round((300 + (patch % 11)) * MiB) };
	return { archiveSize: Math.round((18 + minor + (patch % 4)) * MiB), installedSize: Math.round((90 + minor * 9 + (patch % 7)) * MiB) };
}

function release(version: string, channel: Channel, releasedAt: number, sha256Known = true): ReleaseInfo {
	return { version, branch: branchOf(version), channel, sha256Known, ...sizes(version), releasedAt };
}

/**
 * Historique d'une branche : patchs `0..last`, stables à partir de `stableFrom` (avant : expérimental),
 * dates réparties linéairement entre `from` et `to`.
 */
function history(branch: string, last: number, stableFrom: number, from: number, to: number): ReleaseInfo[] {
	return Array.from({ length: last + 1 }, (_, p) => {
		const at = last === 0 ? from : Math.round(from + ((to - from) * p) / last);
		return release(`${branch}.${p}`, p >= stableFrom ? 'stable' : 'experimental', at);
	});
}

const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 12);

/**
 * Toutes les versions publiées du headless Linux (stable et expérimental), de 0.13 à 2.2.
 * Les dernières (2.0.73+ et 2.1.20+) sont datées par rapport à aujourd'hui, comme `core.ts`.
 */
export const RELEASES: readonly ReleaseInfo[] = [
	...history('0.13', 20, 17, day(2016, 6, 27), day(2016, 9, 6)),
	...history('0.14', 23, 21, day(2016, 8, 26), day(2017, 2, 14)),
	...history('0.15', 40, 31, day(2017, 4, 24), day(2017, 11, 30)),
	...history('0.16', 51, 36, day(2017, 12, 13), day(2018, 6, 13)),
	...history('0.17', 79, 74, day(2019, 2, 26), day(2020, 1, 31)),
	...history('0.18', 47, 47, day(2020, 1, 21), day(2020, 8, 11)),
	...history('1.0', 0, 0, day(2020, 8, 14), day(2020, 8, 14)),
	...history('1.1', 110, 6, day(2020, 11, 23), day(2024, 9, 3)),
	...history('2.0', 72, 7, day(2024, 10, 21), ago({ d: 150, h: 2 })),
	release('2.0.73', 'stable', ago({ d: 140, h: 2 })),
	release('2.0.74', 'stable', ago({ d: 120, h: 2 })),
	release('2.0.75', 'stable', ago({ d: 96, h: 2 })),
	release('2.0.76', 'stable', ago({ d: 75, h: 2 })),
	release('2.0.77', 'stable', ago({ d: 62, h: 2 })),
	...history('2.1', 19, 99, ago({ d: 260, h: 2 }), ago({ d: 58, h: 2 })),
	release('2.1.20', 'stable', ago({ d: 52, h: 2 })),
	release('2.1.21', 'stable', ago({ d: 44, h: 2 })),
	release('2.1.22', 'stable', ago({ d: 37, h: 2 })),
	release('2.1.23', 'stable', ago({ d: 30, h: 2 })),
	release('2.1.24', 'stable', ago({ d: 21, h: 2 })),
	release('2.1.25', 'stable', ago({ d: 9, h: 2 })),
	release('2.1.26', 'stable', ago({ d: 1, h: 2 })),
	release('2.1.27', 'experimental', ago({ d: 5, h: 2 })),
	release('2.1.28', 'experimental', ago({ d: 2, h: 2 })),
	release('2.1.29', 'experimental', ago({ h: 2 }), false),
	release('2.2.0', 'experimental', ago({ d: 6, h: 2 })),
	release('2.2.1', 'experimental', ago({ d: 1, h: 2 }))
];

/** Clé de tri numérique d'une version (« 1.1.110 » → 100 100 110). */
export function versionKey(v: string): number {
	const [a = 0, b = 0, c = 0] = v.split('.').map(Number);
	return a * 1e8 + b * 1e5 + c;
}

/** Version majeure d'une branche : « 0.17 » → « 0 ». */
export function majorOf(branch: string): string {
	return branch.split('.')[0];
}

/** Versions publiées d'une branche, de la plus récente à la plus ancienne. */
export function releasesOfBranch(branch: string): ReleaseInfo[] {
	return RELEASES.filter((r) => r.branch === branch).sort((a, b) => compareVersions(b.version, a.version));
}

/**
 * Mods intégrés livrés avec une version : les DLC et elevated-rails à partir de 2.0, recycler
 * (requis par quality et space-age) à partir de 2.1.
 */
export function builtinsOf(version: string): BuiltinMod[] {
	if (compareVersions(version, '2.0.0') < 0) return [];
	return compareVersions(version, '2.1.0') >= 0 ? ['space-age', 'quality', 'elevated-rails', 'recycler'] : ['space-age', 'quality', 'elevated-rails'];
}

/**
 * Bascule un mod intégré en gardant les dépendances du jeu : Space Age requiert Quality et
 * Elevated Rails ; en 2.1, Quality et Space Age requièrent Recycler.
 */
export function withDlcRule(builtins: Record<BuiltinMod, boolean>, dlc: BuiltinMod, on: boolean, version: string): Record<BuiltinMod, boolean> {
	const next = { ...builtins, [dlc]: on };
	const recycler = builtinsOf(version).includes('recycler');
	if (on && dlc === 'space-age') {
		next.quality = true;
		next['elevated-rails'] = true;
	}
	if (on && recycler && (dlc === 'space-age' || dlc === 'quality')) next.recycler = true;
	if (!on && (dlc === 'quality' || dlc === 'elevated-rails' || dlc === 'recycler')) next['space-age'] = false;
	if (!on && dlc === 'recycler') next.quality = false;
	return next;
}

/** Dernière vérification de factorio.com (vérification nocturne). */
export const RELEASES_CHECKED_AT = ago({ h: 7, m: 10 });

export function releaseOf(version: string): ReleaseInfo | undefined {
	return RELEASES.find((r) => r.version === version.trim());
}

/** Dernière version installable (hash connu) d'une branche sur un canal. */
export function latestInBranch(branch: string, channel: Channel): ReleaseInfo | undefined {
	return RELEASES.filter(
		(r) => r.branch === branch && r.sha256Known && (channel === 'experimental' || r.channel === 'stable')
	).sort((a, b) => compareVersions(b.version, a.version))[0];
}

/** Version annoncée mais pas encore installable (absente de `sha256sums`). */
export function announcedWithoutHash(branch: string, channel: Channel): ReleaseInfo | undefined {
	return RELEASES.find(
		(r) => r.branch === branch && !r.sha256Known && (channel === 'experimental' || r.channel === 'stable')
	);
}

/** Toutes les branches publiées, de la plus récente à la plus ancienne. */
export function knownBranches(): string[] {
	return [...new Set(RELEASES.map((r) => r.branch))].sort((a, b) => compareVersions(b, a));
}

/** Politique de bascule d'une version en attente (PLAN.md §3.7, étape 5). */
export type SwitchPolicy = 'admin_start' | 'when_empty';
export const DEFAULT_SWITCH_POLICY: SwitchPolicy = 'admin_start';

/** Espace libre du volume de données au chargement (contrôle avant téléchargement). */
export const DATA_FREE = SERVER.disks.data.total - SERVER.disks.data.used;

export type InstallCheck =
	| { ok: true; release: ReleaseInfo; experimental: boolean; required: number }
	| { ok: false; code: 'format' | 'unknown' | 'no_hash' | 'installed' | 'arm64' };

/** Contrôles d'une installation de version exacte (PLAN.md §5.9), toutes branches confondues. */
export function checkInstall(version: string, installed: readonly string[]): InstallCheck {
	const v = version.trim();
	if (!isStrictVersion(v)) return { ok: false, code: 'format' };
	if (SERVER.arch === 'arm64' && compareVersions(branchOf(v), '2.1') < 0) return { ok: false, code: 'arm64' };
	if (installed.includes(v)) return { ok: false, code: 'installed' };
	const rel = releaseOf(v);
	if (!rel) return { ok: false, code: 'unknown' };
	if (!rel.sha256Known) return { ok: false, code: 'no_hash' };
	return { ok: true, release: rel, experimental: rel.channel === 'experimental', required: rel.archiveSize + rel.installedSize };
}

/** Saves d'une branche dont la version est plus récente que `version` (épinglage refusé). */
export function savesNewerThan(branch: string, version: string, list: readonly Save[] = SAVES): Save[] {
	return list.filter((s) => s.branch === branch && compareVersions(s.gameVersion, version) > 0);
}

export function savesOfBranch(branch: string, list: readonly Save[] = SAVES): Save[] {
	return list.filter((s) => s.branch === branch && s.status !== 'error');
}

/* ================================================================== Nouvelle partie */

export function slugify(name: string): string {
	return name
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48);
}

/** Slug unique (immuable) : suffixe -2, -3… si déjà pris. */
export function uniqueSlug(name: string, taken: readonly string[] = SAVES.map((s) => s.slug)): { slug: string; adjusted: boolean } {
	const base = slugify(name) || 'partie';
	if (!taken.includes(base)) return { slug: base, adjusted: false };
	let k = 2;
	while (taken.includes(`${base}-${k}`)) k++;
	return { slug: `${base}-${k}`, adjusted: true };
}

/** Problème détecté sur une entrée de pack (closure, fichiers, licences, DLC). */
export type ModCheckKind =
	| 'ok'
	| 'patched'
	| 'hash_mismatch'
	| 'license_ack'
	| 'license_needed'
	| 'private'
	| 'portal_gone'
	| 'missing'
	| 'nearest'
	| 'needs_dlc'
	| 'conflicts_dlc';

export interface ModCheck {
	name: string;
	version: string;
	kind: ModCheckKind;
	/** Bloquant tant que l'admin n'a pas choisi (accepter la voisine, retirer, confirmer). */
	blocking: boolean;
	file?: ModFile;
	/** Version voisine proposée (`nearest_candidate`). */
	nearest?: string;
	dlc?: BuiltinMod;
}

/** Mods d'un pack candidats pour la nouvelle partie. */
export interface DraftMod extends PackMod {
	/** Version voisine acceptée par l'admin. */
	acceptedNearest?: boolean;
}

function parseDlcDep(dep: string): { dlc: BuiltinMod; conflict: boolean } | undefined {
	// `! quality-rocket-parts` vise un mod, pas le DLC `quality` : le nom doit être complet.
	const m = dep.trim().match(/^(!|~)?\s*(space-age|quality|elevated-rails|recycler)\s*(?:[<>=].*)?$/);
	return m ? { dlc: m[2] as BuiltinMod, conflict: m[1] === '!' } : undefined;
}

/**
 * Évalue `modpack::issues` sur le couple (pack, DLC de la save) pour l'assistant : fichiers
 * présents, version voisine, licence, mod patché ou au hash différent, DLC requis ou interdits.
 */
export function checkMods(mods: readonly DraftMod[], builtins: Record<BuiltinMod, boolean>, licenseConfirmed: boolean): ModCheck[] {
	const out: ModCheck[] = [];
	for (const m of mods.filter((x) => x.enabled)) {
		const exact = MOD_FILES.find((f) => f.name === m.name && f.version === m.version);
		const file = exact ?? (m.acceptedNearest ? modFile(m.name) : undefined);
		if (!file) {
			const near = modFile(m.name);
			out.push({ name: m.name, version: m.version, kind: near ? 'nearest' : 'missing', blocking: true, nearest: near?.version });
			continue;
		}
		const deps = file.dependencies.map(parseDlcDep).filter((d) => d !== undefined);
		const needs = deps.find((d) => !d.conflict && !builtins[d.dlc]);
		if (needs) {
			out.push({ name: m.name, version: file.version, kind: 'needs_dlc', blocking: true, file, dlc: needs.dlc });
			continue;
		}
		const conflict = deps.find((d) => d.conflict && builtins[d.dlc]);
		if (conflict) {
			out.push({ name: m.name, version: file.version, kind: 'conflicts_dlc', blocking: true, file, dlc: conflict.dlc });
			continue;
		}
		if (m.acceptedNearest) out.push({ name: m.name, version: file.version, kind: 'nearest', blocking: false, file, nearest: file.version });
		else if (!file.redistributable && !file.licenseAck) out.push({ name: m.name, version: file.version, kind: 'license_needed', blocking: !licenseConfirmed, file });
		else if (!file.servePublic) out.push({ name: m.name, version: file.version, kind: 'private', blocking: false, file });
		else if (!file.redistributable) out.push({ name: m.name, version: file.version, kind: 'license_ack', blocking: false, file });
		else if (file.origin === 'patched') out.push({ name: m.name, version: file.version, kind: 'patched', blocking: false, file });
		else if (file.portalSha1 && file.portalSha1 !== file.sha1) out.push({ name: m.name, version: file.version, kind: 'hash_mismatch', blocking: false, file });
		else if (file.portalStatus === 'mod_deleted' || file.portalStatus === 'version_deleted') out.push({ name: m.name, version: file.version, kind: 'portal_gone', blocking: false, file });
		else out.push({ name: m.name, version: file.version, kind: 'ok', blocking: false, file });
	}
	return out;
}

/* ---------------------------------------------------------- Génération de carte */

export const MAP_PRESETS = [
	'default',
	'rich-resources',
	'marathon',
	'dangerous',
	'death-world',
	'death-world-marathon',
	'rail-world',
	'ribbon-world',
	'island'
] as const;
export type MapPreset = (typeof MAP_PRESETS)[number];

export const RESOURCES = ['iron-ore', 'copper-ore', 'stone', 'coal', 'uranium-ore', 'crude-oil'] as const;
export type ResourceKey = (typeof RESOURCES)[number];

/** Multiplicateurs proposés (comme les curseurs du jeu : 17 % à 600 %). */
export const MULTIPLIERS = [0, 1 / 6, 1 / 3, 1 / 2, 1, 2, 3, 6] as const;

export interface Autoplace {
	frequency: number;
	size: number;
	richness: number;
}

export interface MapGenForm {
	width: number;
	height: number;
	startingArea: number;
	peaceful: boolean;
	noEnemies: boolean;
	enemyFrequency: number;
	enemySize: number;
	water: number;
	cliffs: number;
	resources: Record<ResourceKey, Autoplace>;
}

export interface MapSettingsForm {
	pollution: boolean;
	evolution: boolean;
	/** Facteurs d'évolution affichés ×10⁻⁷ (temps, pollution) et ×10⁻⁵ (destruction). */
	evolutionTime: number;
	evolutionDestroy: number;
	evolutionPollution: number;
	expansion: boolean;
	expansionMinCooldownMin: number;
	expansionMaxCooldownMin: number;
	techPriceMultiplier: number;
}

function resources(value: Partial<Autoplace> = {}): Record<ResourceKey, Autoplace> {
	return Object.fromEntries(RESOURCES.map((r) => [r, { frequency: 1, size: 1, richness: 1, ...value }])) as Record<ResourceKey, Autoplace>;
}

/** Valeurs par défaut (`map-gen-settings.example.json` / `map-settings.example.json` de l'installation). */
export function defaultMapGen(): MapGenForm {
	return {
		width: 0,
		height: 0,
		startingArea: 1,
		peaceful: false,
		noEnemies: false,
		enemyFrequency: 1,
		enemySize: 1,
		water: 1,
		cliffs: 1,
		resources: resources()
	};
}

export function defaultMapSettings(): MapSettingsForm {
	return {
		pollution: true,
		evolution: true,
		evolutionTime: 40,
		evolutionDestroy: 200,
		evolutionPollution: 9,
		expansion: true,
		expansionMinCooldownMin: 4,
		expansionMaxCooldownMin: 60,
		techPriceMultiplier: 1
	};
}

/** Applique un preset du jeu sur les formulaires (approximation des presets de Factorio). */
export function applyPreset(preset: MapPreset): { gen: MapGenForm; settings: MapSettingsForm } {
	const gen = defaultMapGen();
	const settings = defaultMapSettings();
	switch (preset) {
		case 'rich-resources':
			gen.resources = resources({ richness: 2 });
			break;
		case 'marathon':
			settings.techPriceMultiplier = 4;
			break;
		case 'dangerous':
			gen.enemyFrequency = 2;
			gen.enemySize = 1;
			settings.evolutionTime = 60;
			break;
		case 'death-world':
		case 'death-world-marathon':
			gen.enemyFrequency = 2;
			gen.enemySize = 2;
			gen.startingArea = 1 / 2;
			settings.evolutionTime = 200;
			settings.evolutionPollution = 12;
			settings.expansionMinCooldownMin = 2;
			settings.expansionMaxCooldownMin = 30;
			if (preset === 'death-world-marathon') settings.techPriceMultiplier = 4;
			break;
		case 'rail-world':
			gen.resources = resources({ frequency: 1 / 3, size: 3 });
			settings.expansion = false;
			break;
		case 'ribbon-world':
			gen.height = 128;
			gen.startingArea = 3;
			break;
		case 'island':
			gen.water = 6;
			break;
	}
	return { gen, settings };
}

/** `map-gen-settings.json` produit depuis le formulaire typé. */
export function mapGenJson(gen: MapGenForm, seed: number | null): Record<string, unknown> {
	const controls: Record<string, Autoplace> = {};
	for (const r of RESOURCES) controls[r] = { ...gen.resources[r] };
	controls['enemy-base'] = { frequency: gen.enemyFrequency, size: gen.enemySize, richness: 1 };
	controls.water = { frequency: 1, size: gen.water, richness: 1 };
	return {
		width: gen.width,
		height: gen.height,
		starting_area: gen.startingArea,
		peaceful_mode: gen.peaceful,
		no_enemies_mode: gen.noEnemies,
		autoplace_controls: controls,
		cliff_settings: { name: 'cliff', cliff_elevation_0: 10, cliff_elevation_interval: 40, richness: gen.cliffs },
		seed
	};
}

/** `map-settings.json` produit depuis le formulaire typé. */
export function mapSettingsJson(s: MapSettingsForm): Record<string, unknown> {
	return {
		pollution: { enabled: s.pollution },
		enemy_evolution: {
			enabled: s.evolution,
			time_factor: s.evolutionTime / 1e7,
			destroy_factor: s.evolutionDestroy / 1e5,
			pollution_factor: s.evolutionPollution / 1e7
		},
		enemy_expansion: {
			enabled: s.expansion,
			min_expansion_cooldown: s.expansionMinCooldownMin * 3600,
			max_expansion_cooldown: s.expansionMaxCooldownMin * 3600
		},
		difficulty_settings: { technology_price_multiplier: s.techPriceMultiplier }
	};
}

export const MAX_JSON_BYTES = 1024 * 1024;

export type JsonCheck = { ok: true; bytes: number } | { ok: false; code: 'syntax' | 'too_large' | 'not_object' | 'bad_field'; detail?: string };

/** Validation (simulée côté serveur) d'un JSON brut de réglages de carte. */
export function validateMapJson(text: string, kind: 'gen' | 'settings'): JsonCheck {
	const bytes = new TextEncoder().encode(text).length;
	if (bytes > MAX_JSON_BYTES) return { ok: false, code: 'too_large' };
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch (e) {
		return { ok: false, code: 'syntax', detail: e instanceof Error ? e.message : '' };
	}
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, code: 'not_object' };
	const obj = value as Record<string, unknown>;
	if (kind === 'gen') {
		for (const key of ['width', 'height', 'starting_area']) {
			if (key in obj && (typeof obj[key] !== 'number' || (obj[key] as number) < 0)) return { ok: false, code: 'bad_field', detail: key };
		}
		if ('peaceful_mode' in obj && typeof obj.peaceful_mode !== 'boolean') return { ok: false, code: 'bad_field', detail: 'peaceful_mode' };
	}
	return { ok: true, bytes };
}

/** Exemple de chaîne d'échange de carte (fictive). */
export const SAMPLE_EXCHANGE_STRING =
	'>>>eNpjZGBk0GQAgwZ7EM2xJT/vgcOBAyDM2pPf2gDMBwBV8Qf2cWhlbnRpdF9tb2NrdXBfdXNpbmVfZHVfZGltYW5jaGVfZmFjdG9yaW9fbW9kX21hbmFnZXJfc2VydmVyX25ld19nYW1lX2V4Y2hhbmdlX3N0cmluZ19leGFtcGxl<<<';

export type ExchangeCheck = { ok: true; seed: number; preset: 'custom' } | { ok: false };

/** Lecture (simulée) d'une chaîne d'échange de carte. */
export function parseExchangeString(text: string): ExchangeCheck {
	const s = text.replace(/\s+/g, '');
	if (!/^>>>[A-Za-z0-9+/=]{40,}<<<$/.test(s)) return { ok: false };
	let seed = 0;
	for (let i = 0; i < s.length; i++) seed = (seed * 31 + s.charCodeAt(i)) >>> 0;
	return { ok: true, seed, preset: 'custom' };
}

/* ---------------------------------------------------------- Réglages serveur */

export const SERVER_SETTING_KEYS = [
	'max_players',
	'autosave_interval',
	'autosave_slots',
	'auto_pause',
	'afk_autokick_interval',
	'allow_commands',
	'require_user_verification'
] as const;
export type ServerSettingKey = (typeof SERVER_SETTING_KEYS)[number];
export type ServerSettingValue = string | number | boolean;

/** `server-settings` globaux (écran Paramètres), hérités par défaut. */
export const GLOBAL_SERVER_SETTINGS: Record<ServerSettingKey, ServerSettingValue> = {
	max_players: SERVER.maxPlayers,
	autosave_interval: SERVER.autosaveIntervalMin,
	autosave_slots: SERVER.autosaveSlots,
	auto_pause: SERVER.autoPause,
	afk_autokick_interval: SERVER.afkAutokickMin,
	allow_commands: SERVER.allowCommands,
	require_user_verification: SERVER.requireUserVerification
};

export const SAVE_MAX_BYTES = GiB;
