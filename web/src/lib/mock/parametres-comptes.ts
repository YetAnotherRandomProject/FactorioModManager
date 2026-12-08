/**
 * Écrans 14 (Paramètres) et 15 (Comptes d'administration) : faux backend.
 *
 * Ce module joue le rôle du serveur (PLAN.md §4.2, routes `/settings/*` et `/accounts`) :
 * il garde ses données en mémoire (la « base »), répond avec des copies après une fausse
 * latence et lève des `ApiError { code, params }` comme le ferait l'API. À l'étape 20, les
 * fonctions de `settingsApi` et `accountsApi` seront remplacées par des appels `fetch`.
 *
 * Les secrets (tokens, mots de passe, URL Discord) sont en écriture seule : aucune fonction ne
 * les renvoie, seulement `configured`, l'identifiant et une version masquée.
 */
import { t, type Locale } from '#lib/i18n/index.ts';
import { ACCOUNTS, SAVES, SERVER } from './core.ts';
import { session } from './session.svelte.ts';
import type { Account, Role } from './types.ts';
import { ago, latency, sleep } from './util.ts';

/* ------------------------------------------------------------------ Erreurs */

/** Erreur d'API simulée : `code` est traduit par `parametres-comptes.errors.<code>`. */
export class ApiError extends Error {
	readonly code: string;
	readonly params: Record<string, string>;

	constructor(code: string, params: Record<string, string> = {}) {
		super(code);
		this.code = code;
		this.params = params;
	}
}

export function isApiError(error: unknown): error is ApiError {
	return error instanceof ApiError;
}

/** Texte traduit d'une erreur d'API (ou erreur inattendue). */
export function apiErrorText(error: unknown): string {
	if (isApiError(error)) return t(`parametres-comptes.errors.${error.code}`, error.params);
	return t('common.errors.unknown');
}

function clone<T>(value: T): T {
	return structuredClone(value);
}

function actor(): string {
	return session.account?.username ?? 'system';
}

function guard(permission: Parameters<typeof session.can>[0]): void {
	if (!session.can(permission)) throw new ApiError('auth.forbidden');
}

/* ------------------------------------------------------------------ server-settings globaux */

export type AllowCommands = 'admins-only' | 'true' | 'false';

/** Réglages `server-settings.json` communs à toutes les saves (surchargés par save). */
export interface GameSettings {
	name: string;
	description: string;
	tags: string[];
	visibilityPublic: boolean;
	visibilityLan: boolean;
	/** 0 = illimité. */
	maxPlayers: number;
	requireUserVerification: boolean;
	autoPause: boolean;
	onlyAdminsCanPause: boolean;
	allowCommands: AllowCommands;
	/** Minutes, 0 = jamais. */
	afkAutokickMin: number;
	/** Kio/s, 0 = illimité. */
	maxUploadKbps: number;
}

export interface GamePasswordState {
	set: boolean;
	updatedAt: number | null;
	updatedBy: string | null;
}

/* ------------------------------------------------------------------ Sauvegardes */

/** Système de l'hôte du headless : `non_blocking_saving` n'existe que sous Linux (fork). */
export type HostOs = 'linux' | 'windows';
/** Docker et systemd : toujours Linux pour cette instance. */
export const HOST_OS: HostOs = 'linux';

/**
 * Valeurs par défaut des sauvegardes planifiées, en plus des autosaves de Factorio. Chaque save
 * peut les surcharger depuis son menu (écran de la save). Une sauvegarde planifiée est un
 * `/server-save <nom>` horodaté, rangé avec les autosaves de la save concernée.
 */
export interface ScheduledSaveDefaults {
	/** Activées d'office sur les nouvelles saves (import, nouvelle partie). */
	enabledForNewSaves: boolean;
	/** Heures entre deux sauvegardes planifiées. */
	intervalH: number;
	/** Nombre de sauvegardes planifiées conservées par save (les plus anciennes sont supprimées). */
	retention: number;
	/** Plage horaire (HH:MM, heure du serveur). `from === to` : toute la journée. */
	from: string;
	to: string;
	/** Ignorer le créneau si personne ne s'est connecté depuis la sauvegarde précédente. */
	onlyIfActivity: boolean;
}

/** Sauvegardes : autosaves natives (server-settings.json) et sauvegardes planifiées. */
export interface SavingSettings {
	/** Minutes. 5 par défaut : borne la perte en cas d'arrêt brutal (PLAN.md §5.1). */
	autosaveIntervalMin: number;
	/** Fichiers `_autosaveN.zip` en rotation, dans le dossier de la save. */
	autosaveSlots: number;
	/** `autosave_only_on_server` : les clients des joueurs n'écrivent pas d'autosave. */
	autosaveOnlyOnServer: boolean;
	/** `non_blocking_saving` : expérimental, Linux uniquement (le jeu continue pendant l'écriture). */
	nonBlockingSaving: boolean;
	scheduled: ScheduledSaveDefaults;
}

export const SCHEDULED_INTERVALS_H = [1, 2, 3, 4, 6, 8, 12, 24] as const;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function minutesOf(time: string): number {
	const [h, m] = time.split(':').map(Number);
	return h * 60 + m;
}

