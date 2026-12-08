/**
 * Données fictives propres aux écrans 9 (Dépôt de mods) et 12 (Joueurs).
 *
 * Lecture seule, comme `core.ts` : l'état modifiable vit dans les stores des routes
 * (`routes/(app)/mods/repository.svelte.ts`, `routes/(app)/players/player-lists.svelte.ts`),
 * qui copient ces données avec `structuredClone`.
 */
import { MOD_FILES, PACKS, SAVES, SAVE_RESOLUTIONS } from './core.ts';
import { seedSaveFiles } from './saves.ts';
import type { ModFile, Pack, PlayerListKind, ResolutionStatus } from './types.ts';
import { DAY, HOUR, ago, fakeCrc, fakeHash } from './util.ts';

const KiB = 1024;
const MiB = 1024 * KiB;

/* ------------------------------------------------------------------ Dépôt de mods */

/** Délai de grâce du ramasse-miettes (PLAN.md §2.4) : un blob non référencé est gardé 24 h. */
export const GC_GRACE_MS = 24 * HOUR;

/** Taille maximale d'un zip envoyé (contrôle borné, PLAN.md §9). */
export const UPLOAD_MAX_SIZE = 512 * MiB;

/** Plus grand patch possible : `major.minor.65535`. */
export const PATCH_BASE = 65000;
export const PATCH_MAX = 65535;

/** Licences qui exigent la confirmation « j'ai le droit de redistribuer » (PLAN.md §9). */
export function isRestrictiveLicense(licenseId: string, licenseTitle: string): boolean {
	return (
		licenseId.startsWith('custom_') ||
		/limited distribution|no editing|all rights reserved/i.test(licenseTitle)
	);
}

/**
 * Le serveur sert lui-même ce zip aux joueurs (`source=server` du manifeste, PLAN.md §4.4) :
 * envoi, mod patché, ou version / mod disparu du portail. Les zips identiques au portail ne
 * sont jamais redistribués.
 */
export function servedByServer(file: Pick<ModFile, 'origin' | 'portalStatus'>): boolean {
	return file.origin !== 'portal' || file.portalStatus === 'version_deleted' || file.portalStatus === 'mod_deleted';
}

/** Raison affichée pour un zip servi par le serveur (`reason` du manifeste, informatif). */
export type ServeReason = 'patched' | 'hash_mismatch' | 'not_on_portal' | 'version_deleted' | 'mod_deleted';

export function serveReason(file: ModFile): ServeReason | null {
	if (file.origin === 'patched') return 'patched';
	if (file.origin === 'upload') return file.portalSha1 && file.portalSha1 !== file.sha1 ? 'hash_mismatch' : 'not_on_portal';
	if (file.portalStatus === 'version_deleted') return 'version_deleted';
	if (file.portalStatus === 'mod_deleted') return 'mod_deleted';
	return null;
}

/**
 * Prochaine version patchée libre : `major.minor.(65000 + k)` avec le premier `k` non pris
 * (PLAN.md §3.6). Renvoie null si toutes les versions sont prises.
 */
export function nextPatchVersion(version: string, taken: readonly string[]): string | null {
	const [major, minor] = version.split('.');
	for (let patch = PATCH_BASE; patch <= PATCH_MAX; patch++) {
		const candidate = `${major}.${minor}.${patch}`;
		if (!taken.includes(candidate)) return candidate;
	}
	return null;
}

/** Nom de zip attendu par Factorio : `<nom>_<version>.zip`. */
export function parseZipName(fileName: string): { name: string; version: string } | null {
	const match = /^(.+)_(\d+\.\d+\.\d+)\.zip$/i.exec(fileName.trim());
	return match ? { name: match[1], version: match[2] } : null;
}

interface ExtraSeed {
	name: string;
	version: string;
	size: number;
	addedAgo: number;
	/** Révisions de pack dont l'instantané référence encore ce fichier. */
	revisions?: { packId: string; revision: number }[];
	origin?: ModFile['origin'];
}

/**
 * Anciennes versions encore présentes dans le dépôt : certaines restent référencées par une
 * révision de pack et des sauvegardes de partie, d'autres ne le sont plus (nettoyables).
 */
const EXTRA_SEEDS: ExtraSeed[] = [
	{ name: 'flib', version: '0.16.1', size: 212 * KiB, addedAgo: 33 * DAY, revisions: [{ packId: PACKS[0].id, revision: 12 }, { packId: PACKS[0].id, revision: 13 }] },
	{ name: 'RateCalculator', version: '3.3.2', size: 97 * KiB, addedAgo: 33 * DAY, revisions: [{ packId: PACKS[0].id, revision: 12 }, { packId: PACKS[0].id, revision: 13 }] },
	{ name: 'LogisticTrainNetwork', version: '2.5.2', size: 509 * KiB, addedAgo: 90 * DAY, revisions: [{ packId: PACKS[0].id, revision: 12 }] },
	{ name: 'cybersyn', version: '2.0.14', size: 688 * KiB, addedAgo: 52 * DAY },
	{ name: 'squeak-through-2', version: '0.1.3', size: 21 * KiB, addedAgo: 71 * DAY },
	{ name: 'Todo-List', version: '20.0.0', size: 118 * KiB, addedAgo: 64 * DAY },
	{ name: 'Krastorio2', version: '2.0.5', size: 5.8 * MiB, addedAgo: 50 * DAY },
	{ name: 'quality-plus', version: '1.0.6', size: 84 * KiB, addedAgo: 6 * HOUR }
];

