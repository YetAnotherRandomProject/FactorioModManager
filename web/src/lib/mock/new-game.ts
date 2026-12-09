/**
 * Données fictives propres à l'assistant Nouvelle partie (écran 6) :
 * - catalogue de toutes les versions publiées du jeu (y compris antérieures à 2.0) pour le
 *   sélecteur de version ;
 * - catalogue simulé du portail de mods (recherche, versions, dépendances) fusionné avec le
 *   dépôt du serveur (`MOD_FILES` de core.ts) ;
 * - apports des mods à la génération de carte : ressources ajoutées, presets fournis, réglages
 *   startup qui influent sur la carte, surfaces ajoutées ; et réglages demandés par les packs.
 *
 * Aucun état ici (l'état du brouillon vit dans `routes/(app)/new-game/draft.svelte.ts`).
 */
import { BYTES, MOD_FILES, PACKS, modFile } from './core.ts';
import { RELEASES, branchOf, builtinsOf, compareVersions, type Autoplace, type DraftMod, type MapGenForm, type MapSettingsForm } from './partie-headless-copies.ts';
import type { BuiltinMod, Channel } from './types.ts';
import { portalHooks } from './modpacks-majs.ts';
import { ago } from './util.ts';

const { MiB } = BYTES;

/* ================================================================== Versions du jeu */

/** Version publiée du headless (factorio.com `/download/archive`). */
export interface GameRelease {
	version: string;
	branch: string;
	channel: Channel;
	/** Faux : annoncée mais absente de `sha256sums` (jamais installée sans hash). */
	sha256Known: boolean;
	archiveSize: number;
	releasedAt: number;
}

/** Toutes les versions publiées, de la plus récente à la plus ancienne (même catalogue que l'écran Headless). */
export const GAME_RELEASES: GameRelease[] = [];

export function gameRelease(version: string): GameRelease | undefined {
	return GAME_RELEASES.find((r) => r.version === version);
}

/** Branches publiées, de la plus récente à la plus ancienne. */
export const GAME_BRANCHES: string[] = [];

/** Recopie le catalogue `RELEASES` (rappelé quand le serveur réel l'a rempli). */
export function refreshGameReleases(): void {
	const list = RELEASES.map((r) => ({
		version: r.version,
		branch: r.branch,
		channel: r.channel,
		sha256Known: r.sha256Known,
		archiveSize: r.archiveSize,
		releasedAt: r.releasedAt
	})).sort((a, b) => compareVersions(b.version, a.version));
	GAME_RELEASES.splice(0, GAME_RELEASES.length, ...list);
	GAME_BRANCHES.splice(0, GAME_BRANCHES.length, ...new Set(list.map((r) => r.branch)));
}
refreshGameReleases();

/** Une branche n'a-t-elle que des versions expérimentales ? */
export function branchIsExperimental(branch: string): boolean {
	return GAME_RELEASES.filter((r) => r.branch === branch).every((r) => r.channel === 'experimental');
}

/** Les mods intégrés (DLC) n'existent qu'à partir de 2.0. */
export function hasBuiltinDlc(version: string): boolean {
	return compareVersions(version, '2.0.0') >= 0;
}

export const ALL_DLC: BuiltinMod[] = ['space-age', 'quality', 'elevated-rails', 'recycler'];

/** Mods intégrés d'une version, tous activés (valeur par défaut d'une nouvelle partie). */
export function allDlcOn(version: string): Record<BuiltinMod, boolean> {
	const on = builtinsOf(version);
	return { 'space-age': on.includes('space-age'), quality: on.includes('quality'), 'elevated-rails': on.includes('elevated-rails'), recycler: on.includes('recycler') };
}

/**
 * Un mod au `factorio_version` donné se charge-t-il dans cette version du jeu ? Même branche ;
 * 1.0 accepte les mods 0.18 ; en 2.x une branche accepte les mods des branches 2.x antérieures.
 */