function timeOf(minutes: number): string {
	const m = ((minutes % 1440) + 1440) % 1440;
	return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Créneaux d'une journée pour des réglages planifiés : départ à `from`, puis toutes les
 * `intervalH` heures tant qu'on reste dans la plage (qui peut passer minuit).
 */
export function scheduledSlots(s: Pick<ScheduledSaveDefaults, 'intervalH' | 'from' | 'to'>): string[] {
	if (!TIME_RE.test(s.from) || !TIME_RE.test(s.to) || s.intervalH <= 0) return [];
	const start = minutesOf(s.from);
	const end = minutesOf(s.to);
	// Plage complète (from === to) : fin exclue ; sinon la borne de fin est incluse.
	const span = end === start ? 1440 : (end - start + 1440) % 1440;
	const out: string[] = [];
	for (let offset = 0; end === start ? offset < span : offset <= span; offset += s.intervalH * 60) {
		out.push(timeOf(start + offset));
	}
	return out;
}

/* ------------------------------------------------------------------ Identifiants factorio.com */

/** `portal` : téléchargements sur mods.factorio.com ; `game` : partie publique (matchmaking). */
export type CredentialKind = 'portal' | 'game';
export type CredentialMode = 'token' | 'password';

export interface CredentialStatus {
	kind: CredentialKind;
	configured: boolean;
	mode: CredentialMode | null;
	username: string | null;
	/** Partie publique seulement : réutilise le compte du portail. */
	sameAsPortal: boolean;
	verifyStatus: 'ok' | 'error' | 'never';
	verifiedAt: number | null;
	verifyError: string | null;
	/** Mode identifiant + mot de passe : date du dernier token obtenu auprès de factorio.com. */
	tokenObtainedAt: number | null;
	updatedAt: number | null;
	updatedBy: string | null;
}

export interface CredentialInput {
	mode: CredentialMode;
	username: string;
	/** Token (mode `token`) ou mot de passe (mode `password`). Jamais relu. */
	secret: string;
}

/** Format d'un token factorio.com : 30 caractères hexadécimaux. */
export const TOKEN_RE = /^[0-9a-f]{30}$/i;
/** Identifiant de la maquette refusé par factorio.com (pour montrer le cas d'erreur). */
export const DEMO_REJECTED_USERNAME = 'inconnu';

/* ------------------------------------------------------------------ Discord */

export type DiscordEvent =
	| 'start'
	| 'stop'
	| 'crash'
	| 'updates'
	| 'headless'
	| 'mod_vanished'
	| 'backup_failed'
	| 'backup_ok'
	| 'migration_done'
	| 'players';

export const DISCORD_EVENTS: readonly DiscordEvent[] = [
	'start',
	'stop',
	'crash',
	'updates',
	'headless',
	'mod_vanished',
	'backup_failed',
	'backup_ok',
	'migration_done',
	'players'
];

export interface DiscordSettings {
	configured: boolean;
	/** URL masquée (le jeton du webhook n'est jamais renvoyé). */
	urlMasked: string | null;
	locale: Locale;
	events: Record<DiscordEvent, boolean>;
	lastTest: { at: number; ok: boolean; errorCode?: string } | null;
	updatedAt: number | null;
	updatedBy: string | null;
}

/** Hôtes acceptés pour un webhook (PLAN.md §5.8). */
export const DISCORD_HOSTS = ['discord.com', 'discordapp.com', 'canary.discord.com', 'ptb.discord.com'] as const;

/**
 * Gabarits Discord côté serveur, choisis par `notify.locale` (PLAN.md §6.1) : ce sont des
 * données du serveur, pas des textes de l'interface. `{server}`, `{save}`… sont remplis ici.
 */
export const DISCORD_TEMPLATES: Record<Locale, Record<DiscordEvent | 'test', { title: string; text: string }>> = {
	fr: {
		test: { title: 'Test de notification', text: 'Les notifications de {server} arrivent bien dans ce salon.' },
		start: { title: 'Serveur démarré', text: '« {save} » tourne en {version}. Les joueurs doivent avoir la version {version}.' },
		stop: { title: 'Serveur arrêté', text: '« {save} » a été arrêté proprement par {account}.' },
		crash: { title: 'Le serveur a planté', text: '« {save} » s’est arrêté (code 139). Redémarrage automatique 1/3.' },
		updates: { title: 'Mises à jour proposées', text: '4 mises à jour de mods attendent une décision pour « Base Space Age ».' },
		headless: { title: 'Nouveau headless', text: 'Factorio 2.1.26 est prêt. Les joueurs devront mettre à jour leur jeu au prochain redémarrage.' },
		mod_vanished: { title: 'Mod disparu du portail', text: 'loader-redux-classic 1.3.4 n’est plus sur le portail : le serveur le distribue en secours.' },
		backup_failed: { title: 'Sauvegarde planifiée en échec', text: 'La sauvegarde planifiée de « {save} » a échoué : espace disque insuffisant.' },
		backup_ok: { title: 'Sauvegarde planifiée terminée', text: 'Sauvegarde planifiée de « {save} » terminée (318 Mio).' },
		migration_done: { title: 'Migration terminée', text: '« Krastorio Classique » a été migrée de 2.0 vers 2.1.' },
		players: { title: 'Joueurs', text: 'Ferrovia a rejoint la partie (5 connectés).' }
	},
	en: {
		test: { title: 'Notification test', text: 'Notifications from {server} reach this channel.' },
		start: { title: 'Server started', text: '“{save}” is running on {version}. Players need version {version}.' },
		stop: { title: 'Server stopped', text: '“{save}” was stopped cleanly by {account}.' },
		crash: { title: 'The server crashed', text: '“{save}” stopped (code 139). Automatic restart 1/3.' },
		updates: { title: 'Updates proposed', text: '4 mod updates are waiting for a decision in “Base Space Age”.' },
		headless: { title: 'New headless', text: 'Factorio 2.1.26 is ready. Players will need to update their game at the next restart.' },
		mod_vanished: { title: 'Mod gone from the portal', text: 'loader-redux-classic 1.3.4 is no longer on the portal: the server distributes it as a fallback.' },
		backup_failed: { title: 'Scheduled save failed', text: 'The scheduled save of “{save}” failed: not enough disk space.' },
		backup_ok: { title: 'Scheduled save completed', text: 'Scheduled save of “{save}” completed (318 MiB).' },
		migration_done: { title: 'Migration completed', text: '“Krastorio Classique” was migrated from 2.0 to 2.1.' },
		players: { title: 'Players', text: 'Ferrovia joined the game (5 online).' }
	}
};

/** Remplit un gabarit Discord avec les valeurs du scénario. */
export function renderDiscordTemplate(locale: Locale, event: DiscordEvent | 'test', values: Record<string, string>): { title: string; text: string } {
	const tpl = DISCORD_TEMPLATES[locale][event];
	const fill = (s: string) => s.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);
	return { title: fill(tpl.title), text: fill(tpl.text) };
}

