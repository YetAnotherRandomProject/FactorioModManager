/**
 * Scénario fictif partagé par toute la maquette : serveur « Usine du Dimanche ».
 *
 * LECTURE SEULE pour les écrans : ne modifiez ni ce fichier ni ces objets. Un écran qui doit
 * simuler des modifications copie les données dans son propre état (`$state(structuredClone(...))`)
 * dans `src/lib/mock/<écran>.ts`. L'état partagé qui change (serveur, tâches, journal, session)
 * vit dans `server.svelte.ts`, `jobs.svelte.ts`, `audit.svelte.ts` et `session.svelte.ts`.
 */
import type {
	Account,
	AuditEntry,
	BranchState,
	BuiltinMod,
	HeaderMod,
	HeadlessInstall,
	Job,
	KnownPlayer,
	ModFile,
	Pack,
	PackMod,
	PackRevision,
	PlayerListEntry,
	PlayerSession,
	Save,
	SaveLastRun,
	SaveResolution,
	ServerConfig,
	UpdateProposal
} from './types.ts';
import { ago, fakeCrc, fakeHash } from './util.ts';

const KiB = 1024;
const MiB = 1024 * KiB;
const GiB = 1024 * MiB;

/* ------------------------------------------------------------------ Serveur */

export const SERVER: ServerConfig = {
	name: 'Usine du Dimanche',
	description: 'Serveur entre amis : mégabase Space Age le week-end, Krastorio en semaine.',
	tags: ['fr', 'space-age', 'coop', 'megabase'],
	publicUrl: 'http://mods.usine-du-dimanche.fr',
	gameHost: 'play.usine-du-dimanche.fr',
	gamePort: 34197,
	adminListen: '127.0.0.1:8080',
	tlsMode: 'off',
	deploy: 'docker',
	arch: 'x64',
	maxPlayers: 16,
	visibility: { public: false, lan: true },
	hasGamePassword: true,
	requireUserVerification: true,
	autosaveIntervalMin: 5,
	autosaveSlots: 5,
	autoPause: true,
	allowCommands: 'admins-only',
	afkAutokickMin: 0,
	stopTimeoutS: 120,
	hostStopGraceS: 90,
	landlockAvailable: true,
	whitelistEnabled: false,
	publishInMatchmaking: false,
	nightlyCheckAt: '04:00',
	timezone: 'Europe/Paris',
	host: { cpuCores: 8, ramTotal: 32 * GiB, kernel: '6.8.0-49-generic' },
	disks: {
		data: { path: '/data', total: 250 * GiB, used: 196 * GiB },
		backups: { path: '/backups', total: 120 * GiB, used: 110 * GiB }
	},
	credentials: {
		portal: { configured: true, username: 'margaux_fr', mode: 'token' },
		factorio: { configured: true, username: 'margaux_fr', mode: 'password' }
	},
	discord: { configured: true, locale: 'fr' }
};

/** Jeton de setup initial simulé (affiché dans le journal du serveur au premier démarrage). */
export const SETUP_TOKEN = 'FMM-7Q2K-9XHD-4MPA';

/* ------------------------------------------------------------------ Comptes */

export const ACCOUNTS: readonly Account[] = [
	{ id: 1, username: 'margaux', role: 'owner', locale: 'fr', disabled: false, createdAt: ago({ d: 214 }), lastLoginAt: ago({ m: 12 }), passwordChangedAt: ago({ d: 90 }) },
	{ id: 2, username: 'theo', role: 'admin', locale: 'fr', disabled: false, createdAt: ago({ d: 213 }), lastLoginAt: ago({ h: 5 }), passwordChangedAt: ago({ d: 213 }) },
	{ id: 3, username: 'lucie', role: 'moderator', locale: 'fr', disabled: false, createdAt: ago({ d: 120 }), lastLoginAt: ago({ d: 2 }), passwordChangedAt: ago({ d: 120 }) },
	{ id: 4, username: 'sam', role: 'moderator', locale: 'en', disabled: false, createdAt: ago({ d: 45 }), lastLoginAt: ago({ d: 6 }), passwordChangedAt: ago({ d: 45 }) },
	{ id: 5, username: 'karim', role: 'admin', locale: 'fr', disabled: true, createdAt: ago({ d: 200 }), lastLoginAt: ago({ d: 80 }), passwordChangedAt: ago({ d: 200 }) }
];

/* ------------------------------------------------------------------ Headless */

const ALL_BUILTINS: BuiltinMod[] = ['space-age', 'quality', 'elevated-rails', 'recycler'];

export const HEADLESS_INSTALLS: readonly HeadlessInstall[] = [
	{ id: 1, branch: '2.0', version: '2.0.77', channel: 'stable', arch: 'x64', state: 'ready', installedAt: ago({ d: 61 }), size: 512 * MiB, builtins: ALL_BUILTINS },
	{ id: 2, branch: '2.1', version: '2.1.24', channel: 'stable', arch: 'x64', state: 'retired', installedAt: ago({ d: 19 }), size: 548 * MiB, builtins: ALL_BUILTINS },
	{ id: 3, branch: '2.1', version: '2.1.25', channel: 'stable', arch: 'x64', state: 'ready', installedAt: ago({ d: 8 }), size: 551 * MiB, builtins: ALL_BUILTINS },
	{ id: 4, branch: '2.1', version: '2.1.26', channel: 'stable', arch: 'x64', state: 'ready', installedAt: ago({ h: 3 }), size: 553 * MiB, builtins: ALL_BUILTINS }
];