export function modCompatible(factorioVersion: string, gameVersion: string): boolean {
	const game = branchOf(gameVersion);
	if (factorioVersion === game) return true;
	if (game === '1.0' && factorioVersion === '0.18') return true;
	const [gM, gm] = game.split('.').map(Number);
	const [mM, mm] = factorioVersion.split('.').map(Number);
	return gM >= 2 && mM === gM && mm <= gm;
}

/** `factorio_version` attendu des mods pour une version du jeu (pour les messages). */
export function modApiOf(gameVersion: string): string {
	const game = branchOf(gameVersion);
	return compareVersions(game, '2.0') >= 0 ? '2.0' : game;
}

/* ================================================================== Portail de mods */

export interface PortalRelease {
	version: string;
	factorioVersion: string;
	releasedAt: number;
	size: number;
	dependencies: string[];
}

export interface PortalMod {
	name: string;
	title: string;
	author: string;
	summary: string;
	downloads: number;
	/** Du plus récent au plus ancien. */
	releases: PortalRelease[];
}

type R = [version: string, factorioVersion: string, daysAgo: number, deps?: string[]];

function pm(name: string, downloads: number, releases: R[], meta?: { title: string; author: string; summary: string; sizeMiB: number }): PortalMod {
	const repo = modFile(name);
	const baseSize = repo?.size ?? (meta?.sizeMiB ?? 1) * MiB;
	return {
		name,
		title: meta?.title ?? repo?.title ?? name,
		author: meta?.author ?? repo?.author ?? '',
		summary: meta?.summary ?? repo?.summary ?? '',
		downloads,
		releases: releases
			.map(([version, factorioVersion, d, deps]) => {
				const file = modFile(name, version);
				return {
					version,
					factorioVersion,
					releasedAt: ago({ d, h: 3 }),
					size: file?.size ?? Math.round(baseSize * (0.85 + (d % 9) / 30)),
					dependencies: deps ?? file?.dependencies ?? (factorioVersion === '2.0' ? (repo?.dependencies ?? []) : [])
				};
			})
			.sort((a, b) => compareVersions(b.version, a.version))
	};
}

/**
 * Index simulé du portail (mods.factorio.com). Les versions du dépôt y figurent, sauf mods
 * patchés, envoyés hors portail ou retirés ; certaines versions du portail sont plus récentes.
 */