/**
 * Validation d'une URL de webhook (PLAN.md §5.8) : https, hôte exact, ni identifiants ni port,
 * chemin `/api/webhooks/`. Renvoie un code d'erreur ou null.
 */
export function validateDiscordUrl(raw: string): string | null {
	let url: URL;
	try {
		url = new URL(raw.trim());
	} catch {
		return 'discord.url_invalid';
	}
	if (url.protocol !== 'https:') return 'discord.url_scheme';
	if (url.username || url.password) return 'discord.url_userinfo';
	if (url.port) return 'discord.url_port';
	if (!(DISCORD_HOSTS as readonly string[]).includes(url.hostname)) return 'discord.url_host';
	if (!/^\/api\/webhooks\/\d+\/[\w-]+\/?$/.test(url.pathname)) return 'discord.url_path';
	return null;
}

function maskWebhook(raw: string): string {
	const url = new URL(raw.trim());
	const [, , , id] = url.pathname.split('/');
	return `https://${url.hostname}/api/webhooks/${id}/••••••••`;
}

/* ------------------------------------------------------------------ Réseau et distribution */

export type TlsMode = 'off' | 'acme' | 'files';
export type ConfigSource = 'ui' | 'config' | 'env';

export interface NetworkSettings {
	/** URL publique du manager, donnée aux joueurs (lien fmm://join, page /join). */
	publicUrl: string;
	gameHost: string;
	gamePort: number;
	publicListen: string;
	adminListen: string;
	/** D'où vient l'adresse d'écoute admin (variable FMM_HTTP__ADMIN_LISTEN sous Docker). */
	adminListenSource: ConfigSource;
	trustedProxies: string[];
	allowInsecureAdmin: boolean;
	tlsMode: TlsMode;
	tlsDomains: string[];
	tlsEmail: string;
	tlsListen: string;
	tlsCert: string;
	tlsKey: string;
	/** Ajoute le tag `fmm=<url>` et la ligne `FMM: <url>` à la partie publique (PLAN.md §4.5). */
	publishInMatchmaking: boolean;
	/** Écouteurs ou TLS modifiés : le manager doit redémarrer pour les appliquer. */
	restartRequired: boolean;
}

export interface ReachabilityCheck {
	id: 'wellKnown' | 'publicUrl' | 'https' | 'gameUdp' | 'matchmaking' | 'adminExposure';
	status: 'ok' | 'warn' | 'error' | 'skipped';
	target: string;
}

