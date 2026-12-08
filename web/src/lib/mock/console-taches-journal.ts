/**
 * Données et règles propres aux écrans 3 (Console), 17 (Tâches) et 16 (Journal des actions).
 * Lecture seule ici : l'état vivant reste dans `instance.svelte.ts`, `jobs.svelte.ts` et
 * `audit.svelte.ts` ; l'état propre à un écran vit dans le dossier de sa route.
 */
import { formatBytes, hasKey, t, type TParams } from '#lib/i18n/index.ts';
import type { LogLevel } from '#lib/ui/types.ts';
import { ACCOUNTS, PACKS, saveById } from './core.ts';
import type { AuditAction, AuditEntry, I18nMessage, Job, JobKind, JobStatus, Role } from './types.ts';
import { ago, latency } from './util.ts';

/** Préfixe du module de messages `console-taches-journal`. */
export const MESSAGES = 'console-taches-journal';

/** Raccourci de `t()` pour les clés de ce module : `tm('console.title')`. */
export function tm(key: string, params?: TParams): string {
	return t(`${MESSAGES}.${key}`, params);
}

/* ================================================================== Console (écran 3) */

/** Filtres du flux de logs (PLAN.md §6.2 : chat, connexions, erreurs, tout). */
export type LogFilter = 'all' | 'chat' | 'connections' | 'errors' | 'commands';

export const LOG_FILTERS: readonly LogFilter[] = ['all', 'chat', 'connections', 'errors', 'commands'];

/** Niveaux retenus par chaque filtre (`commands` ajoute aussi les réponses aux commandes). */
export const LOG_FILTER_LEVELS: Record<Exclude<LogFilter, 'all'>, readonly LogLevel[]> = {
	chat: ['chat'],
	connections: ['join', 'leave'],
	errors: ['warn', 'error'],
	commands: ['command']
};

/** Liste d'autorisations des modérateurs (PLAN.md §5.10). Le chat simple est aussi permis. */
export const MODERATOR_COMMANDS: readonly string[] = [
	'/players',
	'/kick',
	'/ban',
	'/unban',
	'/bans',
	'/whitelist',
	'/server-save',
	'/time',
	'/version',
	'/admins'
];

/** Commandes qui désactivent les succès (`is_achievement_breaking`, PLAN.md §5.10). */
export const ACHIEVEMENT_BREAKING: readonly string[] = [
	'/c',
	'/command',
	'/sc',
	'/silent-command',
	'/mc',
	'/measured-command',
	'/editor',
	'/cheat'
];

/** Taille maximale acceptée pour une ligne de console. */
export const COMMAND_MAX_LENGTH = 2000;

export interface CommandInfo {
	/** Identifiant (clé i18n `console.help.commands.<id>`). */
	id: string;
	name: string;
	/** Formes équivalentes (`/c` ↔ `/command`). */
	aliases?: string[];
	/** Rôle minimal : `moderator` = liste d'autorisations, `admin` = toutes les commandes. */
	access: 'moderator' | 'admin';
	breaking?: boolean;
	/** L'argument attendu est un nom de joueur (complétion avec Tab). */
	playerArg?: boolean;
}

/** Aide-mémoire affiché à droite de la console, filtré selon le rôle. */
export const COMMANDS: readonly CommandInfo[] = [
	{ id: 'players', name: '/players', access: 'moderator' },
	{ id: 'time', name: '/time', access: 'moderator' },
	{ id: 'version', name: '/version', access: 'moderator' },
	{ id: 'serverSave', name: '/server-save', access: 'moderator' },
	{ id: 'admins', name: '/admins', access: 'moderator' },
	{ id: 'kick', name: '/kick', access: 'moderator', playerArg: true },
	{ id: 'ban', name: '/ban', access: 'moderator', playerArg: true },
	{ id: 'unban', name: '/unban', access: 'moderator', playerArg: true },
	{ id: 'bans', name: '/bans', access: 'moderator' },
	{ id: 'whitelist', name: '/whitelist', access: 'moderator' },
	{ id: 'promote', name: '/promote', access: 'admin', playerArg: true },
	{ id: 'demote', name: '/demote', access: 'admin', playerArg: true },
	{ id: 'evolution', name: '/evolution', access: 'admin' },
	{ id: 'seed', name: '/seed', access: 'admin' },
	{ id: 'lua', name: '/c', aliases: ['/command'], access: 'admin', breaking: true },
	{ id: 'silentLua', name: '/sc', aliases: ['/silent-command'], access: 'admin', breaking: true },
	{ id: 'measuredLua', name: '/mc', aliases: ['/measured-command'], access: 'admin', breaking: true },
	{ id: 'editor', name: '/editor', access: 'admin', breaking: true },
	{ id: 'cheat', name: '/cheat', access: 'admin', breaking: true }
];