export const PORTAL_MODS: PortalMod[] = [
	pm('flib', 2_910_000, [['0.12.9', '1.1', 700], ['0.15.0', '2.0', 300], ['0.16.1', '2.0', 40], ['0.16.2', '2.0', 12], ['0.16.3', '2.0', 2]]),
	pm('RateCalculator', 1_480_000, [['3.2.7', '1.1', 650, ['flib >= 0.12.0']], ['3.3.2', '2.0', 60], ['3.3.4', '2.0', 9], ['3.3.5', '2.0', 1]]),
	pm('even-distribution', 2_130_000, [['1.0.10', '1.1', 800], ['2.0.4', '2.0', 70]]),
	pm('factoryplanner', 2_640_000, [['1.1.75', '1.1', 660, ['flib >= 0.12.0']], ['2.0.21', '2.0', 90], ['2.0.24', '2.0', 34], ['2.0.26', '2.0', 6]]),
	pm('helmod', 1_920_000, [['0.12.19', '1.1', 720], ['2.2.12', '2.0', 45]]),
	pm('FNEI', 1_310_000, [['0.4.1', '1.1', 900], ['0.5.2', '2.0', 130]]),
	pm('BottleneckLite', 1_050_000, [['1.2.6', '1.1', 640], ['1.4.1', '2.0', 80], ['1.4.2', '2.0', 15]]),
	pm('LogisticTrainNetwork', 1_190_000, [['1.18.6', '1.1', 700], ['2.5.2', '2.0', 110]]),
	pm('cybersyn', 610_000, [['1.2.17', '1.1', 600, ['flib >= 0.12.0']], ['2.0.15', '2.0', 85]]),
	pm('squeak-through-2', 380_000, [['0.1.4', '2.0', 150]]),
	pm('Milestones', 980_000, [['1.3.25', '1.1', 620], ['1.4.3', '2.0', 64]]),
	pm('StatsGui', 870_000, [['1.5.2', '1.1', 610, ['flib >= 0.12.0']], ['1.6.1', '2.0', 98]]),
	pm('Todo-List', 760_000, [['19.4.0', '1.1', 800], ['20.0.1', '2.0', 120]]),
	pm('AutoDeconstruct', 1_100_000, [['0.4.3', '1.1', 900], ['1.0.4', '2.0', 140]]),
	pm('textplates', 690_000, [['0.6.5', '1.1', 1000], ['0.7.2', '2.0', 200]]),
	pm('aai-industry', 1_700_000, [['0.5.22', '1.1', 760], ['0.6.10', '2.0', 75]]),
	pm('alien-biomes', 2_350_000, [['0.6.8', '1.1', 780], ['0.7.3', '2.0', 90], ['0.7.4', '2.0', 8]]),
	pm('maraxsis', 420_000, [['1.27.4', '2.0', 26], ['1.28.0', '2.0', 3]]),
	pm('Cerys-Moon-of-Fulgora', 360_000, [['3.1.6', '2.0', 20], ['3.2.0', '2.0', 4]]),
	pm('Muria', 140_000, [['1.12.0', '2.0', 10, ['space-age >= 2.0.0']]]),
	pm('Krastorio2', 1_820_000, [
		['1.3.24', '1.1', 680, ['Krastorio2Assets >= 1.2.1', 'flib >= 0.12.0']],
		['2.0.5', '2.0', 55],
		['2.0.6', '2.0', 23],
		['2.0.7', '2.0', 5]
	]),
	pm('Krastorio2Assets', 1_830_000, [['1.2.1', '1.1', 690], ['1.2.3', '2.0', 120]]),
	pm('Teleporters', 520_000, [['1.1.2', '1.1', 900], ['2.0.3', '2.0', 160]]),
	pm('far-reach', 450_000, [['1.1.3', '1.1', 950], ['2.0.1', '2.0', 170]]),
	pm('informatron', 1_400_000, [['0.3.4', '1.1', 900], ['0.4.3', '2.0', 180]]),
	pm('quality-plus', 95_000, [['1.0.7', '2.0', 40]]),
	pm(
		'Krastorio2-spaced-out',
		240_000,
		[['1.0.12', '2.0', 7, ['Krastorio2Assets >= 1.2.3', 'flib >= 0.16.0', 'space-age >= 2.0.0']]],
		{ title: 'Krastorio 2 Spaced Out', author: 'Polka_37', summary: 'Krastorio 2 adapté à Space Age.', sizeMiB: 6.4 }
	),
	pm(
		'space-exploration',
		1_560_000,
		[
			[
				'0.6.138',
				'1.1',
				560,
				['aai-industry >= 0.5.19', 'alien-biomes >= 0.6.8', 'informatron >= 0.3.4', 'space-exploration-graphics >= 0.6.17', 'space-exploration-postprocess >= 0.6.29', 'jetpack >= 0.3.13']
			]
		],
		{ title: 'Space Exploration', author: 'Earendel', summary: 'Exploration du système solaire (Factorio 1.1 seulement).', sizeMiB: 31 }
	),
	pm('space-exploration-graphics', 1_500_000, [['0.6.17', '1.1', 600]], { title: 'Space Exploration Graphics', author: 'Earendel', summary: 'Graphismes de Space Exploration.', sizeMiB: 420 }),
	pm('space-exploration-postprocess', 1_500_000, [['0.6.29', '1.1', 560]], { title: 'Space Exploration Postprocess', author: 'Earendel', summary: 'Compatibilité de Space Exploration avec les autres mods.', sizeMiB: 0.2 }),
	pm('jetpack', 1_200_000, [['0.3.13', '1.1', 700], ['0.4.16', '2.0', 60]], { title: 'Jetpack', author: 'Earendel', summary: 'Vol au-dessus des obstacles.', sizeMiB: 2.1 }),
	pm('bobores', 980_000, [['1.1.6', '1.1', 720], ['2.0.1', '2.0', 95], ['2.0.2', '2.0', 18]], { title: 'Bob’s Ores', author: 'Bobingabout', summary: 'Ajoute de nombreux minerais (étain, plomb, quartz…).', sizeMiB: 3.6 }),
	pm('Moshine', 88_000, [['1.0.4', '2.0', 11, ['space-age >= 2.0.0']]], { title: 'Moshine', author: 'snouz', summary: 'Planète de calcul pour Space Age.', sizeMiB: 14 })
];

