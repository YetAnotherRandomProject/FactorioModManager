/**
 * Données et calculs des écrans 8 (Modpacks) et 10 (Mises à jour), PLAN.md §3.4, §3.6, §3.7, §6.2.
 *
 * Module pur (aucun état réactif, aucun texte d'interface) : catalogue fictif du portail
 * (versions voisines, changelogs), révisions structurées des packs, lignes du tableau des mods
 * et calcul de la « boîte d'aperçu » (`POST /packs/{id}/changes/preview`). L'état modifiable
 * (packs, révisions, propositions) vit dans `src/routes/(app)/modpacks/packs.svelte.ts`.
 *
 * Les messages renvoyés sont des codes + paramètres : les écrans les traduisent avec
 * `t('modpacks-majs.…')`.
 */
import { MOD_FILES, PACKS, PACK_REVISIONS, SAVE_RESOLUTIONS, UPDATE_PROPOSALS, modFile } from './core.ts';
import type {
	BuiltinMod,
	ModFile,
	ModOrigin,
	Pack,
	PackMod,
	PortalStatus,
	Save,
	SaveResolution,
	UpdateProposal
} from './types.ts';
import { BUILTIN_MODS } from './types.ts';
import { ago, fakeCrc, fakeHash } from './util.ts';

const KiB = 1024;
const MiB = 1024 * KiB;

/* ------------------------------------------------------------------ Versions */

/** Compare deux versions « a.b.c » numériquement (négatif si a < b). */
export function compareVersions(a: string, b: string): number {
	const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
	const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const d = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (d !== 0) return d;
	}
	return 0;
}

/** Version de patch hors portail (`x.y.65000+k`, PLAN.md §3.6). */
export function isPatchVersion(version: string): boolean {
	const patch = Number.parseInt(version.split('.')[2] ?? '0', 10);
	return patch >= 65000;
}

/* ------------------------------------------------------------------ Changelogs */

export type ChangelogKind = 'feature' | 'fix' | 'change' | 'important';
export interface ChangelogLine {
	kind: ChangelogKind;
	text: string;
}
export interface ChangelogEntry {
	version: string;
	lines: ChangelogLine[];
}

/* ------------------------------------------------------------------ Catalogue du portail */

/** Version connue d'un mod : dans le dépôt du serveur et/ou sur le portail. */
export interface VersionOption {
	key: string;
	name: string;
	version: string;
	sha1: string;
	size: number;
	releasedAt: number;
	factorioVersion: string;
	portalStatus: PortalStatus;
	origin: ModOrigin;
	/** Le zip est déjà dans le dépôt (sinon il sera téléchargé à l'application). */
	inRepository: boolean;
	/** Zip envoyé dont le SHA1 diffère de celui du portail pour la même version. */
	hashMismatch: boolean;
	dependencies: string[];
	changelog: ChangelogLine[];
	file?: ModFile;
}

export interface CatalogSeed {
	name: string;
	version: string;
	releasedAt: number;
	size: number;
	deps?: string[];
	status?: PortalStatus;
	changelog?: ChangelogLine[];
	/** `factorio_version` d'info.json (2.0 par défaut). */
	factorio?: string;
}

/** Mods du portail absents du dépôt (proposés à l'ajout). */
export const PORTAL_ONLY_MODS: readonly Pick<ModFile, 'name' | 'title' | 'author' | 'summary' | 'licenseId' | 'licenseTitle' | 'redistributable'>[] = [
	{ name: 'bobinserters', title: 'Bob’s Adjustable Inserters', author: 'Bobingabout', summary: 'Inserter direction and range settings.', licenseId: 'default_mit', licenseTitle: 'MIT', redistributable: true },
	{ name: 'nixie-tubes', title: 'Nixie Tubes', author: 'justarandomgeek', summary: 'Decorative numeric displays driven by circuits.', licenseId: 'default_mit', licenseTitle: 'MIT', redistributable: true },
	{ name: 'jetpack', title: 'Jetpack', author: 'Earendel', summary: 'Fly over obstacles and water with a fuel-powered jetpack.', licenseId: 'custom', licenseTitle: 'Earendel (restrictive)', redistributable: false },
	{ name: 'PickerDollies', title: 'Picker Dollies', author: 'Nexela', summary: 'Move placed entities one tile at a time.', licenseId: 'default_mit', licenseTitle: 'MIT', redistributable: true }
];

