/**
 * Types du domaine, calqués sur le schéma de PLAN.md §2.2 et les DTO de §4.3.
 * À l'étape 20 ils seront remplacés par les types générés (ts-rs) de `fmm-api` :
 * garder les mêmes noms de champs (camelCase côté front).
 */
import type { Locale } from '#lib/i18n/index.ts';

export type Role = 'owner' | 'admin' | 'moderator';
export type Branch = string; // « 2.0 », « 2.1 »
export type Channel = 'stable' | 'experimental';
export type Arch = 'x64' | 'arm64';
export type BuiltinMod = 'space-age' | 'quality' | 'elevated-rails' | 'recycler';
export const BUILTIN_MODS: readonly BuiltinMod[] = ['space-age', 'quality', 'elevated-rails', 'recycler'];

/** Mods intégrés livrés avec une version : aucun avant 2.0, `recycler` à partir de 2.1. */
export function builtinsFor(version: string): BuiltinMod[] {
	const [major = 0, minor = 0] = version.split('.').map(Number);
	if (major < 2) return [];
	return major > 2 || minor >= 1 ? [...BUILTIN_MODS] : BUILTIN_MODS.filter((b) => b !== 'recycler');
}

/** Mods intégrés requis par un autre mod intégré (comme dans le jeu). */
const BUILTIN_DEPS: Partial<Record<BuiltinMod, BuiltinMod[]>> = {
	'space-age': ['quality', 'elevated-rails', 'recycler'],
	quality: ['recycler']
};

/**
 * Bascule un mod intégré en gardant les dépendances cohérentes : activer Space Age active ce
 * qu'il requiert, désactiver Recycler désactive ce qui en dépend. `available` limite aux mods
 * intégrés de la version (pas de `recycler` en 2.0).
 */
export function toggleBuiltin(
	current: Record<BuiltinMod, boolean>,
	mod: BuiltinMod,
	on: boolean,
	available: readonly BuiltinMod[] = BUILTIN_MODS
): Record<BuiltinMod, boolean> {
	const next = { ...current };
	const set = (m: BuiltinMod, v: boolean): void => {
		if (next[m] === v || (v && !available.includes(m))) return;
		next[m] = v;
		if (v) (BUILTIN_DEPS[m] ?? []).forEach((d) => set(d, true));
		else (Object.keys(BUILTIN_DEPS) as BuiltinMod[]).filter((k) => BUILTIN_DEPS[k]?.includes(m)).forEach((k) => set(k, false));
	};
	set(mod, on);
	return next;
}

/** Mod intégré imposé par un autre mod intégré actif (son interrupteur est verrouillé). */
export function builtinRequiredBy(current: Record<BuiltinMod, boolean>, mod: BuiltinMod): BuiltinMod | undefined {
	return (Object.keys(BUILTIN_DEPS) as BuiltinMod[]).find((k) => current[k] && BUILTIN_DEPS[k]?.includes(mod));
}

export type InstanceState = 'stopped' | 'starting' | 'running' | 'stopping' | 'saving' | 'crashed';

export interface Account {
	id: number;
	username: string;
	role: Role;
	locale: Locale;
	disabled: boolean;
	createdAt: number;
	lastLoginAt: number | null;
	passwordChangedAt: number;
}

export interface ServerConfig {
	name: string;
	description: string;
	tags: string[];
	/** URL publique du manager (en http : alerte au tableau de bord). */
	publicUrl: string;
	gameHost: string;
	gamePort: number;
	adminListen: string;
	tlsMode: 'off' | 'acme' | 'manual';
	deploy: 'docker' | 'systemd';
	arch: Arch;
	maxPlayers: number;
	visibility: { public: boolean; lan: boolean };
	hasGamePassword: boolean;
	requireUserVerification: boolean;
	autosaveIntervalMin: number;
	autosaveSlots: number;
	autoPause: boolean;
	allowCommands: 'admins-only' | 'true' | 'false';
	afkAutokickMin: number;
	/** Délai d'arrêt propre avant SIGKILL (s). */
	stopTimeoutS: number;
	/** Délai accordé par l'hôte (stop_grace_period Docker / TimeoutStopSec). */
	hostStopGraceS: number;
	landlockAvailable: boolean;
	whitelistEnabled: boolean;
	publishInMatchmaking: boolean;
	nightlyCheckAt: string;
	timezone: string;
	host: { cpuCores: number; ramTotal: number; kernel: string };
	disks: {
		data: { path: string; total: number; used: number };
		backups: { path: string; total: number; used: number };
	};
	credentials: {
		portal: { configured: boolean; username: string | null; mode: 'token' | 'password' | null };
		factorio: { configured: boolean; username: string | null; mode: 'token' | 'password' | null };
	};
	discord: { configured: boolean; locale: Locale };
}