export function portalMod(name: string): PortalMod | undefined {
	portalHooks.track?.();
	portalHooks.versions?.(name);
	return PORTAL_MODS.find((m) => m.name === name);
}

export function portalRelease(name: string, version: string): PortalRelease | undefined {
	return portalMod(name)?.releases.find((r) => r.version === version);
}

/* ---------------------------------------------------------- Versions proposées */

export type ModSource = 'repo' | 'portal';

/** Mod du brouillon : entrée de pack + provenance du zip et ajout automatique éventuel. */
export interface NgMod extends DraftMod {
	source: ModSource;
	/** Ajouté automatiquement comme dépendance de ce mod. */
	requiredBy?: string;
}

export interface VersionChoice {
	version: string;
	factorioVersion: string;
	inRepo: boolean;
	onPortal: boolean;
	compatible: boolean;
	size: number;
	dependencies: string[];
}

/** Versions connues d'un mod (dépôt ∪ portail), de la plus récente à la plus ancienne. */
export function versionChoices(name: string, gameVersion: string): VersionChoice[] {
	const map = new Map<string, VersionChoice>();
	for (const r of portalMod(name)?.releases ?? []) {
		map.set(r.version, {
			version: r.version,
			factorioVersion: r.factorioVersion,
			inRepo: false,
			onPortal: true,
			compatible: modCompatible(r.factorioVersion, gameVersion),
			size: r.size,
			dependencies: r.dependencies
		});
	}
	for (const f of MOD_FILES.filter((x) => x.name === name)) {
		const prev = map.get(f.version);
		map.set(f.version, {
			version: f.version,
			factorioVersion: f.factorioVersion,
			inRepo: true,
			onPortal: !!prev,
			compatible: modCompatible(f.factorioVersion, gameVersion),
			size: f.size,
			dependencies: f.dependencies
		});
	}
	return [...map.values()].sort((a, b) => compareVersions(b.version, a.version));
}

/**
 * Version proposée par défaut : la dernière du portail compatible (si les identifiants sont
 * configurés), sinon la dernière du dépôt compatible.
 */
export function defaultChoice(choices: readonly VersionChoice[], portalConnected: boolean): VersionChoice | undefined {
	return (portalConnected ? choices.find((c) => c.compatible && c.onPortal) : undefined) ?? choices.find((c) => c.compatible && c.inRepo);
}

/* ---------------------------------------------------------- Dépendances */

export interface ParsedDep {
	kind: 'required' | 'optional' | 'hidden' | 'conflict' | 'no_order';
	name: string;
	op?: string;
	version?: string;
}

export function parseDep(dep: string): ParsedDep | undefined {
	const m = dep.trim().match(/^(\(\?\)|\?|!|~|\+)?\s*([^<>=\s][^<>=]*?)\s*(?:(<=|>=|<|>|=)\s*(\S+))?$/);
	if (!m) return undefined;
	const prefix = m[1];
	const kind = prefix === '?' || prefix === '+' ? 'optional' : prefix === '(?)' ? 'hidden' : prefix === '!' ? 'conflict' : prefix === '~' ? 'no_order' : 'required';
	return { kind, name: m[2].trim(), op: m[3], version: m[4] };
}

const BASE_NAMES = new Set(['base', 'core', 'space-age', 'quality', 'elevated-rails']);