export type CommandAnalysis =
	| { kind: 'empty' }
	| { kind: 'invalid'; reason: 'control' | 'tooLong' }
	| { kind: 'chat'; text: string }
	| {
			kind: 'command';
			/** Nom normalisé (minuscules), ou premier mot pour une ligne commençant par « \ ». */
			name: string;
			known: boolean;
			/** Autorisée pour le rôle courant. */
			allowed: boolean;
			breaking: boolean;
	  };

/**
 * Analyse locale d'une ligne de console, avant envoi : mêmes règles que le serveur
 * (normalisation puis liste d'autorisations selon le rôle, PLAN.md §5.10), pour signaler
 * tout de suite une commande refusée.
 */
export function analyzeCommand(raw: string, canAll: boolean): CommandAnalysis {
	if (/[\u0000-\u001f\u007f]/.test(raw)) return { kind: 'invalid', reason: 'control' };
	const line = raw.replace(/^\s+/, '');
	if (!line.trim()) return { kind: 'empty' };
	if (line.length > COMMAND_MAX_LENGTH) return { kind: 'invalid', reason: 'tooLong' };
	if (!line.startsWith('/') && !line.startsWith('\\')) return { kind: 'chat', text: line };
	const name = line.split(/\s+/)[0].toLowerCase();
	const known = COMMANDS.some((c) => c.name === name || c.aliases?.includes(name));
	const breaking = ACHIEVEMENT_BREAKING.includes(name);
	const allowed = canAll || MODERATOR_COMMANDS.includes(name);
	return { kind: 'command', name, known, allowed, breaking };
}

export interface HistoryEntry {
	id: number;
	command: string;
	at: number;
	account: string;
	result: 'ok' | 'refused' | 'error';
	/** Nombre de lignes de réponse. */
	lines: number;
}

/** Historique de départ (persisté ensuite dans le navigateur, comme un shell). */
export const SEED_HISTORY: readonly HistoryEntry[] = [
	{ id: 1, command: '/players online', at: ago({ h: 2, m: 3 }), account: 'lucie', result: 'ok', lines: 5 },
	{ id: 2, command: '/kick nanoSpaghetti AFK', at: ago({ h: 2 }), account: 'lucie', result: 'ok', lines: 0 },
	{ id: 3, command: '/time', at: ago({ h: 1, m: 12 }), account: 'margaux', result: 'ok', lines: 1 },
	{ id: 4, command: 'Redémarrage prévu ce soir à 22 h pour la mise à jour des mods', at: ago({ m: 50 }), account: 'margaux', result: 'ok', lines: 0 },
	{ id: 5, command: '/version', at: ago({ m: 20 }), account: 'margaux', result: 'ok', lines: 1 }
];

/* ================================================================== Tâches (écran 17) */

export const JOB_STATUS_TONE: Record<JobStatus, 'ok' | 'warn' | 'error' | 'info' | 'neutral'> = {
	queued: 'neutral',
	running: 'info',
	done: 'ok',
	failed: 'error',
	interrupted: 'warn',
	cancelled: 'neutral'
};

const step = (key: string, params?: Record<string, string | number>): I18nMessage => ({ key, params });
const common = (key: string, params?: Record<string, string | number>) => step(`common.jobSteps.${key}`, params);
const own = (key: string, params?: Record<string, string | number>) => step(`${MESSAGES}.tasks.steps.${key}`, params);