export interface HeadlessInstall {
	id: number;
	branch: Branch;
	version: string;
	channel: Channel;
	arch: Arch;
	state: 'downloading' | 'ready' | 'retired';
	installedAt: number;
	size: number;
	builtins: BuiltinMod[];
}

export interface BranchState {
	branch: Branch;
	channel: Channel;
	currentInstallId: number;
	pendingInstallId: number | null;
	pinnedVersion: string | null;
	/** Dernière version connue sur factorio.com pour ce canal. */
	latestAvailable: string;
}

export type ModOrigin = 'portal' | 'upload' | 'patched';
export type PortalStatus = 'unknown' | 'available' | 'version_deleted' | 'mod_deleted' | 'deprecated';

export interface ModFile {
	sha1: string;
	name: string;
	title: string;
	author: string;
	version: string;
	size: number;
	origin: ModOrigin;
	/** Mod patché : version d'origine (`1.2.3` pour une `1.2.65000`). */
	patchedFrom?: string;
	patchNote?: string;
	/** SHA1 de la même version sur le portail, si connu (différent = hash_mismatch). */
	portalSha1?: string;
	portalStatus: PortalStatus;
	portalCheckedAt: number;
	factorioVersion: string;
	licenseId: string;
	licenseTitle: string;
	/** Faux : licence restrictive, l'admin doit confirmer avant de servir. */
	redistributable: boolean;
	servePublic: boolean;
	licenseAck?: { by: string; at: number };
	addedAt: number;
	addedBy: string | null;
	summary: string;
	dependencies: string[];
}

export type PackKind = 'frozen' | 'shared';

export interface PackMod {
	name: string;
	version: string;
	sha1: string | null;
	enabled: boolean;
	pinned: boolean;
}

export interface Pack {
	id: string;
	name: string;
	description: string;
	kind: PackKind;
	branch: Branch;
	revision: number;
	createdAt: number;
	updatedAt: number;
	mods: PackMod[];
}

export interface PackRevision {
	packId: string;
	revision: number;
	at: number;
	account: string;
	comment: string;
	/** Résumé des opérations : « flib 0.16.1 → 0.16.2 », « + cybersyn 2.0.15 »… */
	changes: string[];
}

export type SaveStatus = 'analyzing' | 'needs_mods' | 'ready' | 'migrating' | 'error';

export interface HeaderMod {
	name: string;
	version: string;
	crc: number;
}

export interface Save {
	id: string;
	slug: string;
	name: string;
	branch: Branch;
	gameVersion: string;
	packId: string;
	settingsSha1: string | null;
	builtins: Record<BuiltinMod, boolean>;
	status: SaveStatus;
	/** Code d'erreur (statut `error`), ex. `save.unsupported_version`. */
	errorCode?: string;
	size: number;
	fileSha256: string;
	createdAt: number;
	lastStarted: number | null;
	/** Temps de jeu cumulé lu dans l'en-tête (s). */
	playTimeS: number;
	/** Surcharge de server-settings pour cette save. */
	serverSettingsOverride: Record<string, string | number | boolean> | null;
	headerMods: HeaderMod[];
}

export type ResolutionStatus =
	| 'found'
	| 'downloading'
	| 'mod_deleted'
	| 'version_deleted'
	| 'hash_mismatch'
	| 'nearest_proposed'
	| 'crc_mismatch'
	| 'provided'
	| 'removed'
	| 'accepted';

export interface SaveResolution {
	saveId: string;
	name: string;
	wantedVersion: string;
	wantedCrc: number;
	status: ResolutionStatus;
	proposedVersion?: string;
	proposedSource?: 'portal' | 'repository';
	sha1?: string;
	/** CRC mesuré par le headless quand il diffère de l'en-tête. */
	measuredCrc?: number;
}

/** Ce qui a réellement tourné au dernier lancement (`save_last_run`). */
export interface SaveLastRun {
	saveId: string;
	at: number;
	installVersion: string;
	settingsSha1: string | null;
	builtins: BuiltinMod[];
	mods: { name: string; version: string; sha1: string; crc: number }[];
	loadedFile: string;
}

export type PlayerListKind = 'admin' | 'whitelist' | 'ban';

export interface PlayerListEntry {
	kind: PlayerListKind;
	username: string;
	reason?: string;
	addedAt: number;
	addedBy: string;
}

export interface KnownPlayer {
	username: string;
	firstSeen: number;
	lastSeen: number;
	playTimeS: number;
	sessions: number;
}

