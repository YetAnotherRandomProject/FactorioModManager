/**
 * Données et calculs propres aux écrans Saves (liste, détail, comparaison), en lecture seule.
 * L'état modifiable (saves envoyées, résolutions, sauvegardes…) vit dans `saves.svelte.ts`.
 *
 * Tout est cohérent avec `core.ts` : mêmes mods, mêmes packs, mêmes installations headless.
 */
import {
	BRANCHES,
	HEADLESS_INSTALLS,
	MOD_FILES,
	SAVES,
	SAVE_LAST_RUNS,
	SERVER,
	modFile
} from './core.ts';
import type {
	Branch,
	BuiltinMod,
	HeaderMod,
	HeadlessInstall,
	ModFile,
	Pack,
	ResolutionStatus,
	Save,
	SaveResolution
} from './types.ts';
import { BUILTIN_MODS } from './types.ts';
import { HOUR, MINUTE, ago, fakeCrc, fakeHash } from './util.ts';

const MiB = 1024 ** 2;
const GiB = 1024 ** 3;

/** Taille maximale d'une save envoyée (`max_save_bytes`, PLAN.md §3.1). */
export const MAX_SAVE_BYTES = 1 * GiB;
/** Taille maximale d'un `mod-settings.dat` joint. */
export const MAX_SETTINGS_BYTES = 64 * MiB;

/* ------------------------------------------------------------------ Versions */

/** Compare deux versions « a.b.c » numériquement. */
export function compareVersions(a: string, b: string): number {
	const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
	const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const d = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (d !== 0) return d;
	}
	return 0;
}

/** Branche « major.minor » d'une version de jeu. */
export function branchOf(version: string): Branch {
	return version.split('.').slice(0, 2).join('.');
}

/**
 * Installation headless qui fera tourner une save : l'installation courante de sa branche si
 * elle est ≥ à la version de la save (PLAN.md §3.1, étape 3).
 */
export function installFor(branch: Branch, gameVersion: string): HeadlessInstall | undefined {
	const state = BRANCHES.find((b) => b.branch === branch);
	const current = HEADLESS_INSTALLS.find((i) => i.id === state?.currentInstallId);
	if (current && compareVersions(current.version, gameVersion) >= 0) return current;
	return HEADLESS_INSTALLS.filter((i) => i.branch === branch && i.state === 'ready')
		.filter((i) => compareVersions(i.version, gameVersion) >= 0)
		.sort((a, b) => compareVersions(a.version, b.version))[0];
}

/** Installation en attente de bascule pour une branche (affichée à titre d'information). */
export function pendingInstallFor(branch: Branch): HeadlessInstall | undefined {
	const state = BRANCHES.find((b) => b.branch === branch);
	return HEADLESS_INSTALLS.find((i) => i.id === state?.pendingInstallId);
}

/** Branche la plus récente installée (cible des migrations). */
export function latestBranch(): Branch {
	return [...BRANCHES].sort((a, b) => compareVersions(b.branch, a.branch))[0]?.branch ?? '2.1';
}

/* ------------------------------------------------------------------ Fichiers et licences */

/** SHA1 d'un (mod, version) : celui du dépôt s'il existe, sinon une empreinte stable « du portail ». */
export function sha1For(name: string, version: string): string {
	return modFile(name, version)?.sha1 ?? fakeHash(`${name}@${version}:portal`);
}

export interface License {
	id: string;
	title: string;
	redistributable: boolean;
}

/** Licences des mods absents du dépôt (lues dans l'`info.json` simulé des zips fournis). */
const EXTRA_LICENSES: Record<string, License> = {
	'nixie-tubes-legacy': { id: 'custom_9a1b77e0', title: 'All Rights Reserved', redistributable: false },
	'factoryplanner': { id: 'default_mit', title: 'MIT', redistributable: true }
};

export function licenseOf(name: string): License {
	const file = MOD_FILES.find((m) => m.name === name);
	if (file) return { id: file.licenseId, title: file.licenseTitle, redistributable: file.redistributable };
	return EXTRA_LICENSES[name] ?? { id: 'default_mit', title: 'MIT', redistributable: true };
}