/** Dépendances obligatoires d'une version, hors jeu de base et DLC. */
export function requiredDeps(dependencies: readonly string[]): ParsedDep[] {
	return dependencies
		.map(parseDep)
		.filter((d): d is ParsedDep => !!d && (d.kind === 'required' || d.kind === 'no_order') && !BASE_NAMES.has(d.name));
}

/** DLC requis mais désactivé, ou interdit mais activé, d'après les dépendances d'une version. */
export function dlcIssue(dependencies: readonly string[], builtins: Record<BuiltinMod, boolean>): { dlc: BuiltinMod; conflict: boolean } | undefined {
	for (const d of dependencies.map(parseDep)) {
		if (!d || !(ALL_DLC as string[]).includes(d.name)) continue;
		const dlc = d.name as BuiltinMod;
		if ((d.kind === 'required' || d.kind === 'no_order') && !builtins[dlc]) return { dlc, conflict: false };
		if (d.kind === 'conflict' && builtins[dlc]) return { dlc, conflict: true };
	}
	return undefined;
}

export function satisfies(version: string, dep: ParsedDep): boolean {
	if (!dep.op || !dep.version) return true;
	const c = compareVersions(version, dep.version);
	switch (dep.op) {
		case '>=':
			return c >= 0;
		case '>':
			return c > 0;
		case '<=':
			return c <= 0;
		case '<':
			return c < 0;
		default:
			return c === 0;
	}
}

/* ---------------------------------------------------------- Recherche */

export interface SearchHit {
	name: string;
	title: string;
	author: string;
	summary: string;
	downloads: number | null;
	inRepo: boolean;
	onPortal: boolean;
}

function score(hit: SearchHit, q: string): number {
	const n = hit.name.toLowerCase();
	const ti = hit.title.toLowerCase();
	if (n === q || ti === q) return 0;
	if (n.startsWith(q) || ti.startsWith(q)) return 1;
	if (n.includes(q) || ti.includes(q)) return 2;
	return 3;
}

/** Recherche dans le dépôt du serveur (immédiate). */
export function searchRepo(query: string): SearchHit[] {
	const q = query.trim().toLowerCase();
	if (!q) return [];
	const names = [...new Set(MOD_FILES.map((f) => f.name))];
	return names
		.map((name) => {
			const f = modFile(name)!;
			return { name, title: f.title, author: f.author, summary: f.summary, downloads: null, inRepo: true, onPortal: false };
		})
		.filter((h) => `${h.name} ${h.title} ${h.author} ${h.summary}`.toLowerCase().includes(q))
		.sort((a, b) => score(a, q) - score(b, q));
}

/** Recherche sur le portail (simulée : `GET /api/mods?namelist=…` côté serveur). */
export function searchPortal(query: string, branch = '2.0'): SearchHit[] {
	const q = query.trim().toLowerCase();
	if (!q) return [];
	portalHooks.track?.();
	portalHooks.search?.(query, branch);
	return PORTAL_MODS.filter((m) => `${m.name} ${m.title} ${m.author} ${m.summary}`.toLowerCase().includes(q))
		.map((m) => ({ name: m.name, title: m.title, author: m.author, summary: m.summary, downloads: m.downloads, inRepo: false, onPortal: true }))
		.sort((a, b) => score(a, q) - score(b, q) || (b.downloads ?? 0) - (a.downloads ?? 0));
}

/** Fusionne les résultats des deux sources (un résultat par mod, badges de source). */
export function mergeHits(repo: readonly SearchHit[], portal: readonly SearchHit[], query: string): SearchHit[] {
	const q = query.trim().toLowerCase();
	const map = new Map<string, SearchHit>();
	for (const h of repo) map.set(h.name, { ...h });
	for (const h of portal) {
		const prev = map.get(h.name);
		if (prev) {
			prev.onPortal = true;
			prev.downloads = h.downloads;
		} else map.set(h.name, { ...h });
	}
	return [...map.values()].sort((a, b) => score(a, q) - score(b, q) || Number(b.inRepo) - Number(a.inRepo) || (b.downloads ?? 0) - (a.downloads ?? 0));
}