/** Déroulé type de chaque sorte de tâche (affiché dans le détail, utilisé par les simulations). */
export function jobTrace(kind: JobKind, target: string | null = null): I18nMessage[] {
	const save = target ?? '—';
	switch (kind) {
		case 'start':
			return [common('preflight'), common('buildingMods'), common('launching', { version: '2.1.25' }), common('waitingHosting'), common('waitingRcon')];
		case 'stop':
			return [common('chatMessage'), common('countdown', { seconds: 30 }), common('stopping'), common('saving'), common('readingHeader')];
		case 'restart':
			return [common('chatMessage'), common('stopping'), common('saving'), common('preflight'), common('launching', { version: '2.1.25' }), common('waitingRcon')];
		case 'activate':
			return [own('activatePreview', { save }), common('stopping'), common('saving'), common('buildingMods'), common('launching', { version: '2.1.25' }), common('waitingRcon')];
		case 'analyze_save':
			return [common('readingHeader'), own('resolvingMods'), common('downloading', { name: 'alien-biomes', version: '0.7.3' }), common('measuringCrc'), own('writingResolutions')];
		case 'measure_crc':
			return [own('preparingCheck'), common('buildingMods'), common('measuringCrc'), own('comparingCrc')];
		case 'download_mods':
			return [
				common('downloading', { name: 'alien-biomes', version: '0.7.3' }),
				common('downloading', { name: 'maraxsis', version: '1.24.2' }),
				common('downloading', { name: 'aai-signal-transmission', version: '0.5.7' }),
				own('checkingSha1')
			];
		case 'install_headless':
			return [common('downloading', { name: 'factorio-headless', version: target ?? '2.1.26' }), own('checkingSha256'), own('extracting'), own('readOnly')];
		case 'backup':
			return [common('saving'), common('copying'), common('verifying')];
		case 'restore':
			return [own('preRestoreCopy'), common('stopping'), common('copying'), common('verifying')];
		case 'migrate':
			return [own('preMigrationCopy'), common('buildingMods'), own('migrating'), common('readingHeader')];
		case 'new_game':
			return [common('buildingMods'), own('generatingMap'), common('readingHeader')];
		case 'apply_changes':
			return [own('checkingPreview'), own('preModsCopy'), common('buildingMods'), own('writingRevision')];
		case 'update_check':
			return [own('queryPortal'), own('comparingVersions'), own('writingProposals')];
		case 'nightly':
			return [own('queryPortal'), own('checkingHeadless'), own('checkingVanished'), own('writingProposals')];
	}
}

/** Index de l'étape atteinte par une tâche (pour le déroulé du détail). */
export function traceIndex(job: Job, trace: I18nMessage[]): number {
	if (job.status === 'done') return trace.length;
	if (job.step) {
		const i = trace.findIndex((s) => s.key === job.step?.key && JSON.stringify(s.params ?? {}) === JSON.stringify(job.step?.params ?? {}));
		if (i >= 0) return i;
		const byKey = trace.findIndex((s) => s.key === job.step?.key);
		if (byKey >= 0) return byKey;
	}
	const ratio = (job.progress ?? 0) / 100;
	return Math.min(trace.length - 1, Math.floor(ratio * trace.length));
}

/** Message d'erreur traduit d'une tâche (codes communs, puis codes propres à cet écran). */
export function jobErrorText(job: Pick<Job, 'errorCode' | 'errorParams'>): string {
	if (!job.errorCode) return t('common.errors.unknown');
	const params = { ...job.errorParams };
	if (hasKey(`common.errors.${job.errorCode}`)) return t(`common.errors.${job.errorCode}`, params);
	if (hasKey(`${MESSAGES}.tasks.errors.${job.errorCode}`)) return tm(`tasks.errors.${job.errorCode}`, params);
	return `${t('common.errors.unknown')} (${job.errorCode})`;
}

/** Explication complémentaire et lien utile pour un code d'erreur connu. */
export const JOB_ERROR_HELP: Record<string, { key: string; href?: string; linkKey?: string }> = {
	'backup.disk_full': { key: 'tasks.help.diskFull', href: '/saves', linkKey: 'tasks.help.diskFullLink' },
	'job.interrupted': { key: 'tasks.help.interrupted' },
	'download.sha1_mismatch': { key: 'tasks.help.sha1Mismatch', href: '/mods', linkKey: 'tasks.help.sha1MismatchLink' },
	'portal.unreachable': { key: 'tasks.help.portalUnreachable', href: '/settings?tab=credentials', linkKey: 'tasks.help.portalUnreachableLink' }
};

export interface DemoJob {
	id: 'updateCheck' | 'downloadMods' | 'downloadFail' | 'portalDown';
	kind: JobKind;
	target: string | null;
	durationMs: number;
	cancellable: boolean;
	failWith?: { code: string; params?: Record<string, string> };
}