/**
 * Source d'un fichier dans le manifeste public (PLAN.md §4.4) : `server` seulement pour une
 * version retirée, un mod disparu, un SHA1 différent du portail ou un mod patché.
 */
export type ServeReason = 'version_deleted' | 'mod_deleted' | 'hash_mismatch' | 'patched';

export function serveReason(file: ModFile | undefined): ServeReason | null {
	if (!file) return null;
	if (file.origin === 'patched') return 'patched';
	if (file.portalStatus === 'mod_deleted') return 'mod_deleted';
	if (file.portalStatus === 'version_deleted') return 'version_deleted';
	if (file.portalSha1 && file.portalSha1 !== file.sha1) return 'hash_mismatch';
	return null;
}

/* ------------------------------------------------------------------ Scénarios d'envoi */

export type UploadScenario = 'normal' | 'unsupported' | 'experimental';

/**
 * Démo : le nom du fichier choisit le scénario. « 0.12 » → version sans headless publié,
 * « 2.2 » → headless expérimental à installer, sinon analyse avec des mods à résoudre.
 */
export function detectScenario(fileName: string): UploadScenario {
	const name = fileName.toLowerCase();
	if (/(^|[^0-9])0[._-]12([^0-9]|$)/.test(name)) return 'unsupported';
	if (/(^|[^0-9])2[._-]2([^0-9]|$)/.test(name)) return 'experimental';
	return 'normal';
}

export const UNSUPPORTED_VERSION = '0.12.35';
export const EXPERIMENTAL_VERSION = '2.2.0';
export const SCENARIO_VERSION = '2.1.25';

export const SCENARIO_BUILTINS: Record<BuiltinMod, boolean> = {
	'space-age': true,
	quality: true,
	'elevated-rails': false,
	recycler: true
};

export interface ScenarioMod {
	name: string;
	version: string;
	status: ResolutionStatus;
	proposedVersion?: string;
	proposedSource?: 'portal' | 'repository';
	/** Le mod passera en `crc_mismatch` à la mesure des CRC. */
	crcMismatchOnMeasure?: boolean;
	/** Mod téléchargé en tâche de fond après l'analyse. */
	backgroundDownload?: boolean;
}

/** Mods lus dans l'en-tête d'une save envoyée (scénario « normal »). */
export const SCENARIO_MODS: readonly ScenarioMod[] = [
	{ name: 'flib', version: '0.16.2', status: 'found' },
	{ name: 'RateCalculator', version: '3.3.4', status: 'found' },
	{ name: 'StatsGui', version: '1.6.1', status: 'found', crcMismatchOnMeasure: true },
	{ name: 'textplates', version: '0.7.2', status: 'found' },
	{ name: 'Muria', version: '1.11.6', status: 'found' },
	{ name: 'even-distribution', version: '2.0.4', status: 'downloading', backgroundDownload: true },
	{ name: 'factoryplanner', version: '2.0.22', status: 'nearest_proposed', proposedVersion: '2.0.24', proposedSource: 'portal' },
	{ name: 'BottleneckLite', version: '1.4.1', status: 'hash_mismatch' },
	{ name: 'nixie-tubes-legacy', version: '1.2.4', status: 'mod_deleted' },
	{ name: 'quality-plus', version: '1.0.5', status: 'version_deleted' }
];

/** Version voisine trouvée quand l'admin la demande (`nearest_candidate`). */
export const NEAREST: Record<string, { version: string; source: 'portal' | 'repository' } | null> = {
	'factoryplanner@2.0.21': { version: '2.0.24', source: 'repository' },
	'factoryplanner@2.0.22': { version: '2.0.24', source: 'repository' },
	'quality-plus@1.0.5': { version: '1.0.7', source: 'repository' },
	'nixie-tubes-legacy@1.2.4': null,
	'loader-redux-classic@1.9.2': { version: '1.9.2', source: 'repository' }
};

/** Statuts qui bloquent la fin de l'analyse. */
export const BLOCKING: readonly ResolutionStatus[] = [
	'downloading',
	'mod_deleted',
	'version_deleted',
	'hash_mismatch',
	'nearest_proposed',
	'crc_mismatch'
];