export const SEARCH_EXAMPLES = ['krastorio', 'space', 'bob', 'flib', 'biomes'] as const;

/* ================================================================== Apports des mods à la carte */

export type StartupValue = boolean | number | string;

/** Réglage startup d'un mod qui influe sur la génération (écrit dans `mod-settings.dat`). */
export interface StartupSettingDef {
	name: string;
	mod: string;
	type: 'bool' | 'int' | 'double' | 'string';
	default: StartupValue;
	allowed?: string[];
	min?: number;
	max?: number;
	step?: number;
	/** Clé d'unité (`new-game.units.*`). */
	unit?: string;
}

/** Ressource (autoplace control) ajoutée par un mod. */
export interface ModResourceDef {
	key: string;
	mod: string;
	/** Réglage startup booléen qui l'active (ressource absente sinon). */
	enabledBy?: string;
	/** Générée hors de Nauvis (autres planètes du mod). */
	offworld?: boolean;
}

export interface MapContext {
	gen: MapGenForm;
	settings: MapSettingsForm;
	resources: Record<string, Autoplace>;
}

/** Preset de carte déclaré par un mod (`data.raw['map-gen-presets']`). */
export interface ModPresetDef {
	id: string;
	mod: string;
	apply: (ctx: MapContext) => void;
}

interface ModMapContribution {
	resources?: { key: string; enabledBy?: string; offworld?: boolean }[];
	presets?: { id: string; apply: (ctx: MapContext) => void }[];
	/** Preset recommandé par le mod (appliqué d'office si l'admin n'a rien choisi). */
	recommendedPreset?: string;
	startup?: Omit<StartupSettingDef, 'mod'>[];
	/** Surfaces (planètes, lunes) ajoutées, générées par le mod lui-même. */
	surfaces?: string[];
}

const ap = (frequency = 1, size = 1, richness = 1): Autoplace => ({ frequency, size, richness });

function setRes(ctx: MapContext, key: string, value: Autoplace) {
	ctx.resources[key] = value;
}

const KRASTORIO_RESOURCES = [{ key: 'imersite' }, { key: 'rare-metals' }, { key: 'mineral-water' }];

const KRASTORIO_PRESET = (ctx: MapContext) => {
	ctx.gen.startingArea = 2;
	setRes(ctx, 'imersite', ap(1, 1, 2));
	setRes(ctx, 'rare-metals', ap(1, 2, 1));
	setRes(ctx, 'mineral-water', ap(1, 1, 1));
	ctx.gen.resources['crude-oil'] = ap(1, 1, 2);
	ctx.settings.techPriceMultiplier = 1;
};

const BOB_ORES = ['tin-ore', 'lead-ore', 'quartz', 'silver-ore', 'zinc-ore', 'bauxite-ore', 'rutile-ore', 'gem-ore'] as const;
const BOB_DISABLED_BY_DEFAULT = new Set(['zinc-ore', 'bauxite-ore', 'rutile-ore']);
const bobSetting = (ore: string) => `bobmods-ores-enable${ore.replace(/-ore$/, '').replace(/-/g, '')}`;