export const BRANCHES: readonly BranchState[] = [
	{ branch: '2.1', channel: 'stable', currentInstallId: 3, pendingInstallId: 4, pinnedVersion: null, latestAvailable: '2.1.26' },
	{ branch: '2.0', channel: 'stable', currentInstallId: 1, pendingInstallId: null, pinnedVersion: '2.0.77', latestAvailable: '2.0.77' }
];

/* ------------------------------------------------------------------ Mods */

interface ModSeed {
	name: string;
	title: string;
	author: string;
	version: string;
	size: number;
	license?: [string, string, boolean];
	origin?: ModFile['origin'];
	portalStatus?: ModFile['portalStatus'];
	patchedFrom?: string;
	patchNote?: string;
	hashMismatch?: boolean;
	servePublic?: boolean;
	licenseAck?: boolean;
	summary: string;
	deps?: string[];
	factorioVersion?: string;
}

const MIT: [string, string, boolean] = ['default_mit', 'MIT', true];
const GPL3: [string, string, boolean] = ['default_gnugplv3', 'GNU GPLv3', true];
const LGPL3: [string, string, boolean] = ['default_gnulgplv3', 'GNU LGPLv3', true];
const CCBYSA: [string, string, boolean] = ['default_ccbysa', 'CC BY-SA 4.0', true];
const UNLICENSE: [string, string, boolean] = ['default_unlicense', 'The Unlicense', true];
const LIMITED: [string, string, boolean] = ['custom_5f1e0c7a', 'Limited Distribution', false];

function mod(seed: ModSeed): ModFile {
	const sha1 = fakeHash(`${seed.name}@${seed.version}:${seed.origin ?? 'portal'}${seed.hashMismatch ? ':alt' : ''}`);
	const license = seed.license ?? MIT;
	return {
		sha1,
		name: seed.name,
		title: seed.title,
		author: seed.author,
		version: seed.version,
		size: seed.size,
		origin: seed.origin ?? 'portal',
		patchedFrom: seed.patchedFrom,
		patchNote: seed.patchNote,
		portalSha1: seed.hashMismatch ? fakeHash(`${seed.name}@${seed.version}:portal`) : seed.origin === 'patched' ? undefined : sha1,
		portalStatus: seed.portalStatus ?? (seed.origin === 'patched' ? 'unknown' : 'available'),
		portalCheckedAt: ago({ h: 7, m: 12 }),
		factorioVersion: seed.factorioVersion ?? '2.0',
		licenseId: license[0],
		licenseTitle: license[1],
		redistributable: license[2],
		servePublic: seed.servePublic ?? true,
		licenseAck: seed.licenseAck ? { by: 'margaux', at: ago({ d: 40 }) } : undefined,
		addedAt: ago({ d: 30 + (seed.name.length % 50) }),
		addedBy: seed.origin === 'portal' || !seed.origin ? null : 'theo',
		summary: seed.summary,
		dependencies: seed.deps ?? []
	};
}