/** Version patchée libre : `major.minor.(65000+k)` (PLAN.md §3.6). */
export function patchedVersion(version: string, taken: string[] = []): string {
	const [major, minor] = version.split('.');
	for (let k = 0; k <= 535; k++) {
		const v = `${major}.${minor}.${65000 + k}`;
		if (!taken.includes(v)) return v;
	}
	return `${major}.${minor}.65535`;
}

/** Lecture simulée de l'`info.json` d'un zip : `nom_version.zip` sinon le mod attendu. */
export function readZipInfo(fileName: string, expected: { name: string; version: string }): { name: string; version: string } {
	const match = /^(.+)_(\d+\.\d+\.\d+)\.zip$/i.exec(fileName);
	return match ? { name: match[1], version: match[2] } : { ...expected };
}

/* ------------------------------------------------------------------ Réglages startup */

export interface StartupSetting {
	mod: string;
	key: string;
	/** Valeur par défaut du mod. */
	def: string;
	/** Valeur lue dans le property tree de l'en-tête (`level.dat0`). */
	header: string;
}

const STARTUP: Record<string, { key: string; def: string; header: string }[]> = {
	'Cerys-Moon-of-Fulgora': [
		{ key: 'cerys-hardcore-mode', def: 'false', header: 'false' },
		{ key: 'cerys-player-construction-bots', def: 'true', header: 'true' }
	],
	Muria: [{ key: 'muria-planet-size', def: 'medium', header: 'large' }],
	'quality-plus': [{ key: 'quality-plus-extra-tiers', def: '2', header: '4' }],
	LogisticTrainNetwork: [
		{ key: 'ltn-dispatcher-enabled', def: 'true', header: 'true' },
		{ key: 'ltn-stop-default-network', def: '-1', header: '1' }
	],
	maraxsis: [{ key: 'maraxsis-hydraulic-science-cost', def: '1', header: '2' }],
	'alien-biomes': [
		{ key: 'alien-biomes-include-rivers', def: 'false', header: 'true' },
		{ key: 'alien-biomes-disable-vegetation', def: 'false', header: 'false' }
	],
	Krastorio2: [
		{ key: 'kr-loaders', def: 'true', header: 'false' },
		{ key: 'kr-finite-oil', def: 'false', header: 'true' }
	],
	'squeak-through-2': [{ key: 'sq-exclude-pipes', def: 'false', header: 'true' }],
	textplates: [{ key: 'textplates-large-font', def: 'false', header: 'true' }]
};

/** Réglages startup des mods présents dans une liste de noms. */
export function startupSettings(mods: string[]): StartupSetting[] {
	return mods.flatMap((mod) => (STARTUP[mod] ?? []).map((s) => ({ mod, ...s })));
}

/** Écarts simulés entre le `mod-settings.dat` actuel d'une save et son en-tête. */
const CURRENT_DRIFT: Record<string, Record<string, string>> = {
	'megabase-sa': { 'quality-plus-extra-tiers': '3' },
	'krastorio-classique': {}
};

/** Valeur actuelle d'un réglage dans le `mod-settings.dat` de la save (null si pas de fichier). */
export function currentSettingValue(save: Save, setting: StartupSetting): string | null {
	if (!save.settingsSha1) return null;
	return CURRENT_DRIFT[save.slug]?.[setting.key] ?? setting.header;
}

/* ------------------------------------------------------------------ server-settings */

export type OverrideValue = string | number | boolean;

export interface ServerSettingKey {
	key: string;
	type: 'number' | 'boolean' | 'string';
	global: OverrideValue;
	min?: number;
	max?: number;
}

/** Clés de `server-settings.json` qu'une save peut surcharger, avec la valeur globale. */
export const SERVER_SETTING_KEYS: readonly ServerSettingKey[] = [
	{ key: 'max_players', type: 'number', global: SERVER.maxPlayers, min: 0, max: 255 },
	{ key: 'autosave_interval', type: 'number', global: SERVER.autosaveIntervalMin, min: 1, max: 120 },
	{ key: 'autosave_slots', type: 'number', global: SERVER.autosaveSlots, min: 1, max: 50 },
	{ key: 'afk_autokick_interval', type: 'number', global: SERVER.afkAutokickMin, min: 0, max: 600 },
	{ key: 'auto_pause', type: 'boolean', global: SERVER.autoPause },
	{ key: 'only_admins_can_pause_the_game', type: 'boolean', global: true },
	{ key: 'description', type: 'string', global: SERVER.description }
];