/** Valide l'URL publique : http(s), sans chemin, requête ni fragment. */
export function validatePublicUrl(raw: string): string | null {
	let url: URL;
	try {
		url = new URL(raw.trim());
	} catch {
		return 'network.url_invalid';
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'network.url_invalid';
	if ((url.pathname && url.pathname !== '/') || url.search || url.hash) return 'network.url_path';
	return null;
}

export function normalizeUrl(raw: string): string {
	return raw.trim().replace(/\/+$/, '');
}

export function joinLinks(publicUrl: string, gameHost: string, gamePort: number) {
	const url = normalizeUrl(publicUrl);
	return {
		full: `fmm://join?v=1&url=${encodeURIComponent(url)}`,
		short: `fmm://join/${gameHost}${gamePort === 34197 ? '' : `:${gamePort}`}`,
		page: `${url}/join`,
		wellKnown: `http://${gameHost}:${gamePort}/.well-known/fmm-server.json`,
		manifest: `${url}/api/public/modpack`,
		game: `${gameHost}${gamePort === 34197 ? '' : `:${gamePort}`}`,
		tag: `fmm=${url}`,
		descriptionLine: `FMM: ${url}`
	};
}

/* ------------------------------------------------------------------ Arrêt et planification */

export interface ShutdownSettings {
	/** Attente après SIGINT avant SIGKILL (PLAN.md §5.3). */
	stopTimeoutS: number;
	/** Délai accordé par l'hôte à l'arrêt du manager (lu, non modifiable ici). */
	hostGraceS: number;
	hostGraceSource: 'stop_grace_period' | 'TimeoutStopSec';
	/** Marge retirée du délai de l'hôte (PLAN.md §5.3). */
	hostMarginS: number;
	/** Compte à rebours proposé par défaut pour un arrêt ou un redémarrage. */
	defaultDelayS: number;
	/** Message de chat par défaut ; vide = message automatique dans la langue du serveur. */
	defaultMessage: string;
	autoRestart: boolean;
	autoRestartMax: number;
	autoRestartWindowMin: number;
	/** Heure de la vérification nocturne (propositions de mises à jour). */
	nightlyCheckAt: string;
	timezone: string;
}

/** Délai recommandé côté hôte : délai d'arrêt + marge + 15 s de confort. */
export function recommendedHostGrace(s: Pick<ShutdownSettings, 'stopTimeoutS' | 'hostMarginS'>): number {
	return Math.ceil((s.stopTimeoutS + s.hostMarginS + 15) / 30) * 30;
}

/* ------------------------------------------------------------------ « Base » simulée */

export interface SettingsBundle {
	game: GameSettings;
	gamePassword: GamePasswordState;
	credentials: Record<CredentialKind, CredentialStatus>;
	discord: DiscordSettings;
	network: NetworkSettings;
	shutdown: ShutdownSettings;
	saving: SavingSettings;
}

const db: SettingsBundle = {
	game: {
		name: SERVER.name,
		description: SERVER.description,
		tags: [...SERVER.tags],
		visibilityPublic: SERVER.visibility.public,
		visibilityLan: SERVER.visibility.lan,
		maxPlayers: SERVER.maxPlayers,
		requireUserVerification: SERVER.requireUserVerification,
		autoPause: SERVER.autoPause,
		onlyAdminsCanPause: true,
		allowCommands: SERVER.allowCommands,
		afkAutokickMin: SERVER.afkAutokickMin,
		maxUploadKbps: 0
	},
	gamePassword: { set: SERVER.hasGamePassword, updatedAt: ago({ d: 60 }), updatedBy: 'margaux' },
	credentials: {
		portal: {
			kind: 'portal',
			configured: SERVER.credentials.portal.configured,
			mode: SERVER.credentials.portal.mode,
			username: SERVER.credentials.portal.username,
			sameAsPortal: false,
			verifyStatus: 'ok',
			verifiedAt: ago({ h: 7, m: 12 }),
			verifyError: null,
			tokenObtainedAt: null,
			updatedAt: ago({ d: 90 }),
			updatedBy: 'margaux'
		},
		game: {
			kind: 'game',
			configured: SERVER.credentials.factorio.configured,
			mode: SERVER.credentials.factorio.mode,
			username: SERVER.credentials.factorio.username,
			sameAsPortal: false,
			verifyStatus: 'ok',
			verifiedAt: ago({ d: 2, h: 5 }),
			verifyError: null,
			tokenObtainedAt: ago({ d: 34 }),
			updatedAt: ago({ d: 90 }),
			updatedBy: 'margaux'
		}
	},
	discord: {
		configured: SERVER.discord.configured,
		urlMasked: 'https://discord.com/api/webhooks/1187342209935114240/••••••••',
		locale: SERVER.discord.locale,
		events: {
			start: true,
			stop: true,
			crash: true,
			updates: true,
			headless: true,
			mod_vanished: true,
			backup_failed: true,
			backup_ok: false,
			migration_done: true,
			players: false
		},
		lastTest: { at: ago({ d: 12 }), ok: true },
		updatedAt: ago({ d: 40 }),
		updatedBy: 'margaux'
	},
	network: {
		publicUrl: SERVER.publicUrl,
		gameHost: SERVER.gameHost,
		gamePort: SERVER.gamePort,
		publicListen: `0.0.0.0:${SERVER.gamePort}`,
		adminListen: SERVER.adminListen,
		adminListenSource: SERVER.deploy === 'docker' ? 'env' : 'config',
		trustedProxies: [],
		allowInsecureAdmin: SERVER.deploy === 'docker',
		tlsMode: SERVER.tlsMode === 'manual' ? 'files' : SERVER.tlsMode,
		tlsDomains: [],
		tlsEmail: '',
		tlsListen: '0.0.0.0:8443',
		tlsCert: '',
		tlsKey: '',
		publishInMatchmaking: SERVER.publishInMatchmaking,
		restartRequired: false
	},
	shutdown: {
		stopTimeoutS: SERVER.stopTimeoutS,
		hostGraceS: SERVER.hostStopGraceS,
		hostGraceSource: SERVER.deploy === 'docker' ? 'stop_grace_period' : 'TimeoutStopSec',
		hostMarginS: 15,
		defaultDelayS: 60,
		defaultMessage: '',
		autoRestart: true,
		autoRestartMax: 3,
		autoRestartWindowMin: 10,
		nightlyCheckAt: SERVER.nightlyCheckAt,
		timezone: SERVER.timezone
	},
	saving: {
		autosaveIntervalMin: SERVER.autosaveIntervalMin,
		autosaveSlots: SERVER.autosaveSlots,
		autosaveOnlyOnServer: true,
		nonBlockingSaving: false,
		scheduled: {
			enabledForNewSaves: true,
			intervalH: 6,
			retention: 8,
			from: '00:00',
			to: '00:00',
			onlyIfActivity: true
		}
	}
};

/** Réglages par défaut des sauvegardes planifiées (repris par le menu de chaque save). */
export function scheduledSaveDefaults(): ScheduledSaveDefaults {
	return clone(db.saving.scheduled);
}

/** Saves qui surchargent des réglages globaux (affichées dans l'onglet Partie). */
export function savesWithOverrides(): { id: string; name: string; keys: string[] }[] {
	return SAVES.filter((s) => s.serverSettingsOverride).map((s) => ({
		id: s.id,
		name: s.name,
		keys: Object.keys(s.serverSettingsOverride ?? {})
	}));
}

/**
 * `server-settings.json` tel que le manager l'écrira au prochain démarrage (secrets masqués).
 * Le tag et la ligne FMM ne sont ajoutés que si la publication dans le matchmaking est active.
 */
export function buildServerSettingsJson(
	game: GameSettings,
	extra: {
		publish: boolean;
		publicUrl: string;
		gameCredentials: CredentialStatus;
		portalCredentials: CredentialStatus;
		gamePasswordSet: boolean;
		saving: SavingSettings;
	}
): string {
	const links = joinLinks(extra.publicUrl, '', 34197);
	const creds = extra.gameCredentials.sameAsPortal ? extra.portalCredentials : extra.gameCredentials;
	const publish = extra.publish && game.visibilityPublic;
	const json = {
		name: game.name,
		description: publish ? `${game.description}\n${links.descriptionLine}` : game.description,
		tags: publish ? [...game.tags, links.tag] : game.tags,
		max_players: game.maxPlayers,
		visibility: { public: game.visibilityPublic, lan: game.visibilityLan },
		username: game.visibilityPublic && creds.configured ? (creds.username ?? '') : '',
		token: game.visibilityPublic && creds.configured ? '••••••••' : '',
		game_password: extra.gamePasswordSet ? '••••••••' : '',
		require_user_verification: game.requireUserVerification,
		max_upload_in_kilobytes_per_second: game.maxUploadKbps,
		autosave_interval: extra.saving.autosaveIntervalMin,
		autosave_slots: extra.saving.autosaveSlots,
		afk_autokick_interval: game.afkAutokickMin,
		allow_commands: game.allowCommands,
		auto_pause: game.autoPause,
		only_admins_can_pause_the_game: game.onlyAdminsCanPause,
		autosave_only_on_server: extra.saving.autosaveOnlyOnServer,
		non_blocking_saving: HOST_OS === 'linux' && extra.saving.nonBlockingSaving
	};
	return JSON.stringify(json, null, 2);
}

/* ------------------------------------------------------------------ API simulée : paramètres */

export const settingsApi = {
	/** GET /settings/* (regroupés pour la maquette). */
	async load(): Promise<SettingsBundle> {
		await latency(250, 550);
		return clone(db);
	},

	/** PUT /settings/server */
	async putGame(game: GameSettings): Promise<GameSettings> {
		guard('settings.manage');
		await latency(300, 700);
		if (!game.name.trim()) throw new ApiError('settings.name_required');
		if (game.visibilityPublic) {
			const c = db.credentials.game.sameAsPortal ? db.credentials.portal : db.credentials.game;
			if (!c.configured) throw new ApiError('settings.public_needs_credentials');
		}
		db.game = clone({ ...game, name: game.name.trim(), tags: game.tags.map((tag) => tag.trim()).filter(Boolean) });
		if (!db.game.visibilityPublic) db.network.publishInMatchmaking = false;
		return clone(db.game);
	},

	/** PUT /settings/game-password (owner). Chaîne vide = retirer le mot de passe. */
	async putGamePassword(password: string): Promise<GamePasswordState> {
		guard('secrets');
		await latency(300, 600);
		db.gamePassword = { set: password.length > 0, updatedAt: Date.now(), updatedBy: actor() };
		return clone(db.gamePassword);
	},

	/**
	 * PUT /settings/credentials/{portal|game} (owner). En mode identifiant + mot de passe, le
	 * serveur obtient un token auprès de factorio.com et garde le mot de passe chiffré pour le
	 * renouveler. `onStep` reçoit les étapes affichées pendant l'attente.
	 */
	async putCredentials(kind: CredentialKind, input: CredentialInput, onStep?: (step: 'connecting' | 'checking' | 'encrypting') => void): Promise<CredentialStatus> {
		guard('secrets');
		const username = input.username.trim();
		if (!username) throw new ApiError('credentials.username_required');
		if (!input.secret) throw new ApiError('credentials.secret_required');
		if (input.mode === 'token' && !TOKEN_RE.test(input.secret.trim())) throw new ApiError('credentials.token_format');
		onStep?.('connecting');
		await latency(500, 900);
		onStep?.('checking');
		await latency(400, 800);
		if (username.toLowerCase() === DEMO_REJECTED_USERNAME) {
			throw new ApiError(input.mode === 'token' ? 'credentials.token_rejected' : 'credentials.rejected', { username });
		}
		onStep?.('encrypting');
		await sleep(300);
		const now = Date.now();
		db.credentials[kind] = {
			kind,
			configured: true,
			mode: input.mode,
			username,
			sameAsPortal: false,
			verifyStatus: 'ok',
			verifiedAt: now,
			verifyError: null,
			tokenObtainedAt: input.mode === 'password' ? now : null,
			updatedAt: now,
			updatedBy: actor()
		};
		return clone(db.credentials[kind]);
	},

	/** Partie publique : réutiliser le compte du portail (aucun secret en double). */
	async setGameSameAsPortal(same: boolean): Promise<CredentialStatus> {
		guard('secrets');
		await latency(250, 500);
		const portal = db.credentials.portal;
		if (same && !portal.configured) throw new ApiError('credentials.not_configured');
		db.credentials.game = same
			? { ...clone(portal), kind: 'game', sameAsPortal: true, updatedAt: Date.now(), updatedBy: actor() }
			: { ...db.credentials.game, sameAsPortal: false, configured: false, mode: null, username: null, verifyStatus: 'never', verifiedAt: null, tokenObtainedAt: null, updatedAt: Date.now(), updatedBy: actor() };
		return clone(db.credentials.game);
	},

	/** POST /settings/credentials/{kind}/verify : interroge factorio.com avec le secret stocké. */
	async verifyCredentials(kind: CredentialKind): Promise<CredentialStatus> {
		await latency(700, 1400);
		const c = db.credentials[kind];
		const source = c.sameAsPortal ? db.credentials.portal : c;
		if (!source.configured) throw new ApiError('credentials.not_configured');
		c.verifiedAt = Date.now();
		c.verifyStatus = 'ok';
		c.verifyError = null;
		if (source.mode === 'password') c.tokenObtainedAt = Date.now();
		return clone(c);
	},

	/** DELETE /settings/credentials/{kind} (owner). */
	async clearCredentials(kind: CredentialKind): Promise<{ status: CredentialStatus; publicDisabled: boolean }> {
		guard('secrets');
		await latency(300, 600);
		const empty: CredentialStatus = {
			kind,
			configured: false,
			mode: null,
			username: null,
			sameAsPortal: false,
			verifyStatus: 'never',
			verifiedAt: null,
			verifyError: null,
			tokenObtainedAt: null,
			updatedAt: Date.now(),
			updatedBy: actor()
		};
		db.credentials[kind] = empty;
		if (kind === 'portal' && db.credentials.game.sameAsPortal) db.credentials.game = { ...clone(empty), kind: 'game' };
		const gameCreds = db.credentials.game;
		let publicDisabled = false;
		if (!gameCreds.configured && db.game.visibilityPublic) {
			db.game.visibilityPublic = false;
			db.network.publishInMatchmaking = false;
			publicDisabled = true;
		}
		return { status: clone(db.credentials[kind]), publicDisabled };
	},

	/** PUT /settings/discord. `url` : nouvelle URL (owner), `null` = inchangée, '' = retirer. */
	async putDiscord(input: { url: string | null; locale: Locale; events: Record<DiscordEvent, boolean> }): Promise<DiscordSettings> {
		guard('settings.manage');
		if (input.url !== null) guard('secrets');
		await latency(300, 700);
		if (input.url) {
			const error = validateDiscordUrl(input.url);
			if (error) throw new ApiError(error);
			db.discord.urlMasked = maskWebhook(input.url);
			db.discord.configured = true;
			db.discord.lastTest = null;
		} else if (input.url === '') {
			db.discord.urlMasked = null;
			db.discord.configured = false;
			db.discord.lastTest = null;
		}
		db.discord.locale = input.locale;
		db.discord.events = clone(input.events);
		db.discord.updatedAt = Date.now();
		db.discord.updatedBy = actor();
		return clone(db.discord);
	},

	/**
	 * POST /settings/discord/test. Deux essais rapprochés simulent un 429 de Discord : le serveur
	 * attend `retry_after` puis réessaie (`onRetry` le signale).
	 */
	async testDiscord(onRetry?: (retryAfterS: number) => void): Promise<DiscordSettings> {
		guard('settings.manage');
		if (!db.discord.configured) throw new ApiError('discord.not_configured');
		await latency(500, 900);
		const last = db.discord.lastTest?.at ?? 0;
		if (Date.now() - last < 15_000) {
			onRetry?.(2);
			await sleep(2000);
		}
		db.discord.lastTest = { at: Date.now(), ok: true };
		return clone(db.discord);
	},

	/** PUT /settings/distribution + valeurs de config.toml modifiables depuis l'interface. */
	async putNetwork(network: NetworkSettings): Promise<NetworkSettings> {
		guard('settings.manage');
		await latency(300, 700);
		const urlError = validatePublicUrl(network.publicUrl);
		if (urlError) throw new ApiError(urlError);
		if (network.tlsMode === 'acme') {
			if (network.tlsDomains.length === 0) throw new ApiError('network.acme_needs_domain');
			if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(network.tlsEmail.trim())) throw new ApiError('network.acme_needs_email');
		}
		if (network.tlsMode === 'files' && (!network.tlsCert.trim() || !network.tlsKey.trim())) throw new ApiError('network.files_need_paths');
		if (network.publishInMatchmaking && !db.game.visibilityPublic) throw new ApiError('network.matchmaking_needs_public');
		const prev = db.network;
		const restart =
			prev.restartRequired ||
			prev.tlsMode !== network.tlsMode ||
			prev.tlsListen !== network.tlsListen ||
			prev.tlsDomains.join() !== network.tlsDomains.join() ||
			prev.trustedProxies.join() !== network.trustedProxies.join() ||
			prev.tlsCert !== network.tlsCert ||
			prev.tlsKey !== network.tlsKey;
		db.network = clone({ ...network, publicUrl: normalizeUrl(network.publicUrl), restartRequired: restart });
		return clone(db.network);
	},

	/** Vérifie l'accès depuis l'extérieur (sonde simulée). */
	async checkReachability(onCheck?: (check: ReachabilityCheck) => void): Promise<ReachabilityCheck[]> {
		const n = db.network;
		const links = joinLinks(n.publicUrl, n.gameHost, n.gamePort);
		const https = n.publicUrl.startsWith('https:');
		const checks: ReachabilityCheck[] = [
			{ id: 'wellKnown', status: 'ok', target: links.wellKnown },
			{ id: 'publicUrl', status: 'ok', target: `${normalizeUrl(n.publicUrl)}/.well-known/fmm-server.json` },
			{ id: 'https', status: https ? 'ok' : 'warn', target: normalizeUrl(n.publicUrl) },
			{ id: 'gameUdp', status: 'ok', target: `${n.gameHost}:${n.gamePort}/udp` },
			{
				id: 'matchmaking',
				status: !db.game.visibilityPublic ? 'skipped' : n.publishInMatchmaking ? 'ok' : 'warn',
				target: 'multiplayer.factorio.com'
			},
			{ id: 'adminExposure', status: n.adminListen.startsWith('127.') || n.adminListenSource === 'env' ? 'ok' : 'error', target: n.adminListen }
		];
		const out: ReachabilityCheck[] = [];
		for (const check of checks) {
			await latency(250, 600);
			out.push(check);
			onCheck?.(check);
		}
		return out;
	},

	/** PUT /settings/shutdown + /settings/schedule. */
	async putShutdown(shutdown: ShutdownSettings): Promise<ShutdownSettings> {
		guard('settings.manage');
		await latency(300, 600);
		if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(shutdown.nightlyCheckAt)) throw new ApiError('shutdown.time_invalid');
		db.shutdown = clone({ ...shutdown, hostGraceS: db.shutdown.hostGraceS, hostGraceSource: db.shutdown.hostGraceSource });
		return clone(db.shutdown);
	},

	/** PUT /settings/saving : autosaves (server-settings.json) et défauts des sauvegardes planifiées. */
	async putSaving(saving: SavingSettings): Promise<SavingSettings> {
		guard('settings.manage');
		await latency(300, 600);
		if (saving.nonBlockingSaving && HOST_OS !== 'linux') throw new ApiError('saving.non_blocking_linux');
		const sc = saving.scheduled;
		if (!TIME_RE.test(sc.from) || !TIME_RE.test(sc.to)) throw new ApiError('saving.time_invalid');
		if (!(SCHEDULED_INTERVALS_H as readonly number[]).includes(sc.intervalH)) throw new ApiError('saving.interval_invalid');
		if (sc.retention < 1 || sc.retention > 100) throw new ApiError('saving.retention_invalid');
		db.saving = clone(saving);
		return clone(db.saving);
	}
};