export const MOD_FILES: readonly ModFile[] = [
	mod({ name: 'flib', title: 'Factorio Library', author: 'raiguard', version: '0.16.2', size: 214 * KiB, summary: 'Bibliothèque de fonctions communes pour les mods.' }),
	mod({ name: 'RateCalculator', title: 'Rate Calculator', author: 'raiguard', version: '3.3.4', size: 98 * KiB, summary: 'Calcule les débits de production d’une sélection.', deps: ['flib >= 0.15.0'] }),
	mod({ name: 'even-distribution', title: 'Even Distribution', author: 'Xorimuth', version: '2.0.4', size: 61 * KiB, summary: 'Répartit les objets équitablement entre plusieurs entités.' }),
	mod({ name: 'factoryplanner', title: 'Factory Planner', author: 'Therenas', version: '2.0.24', size: 1.4 * MiB, summary: 'Planification de chaînes de production.', deps: ['flib >= 0.16.0'] }),
	mod({ name: 'helmod', title: 'Helmod', author: 'Helfima', version: '2.2.12', size: 2.6 * MiB, summary: 'Calculateur de production avancé.' }),
	mod({ name: 'FNEI', title: 'FNEI', author: 'npc_strider', version: '0.5.2', size: 380 * KiB, summary: 'Recherche de recettes et d’usages.' }),
	mod({ name: 'BottleneckLite', title: 'Bottleneck Lite', author: 'Xorimuth', version: '1.4.1', size: 40 * KiB, origin: 'upload', hashMismatch: true, summary: 'Voyants d’état sur les machines (zip au hash différent du portail).' }),
	mod({ name: 'LogisticTrainNetwork', title: 'LTN - Logistic Train Network', author: 'Optera', version: '2.5.65000', size: 512 * KiB, origin: 'patched', patchedFrom: '2.5.2', patchNote: 'Correctif des gares de fluides en 2.1 (en attente de publication en amont).', summary: 'Réseau de trains logistiques automatique.' }),
	mod({ name: 'cybersyn', title: 'Project Cybersyn', author: 'mamoniot', version: '2.0.15', size: 690 * KiB, summary: 'Ordonnancement automatique des trains par combinateurs.', deps: ['flib >= 0.15.0'] }),
	mod({ name: 'squeak-through-2', title: 'Squeak Through 2', author: 'Kiplacon', version: '0.1.4', size: 22 * KiB, summary: 'Permet de se faufiler entre les bâtiments.' }),
	mod({ name: 'Milestones', title: 'Milestones', author: 'Dimava', version: '1.4.3', size: 155 * KiB, summary: 'Suit les jalons de production de la partie.' }),
	mod({ name: 'StatsGui', title: 'Stats GUI', author: 'raiguard', version: '1.6.1', size: 33 * KiB, summary: 'Affiche des statistiques en haut de l’écran.', deps: ['flib >= 0.15.0'] }),
	mod({ name: 'Todo-List', title: 'Todo List', author: 'Hexafluoride', version: '20.0.1', size: 120 * KiB, summary: 'Liste de tâches partagée entre joueurs.' }),
	mod({ name: 'AutoDeconstruct', title: 'Auto Deconstruct', author: 'mindmix', version: '1.0.4', size: 18 * KiB, summary: 'Déconstruit les foreuses épuisées.' }),
	mod({ name: 'textplates', title: 'Text Plates', author: 'Earendel', version: '0.7.2', size: 1.1 * MiB, license: LIMITED, licenseAck: true, summary: 'Plaques de texte décoratives.' }),
	mod({ name: 'aai-industry', title: 'AAI Industry', author: 'Earendel', version: '0.6.10', size: 9.8 * MiB, license: LIMITED, servePublic: false, summary: 'Révision du début de partie (moteurs, carburant).' }),
	mod({ name: 'alien-biomes', title: 'Alien Biomes', author: 'Earendel', version: '0.7.3', size: 48 * MiB, license: CCBYSA, summary: 'Nouveaux biomes et décors de terrain.' }),
	mod({ name: 'maraxsis', title: 'Maraxsis', author: 'notnotmelon', version: '1.27.4', size: 38 * MiB, license: GPL3, summary: 'Planète océanique pour Space Age.', deps: ['space-age >= 2.0.0'] }),
	mod({ name: 'Cerys-Moon-of-Fulgora', title: 'Cerys, Moon of Fulgora', author: 'thesixthroc', version: '3.1.6', size: 21 * MiB, license: GPL3, summary: 'Lune de Fulgora pour Space Age.', deps: ['space-age >= 2.0.0'] }),
	mod({ name: 'Muria', title: 'Muria', author: 'Xeoris', version: '1.11.6', size: 6.2 * MiB, portalStatus: 'version_deleted', summary: 'Planète glacée (version retirée du portail).', deps: ['space-age >= 2.0.0'] }),
	mod({ name: 'loader-redux-classic', title: 'Loader Redux Classic', author: 'Optera', version: '1.9.2', size: 210 * KiB, portalStatus: 'mod_deleted', summary: 'Chargeurs 1×1 (mod disparu du portail).' }),
	mod({ name: 'Krastorio2', title: 'Krastorio 2', author: 'raiguard', version: '2.0.6', size: 5.9 * MiB, license: LGPL3, factorioVersion: '2.0', summary: 'Refonte complète de la progression.', deps: ['Krastorio2Assets >= 1.2.3', 'flib >= 0.15.0', '! space-age'] }),
	mod({ name: 'Krastorio2Assets', title: 'Krastorio 2 Assets', author: 'raiguard', version: '1.2.3', size: 112 * MiB, license: CCBYSA, summary: 'Graphismes et sons de Krastorio 2.' }),
	mod({ name: 'Teleporters', title: 'Teleporters', author: 'Klonan', version: '2.0.3', size: 1.7 * MiB, license: UNLICENSE, summary: 'Téléporteurs entre points nommés.' }),
	mod({ name: 'far-reach', title: 'Far Reach', author: 'Jarg', version: '2.0.1', size: 9 * KiB, summary: 'Augmente la portée de construction.' }),
	mod({ name: 'informatron', title: 'Informatron', author: 'Earendel', version: '0.4.3', size: 260 * KiB, license: LIMITED, licenseAck: true, summary: 'Pages d’aide intégrées pour les mods.' }),
	mod({ name: 'quality-plus', title: 'Quality+', author: 'Nyx', version: '1.0.7', size: 85 * KiB, summary: 'Paliers de qualité supplémentaires.', deps: ['quality >= 2.0.0'] })
];

export function modFile(name: string, version?: string): ModFile | undefined {
	return MOD_FILES.find((m) => m.name === name && (version === undefined || m.version === version));
}

function entry(name: string, options: Partial<PackMod> = {}): PackMod {
	const file = modFile(name);
	return {
		name,
		version: options.version ?? file?.version ?? '0.0.0',
		sha1: options.sha1 !== undefined ? options.sha1 : (file?.sha1 ?? null),
		enabled: options.enabled ?? true,
		pinned: options.pinned ?? false
	};
}

/* ------------------------------------------------------------------ Modpacks */