/** `server-settings.json` effectif (global + surcharge), tel qu'écrit à l'activation. */
export function effectiveServerSettings(save: Save): Record<string, unknown> {
	const out: Record<string, unknown> = {
		name: SERVER.name,
		description: SERVER.description,
		tags: SERVER.tags,
		max_players: SERVER.maxPlayers,
		visibility: SERVER.visibility,
		require_user_verification: SERVER.requireUserVerification,
		game_password: SERVER.hasGamePassword ? '••••••••' : '',
		autosave_interval: SERVER.autosaveIntervalMin,
		autosave_slots: SERVER.autosaveSlots,
		afk_autokick_interval: SERVER.afkAutokickMin,
		auto_pause: SERVER.autoPause,
		only_admins_can_pause_the_game: true,
		allow_commands: SERVER.allowCommands
	};
	return { ...out, ...(save.serverSettingsOverride ?? {}) };
}

/* ------------------------------------------------------------------ Instantanés de mods */

export interface SnapshotMod {
	name: string;
	version: string;
	sha1: string | null;
	crc: number | null;
}

export type SnapshotSource = 'header' | 'lastRun' | 'pack';

/**
 * Mods de l'en-tête de la save, tels que lus au dernier arrêt ou à l'envoi. Le SHA1 est celui
 * du fichier avec lequel la partie a été jouée (portail en cas de `hash_mismatch`), le CRC est
 * celui de l'en-tête.
 */
export function headerSnapshot(save: Save, pack: Pack | undefined, resolutions: readonly SaveResolution[]): SnapshotMod[] {
	const played = save.lastStarted !== null;
	return save.headerMods
		.filter((m) => !played || pack?.mods.find((p) => p.name === m.name)?.enabled !== false)
		.map((m: HeaderMod) => {
			const res = resolutions.find((r) => r.saveId === save.id && r.name === m.name);
			const file = modFile(m.name, m.version);
			const sha1 = res?.status === 'hash_mismatch' ? (file?.portalSha1 ?? sha1For(m.name, m.version)) : sha1For(m.name, m.version);
			return { name: m.name, version: m.version, sha1, crc: res ? res.wantedCrc : m.crc };
		});
}

/**
 * Ce qui a réellement tourné au dernier lancement (`save_last_run`). Les versions sont celles
 * de l'en-tête relu au dernier arrêt (une save lancée avant un changement de pack garde les
 * anciennes versions).
 */
export function lastRunSnapshot(save: Save): SnapshotMod[] | null {
	const run = SAVE_LAST_RUNS.find((r) => r.saveId === save.id);
	if (!run) return null;
	return run.mods.map((m) => {
		const header = save.headerMods.find((h) => h.name === m.name);
		if (header && header.version !== m.version) {
			return { name: m.name, version: header.version, sha1: sha1For(m.name, header.version), crc: fakeCrc(`${m.name}@${header.version}`) };
		}
		return { name: m.name, version: m.version, sha1: m.sha1, crc: m.crc };
	});
}

/** Configuration cible : mods actifs du pack lié (CRC mesuré connu seulement si le fichier est là). */
export function packSnapshot(pack: Pack | undefined): SnapshotMod[] {
	return (pack?.mods ?? [])
		.filter((m) => m.enabled)
		.map((m) => ({ name: m.name, version: m.version, sha1: m.sha1, crc: m.sha1 ? fakeCrc(`${m.name}@${m.version}`) : null }));
}

export type CompareKind = 'added' | 'removed' | 'version' | 'sha1' | 'crc' | 'same';

export interface CompareRow {
	name: string;
	a?: SnapshotMod;
	b?: SnapshotMod;
	kind: CompareKind;
}