/* ------------------------------------------------------------------ Comptes d'administration */

export const PASSWORD_MIN = 12;
export const USERNAME_RE = /^[A-Za-z0-9._-]{3,32}$/;

export interface AdminSession {
	id: string;
	accountId: number;
	username: string;
	ip: string;
	userAgent: string;
	createdAt: number;
	lastSeen: number;
	/** Expiration glissante (7 jours), bornée à 30 jours après la création. */
	expiresAt: number;
}

export interface AccountRow extends Account {
	sessions: number;
	/** Le dernier propriétaire actif ne peut être ni supprimé, ni désactivé, ni rétrogradé. */
	lastOwner: boolean;
}

const SESSION_DAY = 24 * 3600 * 1000;

function sessionExpiry(createdAt: number, lastSeen: number): number {
	return Math.min(lastSeen + 7 * SESSION_DAY, createdAt + 30 * SESSION_DAY);
}

function seedSession(id: string, accountId: number, username: string, ip: string, userAgent: string, created: number, seen: number): AdminSession {
	return { id, accountId, username, ip, userAgent, createdAt: created, lastSeen: seen, expiresAt: sessionExpiry(created, seen) };
}

const accountsDb: { accounts: Account[]; sessions: AdminSession[]; nextId: number } = {
	accounts: clone(ACCOUNTS as Account[]),
	sessions: [
		seedSession('s-01', 1, 'margaux', '192.168.1.20', 'Firefox 133 · Windows 11', ago({ d: 3 }), ago({ m: 1 })),
		seedSession('s-02', 1, 'margaux', '10.8.0.6', 'Safari · iOS 18', ago({ d: 12 }), ago({ d: 1, h: 3 })),
		seedSession('s-03', 2, 'theo', '192.168.1.34', 'Chrome 131 · Ubuntu', ago({ d: 1, h: 5 }), ago({ h: 5 })),
		seedSession('s-04', 3, 'lucie', '10.8.0.6', 'Edge 131 · Windows 10', ago({ d: 2 }), ago({ d: 2 })),
		seedSession('s-05', 4, 'sam', '86.247.12.90', 'Firefox 133 · macOS', ago({ d: 6 }), ago({ d: 6 }))
	],
	nextId: 6
};