export const PACKS: readonly Pack[] = [
	{
		id: '01JD3K8W6Q9V2HXT7M4C5RBN1E',
		name: 'Base Space Age',
		description: 'Pack commun des parties Space Age du week-end.',
		kind: 'shared',
		branch: '2.1',
		revision: 14,
		createdAt: ago({ d: 160 }),
		updatedAt: ago({ d: 4, h: 3 }),
		mods: [
			entry('flib'),
			entry('RateCalculator'),
			entry('even-distribution'),
			entry('factoryplanner', { pinned: true }),
			entry('BottleneckLite'),
			entry('LogisticTrainNetwork'),
			entry('cybersyn', { enabled: false }),
			entry('squeak-through-2'),
			entry('Milestones'),
			entry('StatsGui'),
			entry('Todo-List'),
			entry('AutoDeconstruct'),
			entry('textplates'),
			entry('informatron'),
			entry('Cerys-Moon-of-Fulgora'),
			entry('Muria'),
			entry('quality-plus'),
			entry('far-reach')
		]
	},
	{
		id: '01JC7T2N5F8G3KZW1X6P9DQH4A',
		name: 'Krastorio Classique',
		description: 'Pack figé de la partie Krastorio 2 (branche 2.0, sans DLC).',
		kind: 'frozen',
		branch: '2.0',
		revision: 6,
		createdAt: ago({ d: 95 }),
		updatedAt: ago({ d: 22 }),
		mods: [
			entry('flib'),
			entry('Krastorio2'),
			entry('Krastorio2Assets'),
			entry('aai-industry'),
			entry('alien-biomes'),
			entry('helmod'),
			entry('FNEI'),
			entry('even-distribution'),
			entry('Teleporters'),
			entry('loader-redux-classic'),
			entry('AutoDeconstruct')
		]
	},
	{
		id: '01JF0B4R7Y2M6CSA9T3E5WVK8D',
		name: 'Expédition Maraxsis',
		description: 'Pack figé créé à l’envoi de la save (analyse en cours).',
		kind: 'frozen',
		branch: '2.1',
		revision: 1,
		createdAt: ago({ h: 1, m: 40 }),
		updatedAt: ago({ h: 1, m: 38 }),
		mods: [
			entry('flib'),
			entry('maraxsis'),
			entry('RateCalculator'),
			entry('factoryplanner', { version: '2.0.21', sha1: null }),
			entry('loader-redux-classic', { sha1: null }),
			entry('BottleneckLite', { sha1: null }),
			entry('Milestones'),
			entry('alien-biomes', { sha1: null })
		]
	}
];

export const PACK_REVISIONS: readonly PackRevision[] = [
	{ packId: PACKS[0].id, revision: 14, at: ago({ d: 4, h: 3 }), account: 'theo', comment: 'Mise à jour hebdomadaire', changes: ['flib 0.16.1 → 0.16.2', 'RateCalculator 3.3.2 → 3.3.4'] },
	{ packId: PACKS[0].id, revision: 13, at: ago({ d: 11 }), account: 'margaux', comment: 'Patch LTN pour 2.1', changes: ['LogisticTrainNetwork 2.5.2 → 2.5.65000 (patché)'] },
	{ packId: PACKS[0].id, revision: 12, at: ago({ d: 18 }), account: 'theo', comment: 'Ajout de Cerys', changes: ['+ Cerys-Moon-of-Fulgora 3.1.6', '− cybersyn activé → désactivé'] },
	{ packId: PACKS[0].id, revision: 11, at: ago({ d: 33 }), account: 'margaux', comment: '', changes: ['factoryplanner 2.0.21 → 2.0.24', 'factoryplanner épinglé'] },
	{ packId: PACKS[1].id, revision: 6, at: ago({ d: 22 }), account: 'theo', comment: 'Correctif Krastorio', changes: ['Krastorio2 2.0.5 → 2.0.6'] },
	{ packId: PACKS[1].id, revision: 5, at: ago({ d: 50 }), account: 'margaux', comment: 'Ajout téléporteurs', changes: ['+ Teleporters 2.0.3'] },
	{ packId: PACKS[2].id, revision: 1, at: ago({ h: 1, m: 40 }), account: 'theo', comment: 'Créé à l’envoi de la save', changes: ['8 mods lus dans l’en-tête'] }
];

/* ------------------------------------------------------------------ Saves */

function headerOf(pack: Pack, overrides: Record<string, string> = {}): HeaderMod[] {
	return pack.mods.map((m) => {
		const version = overrides[m.name] ?? m.version;
		return { name: m.name, version, crc: fakeCrc(`${m.name}@${version}`) };
	});
}

function builtins(sa: boolean, quality: boolean, rails: boolean): Record<BuiltinMod, boolean> {
	return { 'space-age': sa, quality, 'elevated-rails': rails, recycler: sa || quality };
}