/** Tâches de démonstration lançables depuis l'écran Tâches (progression, annulation, échec). */
export const DEMO_JOBS: readonly DemoJob[] = [
	{ id: 'updateCheck', kind: 'update_check', target: null, durationMs: 5000, cancellable: false },
	{ id: 'downloadMods', kind: 'download_mods', target: 'Défi Gleba', durationMs: 24_000, cancellable: true },
	{
		id: 'downloadFail',
		kind: 'download_mods',
		target: 'Expédition Maraxsis',
		durationMs: 6000,
		cancellable: true,
		failWith: { code: 'download.sha1_mismatch', params: { mod: 'maraxsis', version: '1.24.2' } }
	},
	{ id: 'portalDown', kind: 'update_check', target: null, durationMs: 3500, cancellable: false, failWith: { code: 'portal.unreachable', params: { status: '503' } } }
];

/* ================================================================== Journal des actions (écran 16) */

export type AuditCategory =
	| 'auth'
	| 'server'
	| 'console'
	| 'saves'
	| 'packs'
	| 'mods'
	| 'headless'
	| 'players'
	| 'backups'
	| 'settings'
	| 'accounts';

/** Catalogue fermé `AuditAction` regroupé par thème (filtre du journal). */
export const AUDIT_CATEGORIES: Record<AuditCategory, readonly AuditAction[]> = {
	auth: ['auth.login', 'auth.login_failed', 'auth.logout', 'auth.password_changed', 'setup.completed'],
	server: ['server.start', 'server.stop', 'server.restart'],
	console: ['console.command', 'console.lua'],
	saves: ['save.upload', 'save.activate', 'save.delete', 'save.resolve', 'save.migrate'],
	packs: ['pack.change', 'pack.restore', 'pack.share'],
	mods: ['mod.upload', 'mod.patch', 'mod.license_ack', 'mod.delete', 'update.dismiss'],
	headless: ['headless.install', 'headless.switch', 'headless.pin'],
	players: [
		'player.ban',
		'player.unban',
		'player.kick',
		'player.whitelist_add',
		'player.whitelist_remove',
		'player.promote',
		'player.demote'
	],
	backups: ['backup.create', 'backup.restore', 'backup.delete'],
	settings: ['settings.update', 'settings.credentials'],
	accounts: ['account.create', 'account.update', 'account.disable', 'account.reset_password']
};

export const AUDIT_CATEGORY_LIST = Object.keys(AUDIT_CATEGORIES) as AuditCategory[];

export function auditCategory(action: AuditAction): AuditCategory {
	return AUDIT_CATEGORY_LIST.find((c) => AUDIT_CATEGORIES[c].includes(action)) ?? 'settings';
}

/** Teinte d'une action dans le journal (sécurité et actions destructives en évidence). */
export function auditTone(action: AuditAction): 'ok' | 'warn' | 'error' | 'info' | 'neutral' {
	switch (action) {
		case 'auth.login_failed':
			return 'error';
		case 'console.lua':
		case 'save.delete':
		case 'mod.delete':
		case 'backup.delete':
		case 'backup.restore':
		case 'save.migrate':
		case 'player.ban':
		case 'player.kick':
		case 'account.disable':
		case 'account.reset_password':
		case 'settings.credentials':
			return 'warn';
		case 'server.start':
		case 'setup.completed':
			return 'ok';
		case 'auth.login':
		case 'auth.logout':
		case 'console.command':
			return 'neutral';
		default:
			return 'info';
	}
}

/** Paramètres exigés par le résumé traduit de chaque action (sinon repli `clé : valeur`). */
const SUMMARY_PARAMS: Partial<Record<AuditAction, string[]>> = {
	'auth.login_failed': ['username'],
	'save.upload': ['name', 'size'],
	'save.activate': ['from'],
	'player.kick': ['reason'],
	'player.ban': ['reason'],
	'pack.change': ['revision', 'changes'],
	'headless.switch': ['from', 'to'],
	'headless.install': ['version'],
	'headless.pin': ['version'],
	'mod.patch': ['from', 'to'],
	'mod.license_ack': ['license'],
	'account.create': ['role'],
	'account.update': ['role'],
	'backup.create': ['reason'],
	'server.stop': ['delay'],
	'server.restart': ['delay'],
	'settings.update': ['section']
};