/** Différences de mods entre deux instantanés (ajouté = présent seulement dans B). */
export function compareMods(a: SnapshotMod[], b: SnapshotMod[]): CompareRow[] {
	const names = [...new Set([...a.map((m) => m.name), ...b.map((m) => m.name)])];
	return names
		.map((name): CompareRow => {
			const ma = a.find((m) => m.name === name);
			const mb = b.find((m) => m.name === name);
			let kind: CompareKind;
			if (!ma) kind = 'added';
			else if (!mb) kind = 'removed';
			else if (ma.version !== mb.version) kind = 'version';
			else if (ma.sha1 && mb.sha1 && ma.sha1 !== mb.sha1) kind = 'sha1';
			else if (ma.crc !== null && mb.crc !== null && ma.crc !== mb.crc) kind = 'crc';
			else kind = 'same';
			return { name, a: ma, b: mb, kind };
		})
		.sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }));
}

export function enabledBuiltins(builtins: Record<BuiltinMod, boolean>): BuiltinMod[] {
	return BUILTIN_MODS.filter((b) => builtins[b]);
}

/* ------------------------------------------------------------------ Dépendances et DLC */

export interface ClosureIssue {
	mod: string;
	/** `requires` : DLC requis désactivé ; `conflicts` : DLC incompatible activé. */
	kind: 'requires' | 'conflicts';
	dlc: BuiltinMod;
}

/** Contrôle `modpack::issues` simplifié : DLC requis ou incompatibles avec ceux de la save. */
export function dlcIssues(modNames: string[], builtins: Record<BuiltinMod, boolean>): ClosureIssue[] {
	const issues: ClosureIssue[] = [];
	const seen = new Set<string>();
	for (const name of modNames) {
		for (const dep of parseDeps(name)) {
			const target = dep.target as BuiltinMod;
			if (!BUILTIN_MODS.includes(target) || seen.has(name + '|' + target)) continue;
			if (dep.kind === 'conflict' && builtins[target]) issues.push({ mod: name, kind: 'conflicts', dlc: target });
			else if (dep.kind === 'required' && !builtins[target]) issues.push({ mod: name, kind: 'requires', dlc: target });
			else continue;
			seen.add(name + '|' + target);
		}
	}
	return issues;
}

/** Dépendances d'info.json : `! x` conflit, `? x` / `(?) x` optionnelle, `~ x` requise sans ordre. */
function parseDeps(name: string): { kind: 'required' | 'optional' | 'conflict'; target: string; constraint: string }[] {
	const deps = MOD_FILES.find((m) => m.name === name)?.dependencies ?? [];
	return deps.flatMap((raw) => {
		const m = /^\s*(\(\?\)|\?|!|~|\+)?\s*([^<>=\s]+(?:\s+[^<>=\s]+)*?)\s*((?:[<>]=?|=)\s*\S+)?\s*$/.exec(raw);
		if (!m) return [];
		const prefix = m[1] ?? '';
		const kind = prefix === '!' ? 'conflict' : prefix === '?' || prefix === '(?)' || prefix === '+' ? 'optional' : 'required';
		return [{ kind, target: m[2], constraint: m[3] ?? '' }];
	});
}

/** Dépendances requises d'un mod vers d'autres mods (hors jeu de base et DLC), sans doublon. */
export function modDependencies(name: string): { target: string; constraint: string }[] {
	const out = new Map<string, { target: string; constraint: string }>();
	for (const d of parseDeps(name)) {
		if (d.kind !== 'required' || d.target === 'base' || BUILTIN_MODS.includes(d.target as BuiltinMod)) continue;
		if (!out.has(d.target)) out.set(d.target, { target: d.target, constraint: d.constraint });
	}
	return [...out.values()];
}

/* ------------------------------------------------------------------ Migration */

export interface MigrationLine {
	name: string;
	from: string;
	/** Version retenue sur la branche cible, null si aucune release compatible. */
	to: string | null;
	result: 'ok' | 'none' | 'patched';
}

/** Releases compatibles 2.1 (fictives) des mods du pack Krastorio, et des autres par défaut. */
const TARGET_RELEASES: Record<string, string | null> = {
	flib: '0.16.2',
	Krastorio2: '2.1.0',
	Krastorio2Assets: '1.2.3',
	'aai-industry': null,
	'alien-biomes': '0.7.3',
	helmod: '2.2.12',
	FNEI: null,
	'even-distribution': '2.0.4',
	Teleporters: '2.0.3',
	'loader-redux-classic': null,
	AutoDeconstruct: '1.0.4'
};