/** Versions du portail qui ne sont pas (encore) dans le dépôt, ou plus anciennes. */
export const CATALOG: CatalogSeed[] = [
	{ name: 'flib', version: '0.16.3', releasedAt: ago({ h: 20 }), size: 216 * KiB },
	{ name: 'flib', version: '0.16.1', releasedAt: ago({ d: 31 }), size: 213 * KiB, changelog: [{ kind: 'fix', text: 'Fixed dictionary translations for locales with plural forms.' }] },
	{ name: 'flib', version: '0.16.0', releasedAt: ago({ d: 58 }), size: 212 * KiB, changelog: [{ kind: 'feature', text: 'Added quality helpers.' }, { kind: 'change', text: 'Minimum Factorio version is now 2.0.' }] },
	{ name: 'factoryplanner', version: '2.0.26', releasedAt: ago({ h: 22 }), size: 1.45 * MiB, deps: ['flib >= 0.16.0'] },
	{ name: 'factoryplanner', version: '2.0.25', releasedAt: ago({ d: 6 }), size: 1.42 * MiB, deps: ['flib >= 0.16.0'] },
	{ name: 'factoryplanner', version: '2.0.22', releasedAt: ago({ d: 47 }), size: 1.38 * MiB, deps: ['flib >= 0.15.0'], changelog: [{ kind: 'fix', text: 'Fixed a desync when two players edit the same factory.' }] },
	{ name: 'factoryplanner', version: '2.0.21', releasedAt: ago({ d: 52 }), size: 1.38 * MiB, deps: ['flib >= 0.15.0'], status: 'version_deleted', changelog: [{ kind: 'change', text: 'Reworked the recipe picker.' }] },
	{ name: 'factoryplanner', version: '2.0.24', releasedAt: ago({ d: 34 }), size: 1.4 * MiB, deps: ['flib >= 0.16.0'], changelog: [{ kind: 'feature', text: 'Added support for Factorio 2.1.' }, { kind: 'fix', text: 'Fixed module effects on beacons with quality.' }] },
	{ name: 'RateCalculator', version: '3.3.5', releasedAt: ago({ h: 19 }), size: 99 * KiB, deps: ['flib >= 0.15.0'] },
	{ name: 'RateCalculator', version: '3.3.4', releasedAt: ago({ d: 9 }), size: 98 * KiB, deps: ['flib >= 0.15.0'], changelog: [{ kind: 'fix', text: 'Fixed rates of machines affected by quality modules.' }] },
	{ name: 'RateCalculator', version: '3.3.3', releasedAt: ago({ d: 15 }), size: 98 * KiB, deps: ['flib >= 0.15.0'], changelog: [{ kind: 'change', text: 'Selection tool now ignores ghosts.' }] },
	{ name: 'RateCalculator', version: '3.3.2', releasedAt: ago({ d: 41 }), size: 97 * KiB, deps: ['flib >= 0.15.0'] },
	{ name: 'LogisticTrainNetwork', version: '2.5.3', releasedAt: ago({ d: 2 }), size: 515 * KiB },
	{ name: 'LogisticTrainNetwork', version: '2.5.2', releasedAt: ago({ d: 74 }), size: 510 * KiB, changelog: [{ kind: 'fix', text: 'Fixed depot priorities.' }] },
	{ name: 'cybersyn', version: '2.0.16', releasedAt: ago({ d: 1, h: 2 }), size: 702 * KiB, deps: ['flib >= 0.16.3', '? elevated-rails'] },
	{ name: 'Krastorio2', version: '2.0.7', releasedAt: ago({ d: 2, h: 4 }), size: 5.9 * MiB, deps: ['Krastorio2Assets >= 1.2.3', 'flib >= 0.15.0', '! space-age'] },
	{ name: 'Krastorio2', version: '2.0.5', releasedAt: ago({ d: 40 }), size: 5.8 * MiB, deps: ['Krastorio2Assets >= 1.2.3', 'flib >= 0.15.0', '! space-age'], changelog: [{ kind: 'fix', text: 'Fixed loaders not connecting to K2 belts.' }] },
	{ name: 'StatsGui', version: '1.6.2', releasedAt: ago({ d: 1, h: 8 }), size: 33 * KiB, deps: ['flib >= 0.15.0'] },
	{ name: 'Milestones', version: '1.4.4', releasedAt: ago({ h: 2 }), size: 156 * KiB, changelog: [{ kind: 'feature', text: 'Milestones can now be exported as a string.' }, { kind: 'fix', text: 'Fixed the milestone timer after a save migration.' }] },
	{ name: 'Muria', version: '1.12.0', releasedAt: ago({ h: 5 }), size: 6.4 * MiB, deps: ['space-age >= 2.0.0'], changelog: [{ kind: 'important', text: 'Ice biome generation changed: unexplored chunks will look different.' }, { kind: 'fix', text: 'Fixed cryo plants on Muria.' }] },
	{ name: 'BottleneckLite', version: '1.4.1', releasedAt: ago({ d: 64 }), size: 40 * KiB },
	{ name: 'Cerys-Moon-of-Fulgora', version: '3.1.6', releasedAt: ago({ d: 19 }), size: 21 * MiB, deps: ['space-age >= 2.0.0'] },
	{ name: 'bobinserters', version: '2.0.2', releasedAt: ago({ d: 12 }), size: 145 * KiB },
	{ name: 'bobinserters', version: '2.0.1', releasedAt: ago({ d: 70 }), size: 144 * KiB },
	{ name: 'nixie-tubes', version: '2.0.4', releasedAt: ago({ d: 25 }), size: 88 * KiB },
	{ name: 'aai-industry', version: '0.6.10', releasedAt: ago({ d: 90 }), size: 9.8 * MiB, deps: ['base >= 2.0.0'] },
	{ name: 'jetpack', version: '0.4.14', releasedAt: ago({ d: 8 }), size: 1.1 * MiB, changelog: [{ kind: 'fix', text: 'Fixed landing on Gleba water tiles.' }] },
	{ name: 'jetpack', version: '0.4.13', releasedAt: ago({ d: 44 }), size: 1.1 * MiB },
	{ name: 'PickerDollies', version: '2.6.2', releasedAt: ago({ d: 21 }), size: 61 * KiB },
	{ name: 'PickerDollies', version: '2.6.1', releasedAt: ago({ d: 80 }), size: 60 * KiB },
	// Anciennes versions pour Factorio 1.1 : visibles sur le portail, jamais proposées à un pack 2.x.
	{ name: 'flib', version: '0.12.9', releasedAt: ago({ d: 460 }), size: 190 * KiB, factorio: '1.1' },
	{ name: 'factoryplanner', version: '1.1.80', releasedAt: ago({ d: 430 }), size: 1.2 * MiB, deps: ['flib >= 0.12.0'], factorio: '1.1' },
	{ name: 'RateCalculator', version: '3.2.7', releasedAt: ago({ d: 455 }), size: 91 * KiB, deps: ['flib >= 0.12.0'], factorio: '1.1' },
	{ name: 'jetpack', version: '0.3.14', releasedAt: ago({ d: 500 }), size: 0.9 * MiB, factorio: '1.1' },
	{ name: 'PickerDollies', version: '1.2.6', releasedAt: ago({ d: 520 }), size: 52 * KiB, factorio: '1.1' }
];

/** Changelogs connus, par `name@version` (propositions de la nuit + catalogue). */
export const CHANGELOGS: Map<string, ChangelogLine[]> = (() => {
	const map = new Map<string, ChangelogLine[]>();
	for (const seed of CATALOG) if (seed.changelog) map.set(`${seed.name}@${seed.version}`, seed.changelog);
	for (const p of UPDATE_PROPOSALS) {
		for (const entry of p.changelog) map.set(`${p.name}@${entry.version}`, entry.lines);
	}
	return map;
})();