export const SAVES: readonly Save[] = [
	{
		id: '01JD3K9A1B2C3D4E5F6G7H8J9K',
		slug: 'megabase-sa',
		name: 'Megabase SA',
		branch: '2.1',
		gameVersion: '2.1.25',
		packId: PACKS[0].id,
		settingsSha1: fakeHash('mod-settings:megabase'),
		builtins: builtins(true, true, true),
		status: 'ready',
		size: 186 * MiB,
		fileSha256: fakeHash('save:megabase', 64),
		createdAt: ago({ d: 158 }),
		lastStarted: ago({ d: 2, h: 5, m: 14 }),
		playTimeS: 612 * 3600 + 25 * 60,
		serverSettingsOverride: { max_players: 12, autosave_interval: 10 },
		headerMods: headerOf(PACKS[0])
	},
	{
		id: '01JE5M2N3P4Q5R6S7T8V9W0X1Y',
		slug: 'defi-gleba',
		name: 'Défi Gleba',
		branch: '2.1',
		gameVersion: '2.1.25',
		packId: PACKS[0].id,
		settingsSha1: fakeHash('mod-settings:gleba'),
		builtins: builtins(true, true, false),
		status: 'ready',
		size: 74 * MiB,
		fileSha256: fakeHash('save:gleba', 64),
		createdAt: ago({ d: 40 }),
		lastStarted: ago({ d: 9, h: 2 }),
		playTimeS: 88 * 3600 + 40 * 60,
		serverSettingsOverride: null,
		headerMods: headerOf(PACKS[0], { 'RateCalculator': '3.3.2', flib: '0.16.1' })
	},
	{
		id: '01JC7T3A4B5C6D7E8F9G0H1J2K',
		slug: 'krastorio-classique',
		name: 'Krastorio Classique',
		branch: '2.0',
		gameVersion: '2.0.77',
		packId: PACKS[1].id,
		settingsSha1: null,
		builtins: builtins(false, false, false),
		status: 'ready',
		size: 121 * MiB,
		fileSha256: fakeHash('save:k2', 64),
		createdAt: ago({ d: 95 }),
		lastStarted: ago({ d: 21, h: 6 }),
		playTimeS: 240 * 3600 + 3 * 60,
		serverSettingsOverride: { max_players: 6 },
		headerMods: headerOf(PACKS[1])
	},
	{
		id: '01JF0B5A6B7C8D9E0F1G2H3J4K',
		slug: 'expedition-maraxsis',
		name: 'Expédition Maraxsis',
		branch: '2.1',
		gameVersion: '2.1.23',
		packId: PACKS[2].id,
		settingsSha1: null,
		builtins: builtins(true, true, true),
		status: 'needs_mods',
		size: 52 * MiB,
		fileSha256: fakeHash('save:maraxsis', 64),
		createdAt: ago({ h: 1, m: 40 }),
		lastStarted: null,
		playTimeS: 31 * 3600 + 12 * 60,
		serverSettingsOverride: null,
		headerMods: headerOf(PACKS[2])
	},
	{
		id: '01JA1X2Y3Z4A5B6C7D8E9F0G1H',
		slug: 'archive-2023',
		name: 'Archive 2023',
		branch: '1.1',
		gameVersion: '1.1.110',
		packId: PACKS[1].id,
		settingsSha1: null,
		builtins: builtins(false, false, false),
		status: 'error',
		errorCode: 'save.headless_missing',
		size: 96 * MiB,
		fileSha256: fakeHash('save:archive', 64),
		createdAt: ago({ d: 3 }),
		lastStarted: null,
		playTimeS: 410 * 3600,
		serverSettingsOverride: null,
		headerMods: []
	}
];

/** Identifiant de la save active au chargement de la maquette. */
export const INITIAL_ACTIVE_SAVE_ID = SAVES[0].id;

export function saveById(id: string | null | undefined): Save | undefined {
	return SAVES.find((s) => s.id === id || s.slug === id);
}

export function packById(id: string | null | undefined): Pack | undefined {
	return PACKS.find((p) => p.id === id);
}

export function savesUsingPack(packId: string): Save[] {
	return SAVES.filter((s) => s.packId === packId);
}

/** Lignes de l'assistant d'analyse (`save_resolutions`) de la save en `needs_mods`. */
export const SAVE_RESOLUTIONS: readonly SaveResolution[] = [
	{ saveId: SAVES[3].id, name: 'flib', wantedVersion: '0.16.2', wantedCrc: fakeCrc('flib@0.16.2'), status: 'found', sha1: modFile('flib')?.sha1 },
	{ saveId: SAVES[3].id, name: 'maraxsis', wantedVersion: '1.27.4', wantedCrc: fakeCrc('maraxsis@1.27.4'), status: 'found', sha1: modFile('maraxsis')?.sha1 },
	{ saveId: SAVES[3].id, name: 'RateCalculator', wantedVersion: '3.3.4', wantedCrc: fakeCrc('RateCalculator@3.3.4'), status: 'found', sha1: modFile('RateCalculator')?.sha1 },
	{ saveId: SAVES[3].id, name: 'factoryplanner', wantedVersion: '2.0.21', wantedCrc: fakeCrc('factoryplanner@2.0.21'), status: 'version_deleted' },
	{ saveId: SAVES[3].id, name: 'loader-redux-classic', wantedVersion: '1.9.2', wantedCrc: fakeCrc('loader-redux-classic@1.9.2'), status: 'nearest_proposed', proposedVersion: '1.9.2', proposedSource: 'repository' },
	{ saveId: SAVES[3].id, name: 'BottleneckLite', wantedVersion: '1.4.1', wantedCrc: fakeCrc('BottleneckLite@1.4.1'), status: 'hash_mismatch', sha1: modFile('BottleneckLite')?.sha1 },
	{ saveId: SAVES[3].id, name: 'Milestones', wantedVersion: '1.4.3', wantedCrc: fakeCrc('Milestones@1.4.3:old'), status: 'crc_mismatch', sha1: modFile('Milestones')?.sha1, measuredCrc: fakeCrc('Milestones@1.4.3') },
	{ saveId: SAVES[3].id, name: 'alien-biomes', wantedVersion: '0.7.3', wantedCrc: fakeCrc('alien-biomes@0.7.3'), status: 'downloading' }
];

/** Ce qui a réellement tourné (`save_last_run`) pour les saves déjà lancées. */
export const SAVE_LAST_RUNS: readonly SaveLastRun[] = SAVES.filter((s) => s.lastStarted !== null).map((s) => {
	const pack = packById(s.packId);
	return {
		saveId: s.id,
		at: s.lastStarted ?? 0,
		installVersion: s.gameVersion,
		settingsSha1: s.settingsSha1,
		builtins: (Object.keys(s.builtins) as BuiltinMod[]).filter((b) => s.builtins[b]),
		mods: (pack?.mods ?? [])
			.filter((m) => m.enabled && m.sha1)
			.map((m) => ({ name: m.name, version: m.version, sha1: m.sha1 ?? '', crc: fakeCrc(`${m.name}@${m.version}`) })),
		loadedFile: '_autosave3.zip'
	};
});