export function migrationPlan(pack: Pack | undefined): MigrationLine[] {
	return (pack?.mods ?? []).map((m) => {
		const file = modFile(m.name, m.version);
		if (file?.origin === 'patched') return { name: m.name, from: m.version, to: null, result: 'patched' };
		const to = m.name in TARGET_RELEASES ? TARGET_RELEASES[m.name] : m.version;
		return { name: m.name, from: m.version, to, result: to ? 'ok' : 'none' };
	});
}

/** Nouvelles dépendances ajoutées par la migration (closure). */
export const MIGRATION_NEW_DEPS: readonly { mod: string; requires: string; present: boolean }[] = [
	{ mod: 'Krastorio2 2.1.0', requires: 'flib >= 0.16.0', present: true },
	{ mod: 'Krastorio2 2.1.0', requires: 'Krastorio2Assets >= 1.2.3', present: true }
];

/* ------------------------------------------------------------------ Remplacement du fichier */

/** Écarts simulés entre l'en-tête du nouveau fichier et le pack actuel (PLAN.md §3.10). */
export function replaceDiff(pack: Pack | undefined): { name: string; from: string | null; to: string | null }[] {
	const mods = pack?.mods ?? [];
	const out: { name: string; from: string | null; to: string | null }[] = [];
	const first = mods.find((m) => m.name === 'flib') ?? mods[0];
	if (first) out.push({ name: first.name, from: first.version, to: first.name === 'flib' ? '0.16.3' : first.version });
	const removed = mods.find((m) => m.name === 'AutoDeconstruct' || m.name === 'Todo-List');
	if (removed) out.push({ name: removed.name, from: removed.version, to: null });
	out.push({ name: 'far-reach', from: null, to: '2.0.1' });
	return out.filter((d) => d.from !== d.to);
}

/* ------------------------------------------------------------------ Divers */

/** Slug dérivé d'un nom : minuscules, sans accents, tirets (unicité gérée par l'appelant). */
export function slugify(name: string): string {
	const base = name
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48);
	return base || 'save';
}