/**
 * Branchement sur un vrai serveur : `track` lit un compteur réactif (les écrans se recalculent
 * quand des données du portail arrivent), `search` et `versions` lancent les requêtes.
 */
export const portalHooks: { track?: () => void; search?: (query: string, branch: string) => void; versions?: (name: string) => void } = {};

/** SHA1 du zip du portail pour une version (même formule que `core.ts`). */
export function portalSha1(name: string, version: string): string {
	return fakeHash(`${name}@${version}:portal`);
}

/** Informations générales d'un mod (titre, auteur, licence) : dépôt d'abord, portail sinon. */
export function modInfo(name: string): Pick<ModFile, 'name' | 'title' | 'author' | 'summary' | 'licenseId' | 'licenseTitle' | 'redistributable'> | undefined {
	return modFile(name) ?? PORTAL_ONLY_MODS.find((m) => m.name === name);
}

/** Toutes les versions connues d'un mod, de la plus récente à la plus ancienne. */
export function versionsOf(name: string, extraFiles: readonly ModFile[] = []): VersionOption[] {
	portalHooks.track?.();
	portalHooks.versions?.(name);
	const out: VersionOption[] = [];
	const files = [...MOD_FILES, ...extraFiles].filter((f) => f.name === name);
	for (const file of files) {
		const seed = CATALOG.find((c) => c.name === name && c.version === file.version);
		out.push({
			key: `${file.version}#${file.sha1}`,
			name,
			version: file.version,
			sha1: file.sha1,
			size: file.size,
			releasedAt: seed?.releasedAt ?? file.addedAt,
			factorioVersion: file.factorioVersion,
			portalStatus: file.portalStatus,
			origin: file.origin,
			inRepository: true,
			hashMismatch: !!file.portalSha1 && file.portalSha1 !== file.sha1,
			dependencies: file.dependencies,
			changelog: CHANGELOGS.get(`${name}@${file.version}`) ?? [],
			file
		});
	}
	for (const seed of CATALOG.filter((c) => c.name === name)) {
		const sha1 = portalSha1(name, seed.version);
		if (out.some((o) => o.sha1 === sha1)) continue;
		const sibling = files[0];
		out.push({
			key: `${seed.version}#${sha1}`,
			name,
			version: seed.version,
			sha1,
			size: seed.size,
			releasedAt: seed.releasedAt,
			factorioVersion: seed.factorio ?? '2.0',
			portalStatus: seed.status ?? 'available',
			origin: 'portal',
			inRepository: false,
			hashMismatch: false,
			dependencies: seed.deps ?? sibling?.dependencies ?? [],
			changelog: CHANGELOGS.get(`${name}@${seed.version}`) ?? []
		});
	}
	return out.sort((a, b) => compareVersions(b.version, a.version) || Number(a.hashMismatch) - Number(b.hashMismatch));
}

/**
 * Un mod déclarant `factorio_version` « a.b » se charge sur une branche « a.c » avec c ≥ b
 * (règle de la maquette : un mod 2.0 tourne sur 2.0 et 2.1, jamais un mod 1.1 sur 2.x).
 */
export function isCompatible(factorioVersion: string, branch: string): boolean {
	const [fa, fb] = factorioVersion.split('.').map((n) => Number.parseInt(n, 10) || 0);
	const [ba, bb] = branch.split('.').map((n) => Number.parseInt(n, 10) || 0);
	return fa === ba && fb <= bb;
}

/**
 * Versions qu'un pack peut utiliser : compatibles avec sa branche ; sans identifiants du
 * portail, seules les versions déjà présentes dans le dépôt du serveur sont accessibles.
 */
export function availableVersions(name: string, branch: string, portal: boolean, extraFiles: readonly ModFile[] = []): VersionOption[] {
	return versionsOf(name, extraFiles).filter((v) => isCompatible(v.factorioVersion, branch) && (portal || v.inRepository));
}

/** Version proposée par défaut : la dernière du portail, sinon la plus récente du dépôt. */
export function defaultVersion(options: readonly VersionOption[]): VersionOption | undefined {
	return (
		options.find((o) => o.portalStatus === 'available' && !o.hashMismatch && o.origin !== 'patched') ??
		options.find((o) => o.inRepository && o.origin !== 'patched') ??
		options[0]
	);
}

/** Résultat de la recherche unifiée (dépôt du serveur + portail). */
export interface ModSearchResult {
	name: string;
	title: string;
	author: string;
	summary: string;
	licenseTitle: string;
	restrictive: boolean;
	inRepository: boolean;
	onPortal: boolean;
	/** Dernière version du portail compatible avec la branche. */
	latestPortal?: string;
	/** Nombre de versions utilisables par le pack. */
	versions: number;
}

/**
 * Recherche unifiée (`GET /mods/search?q=&branch=`) : une seule requête interroge le dépôt du
 * serveur et, si les identifiants sont configurés, le portail. Les mods sans aucune version
 * utilisable sur la branche sont écartés.
 */