/* ------------------------------------------------------------------ Joueurs */

export const KNOWN_PLAYERS: readonly KnownPlayer[] = [
	{ username: 'Margaux_FR', firstSeen: ago({ d: 210 }), lastSeen: ago({ m: 3 }), playTimeS: 402 * 3600, sessions: 188 },
	{ username: 'TheoBuilder', firstSeen: ago({ d: 209 }), lastSeen: ago({ m: 1 }), playTimeS: 377 * 3600, sessions: 171 },
	{ username: 'Lucie42', firstSeen: ago({ d: 118 }), lastSeen: ago({ h: 20 }), playTimeS: 144 * 3600, sessions: 63 },
	{ username: 'Kraken', firstSeen: ago({ d: 160 }), lastSeen: ago({ m: 5 }), playTimeS: 210 * 3600, sessions: 97 },
	{ username: 'DocBelt', firstSeen: ago({ d: 90 }), lastSeen: ago({ d: 1 }), playTimeS: 98 * 3600, sessions: 41 },
	{ username: 'Ferrovia', firstSeen: ago({ d: 75 }), lastSeen: ago({ m: 2 }), playTimeS: 133 * 3600, sessions: 52 },
	{ username: 'nanoSpaghetti', firstSeen: ago({ d: 60 }), lastSeen: ago({ d: 3 }), playTimeS: 54 * 3600, sessions: 22 },
	{ username: 'Alexis_K', firstSeen: ago({ d: 44 }), lastSeen: ago({ d: 8 }), playTimeS: 31 * 3600, sessions: 14 },
	{ username: 'BiterHunter', firstSeen: ago({ d: 30 }), lastSeen: ago({ d: 2 }), playTimeS: 27 * 3600, sessions: 11 },
	{ username: 'Mira', firstSeen: ago({ d: 12 }), lastSeen: ago({ h: 30 }), playTimeS: 9 * 3600, sessions: 5 },
	{ username: 'QuentinTrains', firstSeen: ago({ d: 7 }), lastSeen: ago({ d: 6 }), playTimeS: 4 * 3600, sessions: 2 },
	{ username: 'GriefKing', firstSeen: ago({ d: 26 }), lastSeen: ago({ d: 25 }), playTimeS: 1 * 3600, sessions: 1 }
];

export const PLAYER_LISTS: readonly PlayerListEntry[] = [
	{ kind: 'admin', username: 'Margaux_FR', addedAt: ago({ d: 210 }), addedBy: 'margaux' },
	{ kind: 'admin', username: 'TheoBuilder', addedAt: ago({ d: 209 }), addedBy: 'margaux' },
	{ kind: 'whitelist', username: 'Margaux_FR', addedAt: ago({ d: 210 }), addedBy: 'margaux' },
	{ kind: 'whitelist', username: 'TheoBuilder', addedAt: ago({ d: 209 }), addedBy: 'margaux' },
	{ kind: 'whitelist', username: 'Lucie42', addedAt: ago({ d: 118 }), addedBy: 'theo' },
	{ kind: 'whitelist', username: 'Kraken', addedAt: ago({ d: 160 }), addedBy: 'theo' },
	{ kind: 'whitelist', username: 'DocBelt', addedAt: ago({ d: 90 }), addedBy: 'lucie' },
	{ kind: 'whitelist', username: 'Ferrovia', addedAt: ago({ d: 75 }), addedBy: 'lucie' },
	{ kind: 'ban', username: 'GriefKing', reason: 'Destruction volontaire de la base principale', addedAt: ago({ d: 25 }), addedBy: 'lucie' },
	{ kind: 'ban', username: 'SpamBot3000', reason: 'Spam dans le chat', addedAt: ago({ d: 64 }), addedBy: 'theo' }
];

/** Joueurs connectés au chargement de la maquette (la simulation les fait varier). */
export const INITIAL_ONLINE: readonly { username: string; minutesAgo: number }[] = [
	{ username: 'TheoBuilder', minutesAgo: 142 },
	{ username: 'Kraken', minutesAgo: 87 },
	{ username: 'Ferrovia', minutesAgo: 35 },
	{ username: 'Margaux_FR', minutesAgo: 12 }
];

export const PLAYER_SESSIONS: readonly PlayerSession[] = (() => {
	const out: PlayerSession[] = [];
	let id = 1;
	const names = KNOWN_PLAYERS.map((p) => p.username).filter((n) => n !== 'GriefKing');
	for (let day = 0; day < 14; day++) {
		for (let k = 0; k < 4; k++) {
			const username = names[(day * 3 + k * 5) % names.length];
			const start = ago({ d: day, h: 2 + ((day + k * 7) % 10) });
			const length = (25 + ((day * 13 + k * 29) % 180)) * 60_000;
			out.push({ id: id++, saveId: day < 9 ? SAVES[0].id : SAVES[1].id, username, joinedAt: start, leftAt: start + length });
		}
	}
	for (const p of INITIAL_ONLINE) {
		out.push({ id: id++, saveId: SAVES[0].id, username: p.username, joinedAt: ago({ m: p.minutesAgo }), leftAt: null });
	}
	return out.sort((a, b) => b.joinedAt - a.joinedAt);
})();

/* ------------------------------------------------------------------ Tâches */