export interface ExtraModFile extends ModFile {
	revisionRefs: { packId: string; revision: number }[];
}

export const EXTRA_MOD_FILES: readonly ExtraModFile[] = EXTRA_SEEDS.map((seed) => {
	const current = MOD_FILES.find((m) => m.name === seed.name);
	const sha1 = fakeHash(`${seed.name}@${seed.version}:${seed.origin ?? 'portal'}`);
	return {
		sha1,
		name: seed.name,
		title: current?.title ?? seed.name,
		author: current?.author ?? '',
		version: seed.version,
		size: seed.size,
		origin: seed.origin ?? 'portal',
		portalSha1: sha1,
		portalStatus: 'available',
		portalCheckedAt: ago({ h: 7, m: 12 }),
		factorioVersion: current?.factorioVersion ?? '2.0',
		licenseId: current?.licenseId ?? 'default_mit',
		licenseTitle: current?.licenseTitle ?? 'MIT',
		redistributable: current?.redistributable ?? true,
		servePublic: true,
		addedAt: Date.now() - seed.addedAgo,
		addedBy: null,
		summary: current?.summary ?? '',
		dependencies: current?.dependencies ?? [],
		revisionRefs: seed.revisions ?? []
	};
});

/** CRC mesuré par le headless pour (fichier, version du jeu, contexte), comparé à l'en-tête. */
export interface CrcMeasure {
	saveId: string;
	saveSlug: string;
	saveName: string;
	factorioVersion: string;
	/** DLC actifs de la save (contexte de mesure). */
	builtins: string[];
	measured: number;
	header: number | null;
	match: boolean;
}

/** Mesures de CRC d'un fichier, une par save dont le pack le référence. */
export function crcMeasures(file: ModFile, packs: readonly Pack[] = PACKS): CrcMeasure[] {
	const out: CrcMeasure[] = [];
	for (const save of SAVES) {
		const pack = packs.find((p) => p.id === save.packId);
		if (!pack?.mods.some((m) => m.sha1 === file.sha1)) continue;
		if (save.status === 'error') continue;
		const resolution = SAVE_RESOLUTIONS.find((r) => r.saveId === save.id && r.name === file.name);
		const header = resolution?.wantedCrc ?? save.headerMods.find((h) => h.name === file.name)?.crc ?? null;
		const measured = resolution?.measuredCrc ?? fakeCrc(`${file.name}@${file.version}`);
		out.push({
			saveId: save.id,
			saveSlug: save.slug,
			saveName: save.name,
			factorioVersion: save.gameVersion,
			builtins: Object.entries(save.builtins)
				.filter(([, on]) => on)
				.map(([name]) => name),
			measured,
			header,
			match: header === null || header === measured
		});
	}
	return out;
}

/**
 * Sauvegardes de partie (manuelles, planifiées, de sécurité ; réussies) faites avec un pack à une
 * révision donnée : leurs mods restent référencés tant qu'elles existent.
 */
export function backupsAt(packId: string, revision: number): number {
	const packOf = new Map(SAVES.map((s) => [s.id, s.packId]));
	return seedSaveFiles().filter((f) => f.status === 'ok' && packOf.get(f.saveId) === packId && f.packRevision === revision).length;
}

/** Statuts de `save_resolutions` qui attendent encore une action (mod demandé par une save). */
export const OPEN_RESOLUTION_STATUSES: readonly ResolutionStatus[] = [
	'downloading',
	'mod_deleted',
	'version_deleted',
	'hash_mismatch',
	'nearest_proposed',
	'crc_mismatch'
];

/** Résultat simulé de la lecture d'un zip envoyé (info.json, SHA1, comparaison au portail). */
export type UploadOutcome =
	/** Identique au portail : enregistré comme source Portail, jamais redistribué. */
	| 'portal_identical'
	/** Même SHA1 déjà dans le dépôt. */
	| 'already_present'
	/** (nom, version) existe sur le portail avec un autre SHA1 (PLAN.md §3.6 cas 1). */
	| 'hash_mismatch'
	/** Version absente du portail (retirée, ou jamais publiée). */
	| 'version_absent'
	/** Mod inconnu du portail. */
	| 'not_on_portal'
	/** Zip illisible ou sans info.json valide. */
	| 'invalid';