function currentAccount(): Account | undefined {
	const me = session.account;
	if (!me) return undefined;
	let row = accountsDb.accounts.find((a) => a.username.toLowerCase() === me.username.toLowerCase());
	if (!row) {
		// Compte créé par le setup de la maquette : on l'ajoute à la « base ».
		row = { ...clone(me), id: accountsDb.nextId++ };
		accountsDb.accounts.push(row);
		accountsDb.sessions.unshift(seedSession(`s-${row.id}`, row.id, row.username, '192.168.1.20', 'Firefox 133 · Windows 11', Date.now(), Date.now()));
	}
	return row;
}

function activeOwners(): Account[] {
	return accountsDb.accounts.filter((a) => a.role === 'owner' && !a.disabled);
}

function isLastOwner(account: Account): boolean {
	return account.role === 'owner' && !account.disabled && activeOwners().length <= 1;
}

function find(id: number): Account {
	const account = accountsDb.accounts.find((a) => a.id === id);
	if (!account) throw new ApiError('account.not_found');
	return account;
}

function rows(): AccountRow[] {
	return accountsDb.accounts.map((a) => ({
		...clone(a),
		sessions: accountsDb.sessions.filter((s) => s.accountId === a.id).length,
		lastOwner: isLastOwner(a)
	}));
}