/** Résumé lisible des détails d'une entrée du journal. */
export function auditSummary(entry: AuditEntry): string {
	const details = entry.details ?? {};
	if (entry.action === 'console.command' || entry.action === 'console.lua') return details.command ?? '';
	const needed = SUMMARY_PARAMS[entry.action];
	if (needed && needed.every((p) => details[p] !== undefined)) {
		const params: TParams = { ...details };
		if (details.role) params.role = hasKey(`common.roles.${details.role}`) ? t(`common.roles.${details.role}`) : details.role;
		if (details.reason && entry.action === 'backup.create') params.reason = t(`common.backupReason.${details.reason}`);
		if (details.section && hasKey(`${MESSAGES}.audit.sections.${details.section}`)) params.section = tm(`audit.sections.${details.section}`);
		if (details.changes) params.count = Number(details.changes);
		if (details.from && entry.action === 'save.activate') params.from = saveById(details.from)?.name ?? details.from;
		return tm(`audit.summary.${entry.action}`, params);
	}
	return Object.entries(details)
		.map(([k, v]) => `${k}=${v}`)
		.join(' · ');
}

/** Lien vers la cible d'une entrée, quand l'écran correspondant existe. */
export function auditTargetHref(entry: AuditEntry): string | null {
	switch (entry.targetKind) {
		case 'save': {
			const save = saveById(entry.targetId);
			return save ? `/saves/${save.id}` : '/saves';
		}
		case 'pack': {
			const pack = PACKS.find((p) => p.id === entry.targetId || p.name === entry.targetId);
			return pack ? `/modpacks/${pack.id}` : '/modpacks';
		}
		case 'mod':
			return '/mods';
		case 'player':
			return '/players';
		case 'account':
			return '/accounts';
		case 'backup':
			return '/backups';
		case 'headless':
			return '/headless';
		case 'settings':
			return '/settings';
		case 'server':
			return '/console';
		default:
			return null;
	}
}

/** Libellé lisible de la cible (nom de save plutôt que son slug, nom de pack…). */
export function auditTargetLabel(entry: AuditEntry): string {
	if (!entry.targetKind) return '';
	switch (entry.targetKind) {
		case 'save':
			return saveById(entry.targetId)?.name ?? entry.targetId ?? '';
		case 'pack':
			return PACKS.find((p) => p.id === entry.targetId || p.name === entry.targetId)?.name ?? entry.targetId ?? '';
		case 'backup':
			return saveById(entry.targetId)?.name ?? entry.targetId ?? '';
		case 'settings':
			return entry.targetId && hasKey(`${MESSAGES}.audit.sections.${entry.targetId}`) ? tm(`audit.sections.${entry.targetId}`) : (entry.targetId ?? '');
		case 'server':
			return entry.targetId === 'console' || !entry.targetId ? tm('audit.targetKind.server') : entry.targetId;
		default:
			return entry.targetId ?? '';
	}
}

const IP = { margaux: '192.168.1.20', theo: '192.168.1.34', lucie: '10.8.0.6', unknown: '86.247.12.90' } as const;

/**
 * Entrées plus anciennes que celles de `core.ts` (identifiants 1 à 19, du setup initial à
 * il y a 3 mois) : elles donnent de la profondeur au journal et à la pagination par curseur.
 */