export interface PlayerSession {
	id: number;
	saveId: string;
	username: string;
	joinedAt: number;
	leftAt: number | null;
}

/** Raison d'une sauvegarde de partie (libellés `common.backupReason.*`, journal et événements). */
export type BackupReason =
	| 'scheduled'
	| 'manual'
	| 'pre_mods'
	| 'pre_migration'
	| 'pre_replace'
	| 'pre_restore';

export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'interrupted' | 'cancelled';
export type JobKind =
	| 'start'
	| 'stop'
	| 'restart'
	| 'activate'
	| 'analyze_save'
	| 'measure_crc'
	| 'download_mods'
	| 'install_headless'
	| 'backup'
	| 'restore'
	| 'migrate'
	| 'new_game'
	| 'apply_changes'
	| 'update_check'
	| 'nightly';

/** Message localisable : clé i18n + paramètres. */
export interface I18nMessage {
	key: string;
	params?: Record<string, string | number>;
}

export interface Job {
	id: string;
	kind: JobKind;
	status: JobStatus;
	account: string | null;
	startedAt: number;
	finishedAt: number | null;
	/** 0–100, ou null si indéterminé. */
	progress: number | null;
	/** Étape courante (clé i18n). */
	step: I18nMessage | null;
	/** Cible lisible (nom de save, version…). */
	target: string | null;
	/** Occupe l'instance (désactive Démarrer/Arrêter). */
	holdsInstance: boolean;
	cancellable: boolean;
	errorCode?: string;
	errorParams?: Record<string, string>;
}

export interface UpdateProposal {
	id: number;
	createdAt: number;
	packId: string;
	name: string;
	fromVersion: string;
	toVersion: string;
	important: boolean;
	newDeps: string[];
	/** La nouvelle version remplacerait un mod patché. */
	replacesPatch: boolean;
	status: 'open' | 'applied' | 'dismissed' | 'obsolete';
	changelog: { version: string; lines: { kind: 'feature' | 'fix' | 'change' | 'important'; text: string }[] }[];
}

export type AuditAction =
	| 'auth.login'
	| 'auth.login_failed'
	| 'auth.logout'
	| 'auth.password_changed'
	| 'setup.completed'
	| 'server.start'
	| 'server.stop'
	| 'server.restart'
	| 'console.command'
	| 'console.lua'
	| 'save.upload'
	| 'save.activate'
	| 'save.delete'
	| 'save.resolve'
	| 'save.migrate'
	| 'pack.change'
	| 'pack.restore'
	| 'pack.share'
	| 'mod.upload'
	| 'mod.patch'
	| 'mod.license_ack'
	| 'mod.delete'
	| 'headless.install'
	| 'headless.switch'
	| 'headless.pin'
	| 'player.ban'
	| 'player.unban'
	| 'player.kick'
	| 'player.whitelist_add'
	| 'player.whitelist_remove'
	| 'player.promote'
	| 'player.demote'
	| 'backup.create'
	| 'backup.restore'
	| 'backup.delete'
	| 'settings.update'
	| 'settings.credentials'
	| 'account.create'
	| 'account.update'
	| 'account.disable'
	| 'account.reset_password'
	| 'update.dismiss';

export interface AuditEntry {
	id: number;
	at: number;
	account: string | null;
	ip: string;
	action: AuditAction;
	targetKind?: 'save' | 'pack' | 'mod' | 'player' | 'account' | 'backup' | 'headless' | 'settings' | 'server';
	targetId?: string;
	/** Détails lisibles (paramètres i18n côté écran Journal). */
	details?: Record<string, string>;
}

export interface MetricsPoint {
	at: number;
	/** CPU système, %. */
	cpu: number;
	/** CPU du processus factorio, %. */
	cpuGame: number;
	/** RAM du processus factorio, octets. */
	ram: number;
	/** UPS estimés (null = en pause / indisponible). */
	ups: number | null;
	players: number;
	diskFreeData: number;
	diskFreeBackups: number;
}

export interface OnlinePlayer {
	username: string;
	joinedAt: number;
	admin: boolean;
}

export type ServerEventKind =
	| 'start'
	| 'stop'
	| 'restart'
	| 'crash'
	| 'join'
	| 'leave'
	| 'backup'
	| 'backup_failed'
	| 'updates'
	| 'headless'
	| 'mod_vanished'
	| 'activate'
	| 'autosave';

export interface ServerEvent {
	id: number;
	at: number;
	kind: ServerEventKind;
	/** Clé i18n (souvent `common.events.*`) + paramètres. */
	message: I18nMessage;
}