function revokeAll(accountId: number, keep?: string): number {
	const before = accountsDb.sessions.length;
	accountsDb.sessions = accountsDb.sessions.filter((s) => s.accountId !== accountId || s.id === keep);
	return before - accountsDb.sessions.length;
}

/** Identifiant de la session de ce navigateur (la plus récente du compte connecté). */
export function currentSessionId(): string | null {
	const me = currentAccount();
	if (!me) return null;
	const mine = accountsDb.sessions.filter((s) => s.accountId === me.id).sort((a, b) => b.lastSeen - a.lastSeen);
	return mine[0]?.id ?? null;
}

/** Mot de passe aléatoire lisible : 4 groupes de 5 caractères (sans 0/O ni 1/l/I). */
export function generatePassword(): string {
	const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
	const bytes = new Uint32Array(20);
	crypto.getRandomValues(bytes);
	const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
	return [0, 5, 10, 15].map((i) => chars.slice(i, i + 5).join('')).join('-');
}

export type PasswordStrength = 'empty' | 'weak' | 'fair' | 'good' | 'strong';

/** Estimation simple (longueur + variété) pour la jauge ; le serveur n'exige que la longueur. */
export function passwordStrength(password: string): { level: PasswordStrength; score: number } {
	if (!password) return { level: 'empty', score: 0 };
	const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
	const score = Math.min(100, password.length * 4 + classes * 10);
	if (password.length < PASSWORD_MIN) return { level: 'weak', score: Math.min(score, 30) };
	if (score < 70) return { level: 'fair', score };
	if (score < 90) return { level: 'good', score };
	return { level: 'strong', score };
}