export const OLDER_AUDIT: readonly AuditEntry[] = [
	{ id: 1, at: ago({ d: 214, h: 2 }), account: 'margaux', ip: IP.margaux, action: 'setup.completed', targetKind: 'account', targetId: 'margaux' },
	{ id: 2, at: ago({ d: 214, h: 1 }), account: 'margaux', ip: IP.margaux, action: 'settings.credentials', targetKind: 'settings', targetId: 'portal' },
	{ id: 3, at: ago({ d: 213, h: 5 }), account: 'margaux', ip: IP.margaux, action: 'account.create', targetKind: 'account', targetId: 'theo', details: { role: 'admin' } },
	{ id: 4, at: ago({ d: 213, h: 4 }), account: 'margaux', ip: IP.margaux, action: 'settings.update', targetKind: 'settings', targetId: 'server', details: { section: 'server' } },
	{ id: 5, at: ago({ d: 212 }), account: 'margaux', ip: IP.margaux, action: 'headless.install', targetKind: 'headless', targetId: '2.0', details: { version: '2.0.72' } },
	{ id: 6, at: ago({ d: 210 }), account: 'margaux', ip: IP.margaux, action: 'player.whitelist_add', targetKind: 'player', targetId: 'Margaux_FR' },
	{ id: 7, at: ago({ d: 209, h: 3 }), account: 'margaux', ip: IP.margaux, action: 'player.promote', targetKind: 'player', targetId: 'TheoBuilder' },
	{ id: 8, at: ago({ d: 209, h: 2 }), account: 'margaux', ip: IP.margaux, action: 'player.whitelist_add', targetKind: 'player', targetId: 'TheoBuilder' },
	{ id: 9, at: ago({ d: 200 }), account: 'margaux', ip: IP.margaux, action: 'account.create', targetKind: 'account', targetId: 'karim', details: { role: 'admin' } },
	{ id: 10, at: ago({ d: 160, h: 6 }), account: 'theo', ip: IP.theo, action: 'player.whitelist_add', targetKind: 'player', targetId: 'Kraken' },
	{ id: 11, at: ago({ d: 160 }), account: 'theo', ip: IP.theo, action: 'pack.change', targetKind: 'pack', targetId: 'Base Space Age', details: { revision: '1', changes: '18' } },
	{ id: 12, at: ago({ d: 158, h: 3 }), account: 'theo', ip: IP.theo, action: 'save.upload', targetKind: 'save', targetId: 'megabase-sa', details: { name: 'Megabase SA', size: '94 MiB' } },
	{ id: 13, at: ago({ d: 158, h: 2 }), account: 'margaux', ip: IP.margaux, action: 'save.activate', targetKind: 'save', targetId: 'megabase-sa' },
	{ id: 14, at: ago({ d: 158, h: 1, m: 59 }), account: 'margaux', ip: IP.margaux, action: 'server.start', targetKind: 'save', targetId: 'megabase-sa' },
	{ id: 15, at: ago({ d: 120 }), account: 'margaux', ip: IP.margaux, action: 'account.create', targetKind: 'account', targetId: 'lucie', details: { role: 'moderator' } },
	{ id: 16, at: ago({ d: 118 }), account: 'theo', ip: IP.theo, action: 'player.whitelist_add', targetKind: 'player', targetId: 'Lucie42' },
	{ id: 17, at: ago({ d: 96 }), account: 'margaux', ip: IP.margaux, action: 'mod.license_ack', targetKind: 'mod', targetId: 'informatron', details: { license: 'Limited Distribution' } },
	{ id: 18, at: ago({ d: 95, h: 2 }), account: 'theo', ip: IP.theo, action: 'save.upload', targetKind: 'save', targetId: 'krastorio-classique', details: { name: 'Krastorio Classique', size: '61 MiB' } },
	{ id: 19, at: ago({ d: 91 }), account: null, ip: IP.unknown, action: 'auth.login_failed', details: { username: 'karim' } }
];

/** Taille de page du journal (`GET /audit?limit=`, 100 au plus côté API). */
export const AUDIT_PAGE_SIZE = 15;

export interface AuditPage {
	items: AuditEntry[];
	nextCursor: string | null;
}

/**
 * Simule `GET /audit?cursor=&limit=` sur une liste déjà filtrée et triée (plus récent d'abord).
 * Le curseur est opaque pour l'écran (ici : identifiant de la dernière entrée, encodé).
 */
export async function fetchAuditPage(all: AuditEntry[], cursor: string | null, limit = AUDIT_PAGE_SIZE): Promise<AuditPage> {
	await latency(250, 600);
	let start = 0;
	if (cursor) {
		const lastId = Number(atob(cursor));
		start = all.findIndex((e) => e.id === lastId) + 1;
	}
	const items = all.slice(start, start + limit);
	const last = items[items.length - 1];
	const nextCursor = last && start + limit < all.length ? btoa(String(last.id)) : null;
	return { items, nextCursor };
}

/** Rôle d'un compte du journal (pour le badge), s'il existe encore. */
export function accountRole(username: string | null): Role | null {
	return ACCOUNTS.find((a) => a.username === username)?.role ?? null;
}

/** Export CSV local (aucun envoi réseau) des entrées affichées. */
export function auditCsv(entries: AuditEntry[]): string {
	const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
	const head = ['id', 'at', 'account', 'ip', 'action', 'target_kind', 'target_id', 'details'];
	const rows = entries.map((e) =>
		[String(e.id), new Date(e.at).toISOString(), e.account ?? '', e.ip, e.action, e.targetKind ?? '', e.targetId ?? '', e.details ? JSON.stringify(e.details) : '']
			.map(esc)
			.join(',')
	);
	return [head.join(','), ...rows].join('\n');
}

/** Déclenche le téléchargement local d'un texte (Blob), sans réseau. */
export function downloadText(filename: string, text: string, type = 'text/plain'): void {
	const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Taille lisible d'un texte exporté. */
export function textSize(text: string): string {
	return formatBytes(new Blob([text]).size);
}