export function searchMods(
	query: string,
	options: { branch: string; portal: boolean; exclude?: ReadonlySet<string>; extraFiles?: readonly ModFile[] }
): ModSearchResult[] {
	portalHooks.track?.();
	if (options.portal) portalHooks.search?.(query, options.branch);
	const extra = options.extraFiles ?? [];
	const q = query.trim().toLowerCase();
	const names = new Set<string>([...MOD_FILES, ...extra].map((f) => f.name));
	if (options.portal) for (const m of PORTAL_ONLY_MODS) names.add(m.name);
	const out: ModSearchResult[] = [];
	for (const name of names) {
		if (options.exclude?.has(name)) continue;
		const info = modInfo(name);
		if (!info) continue;
		if (q && !name.toLowerCase().includes(q) && !info.title.toLowerCase().includes(q) && !info.author.toLowerCase().includes(q)) continue;
		const usable = availableVersions(name, options.branch, options.portal, extra);
		if (!usable.length) continue;
		const all = versionsOf(name, extra);
		const latest = usable.find((v) => v.portalStatus === 'available' && !v.hashMismatch && v.origin !== 'patched');
		out.push({
			name,
			title: info.title,
			author: info.author,
			summary: info.summary,
			licenseTitle: info.licenseTitle,
			restrictive: !info.redistributable,
			inRepository: all.some((v) => v.inRepository),
			onPortal: options.portal && all.some((v) => v.portalStatus === 'available' && v.origin !== 'patched'),
			latestPortal: options.portal ? latest?.version : undefined,
			versions: usable.length
		});
	}
	const rank = (r: ModSearchResult) => (!q ? 0 : r.name.toLowerCase() === q ? 0 : r.title.toLowerCase().startsWith(q) || r.name.toLowerCase().startsWith(q) ? 1 : 2);
	return out.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}

/** Version précise (par SHA1, sinon par numéro). */
export function versionOption(name: string, version: string, sha1?: string | null, extraFiles: readonly ModFile[] = []): VersionOption | undefined {
	const all = versionsOf(name, extraFiles);
	return (sha1 ? all.find((v) => v.sha1 === sha1) : undefined) ?? all.find((v) => v.version === version && !v.hashMismatch) ?? all.find((v) => v.version === version);
}

/** Dernière version disponible sur le portail (hors patchs). */
export function latestPortalVersion(name: string): VersionOption | undefined {
	return versionsOf(name).find((v) => v.portalStatus === 'available' && v.origin !== 'patched' && !v.hashMismatch);
}

/** Fichier (réel ou synthétisé depuis le catalogue) correspondant à une entrée de pack. */
export function fileFor(name: string, version: string, sha1: string | null, extraFiles: readonly ModFile[] = []): ModFile | undefined {
	const real = [...MOD_FILES, ...extraFiles].find((f) => (sha1 ? f.sha1 === sha1 : f.name === name && f.version === version));
	if (real) return real;
	const option = versionOption(name, version, sha1, extraFiles);
	if (!option || !sha1) return undefined;
	const info = modInfo(name);
	return {
		sha1: option.sha1,
		name,
		title: info?.title ?? name,
		author: info?.author ?? '—',
		version,
		size: option.size,
		origin: 'portal',
		portalSha1: option.sha1,
		portalStatus: option.portalStatus,
		portalCheckedAt: ago({ h: 7, m: 12 }),
		factorioVersion: option.factorioVersion,
		licenseId: info?.licenseId ?? 'default_mit',
		licenseTitle: info?.licenseTitle ?? 'MIT',
		redistributable: info?.redistributable ?? true,
		servePublic: true,
		addedAt: Date.now(),
		addedBy: null,
		summary: info?.summary ?? '',
		dependencies: option.dependencies
	};
}

/** Changelog entre deux versions (montée : (from, to] ; descente : (to, from]). */
export function changelogBetween(name: string, from: string | null, to: string): ChangelogEntry[] {
	const versions = versionsOf(name).filter((v) => !v.hashMismatch);
	const seen = new Set<string>();
	const out: ChangelogEntry[] = [];
	for (const v of versions) {
		if (seen.has(v.version)) continue;
		const up = from === null ? compareVersions(v.version, to) <= 0 && v.version === to : compareVersions(v.version, from) > 0 && compareVersions(v.version, to) <= 0;
		const down = from !== null && compareVersions(v.version, to) > 0 && compareVersions(v.version, from) <= 0;
		if ((up || down) && v.changelog.length) {
			seen.add(v.version);
			out.push({ version: v.version, lines: v.changelog });
		}
	}
	return out;
}

/* ------------------------------------------------------------------ Dépendances */

export type DependencyKind = 'required' | 'optional' | 'hidden' | 'conflict' | 'noOrder';
export interface Dependency {
	kind: DependencyKind;
	name: string;
	op?: string;
	version?: string;
}

/** Analyse une dépendance d'`info.json` (`! x`, `? x >= 1.0`, `(?) x`, `~ x`, `x >= 1.0`). */
export function parseDependency(raw: string): Dependency {
	const m = raw.trim().match(/^(\(\?\)|\?|!|~)?\s*([^<>=]+?)\s*(?:(<=|>=|<|>|=)\s*([\d.]+))?$/);
	if (!m) return { kind: 'required', name: raw.trim() };
	const prefix = m[1];
	const kind: DependencyKind = prefix === '!' ? 'conflict' : prefix === '?' ? 'optional' : prefix === '(?)' ? 'hidden' : prefix === '~' ? 'noOrder' : 'required';
	return { kind, name: m[2].trim(), op: m[3], version: m[4] };
}