export const MOD_MAP: Record<string, ModMapContribution> = {
	Krastorio2: {
		resources: KRASTORIO_RESOURCES,
		presets: [{ id: 'kr-default', apply: KRASTORIO_PRESET }],
		recommendedPreset: 'kr-default',
		startup: [
			{ name: 'kr-finite-oil', type: 'bool', default: false },
			{ name: 'kr-rare-metals-richness', type: 'string', default: 'normal', allowed: ['poor', 'normal', 'rich'] }
		]
	},
	'Krastorio2-spaced-out': {
		resources: KRASTORIO_RESOURCES,
		presets: [{ id: 'kr-default', apply: KRASTORIO_PRESET }],
		recommendedPreset: 'kr-default',
		startup: [{ name: 'kr-finite-oil', type: 'bool', default: false }]
	},
	'alien-biomes': {
		startup: [
			{ name: 'alien-biomes-include-volcanic', type: 'bool', default: true },
			{ name: 'alien-biomes-include-snow', type: 'bool', default: true },
			{ name: 'alien-biomes-disable-vegetation', type: 'bool', default: false }
		]
	},
	'space-exploration': {
		resources: [
			{ key: 'se-water-ice', offworld: true },
			{ key: 'se-methane-ice', offworld: true },
			{ key: 'se-beryllium-ore', offworld: true },
			{ key: 'se-cryonite', offworld: true },
			{ key: 'se-holmium-ore', offworld: true },
			{ key: 'se-iridium-ore', offworld: true },
			{ key: 'se-vulcanite', offworld: true },
			{ key: 'se-vitamelange', offworld: true }
		],
		presets: [
			{
				id: 'se-default',
				apply: (ctx) => {
					ctx.gen.startingArea = 2;
					ctx.gen.cliffs = 1 / 2;
					ctx.settings.expansionMinCooldownMin = 6;
					ctx.settings.expansionMaxCooldownMin = 90;
				}
			}
		],
		recommendedPreset: 'se-default',
		startup: [{ name: 'se-meteor-interval', type: 'int', default: 10, min: 1, max: 60, unit: 'min' }],
		surfaces: ['se-universe']
	},
	bobores: {
		resources: BOB_ORES.map((key) => ({ key, enabledBy: bobSetting(key) })),
		startup: [
			...BOB_ORES.map((ore) => ({ name: bobSetting(ore), type: 'bool' as const, default: !BOB_DISABLED_BY_DEFAULT.has(ore) })),
			{ name: 'bobmods-ores-unsortedgemore', type: 'bool', default: true }
		]
	},
	maraxsis: { surfaces: ['maraxsis'] },
	'Cerys-Moon-of-Fulgora': { surfaces: ['cerys'] },
	Muria: { surfaces: ['muria'] },
	Moshine: { surfaces: ['moshine'] }
};

export interface MapContributions {
	/** Une entrée par ressource ; `mods` liste les mods qui la déclarent. */
	resources: (ModResourceDef & { mods: string[] })[];
	presets: ModPresetDef[];
	startup: StartupSettingDef[];
	surfaces: { key: string; mod: string }[];
	recommended: { preset: string; mod: string } | null;
}

/** Ce que les mods activés du pack apportent au formulaire de carte. */
export function mapContributions(modNames: readonly string[]): MapContributions {
	const out: MapContributions = { resources: [], presets: [], startup: [], surfaces: [], recommended: null };
	for (const mod of modNames) {
		const c = MOD_MAP[mod];
		if (!c) continue;
		for (const r of c.resources ?? []) {
			const prev = out.resources.find((x) => x.key === r.key);
			if (prev) prev.mods.push(mod);
			else out.resources.push({ ...r, mod, mods: [mod] });
		}
		for (const p of c.presets ?? []) if (!out.presets.some((x) => x.id === p.id)) out.presets.push({ ...p, mod });
		for (const s of c.startup ?? []) if (!out.startup.some((x) => x.name === s.name)) out.startup.push({ ...s, mod });
		for (const s of c.surfaces ?? []) out.surfaces.push({ key: s, mod });
		if (c.recommendedPreset && !out.recommended) out.recommended = { preset: c.recommendedPreset, mod };
	}
	return out;
}

export const DEFAULT_AUTOPLACE: Autoplace = ap();

/* ---------------------------------------------------------- Réglages demandés par les packs */

export interface PackMapProfile {
	/** Preset que le pack demande pour ses nouvelles parties. */
	preset?: string;
	/** Valeurs startup enregistrées dans le `mod-settings.dat` du pack. */
	startup?: Record<string, StartupValue>;
}

export const PACK_MAP_PROFILES: Record<string, PackMapProfile> = {
	[PACKS[1].id]: { preset: 'kr-default', startup: { 'kr-finite-oil': true, 'alien-biomes-include-snow': false } },
	[PACKS[2].id]: { startup: { 'alien-biomes-disable-vegetation': true } }
};