export const JOBS: readonly Job[] = [
	{ id: '01JFJOB0000000000000000001', kind: 'download_mods', status: 'running', account: 'theo', startedAt: ago({ m: 2 }), finishedAt: null, progress: 38, step: { key: 'common.jobSteps.downloading', params: { name: 'alien-biomes', version: '0.7.3' } }, target: 'Expédition Maraxsis', holdsInstance: false, cancellable: true },
	{ id: '01JFJOB0000000000000000002', kind: 'analyze_save', status: 'done', account: 'theo', startedAt: ago({ h: 1, m: 40 }), finishedAt: ago({ h: 1, m: 38 }), progress: 100, step: null, target: 'Expédition Maraxsis', holdsInstance: false, cancellable: false },
	{ id: '01JFJOB0000000000000000003', kind: 'backup', status: 'done', account: null, startedAt: ago({ h: 1, m: 2 }), finishedAt: ago({ h: 1, m: 1 }), progress: 100, step: null, target: 'Megabase SA', holdsInstance: true, cancellable: false },
	{ id: '01JFJOB0000000000000000004', kind: 'install_headless', status: 'done', account: null, startedAt: ago({ h: 3, m: 4 }), finishedAt: ago({ h: 3 }), progress: 100, step: null, target: '2.1.26', holdsInstance: false, cancellable: false },
	{ id: '01JFJOB0000000000000000005', kind: 'nightly', status: 'done', account: null, startedAt: ago({ h: 7, m: 12 }), finishedAt: ago({ h: 7, m: 9 }), progress: 100, step: null, target: null, holdsInstance: false, cancellable: false },
	{ id: '01JFJOB0000000000000000006', kind: 'backup', status: 'failed', account: null, startedAt: ago({ h: 7, m: 2 }), finishedAt: ago({ h: 7, m: 1 }), progress: 64, step: null, target: 'Megabase SA', holdsInstance: true, cancellable: false, errorCode: 'backup.disk_full', errorParams: { free: '9.6 GiB', needed: '12.1 GiB' } },
	{ id: '01JFJOB0000000000000000007', kind: 'measure_crc', status: 'interrupted', account: 'margaux', startedAt: ago({ d: 1, h: 2 }), finishedAt: ago({ d: 1, h: 2 }), progress: 50, step: null, target: 'Défi Gleba', holdsInstance: false, cancellable: false, errorCode: 'job.interrupted' },
	{ id: '01JFJOB0000000000000000008', kind: 'apply_changes', status: 'done', account: 'theo', startedAt: ago({ d: 4, h: 3 }), finishedAt: ago({ d: 4, h: 3 }), progress: 100, step: null, target: 'Base Space Age', holdsInstance: false, cancellable: false },
	{ id: '01JFJOB0000000000000000009', kind: 'start', status: 'done', account: 'margaux', startedAt: ago({ d: 2, h: 5, m: 15 }), finishedAt: ago({ d: 2, h: 5, m: 14 }), progress: 100, step: null, target: 'Megabase SA', holdsInstance: true, cancellable: false }
];

/* ------------------------------------------------------------------ Mises à jour */

export const UPDATE_PROPOSALS: readonly UpdateProposal[] = [
	{
		id: 1, createdAt: ago({ h: 7, m: 10 }), packId: PACKS[0].id, name: 'flib', fromVersion: '0.16.2', toVersion: '0.16.3', important: false, newDeps: [], replacesPatch: false, status: 'open',
		changelog: [{ version: '0.16.3', lines: [{ kind: 'fix', text: 'Fixed a crash when a GUI element was destroyed during an event.' }] }]
	},
	{
		id: 2, createdAt: ago({ h: 7, m: 10 }), packId: PACKS[0].id, name: 'factoryplanner', fromVersion: '2.0.24', toVersion: '2.0.26', important: true, newDeps: [], replacesPatch: false, status: 'open',
		changelog: [
			{ version: '2.0.26', lines: [{ kind: 'important', text: 'Saved factories are migrated to a new format; this cannot be undone.' }, { kind: 'feature', text: 'Added quality support for machines and modules.' }] },
			{ version: '2.0.25', lines: [{ kind: 'fix', text: 'Fixed wrong rates for recipes with probability products.' }] }
		]
	},
	{
		id: 3, createdAt: ago({ h: 7, m: 10 }), packId: PACKS[0].id, name: 'RateCalculator', fromVersion: '3.3.4', toVersion: '3.3.5', important: false, newDeps: [], replacesPatch: false, status: 'open',
		changelog: [{ version: '3.3.5', lines: [{ kind: 'change', text: 'Rates are now grouped by surface.' }] }]
	},
	{
		id: 4, createdAt: ago({ h: 7, m: 10 }), packId: PACKS[0].id, name: 'LogisticTrainNetwork', fromVersion: '2.5.65000', toVersion: '2.5.3', important: false, newDeps: [], replacesPatch: true, status: 'open',
		changelog: [{ version: '2.5.3', lines: [{ kind: 'fix', text: 'Fixed fluid stations on Factorio 2.1.' }] }]
	},
	{
		id: 5, createdAt: ago({ h: 7, m: 10 }), packId: PACKS[0].id, name: 'cybersyn', fromVersion: '2.0.15', toVersion: '2.0.16', important: false, newDeps: ['flib >= 0.16.3'], replacesPatch: false, status: 'open',
		changelog: [{ version: '2.0.16', lines: [{ kind: 'feature', text: 'Added support for elevated rails.' }, { kind: 'change', text: 'Requires flib 0.16.3.' }] }]
	},
	{
		id: 6, createdAt: ago({ h: 7, m: 10 }), packId: PACKS[1].id, name: 'Krastorio2', fromVersion: '2.0.6', toVersion: '2.0.7', important: false, newDeps: [], replacesPatch: false, status: 'open',
		changelog: [{ version: '2.0.7', lines: [{ kind: 'fix', text: 'Fixed matter conversion recipes.' }, { kind: 'change', text: 'Rebalanced antimatter reactor output.' }] }]
	},
	{
		id: 7, createdAt: ago({ d: 1, h: 7 }), packId: PACKS[0].id, name: 'StatsGui', fromVersion: '1.6.1', toVersion: '1.6.2', important: false, newDeps: [], replacesPatch: false, status: 'dismissed',
		changelog: [{ version: '1.6.2', lines: [{ kind: 'fix', text: 'Locale fixes.' }] }]
	}
];