function satisfies(version: string, op: string | undefined, wanted: string | undefined): boolean {
	if (!op || !wanted) return true;
	const c = compareVersions(version, wanted);
	switch (op) {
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

const DLC_NAMES = new Set<string>(['base', ...BUILTIN_MODS]);

export type DepIssueKind = 'missing' | 'version' | 'disabled' | 'conflict' | 'conflictDlc' | 'optionalDlc' | 'requiredDlc';

export interface DepIssue {
	kind: DepIssueKind;
	/** Mod qui déclare la dépendance. */
	mod: string;
	dep: string;
	requirement: string;
	found?: string;
	/** Bloquant (erreur) ou simple information. */
	error: boolean;
	/** N'existait pas avant le changement. */
	isNew: boolean;
	/** Correction proposée : ajouter / passer ce mod à cette version. */
	fix?: { name: string; version: string; sha1: string };
}

function depsOf(entry: PackMod, extraFiles: readonly ModFile[]): string[] {
	return versionOption(entry.name, entry.version, entry.sha1, extraFiles)?.dependencies ?? modFile(entry.name)?.dependencies ?? [];
}

function evaluate(mods: readonly PackMod[], builtins: readonly BuiltinMod[], extraFiles: readonly ModFile[]): Omit<DepIssue, 'isNew'>[] {
	const issues: Omit<DepIssue, 'isNew'>[] = [];
	const byName = new Map(mods.map((m) => [m.name, m]));
	const dlc = new Set<string>(['base', ...builtins]);
	for (const mod of mods.filter((m) => m.enabled)) {
		for (const raw of depsOf(mod, extraFiles)) {
			const dep = parseDependency(raw);
			if (dep.kind === 'noOrder' && !byName.has(dep.name) && !DLC_NAMES.has(dep.name)) continue;
			const requirement = raw.trim();
			if (DLC_NAMES.has(dep.name)) {
				const active = dlc.has(dep.name);
				if (dep.kind === 'conflict' && active) issues.push({ kind: 'conflictDlc', mod: mod.name, dep: dep.name, requirement, error: true });
				else if ((dep.kind === 'required' || dep.kind === 'noOrder') && !active) issues.push({ kind: 'requiredDlc', mod: mod.name, dep: dep.name, requirement, error: true });
				else if (dep.kind === 'optional' && !active) issues.push({ kind: 'optionalDlc', mod: mod.name, dep: dep.name, requirement, error: false });
				continue;
			}
			const target = byName.get(dep.name);
			if (dep.kind === 'conflict') {
				if (target?.enabled) issues.push({ kind: 'conflict', mod: mod.name, dep: dep.name, requirement, found: target.version, error: true });
				continue;
			}
			if (dep.kind !== 'required' && dep.kind !== 'noOrder') continue;
			const best = versionsOf(dep.name, extraFiles).find((v) => v.portalStatus === 'available' && !v.hashMismatch && satisfies(v.version, dep.op, dep.version));
			const fix = best ? { name: dep.name, version: best.version, sha1: best.sha1 } : undefined;
			if (!target) issues.push({ kind: 'missing', mod: mod.name, dep: dep.name, requirement, error: true, fix });
			else if (!target.enabled) issues.push({ kind: 'disabled', mod: mod.name, dep: dep.name, requirement, found: target.version, error: true });
			else if (!satisfies(target.version, dep.op, dep.version)) issues.push({ kind: 'version', mod: mod.name, dep: dep.name, requirement, found: target.version, error: true, fix });
		}
	}
	return issues;
}

/* ------------------------------------------------------------------ Changements */

export interface ModChange {
	name: string;
	before: PackMod | null;
	after: PackMod | null;
}

export type ChangeKind = 'added' | 'removed' | 'changed' | 'same';

export function changeKind(c: ModChange): ChangeKind {
	if (!c.before && c.after) return 'added';
	if (c.before && !c.after) return 'removed';
	if (c.before && c.after && (c.before.version !== c.after.version || c.before.sha1 !== c.after.sha1 || c.before.enabled !== c.after.enabled || c.before.pinned !== c.after.pinned)) return 'changed';
	return 'same';
}

/** Différences entre deux listes de mods (ordre : celui de `after`, puis les retraits). */
export function diffMods(before: readonly PackMod[], after: readonly PackMod[]): ModChange[] {
	const out: ModChange[] = [];
	const prev = new Map(before.map((m) => [m.name, m]));
	for (const m of after) {
		const c = { name: m.name, before: prev.get(m.name) ?? null, after: m };
		if (changeKind(c) !== 'same') out.push(c);
	}
	for (const m of before) if (!after.some((a) => a.name === m.name)) out.push({ name: m.name, before: m, after: null });
	return out;
}

/* ------------------------------------------------------------------ Révisions */

export interface RevisionRecord {
	packId: string;
	revision: number;
	at: number;
	account: string;
	comment: string;
	changes: ModChange[];
	/** Révision issue d'une restauration. */
	restoredFrom?: number;
}

/** Entrée de pack pour une version (SHA1 du dépôt s'il existe, sinon celui du portail). */
export function packEntry(name: string, version: string, options: Partial<PackMod> = {}): PackMod {
	const file = modFile(name, version);
	return {
		name,
		version,
		sha1: options.sha1 !== undefined ? options.sha1 : (file?.sha1 ?? portalSha1(name, version)),
		enabled: options.enabled ?? true,
		pinned: options.pinned ?? false
	};
}

function current(pack: Pack, name: string): PackMod {
	const m = pack.mods.find((e) => e.name === name);
	if (!m) throw new Error(`mod ${name} absent de ${pack.name}`);
	return { ...m };
}

/** Changements structurés des révisions de `core.ts` (le résumé texte y est conservé). */
function structuredChanges(packId: string, revision: number): ModChange[] {
	const [sa, k2, mx] = PACKS;
	if (packId === sa.id) {
		switch (revision) {
			case 14:
				return [
					{ name: 'flib', before: packEntry('flib', '0.16.1'), after: current(sa, 'flib') },
					{ name: 'RateCalculator', before: packEntry('RateCalculator', '3.3.2'), after: current(sa, 'RateCalculator') }
				];
			case 13:
				return [{ name: 'LogisticTrainNetwork', before: packEntry('LogisticTrainNetwork', '2.5.2'), after: current(sa, 'LogisticTrainNetwork') }];
			case 12:
				return [
					{ name: 'Cerys-Moon-of-Fulgora', before: null, after: current(sa, 'Cerys-Moon-of-Fulgora') },
					{ name: 'cybersyn', before: { ...current(sa, 'cybersyn'), enabled: true }, after: current(sa, 'cybersyn') }
				];
			case 11:
				return [{ name: 'factoryplanner', before: packEntry('factoryplanner', '2.0.21'), after: current(sa, 'factoryplanner') }];
		}
	}
	if (packId === k2.id) {
		if (revision === 6) return [{ name: 'Krastorio2', before: packEntry('Krastorio2', '2.0.5'), after: current(k2, 'Krastorio2') }];
		if (revision === 5) return [{ name: 'Teleporters', before: null, after: current(k2, 'Teleporters') }];
	}
	if (packId === mx.id && revision === 1) return mx.mods.map((m) => ({ name: m.name, before: null, after: { ...m } }));
	return [];
}

export function initialRevisions(): RevisionRecord[] {
	return PACK_REVISIONS.map((r) => ({
		packId: r.packId,
		revision: r.revision,
		at: r.at,
		account: r.account,
		comment: r.comment,
		changes: structuredChanges(r.packId, r.revision)
	}));
}

/**
 * Contenu du pack à une révision donnée, reconstruit en défaisant les révisions suivantes.
 * `null` si une révision intermédiaire manque (instantané indisponible).
 */
export function snapshotAt(mods: readonly PackMod[], revisions: readonly RevisionRecord[], currentRevision: number, target: number): PackMod[] | null {
	let state = mods.map((m) => ({ ...m }));
	for (let rev = currentRevision; rev > target; rev--) {
		const record = revisions.find((r) => r.revision === rev);
		if (!record) return null;
		for (const change of record.changes) {
			state = state.filter((m) => m.name !== change.name);
			if (change.before) state.push({ ...change.before });
		}
	}
	const order = new Map(mods.map((m, i) => [m.name, i]));
	return state.sort((a, b) => (order.get(a.name) ?? 999) - (order.get(b.name) ?? 999));
}

/* ------------------------------------------------------------------ Lignes du tableau des mods */

/** D'où les joueurs obtiennent le zip (PLAN.md §6.2 : portail, serveur ou patché). */
export type ModSource = 'portal' | 'server' | 'patched' | 'missing';

export interface PackRow {
	name: string;
	title: string;
	author: string;
	entry: PackMod;
	base: PackMod | null;
	change: ChangeKind;
	file?: ModFile;
	source: ModSource;
	portalStatus: PortalStatus | null;
	licenseTitle: string;
	restrictive: boolean;
	licenseAck?: { by: string; at: number };
	/** Distribuable aux joueurs par le serveur (sinon : ils ne pourront pas l'obtenir). */
	servable: boolean;
	hashMismatch: boolean;
	/** CRC mesuré par le headless, null si pas encore mesuré. */
	crc: number | null;
	/** CRC lu dans l'en-tête d'une save liée et différent de la mesure. */
	crcMismatch: { save: string; headerCrc: number } | null;
	/** Ligne non résolue (`sha1` NULL) : statut de l'assistant d'analyse. */
	resolution?: SaveResolution;
	latest?: string;
	size: number;
}

export function sourceOf(file: ModFile | undefined): ModSource {
	if (!file) return 'missing';
	if (file.origin === 'patched') return 'patched';
	if (file.portalStatus === 'available' && file.portalSha1 === file.sha1) return 'portal';
	return 'server';
}

export function buildRows(pack: Pack, draft: readonly PackMod[], saves: readonly Save[], extraFiles: readonly ModFile[] = []): PackRow[] {
	const changes = new Map(diffMods(pack.mods, draft).map((c) => [c.name, c]));
	const saveIds = new Set(saves.map((s) => s.id));
	const removed = pack.mods.filter((m) => !draft.some((d) => d.name === m.name));
	const make = (entry: PackMod, base: PackMod | null, change: ChangeKind): PackRow => {
		const file = entry.sha1 ? fileFor(entry.name, entry.version, entry.sha1, extraFiles) : undefined;
		const info = modInfo(entry.name);
		const source = entry.sha1 ? sourceOf(file) : 'missing';
		const restrictive = file ? !file.redistributable : info ? !info.redistributable : false;
		const resolution = entry.sha1 ? undefined : SAVE_RESOLUTIONS.find((r) => r.name === entry.name && saveIds.has(r.saveId));
		const crcResolution = SAVE_RESOLUTIONS.find((r) => r.name === entry.name && saveIds.has(r.saveId) && r.status === 'crc_mismatch');
		const measured = file && base && base.sha1 === entry.sha1 && (file.origin !== 'portal' || MOD_FILES.includes(file) || extraFiles.includes(file));
		const latest = latestPortalVersion(entry.name);
		return {
			name: entry.name,
			title: file?.title ?? info?.title ?? entry.name,
			author: file?.author ?? info?.author ?? '—',
			entry,
			base,
			change,
			file,
			source,
			portalStatus: file?.portalStatus ?? null,
			licenseTitle: file?.licenseTitle ?? info?.licenseTitle ?? '—',
			restrictive,
			licenseAck: file?.licenseAck,
			servable: source === 'portal' || (source !== 'missing' && !!file?.servePublic && (!restrictive || !!file?.licenseAck)),
			hashMismatch: !!file?.portalSha1 && file.portalSha1 !== file.sha1,
			crc: measured ? fakeCrc(`${entry.name}@${entry.version}`) : null,
			crcMismatch: crcResolution && measured ? { save: crcResolution.saveId, headerCrc: crcResolution.wantedCrc } : null,
			resolution,
			latest: latest && compareVersions(latest.version, entry.version) > 0 && !isPatchVersion(entry.version) ? latest.version : latest && isPatchVersion(entry.version) && file?.patchedFrom && compareVersions(latest.version, file.patchedFrom) > 0 ? latest.version : undefined,
			size: file?.size ?? versionOption(entry.name, entry.version, entry.sha1, extraFiles)?.size ?? 0
		};
	};
	const rows = draft.map((entry) => {
		const c = changes.get(entry.name);
		return make(entry, pack.mods.find((m) => m.name === entry.name) ?? null, c ? changeKind(c) : 'same');
	});
	for (const m of removed) rows.push(make(m, m, 'removed'));
	return rows;
}

/** Nombre de problèmes d'un pack (liste des modpacks). */
export function packIssues(pack: Pack, saves: readonly Save[], extraFiles: readonly ModFile[] = []): { unresolved: number; vanished: number; unservable: number; restrictive: number } {
	const rows = buildRows(pack, pack.mods, saves, extraFiles).filter((r) => r.entry.enabled);
	return {
		unresolved: rows.filter((r) => r.source === 'missing').length,
		vanished: rows.filter((r) => r.portalStatus === 'mod_deleted' || r.portalStatus === 'version_deleted').length,
		unservable: rows.filter((r) => !r.servable && r.source !== 'missing').length,
		restrictive: rows.filter((r) => r.restrictive).length
	};
}

/* ------------------------------------------------------------------ Prototypes supprimés */

const PROTOTYPES: Record<string, string[]> = {
	cybersyn: ['entity/cybersyn-combinator', 'item/cybersyn-combinator', 'recipe/cybersyn-combinator', 'technology/cybersyn-train-network'],
	LogisticTrainNetwork: ['entity/logistic-train-stop', 'entity/logistic-train-stop-input', 'entity/logistic-train-stop-output', 'entity/logistic-train-stop-lamp-control', 'item/logistic-train-stop', 'recipe/logistic-train-stop', 'technology/logistic-train-network'],
	'Cerys-Moon-of-Fulgora': ['planet/cerys', 'entity/cerys-fulgoran-reactor', 'entity/cerys-fulgoran-cryogenic-plant', 'entity/cerys-radiative-tower', 'entity/cerys-solar-ghost', 'item/cerys-nuclear-scrap', 'recipe/cerys-nuclear-scrap-recycling', 'technology/cerys-fulgoran-machine-quality-upgrades'],
	Muria: ['planet/muria', 'entity/muria-ice-drill', 'entity/muria-cryo-vat', 'item/muria-ice-shard', 'recipe/muria-ice-melting', 'technology/planet-discovery-muria'],
	textplates: ['entity/textplate-small-iron', 'entity/textplate-large-iron', 'entity/textplate-small-copper', 'entity/textplate-large-copper', 'item/textplate-small-iron', 'recipe/textplate-small-iron'],
	'squeak-through-2': [],
	AutoDeconstruct: [],
	Teleporters: ['entity/teleporter', 'item/teleporter', 'recipe/teleporter', 'technology/teleporter']
};

/** Résultat simulé de `--dump-data` avant/après : prototypes qui disparaissent. */
export function removedPrototypes(name: string): string[] {
	return PROTOTYPES[name] ?? [`entity/${name.toLowerCase()}-machine`, `item/${name.toLowerCase()}-machine`, `recipe/${name.toLowerCase()}-machine`];
}

/* ------------------------------------------------------------------ Boîte d'aperçu */

export type PreviewWarningKind =
	| 'pinned'
	| 'replacesPatch'
	| 'downgrade'
	| 'neighbour'
	| 'portalGone'
	| 'hashMismatch'
	| 'notServable'
	| 'patched';

export interface PreviewWarning {
	kind: PreviewWarningKind;
	name: string;
	params: Record<string, string>;
}

export interface PreviewChangelog {
	name: string;
	from: string | null;
	to: string;
	downgrade: boolean;
	important: boolean;
	entries: ChangelogEntry[];
}

export interface PreviewSave {
	save: Save;
	builtins: BuiltinMod[];
	active: boolean;
	issues: DepIssue[];
	/** Save en erreur : non évaluée. */
	skipped: boolean;
}

export interface ChangesPreview {
	token: string;
	packId: string;
	baseRevision: number;
	changes: ModChange[];
	changelogs: PreviewChangelog[];
	saves: PreviewSave[];
	/** Mods retirés ou désactivés : perte des entités correspondantes. */
	removed: { name: string; version: string; disabled: boolean }[];
	licences: { name: string; version: string; licenseTitle: string; servePublic: boolean }[];
	downloads: { name: string; version: string; size: number }[];
	warnings: PreviewWarning[];
	blocking: number;
}

export function computePreview(
	pack: Pack,
	after: readonly PackMod[],
	saves: readonly Save[],
	activeSaveId: string | null,
	extraFiles: readonly ModFile[] = []
): ChangesPreview {
	const changes = diffMods(pack.mods, after);
	const changelogs: PreviewChangelog[] = [];
	const warnings: PreviewWarning[] = [];
	const licences: ChangesPreview['licences'] = [];
	const downloads: ChangesPreview['downloads'] = [];
	const removed: ChangesPreview['removed'] = [];

	for (const c of changes) {
		const b = c.before;
		const a = c.after;
		const fileAfter = a?.sha1 ? fileFor(a.name, a.version, a.sha1, extraFiles) : undefined;
		const fileBefore = b?.sha1 ? fileFor(b.name, b.version, b.sha1, extraFiles) : undefined;
		const newFile = a && (!b || b.sha1 !== a.sha1);

		if (a && (!b || b.version !== a.version)) {
			// Un patch 1.2.65000 est comparé à sa version d'origine (1.2.3 → 1.2.4 est une montée).
			const from = b ? (fileBefore?.origin === 'patched' && fileBefore.patchedFrom ? fileBefore.patchedFrom : b.version) : null;
			const downgrade = from !== null && compareVersions(a.version, from) < 0;
			const entries = changelogBetween(a.name, from, a.version);
			changelogs.push({ name: a.name, from: b?.version ?? null, to: a.version, downgrade, important: !downgrade && entries.some((e) => e.lines.some((l) => l.kind === 'important')), entries });
			if (downgrade) warnings.push({ kind: 'downgrade', name: a.name, params: { from: b?.version ?? '', to: a.version } });
			if (b?.pinned) warnings.push({ kind: 'pinned', name: a.name, params: { version: b.version } });
			if (fileBefore?.origin === 'patched' && fileAfter?.origin !== 'patched') warnings.push({ kind: 'replacesPatch', name: a.name, params: { from: b?.version ?? '', to: a.version, patchedFrom: fileBefore.patchedFrom ?? '' } });
			if (fileAfter?.origin === 'patched') warnings.push({ kind: 'patched', name: a.name, params: { version: a.version, patchedFrom: fileAfter.patchedFrom ?? '' } });
		}
		if (newFile && a && fileAfter) {
			const inRepo = MOD_FILES.some((f) => f.sha1 === a.sha1) || extraFiles.some((f) => f.sha1 === a.sha1);
			if (!inRepo) downloads.push({ name: a.name, version: a.version, size: fileAfter.size });
			if (!fileAfter.redistributable && !fileAfter.licenseAck) licences.push({ name: a.name, version: a.version, licenseTitle: fileAfter.licenseTitle, servePublic: fileAfter.servePublic });
			if (fileAfter.portalStatus === 'mod_deleted' || fileAfter.portalStatus === 'version_deleted') warnings.push({ kind: 'portalGone', name: a.name, params: { version: a.version } });
			if (fileAfter.portalSha1 && fileAfter.portalSha1 !== fileAfter.sha1) warnings.push({ kind: 'hashMismatch', name: a.name, params: { version: a.version } });
			if (sourceOf(fileAfter) === 'server' && (!fileAfter.servePublic || (!fileAfter.redistributable && !fileAfter.licenseAck))) warnings.push({ kind: 'notServable', name: a.name, params: { version: a.version } });
		}
		if (b && b.enabled && (!a || !a.enabled)) removed.push({ name: b.name, version: b.version, disabled: !!a });
	}

	// Versions voisines : la save a été jouée avec une version qui n'existe plus.
	for (const save of saves) {
		for (const c of changes) {
			const a = c.after;
			if (!a) continue;
			const header = save.headerMods.find((h) => h.name === a.name);
			if (!header || header.version === a.version) continue;
			const wanted = versionsOf(a.name).find((v) => v.version === header.version);
			if (wanted && wanted.portalStatus !== 'available' && !wanted.inRepository) {
				warnings.push({ kind: 'neighbour', name: a.name, params: { version: a.version, wanted: header.version, save: save.name } });
			}
		}
	}

	const contexts = saves.length ? saves : [];
	const previewSaves: PreviewSave[] = contexts.map((save) => {
		const builtins = BUILTIN_MODS.filter((b) => save.builtins[b]);
		if (save.status === 'error') return { save, builtins, active: save.id === activeSaveId, issues: [], skipped: true };
		const beforeIssues = evaluate(pack.mods, builtins, extraFiles);
		const key = (i: Omit<DepIssue, 'isNew'>) => `${i.kind}|${i.mod}|${i.dep}|${i.found ?? ''}`;
		const prev = new Set(beforeIssues.map(key));
		const issues = evaluate(after, builtins, extraFiles).map((i) => ({ ...i, isNew: !prev.has(key(i)) }));
		return { save, builtins, active: save.id === activeSaveId, issues, skipped: false };
	});

	const blocking =
		previewSaves.reduce((n, s) => n + s.issues.filter((i) => i.error && i.isNew).length, 0) +
		(changes.length === 0 ? 1 : 0);

	return {
		token: fakeHash(`preview:${pack.id}:${pack.revision}:${JSON.stringify(after)}`, 24),
		packId: pack.id,
		baseRevision: pack.revision,
		changes,
		changelogs,
		saves: previewSaves,
		removed,
		licences,
		downloads,
		warnings,
		blocking
	};
}

/* ------------------------------------------------------------------ Vérification nocturne */

/** Changements de statut sur le portail relevés par la dernière vérification (§3.7 étape 2). */
export const PORTAL_STATUS_CHANGES: readonly { name: string; version: string; from: PortalStatus; to: PortalStatus; at: number }[] = [
	{ name: 'loader-redux-classic', version: '1.9.2', from: 'available', to: 'mod_deleted', at: ago({ h: 7, m: 9 }) },
	{ name: 'Muria', version: '1.11.6', from: 'available', to: 'version_deleted', at: ago({ d: 3, h: 7 }) }
];

/** Propositions trouvées par « Vérifier maintenant » (simulation). */
export function freshProposals(nextId: number): UpdateProposal[] {
	const sa = PACKS[0];
	return [
		{
			id: nextId,
			createdAt: Date.now(),
			packId: sa.id,
			name: 'Milestones',
			fromVersion: '1.4.3',
			toVersion: '1.4.4',
			important: false,
			newDeps: [],
			replacesPatch: false,
			status: 'open',
			changelog: [{ version: '1.4.4', lines: CHANGELOGS.get('Milestones@1.4.4') ?? [] }]
		},
		{
			id: nextId + 1,
			createdAt: Date.now(),
			packId: sa.id,
			name: 'Muria',
			fromVersion: '1.11.6',
			toVersion: '1.12.0',
			important: true,
			newDeps: [],
			replacesPatch: false,
			status: 'open',
			changelog: [{ version: '1.12.0', lines: CHANGELOGS.get('Muria@1.12.0') ?? [] }]
		}
	];
}

/** Nom de fichier d'export d'un pack. */
export function exportFileName(pack: Pack): string {
	const slug = pack.name
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
	return `${slug}-r${pack.revision}.fmpack`;
}

/** Manifeste `.fmpack` (format JSON simulé). */
export function exportManifest(pack: Pack, options: { includeDisabled: boolean; includeZips: boolean }, extraFiles: readonly ModFile[] = []): string {
	const mods = pack.mods
		.filter((m) => options.includeDisabled || m.enabled)
		.map((m) => {
			const file = m.sha1 ? fileFor(m.name, m.version, m.sha1, extraFiles) : undefined;
			const source = sourceOf(file);
			const embedded = options.includeZips && source !== 'portal' && source !== 'missing' && !!file && (file.redistributable || !!file.licenseAck);
			return {
				name: m.name,
				version: m.version,
				sha1: m.sha1,
				enabled: m.enabled,
				...(m.pinned ? { pinned: true } : {}),
				source,
				...(embedded ? { file: `mods/${m.name}_${m.version}.zip` } : {})
			};
		});
	return JSON.stringify(
		{
			format: 'fmpack',
			format_version: 1,
			name: pack.name,
			description: pack.description,
			branch: pack.branch,
			revision: pack.revision,
			exported_at: new Date().toISOString(),
			mods
		},
		null,
		2
	);
}