export interface UploadSample {
	id: string;
	fileName: string;
	size: number;
	outcome: UploadOutcome;
	name?: string;
	version?: string;
	title?: string;
	author?: string;
	factorioVersion?: string;
	licenseId?: string;
	licenseTitle?: string;
	dependencies?: string[];
	/** Résultat de la mesure de CRC comparée à l'en-tête de la save qui l'utilise. */
	crcMatches?: boolean;
	/** Code d'erreur (zip invalide). */
	errorCode?: string;
}

/** Exemples de démonstration : la maquette ne lit pas réellement les zips. */
export const UPLOAD_SAMPLES: readonly UploadSample[] = [
	{
		id: 'requested',
		fileName: 'factoryplanner_2.0.21.zip',
		size: 1.3 * MiB,
		outcome: 'version_absent',
		name: 'factoryplanner',
		version: '2.0.21',
		title: 'Factory Planner',
		author: 'Therenas',
		factorioVersion: '2.0',
		licenseId: 'default_mit',
		licenseTitle: 'MIT',
		dependencies: ['flib >= 0.16.0']
	},
	{
		id: 'hash',
		fileName: 'even-distribution_2.0.4.zip',
		size: 62 * KiB,
		outcome: 'hash_mismatch',
		name: 'even-distribution',
		version: '2.0.4',
		title: 'Even Distribution',
		author: 'Xorimuth',
		factorioVersion: '2.0',
		licenseId: 'default_mit',
		licenseTitle: 'MIT',
		crcMatches: true
	},
	{
		id: 'restricted',
		fileName: 'textplates_0.7.2.zip',
		size: 1.1 * MiB,
		outcome: 'hash_mismatch',
		name: 'textplates',
		version: '0.7.2',
		title: 'Text Plates',
		author: 'Earendel',
		factorioVersion: '2.0',
		licenseId: 'custom_5f1e0c7a',
		licenseTitle: 'Limited Distribution',
		crcMatches: false
	},
	{
		id: 'private',
		fileName: 'usine-tweaks_0.1.0.zip',
		size: 14 * KiB,
		outcome: 'not_on_portal',
		name: 'usine-tweaks',
		version: '0.1.0',
		title: 'Usine Tweaks',
		author: 'margaux',
		factorioVersion: '2.0',
		licenseId: 'custom_none',
		licenseTitle: '',
		dependencies: ['base >= 2.0.0']
	},
	{
		id: 'identical',
		fileName: 'far-reach_2.0.1.zip',
		size: 9 * KiB,
		outcome: 'already_present',
		name: 'far-reach',
		version: '2.0.1',
		title: 'Far Reach',
		author: 'Jarg',
		factorioVersion: '2.0',
		licenseId: 'default_mit',
		licenseTitle: 'MIT'
	},
	{
		id: 'portal',
		fileName: 'StatsGui_1.6.2.zip',
		size: 34 * KiB,
		outcome: 'portal_identical',
		name: 'StatsGui',
		version: '1.6.2',
		title: 'Stats GUI',
		author: 'raiguard',
		factorioVersion: '2.0',
		licenseId: 'default_mit',
		licenseTitle: 'MIT',
		dependencies: ['flib >= 0.15.0']
	},
	{
		id: 'invalid',
		fileName: 'mods-backup.zip',
		size: 230 * MiB,
		outcome: 'invalid',
		errorCode: 'mod.info_json_missing'
	}
];

/* ------------------------------------------------------------------ Joueurs */

/** Nom de joueur Factorio accepté par le serveur (validé et assaini, PLAN.md §5.10). */
export const PLAYER_NAME_PATTERN = /^[A-Za-z0-9_.-]{1,60}$/;
export const PLAYER_REASON_MAX = 200;

/** Fichier de liste écrit au démarrage (`--server-adminlist`, etc.). */
export const PLAYER_LIST_FILES: Record<PlayerListKind, string> = {
	admin: 'server-adminlist.json',
	whitelist: 'server-whitelist.json',
	ban: 'server-banlist.json'
};

/** Commandes RCON envoyées quand la partie tourne. */
export const PLAYER_LIST_COMMANDS: Record<PlayerListKind, { add: string; remove: string }> = {
	admin: { add: '/promote', remove: '/demote' },
	whitelist: { add: '/whitelist add', remove: '/whitelist remove' },
	ban: { add: '/ban', remove: '/unban' }
};

/** Dernière réconciliation à l'arrêt (fusion à trois sources, PLAN.md §5.7). */
export const LAST_RECONCILIATION = {
	at: ago({ d: 2, h: 5, m: 16 }),
	saveSlug: 'defi-gleba',
	/** Changements faits en jeu (fichier courant ≠ `.base`), repris en base. */
	imported: [] as { kind: PlayerListKind; username: string; change: 'added' | 'removed' }[],
	/** Conflits jeu / interface : la base de données l'emporte (entrée d'audit). */
	conflicts: [{ kind: 'whitelist' as PlayerListKind, username: 'Alexis_K', kept: 'removed' as const }]
};