/* ------------------------------------------------------------------ Journal */

const IPS = ['192.168.1.20', '192.168.1.34', '10.8.0.6', '86.247.12.90'];

export const AUDIT_LOG: readonly AuditEntry[] = [
	{ id: 40, at: ago({ m: 12 }), account: 'margaux', ip: IPS[0], action: 'auth.login' },
	{ id: 39, at: ago({ h: 1, m: 40 }), account: 'theo', ip: IPS[1], action: 'save.upload', targetKind: 'save', targetId: 'expedition-maraxsis', details: { name: 'Expédition Maraxsis', size: '52 MiB' } },
	{ id: 38, at: ago({ h: 2 }), account: 'lucie', ip: IPS[2], action: 'player.kick', targetKind: 'player', targetId: 'nanoSpaghetti', details: { reason: 'AFK' } },
	{ id: 37, at: ago({ h: 3, m: 30 }), account: null, ip: IPS[3], action: 'auth.login_failed', details: { username: 'admin' } },
	{ id: 36, at: ago({ h: 3, m: 29 }), account: null, ip: IPS[3], action: 'auth.login_failed', details: { username: 'root' } },
	{ id: 35, at: ago({ h: 5 }), account: 'theo', ip: IPS[1], action: 'auth.login' },
	{ id: 34, at: ago({ d: 1, h: 4 }), account: 'margaux', ip: IPS[0], action: 'backup.create', targetKind: 'backup', targetId: 'megabase-sa', details: { reason: 'manual' } },
	{ id: 33, at: ago({ d: 1, h: 6 }), account: 'theo', ip: IPS[1], action: 'console.lua', targetKind: 'server', details: { command: '/c game.player.force.research_all_technologies()' } },
	{ id: 32, at: ago({ d: 2, h: 5, m: 15 }), account: 'margaux', ip: IPS[0], action: 'server.start', targetKind: 'save', targetId: 'megabase-sa' },
	{ id: 31, at: ago({ d: 2, h: 5, m: 20 }), account: 'margaux', ip: IPS[0], action: 'save.activate', targetKind: 'save', targetId: 'megabase-sa', details: { from: 'defi-gleba' } },
	{ id: 30, at: ago({ d: 3 }), account: 'theo', ip: IPS[1], action: 'save.upload', targetKind: 'save', targetId: 'archive-2023', details: { name: 'Archive 2023', size: '96 MiB' } },
	{ id: 29, at: ago({ d: 4, h: 3 }), account: 'theo', ip: IPS[1], action: 'pack.change', targetKind: 'pack', targetId: 'Base Space Age', details: { revision: '14', changes: '2' } },
	{ id: 28, at: ago({ d: 6 }), account: 'sam', ip: IPS[2], action: 'player.whitelist_add', targetKind: 'player', targetId: 'Ferrovia' },
	{ id: 27, at: ago({ d: 8 }), account: 'margaux', ip: IPS[0], action: 'headless.switch', targetKind: 'headless', targetId: '2.1', details: { from: '2.1.24', to: '2.1.25' } },
	{ id: 26, at: ago({ d: 11 }), account: 'margaux', ip: IPS[0], action: 'mod.patch', targetKind: 'mod', targetId: 'LogisticTrainNetwork', details: { from: '2.5.2', to: '2.5.65000' } },
	{ id: 25, at: ago({ d: 11 }), account: 'margaux', ip: IPS[0], action: 'mod.license_ack', targetKind: 'mod', targetId: 'textplates', details: { license: 'Limited Distribution' } },
	{ id: 24, at: ago({ d: 18 }), account: 'theo', ip: IPS[1], action: 'pack.change', targetKind: 'pack', targetId: 'Base Space Age', details: { revision: '12', changes: '2' } },
	{ id: 23, at: ago({ d: 25 }), account: 'lucie', ip: IPS[2], action: 'player.ban', targetKind: 'player', targetId: 'GriefKing', details: { reason: 'Destruction volontaire de la base principale' } },
	{ id: 22, at: ago({ d: 45 }), account: 'margaux', ip: IPS[0], action: 'account.create', targetKind: 'account', targetId: 'sam', details: { role: 'moderator' } },
	{ id: 21, at: ago({ d: 80 }), account: 'margaux', ip: IPS[0], action: 'account.disable', targetKind: 'account', targetId: 'karim' },
	{ id: 20, at: ago({ d: 90 }), account: 'margaux', ip: IPS[0], action: 'settings.credentials', targetKind: 'settings', targetId: 'portal' }
];

/* ------------------------------------------------------------------ Divers */

export const BYTES = { KiB, MiB, GiB } as const;