export interface NewAccountInput {
	username: string;
	role: Role;
	locale: Locale;
	password: string;
}

export const accountsApi = {
	/** GET /accounts (owner). */
	async list(): Promise<{ accounts: AccountRow[]; sessions: AdminSession[]; meId: number | null }> {
		guard('accounts');
		await latency(250, 550);
		const me = currentAccount();
		return { accounts: rows(), sessions: clone(accountsDb.sessions), meId: me?.id ?? null };
	},

	/** POST /accounts (owner). */
	async create(input: NewAccountInput): Promise<AccountRow> {
		guard('accounts');
		await latency(400, 800);
		const username = input.username.trim();
		if (!USERNAME_RE.test(username)) throw new ApiError('account.username_invalid');
		if (accountsDb.accounts.some((a) => a.username.toLowerCase() === username.toLowerCase())) {
			throw new ApiError('account.username_taken', { username });
		}
		if (input.password.length < PASSWORD_MIN) throw new ApiError('password.too_short', { min: String(PASSWORD_MIN) });
		const now = Date.now();
		const account: Account = {
			id: accountsDb.nextId++,
			username,
			role: input.role,
			locale: input.locale,
			disabled: false,
			createdAt: now,
			lastLoginAt: null,
			passwordChangedAt: now
		};
		accountsDb.accounts.push(account);
		return rows().find((r) => r.id === account.id)!;
	},

	/** PATCH /accounts/{id} : rôle et langue (owner). */
	async update(id: number, patch: { role?: Role; locale?: Locale }): Promise<AccountRow> {
		guard('accounts');
		await latency(300, 600);
		const account = find(id);
		if (patch.role && patch.role !== 'owner' && isLastOwner(account)) throw new ApiError('account.last_owner');
		if (patch.role) account.role = patch.role;
		if (patch.locale) account.locale = patch.locale;
		return rows().find((r) => r.id === id)!;
	},

	/** PATCH /accounts/{id} {disabled} : désactiver ferme toutes les sessions du compte. */
	async setDisabled(id: number, disabled: boolean): Promise<{ account: AccountRow; revoked: number }> {
		guard('accounts');
		await latency(300, 600);
		const account = find(id);
		if (disabled && account.id === currentAccount()?.id) throw new ApiError('account.self');
		if (disabled && isLastOwner(account)) throw new ApiError('account.last_owner');
		account.disabled = disabled;
		const revoked = disabled ? revokeAll(id) : 0;
		return { account: rows().find((r) => r.id === id)!, revoked };
	},

	/** POST /accounts/{id}/reset-password : nouveau mot de passe, sessions fermées. */
	async resetPassword(id: number): Promise<{ password: string; revoked: number }> {
		guard('accounts');
		await latency(400, 800);
		const account = find(id);
		account.passwordChangedAt = Date.now();
		const revoked = revokeAll(id, account.id === currentAccount()?.id ? (currentSessionId() ?? undefined) : undefined);
		return { password: generatePassword(), revoked };
	},

	/** DELETE /accounts/{id} (owner). Les entrées du journal gardent le nom. */
	async remove(id: number): Promise<void> {
		guard('accounts');
		await latency(300, 700);
		const account = find(id);
		if (account.id === currentAccount()?.id) throw new ApiError('account.self');
		if (isLastOwner(account)) throw new ApiError('account.last_owner');
		accountsDb.accounts = accountsDb.accounts.filter((a) => a.id !== id);
		revokeAll(id);
	},

	/** DELETE /sessions/{id} (owner, ou soi-même). */
	async revokeSession(id: string): Promise<void> {
		await latency(200, 500);
		if (id === currentSessionId()) throw new ApiError('session.current');
		const target = accountsDb.sessions.find((s) => s.id === id);
		if (!target) throw new ApiError('session.not_found');
		if (target.accountId !== currentAccount()?.id) guard('accounts');
		accountsDb.sessions = accountsDb.sessions.filter((s) => s.id !== id);
	},

	/** GET /auth/sessions : sessions du compte connecté (tous les rôles). */
	async mySessions(): Promise<{ sessions: AdminSession[]; currentId: string | null; passwordChangedAt: number | null }> {
		await latency(200, 450);
		const me = currentAccount();
		if (!me) return { sessions: [], currentId: null, passwordChangedAt: null };
		return {
			sessions: clone(accountsDb.sessions.filter((s) => s.accountId === me.id)),
			currentId: currentSessionId(),
			passwordChangedAt: me.passwordChangedAt
		};
	},

	/** Ferme toutes les autres sessions du compte connecté. */
	async revokeOtherSessions(): Promise<number> {
		await latency(300, 600);
		const me = currentAccount();
		if (!me) return 0;
		return revokeAll(me.id, currentSessionId() ?? undefined);
	},

	/** POST /auth/password : change son propre mot de passe ; ferme les autres sessions. */
	async changeOwnPassword(current: string, next: string): Promise<{ revoked: number }> {
		await latency(500, 900);
		if (!current) throw new ApiError('auth.wrong_password');
		if (next.length < PASSWORD_MIN) throw new ApiError('password.too_short', { min: String(PASSWORD_MIN) });
		if (next === current) throw new ApiError('password.same');
		const me = currentAccount();
		if (!me) throw new ApiError('auth.forbidden');
		me.passwordChangedAt = Date.now();
		return { revoked: revokeAll(me.id, currentSessionId() ?? undefined) };
	},

	/** PATCH /auth/me {locale} : langue de l'interface pour le compte connecté. */
	async setOwnLocale(locale: Locale): Promise<void> {
		await latency(150, 300);
		const me = currentAccount();
		if (me) me.locale = locale;
	}
};