/** Nom proposé à partir d'un nom de fichier (« ma_partie-2.zip » → « ma partie 2 »). */
export function nameFromFile(fileName: string): string {
	return fileName
		.replace(/\.zip$/i, '')
		.replace(/[_-]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Lien `fmm://join` complet vers le manager (vise toujours la partie en cours, PLAN.md §4.5). */
export function joinLink(): string {
	return `fmm://join?v=1&url=${encodeURIComponent(SERVER.publicUrl)}`;
}

export function joinShortLink(): string {
	return `fmm://join/${SERVER.gameHost}${SERVER.gamePort === 34197 ? '' : `:${SERVER.gamePort}`}`;
}

/* ------------------------------------------------------------------ Sauvegardes d'une save */

/**
 * Fichiers de sauvegarde rattachés à une save, tous rangés dans son dossier d'instance :
 * - `autosave` : autosaves natives de Factorio (`_autosave1.zip` … `_autosaveN.zip`), écrites par
 *   le jeu en rotation selon `autosave_interval` et `autosave_slots` ;
 * - `manual` : sauvegarde demandée par un admin (`/server-save <nom>` si la partie tourne,
 *   sinon simple copie du fichier) ;
 * - `scheduled` : sauvegarde supplémentaire planifiée pour cette save (rotation propre) ;
 * - `safety` : sauvegarde faite automatiquement avant une opération risquée (mods, migration…).
 *
 * Rien n'est distribué aux joueurs : c'est le jeu qui leur transmet la carte à la connexion.
 */
export type SaveFileKind = 'autosave' | 'manual' | 'scheduled' | 'safety';
export type SafetyReason = 'pre_mods' | 'pre_migration' | 'pre_replace' | 'pre_restore';

export const SAVE_FILE_KINDS: readonly SaveFileKind[] = ['autosave', 'manual', 'scheduled', 'safety'];

export interface SaveFile {
	id: string;
	saveId: string;
	kind: SaveFileKind;
	/** Nom du fichier dans le dossier de la save. */
	file: string;
	/** Emplacement d'autosave (1…N). */
	slot?: number;
	reason?: SafetyReason;
	note?: string;
	createdAt: number;
	size: number;
	gameVersion: string;
	/** Révision du pack au moment de la sauvegarde. */
	packRevision: number;
	/** Compte à l'origine (null : le jeu ou le planificateur). */
	by: string | null;
	status: 'ok' | 'failed';
	/** Clé i18n `saves.files.errors.*` si en échec. */
	error?: 'diskFull' | 'notRunning';
	/** Conservée : jamais supprimée par la rotation. */
	kept: boolean;
}

/** Autosaves natives effectives d'une save (global + surcharge de server-settings). */
export function autosaveConfig(save: Save): { intervalMin: number; slots: number } {
	const o = save.serverSettingsOverride ?? {};
	const interval = typeof o.autosave_interval === 'number' ? o.autosave_interval : SERVER.autosaveIntervalMin;
	const slots = typeof o.autosave_slots === 'number' ? o.autosave_slots : SERVER.autosaveSlots;
	return { intervalMin: interval, slots };
}

/* ---------------------------------------------------------- Planification */

export type ScheduleMode = 'interval' | 'hours';

export interface ScheduleRules {
	enabled: boolean;
	/** `interval` : toutes les N heures ; `hours` : à heures fixes. */
	mode: ScheduleMode;
	everyH: number;
	/** Heures fixes (0–23), fuseau du serveur. */
	hours: number[];
	/** Nombre de sauvegardes planifiées gardées pour cette save. */
	keep: number;
	/** Ne rien faire tant que la partie est arrêtée (le fichier ne change pas). */
	onlyWhenRunning: boolean;
}

export interface SaveSchedule extends ScheduleRules {
	/** Suit les réglages par défaut de Paramètres › Sauvegardes (les champs ci-dessus sont ignorés). */
	useDefaults: boolean;
}

/**
 * Réglages par défaut des sauvegardes planifiées (Paramètres › Sauvegardes), appliqués à toute
 * save qui n'a pas sa propre planification.
 */
export const SCHEDULE_DEFAULTS: ScheduleRules = {
	enabled: true,
	mode: 'interval',
	everyH: 6,
	hours: [4, 16],
	keep: 10,
	onlyWhenRunning: true
};

export const SCHEDULE_EVERY_OPTIONS: readonly number[] = [1, 2, 3, 4, 6, 8, 12, 24];

/** Règles réellement appliquées à une save. */
export function effectiveSchedule(schedule: SaveSchedule, defaults: ScheduleRules = SCHEDULE_DEFAULTS): ScheduleRules {
	if (schedule.useDefaults) return { ...defaults, hours: [...defaults.hours] };
	return { enabled: schedule.enabled, mode: schedule.mode, everyH: schedule.everyH, hours: [...schedule.hours], keep: schedule.keep, onlyWhenRunning: schedule.onlyWhenRunning };
}

/** Prochaine exécution d'une planification (null si désactivée). */
export function nextScheduledRun(rules: ScheduleRules, lastRun: number | null, now: number): number | null {
	if (!rules.enabled) return null;
	if (rules.mode === 'interval') {
		const base = lastRun ?? now;
		let next = base + rules.everyH * HOUR;
		while (next <= now) next += rules.everyH * HOUR;
		return next;
	}
	if (!rules.hours.length) return null;
	const sorted = [...rules.hours].sort((a, b) => a - b);
	const day = new Date(now);
	for (let offset = 0; offset < 2; offset++) {
		for (const h of sorted) {
			const at = new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset, h, 0, 0, 0).getTime();
			if (at > now) return at;
		}
	}
	return null;
}

/** Nom de fichier d'une sauvegarde manuelle ou planifiée : `<préfixe>-AAAAMMJJ-HHMM.zip`. */
export function saveFileName(prefix: string, at: number): string {
	const d = new Date(at);
	const p = (n: number) => String(n).padStart(2, '0');
	return `${prefix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.zip`;
}

/** Nom de sauvegarde valide pour `/server-save` (lettres, chiffres, tirets, soulignés, points). */
export const SAVE_NAME_RE = /^[A-Za-z0-9._-]{1,64}$/;

/* ---------------------------------------------------------- Données initiales */

/** Planifications initiales : Krastorio a la sienne, les autres suivent les réglages par défaut. */
export const SEED_SCHEDULES: Record<string, SaveSchedule> = Object.fromEntries(
	SAVES.map((s) => [
		s.id,
		s.slug === 'krastorio-classique'
			? { useDefaults: false, enabled: true, mode: 'hours', everyH: 12, hours: [4], keep: 5, onlyWhenRunning: true }
			: { ...SCHEDULE_DEFAULTS, hours: [...SCHEDULE_DEFAULTS.hours], useDefaults: true }
	])
);

/**
 * Autosaves natives d'une save déjà jouée : N emplacements, le plus récent à `newest`, les
 * précédents espacés de l'intervalle d'autosave (rotation circulaire du jeu).
 */
export function seedAutosaves(save: Save, newest: number, newestSlot: number, packRevision: number): SaveFile[] {
	const { intervalMin, slots } = autosaveConfig(save);
	const out: SaveFile[] = [];
	for (let i = 0; i < slots; i++) {
		const slot = ((newestSlot - 1 - i + slots * 2) % slots) + 1;
		out.push({
			id: `autosave-${save.id}-${slot}`,
			saveId: save.id,
			kind: 'autosave',
			file: `_autosave${slot}.zip`,
			slot,
			createdAt: newest - i * intervalMin * MINUTE,
			size: Math.round(save.size * (0.985 + ((slot * 7) % 10) / 1000)),
			gameVersion: save.gameVersion,
			packRevision,
			by: null,
			status: 'ok',
			kept: false
		});
	}
	return out;
}

function seedFile(n: number, save: Save, kind: SaveFileKind, at: number, extra: Partial<SaveFile> = {}): SaveFile {
	return {
		id: `savefile-${String(n).padStart(3, '0')}`,
		saveId: save.id,
		kind,
		file: saveFileName(kind === 'scheduled' ? 'scheduled' : kind === 'manual' ? 'manual' : (extra.reason ?? 'safety').replace('_', '-'), at),
		createdAt: at,
		size: Math.round(save.size * 0.97),
		gameVersion: save.gameVersion,
		packRevision: 14,
		by: null,
		status: 'ok',
		kept: false,
		...extra
	};
}

/** Sauvegardes initiales (hors autosaves, calculées par le store). Cohérentes avec le journal du serveur. */
export function seedSaveFiles(): SaveFile[] {
	const [megabase, gleba, k2] = SAVES;
	return [
		seedFile(1, megabase, 'scheduled', ago({ h: 1, m: 2 })),
		seedFile(2, megabase, 'scheduled', ago({ h: 7, m: 2 }), { status: 'failed', error: 'diskFull', size: 0 }),
		seedFile(3, megabase, 'scheduled', ago({ h: 13, m: 2 })),
		seedFile(4, megabase, 'manual', ago({ d: 1, h: 4 }), { file: 'avant-boss-gleba.zip', by: 'theo', note: 'Avant l’assaut sur Gleba', kept: true }),
		seedFile(5, megabase, 'scheduled', ago({ d: 2, h: 1 })),
		seedFile(6, megabase, 'safety', ago({ d: 4, h: 3 }), { reason: 'pre_mods', packRevision: 13, by: 'margaux' }),
		seedFile(7, megabase, 'safety', ago({ d: 8 }), { reason: 'pre_mods', gameVersion: '2.1.24', packRevision: 12, by: 'margaux' }),
		seedFile(8, gleba, 'safety', ago({ d: 9, h: 2 }), { reason: 'pre_mods', packRevision: 13, by: 'theo' }),
		seedFile(9, gleba, 'manual', ago({ d: 10 }), { file: 'gleba-premier-oeuf.zip', by: 'lucie', packRevision: 13 }),
		seedFile(10, k2, 'scheduled', ago({ d: 21, h: 2 }), { packRevision: 6 }),
		seedFile(11, k2, 'manual', ago({ d: 30 }), { file: 'k2-fin-phase-1.zip', by: 'margaux', packRevision: 5, kept: true })
	];
}
