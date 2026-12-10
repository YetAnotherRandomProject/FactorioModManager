/**
 * Branchement de l'interface sur un vrai fmm-server.
 *
 * Au démarrage, `initLive()` interroge `/api/session`. Si un serveur répond, les stores de la
 * maquette (session, server, jobs, saves) sont alimentés par l'API et leurs actions appellent
 * l'API ; sinon la maquette garde ses données fictives. Les écrans ne changent pas.
 *
 * Écrans branchés : connexion et setup, tableau de bord, console, saves (envoi, mods, autosaves),
 * tâches, headless, paramètres, comptes. Les autres restent en aperçu.
 */
import { mode } from './mode.ts';
import { session } from '#lib/mock/session.svelte.ts';
import { server, type CommandResult, type StopOptions } from '#lib/mock/instance.svelte.ts';
import { jobs } from '#lib/mock/jobs.svelte.ts';
import { saves } from '#lib/mock/saves.svelte.ts';
import type { Account, BuiltinMod, InstanceState, Job, JobKind, MetricsPoint, Pack, Role, Save, SaveResolution } from '#lib/mock/types.ts';
import type { LogLevel } from '#lib/ui/types.ts';
import type { MigrationLine, SafetyReason, SaveFile, SaveSchedule } from '#lib/mock/saves.ts';
import * as core from '#lib/mock/core.ts';
import { SERVER } from '#lib/mock/core.ts';
import { CATALOG, CHANGELOGS, type ChangelogEntry, PORTAL_ONLY_MODS, PORTAL_STATUS_CHANGES, portalHooks } from '#lib/mock/modpacks-majs.ts';
import { EXTRA_MOD_FILES } from '#lib/mock/mods-joueurs.ts';
import { OLDER_AUDIT } from '#lib/mock/console-taches-journal.ts';
import { packs as packStore } from '../../routes/(app)/modpacks/packs.svelte.ts';
import type { ModFile, PackMod, UpdateProposal } from '#lib/mock/types.ts';
import { PORTAL_MODS, refreshGameReleases, type PortalMod } from '#lib/mock/new-game.ts';
import { RELEASES, builtinsOf, compareVersions, type ReleaseInfo } from '#lib/mock/partie-headless-copies.ts';
import { headless } from '../../routes/(app)/headless/headless.svelte.ts';
import type { AuditAction, AuditEntry, BranchState, HeadlessInstall } from '#lib/mock/types.ts';
import { audit } from '#lib/mock/audit.svelte.ts';
import { toast } from '#lib/ui/toasts.svelte.ts';
import { t } from '#lib/i18n/index.ts';
import { repository, type RepoFile } from '../../routes/(app)/mods/repository.svelte.ts';
import { players, sanitizeName, sanitizeReason } from '../../routes/(app)/players/players.svelte.ts';
import type { PlayerListEntry, PlayerListKind } from '#lib/mock/types.ts';
import { accountsApi, settingsApi, type AccountRow, type CredentialStatus, type AllowCommands, type GameSettings as UiGame, type NetworkSettings, type SettingsBundle, type DiscordSettings, type ShutdownSettings } from '#lib/mock/parametres-comptes.ts';

/* ------------------------------------------------------------------ client */

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string
	) {
		super(message);
	}
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
	const { json, ...rest } = init;
	const res = await fetch(`/api${path}`, {
		credentials: 'same-origin',
		...rest,
		headers: json !== undefined ? { 'Content-Type': 'application/json', ...(rest.headers ?? {}) } : rest.headers,
		body: json !== undefined ? JSON.stringify(json) : rest.body
	});
	const text = await res.text();
	const data = text ? JSON.parse(text) : {};
	if (!res.ok) throw new ApiError(res.status, data?.error ?? res.statusText);
	return data as T;
}

/* ------------------------------------------------------------------ types de l'API */

interface ApiAccount {
	username: string;
	role: Role;
	created_at: number;
}
interface ApiSession {
	setup_needed: boolean;
	user: ApiAccount | null;
	version: string;
}
type ApiModStatus = 'builtin' | 'present' | 'missing' | 'not_found' | 'error';
interface ApiSaveMod {
	name: string;
	version: string;
	crc: number;
	status: ApiModStatus;
	replacement?: string;
	suggestion?: string;
	message?: string;
	enabled: boolean;
	added: boolean;
}
interface ApiSave {
	id: string;
	name: string;
	game_version: string;
	branch: string;
	size: number;
	uploaded_at: number;
	last_played: number | null;
	headless_version: string | null;
	ready: boolean;
	active: boolean;
	mods: ApiSaveMod[];
	schedule?: ApiSchedule;
}
interface ApiSchedule {
	enabled: boolean;
	mode: 'interval' | 'hours';
	every_h: number;
	hours: number[];
	keep: number;
	tz_offset_min: number;
}
interface ApiAutosave {
	file: string;
	size: number;
	modified: number;
	kind: SaveFile['kind'];
	note?: string;
	by: string | null;
	kept: boolean;
}
interface ApiStatus {
	game: {
		status: 'stopped' | 'starting' | 'running' | 'stopping';
		save_id: string | null;
		version: string | null;
		started_at: number | null;
		players: string[];
		last_exit: string | null;
	};
	process: { cpu_seconds: number; rss: number } | null;
	host: { mem_total: number; cores: number; arch?: string };
	disk: { total: number; free: number } | null;
	/** Début de session (s epoch) de chaque joueur connecté. */
	joined_at?: Record<string, number>;
}
interface ApiJob {
	id: number;
	kind: string;
	title: string;
	status: 'running' | 'done' | 'error';
	progress: number | null;
	message: string;
	started_at: number;
	finished_at: number | null;
	target?: string;
}
interface ApiLog {
	seq: number;
	at: number;
	kind: 'log' | 'chat' | 'join' | 'leave' | 'error' | 'manager';
	text: string;
}

/* ------------------------------------------------------------------ conversions */

export const live = $state({ enabled: false, version: '', error: '' });

const BUILTINS: BuiltinMod[] = ['space-age', 'quality', 'elevated-rails', 'recycler'];

function toAccount(a: ApiAccount): Account {
	return {
		id: 0,
		username: a.username,
		role: a.role,
		locale: 'fr',
		disabled: false,
		createdAt: a.created_at * 1000,
		lastLoginAt: Date.now(),
		passwordChangedAt: a.created_at * 1000
	};
}

function packId(saveId: string): string {
	return `save-${saveId}`;
}

function toSave(s: ApiSave): Save {
	const blocked = s.mods.some((m) => m.status === 'not_found' || m.status === 'error');
	return {
		id: s.id,
		slug: s.id,
		name: s.name,
		branch: s.branch,
		gameVersion: s.game_version,
		packId: packId(s.id),
		settingsSha1: null,
		builtins: Object.fromEntries(BUILTINS.map((b) => [b, s.mods.some((m) => m.name === b && m.enabled)])) as Record<BuiltinMod, boolean>,
		status: s.ready ? 'ready' : blocked ? 'needs_mods' : 'needs_mods',
		size: s.size,
		fileSha256: '',
		createdAt: s.uploaded_at * 1000,
		lastStarted: s.last_played ? s.last_played * 1000 : null,
		playTimeS: 0,
		serverSettingsOverride: null,
		headerMods: s.mods.filter((m) => !m.added).map((m) => ({ name: m.name, version: m.version, crc: m.crc }))
	};
}

function toPack(s: ApiSave): Pack {
	const at = s.uploaded_at * 1000;
	return {
		id: packId(s.id),
		name: s.name,
		description: '',
		kind: 'frozen',
		branch: s.branch,
		revision: 1,
		createdAt: at,
		updatedAt: at,
		mods: s.mods
			.filter((m) => m.status !== 'builtin')
			.map((m) => {
				const version = m.replacement ?? m.version;
				return { name: m.name, version, sha1: repoSha.get(`${m.name}@${version}`) ?? null, enabled: m.enabled, pinned: true };
			})
	};
}

/** Versions voisines trouvées sur le portail à la demande (save|mod → version). */
const nearest = new Map<string, string>();

function toRow(s: ApiSave, m: ApiSaveMod, downloading: boolean) {
	let status: SaveResolution['status'];
	const proposal = m.suggestion ?? nearest.get(`${s.id}|${m.name}`);
	if (!m.enabled) status = 'removed';
	else switch (m.status) {
		case 'present':
			status = m.replacement ? 'accepted' : 'found';
			break;
		case 'missing':
			status = 'downloading';
			break;
		case 'not_found':
			status = proposal ? 'nearest_proposed' : 'mod_deleted';
			break;
		default:
			status = 'version_deleted';
	}
	return {
		saveId: s.id,
		name: m.name,
		wantedVersion: m.version,
		wantedCrc: m.crc,
		sha1: repoSha.get(`${m.name}@${m.replacement ?? m.version}`),
		status,
		proposedVersion: proposal,
		proposedSource: proposal ? ('portal' as const) : undefined,
		original: status,
		originalProposal: m.suggestion ? { version: m.suggestion, source: 'portal' as const } : undefined,
		finalVersion: m.replacement,
		via: m.replacement ? ('nearest' as const) : undefined,
		downloadFailed: m.enabled && (m.status === 'error' || (m.status === 'missing' && !downloading))
	};
}

/** Raison d'une copie de sécurité, d'après la note posée par le serveur. */
const SAFETY_NOTES: [string, SafetyReason][] = [
	['Avant restauration', 'pre_restore'],
	['Avant remplacement', 'pre_replace'],
	['Avant migration', 'pre_migration'],
	['Avant changement de mods', 'pre_mods']
];
function safetyReason(note?: string): SafetyReason | undefined {
	return SAFETY_NOTES.find(([p]) => note?.startsWith(p))?.[1];
}

function toFile(s: ApiSave, a: ApiAutosave): SaveFile {
	const slot = Number(/_autosave(\d+)/.exec(a.file)?.[1] ?? 0) || undefined;
	return {
		id: `${s.id}:${a.file}`,
		saveId: s.id,
		kind: a.kind,
		file: a.file,
		slot: a.kind === 'autosave' ? slot : undefined,
		reason: a.kind === 'safety' ? safetyReason(a.note) : undefined,
		note: a.kind === 'safety' && safetyReason(a.note) ? undefined : a.note,
		createdAt: a.modified * 1000,
		size: a.size,
		gameVersion: s.game_version,
		packRevision: 1,
		by: a.by,
		status: 'ok',
		kept: a.kept
	};
}

const JOB_KINDS: Record<string, JobKind> = {
	start: 'start',
	resolve: 'download_mods',
	install: 'install_headless',
	create: 'new_game',
	inspect: 'analyze_save'
};

function toJob(j: ApiJob): Job {
	return {
		id: `api-${j.id}`,
		kind: JOB_KINDS[j.kind] ?? 'apply_changes',
		status: j.status === 'error' ? 'failed' : j.status,
		account: null,
		startedAt: j.started_at * 1000,
		finishedAt: j.finished_at ? j.finished_at * 1000 : null,
		progress: j.progress === null ? null : Math.round(j.progress * 100),
		step: j.message ? { key: 'live.raw', params: { text: j.message } } : { key: 'live.raw', params: { text: j.title } },
		target: j.title,
		holdsInstance: j.kind === 'start' && j.status === 'running',
		cancellable: false,
		errorCode: j.status === 'error' ? 'live.raw' : undefined,
		errorParams: j.status === 'error' ? { text: j.message } : undefined
	};
}

const LOG_LEVELS: Record<ApiLog['kind'], LogLevel> = {
	log: 'info',
	chat: 'chat',
	join: 'join',
	leave: 'leave',
	error: 'error',
	manager: 'system'
};

/* ------------------------------------------------------------------ synchronisation */

let apiSaves: ApiSave[] = [];
let lastCpu: { at: number; cpu: number } | null = null;

async function refreshStatus(): Promise<void> {
	const st = await api<ApiStatus>('/status');
	const g = st.game;
	server.state = g.status as InstanceState;
	if (g.save_id) server.activeSaveId = g.save_id;
	if (g.version) server.installVersion = g.version;
	server.startedAt = g.started_at ? g.started_at * 1000 : null;
	const known = new Map(server.online.map((p) => [p.username, p]));
	server.online = g.players.map((u) => {
		const prev = known.get(u);
		const at = st.joined_at?.[u];
		const joinedAt = at ? at * 1000 : (prev?.joinedAt ?? Date.now());
		return prev ? { ...prev, joinedAt } : { username: u, joinedAt, admin: false };
	});
	const now = Date.now();
	let cpuGame = 0;
	if (st.process) {
		if (lastCpu && now > lastCpu.at) {
			cpuGame = ((st.process.cpu_seconds - lastCpu.cpu) / ((now - lastCpu.at) / 1000) / Math.max(1, st.host.cores)) * 100;
		}
		lastCpu = { at: now, cpu: st.process.cpu_seconds };
	} else {
		lastCpu = null;
	}
	server.metrics.push({
		at: now,
		cpu: Math.max(0, Math.min(100, cpuGame)),
		cpuGame: Math.max(0, Math.min(100, cpuGame)),
		ram: st.process?.rss ?? 0,
		ups: null,
		players: g.players.length,
		diskFreeData: st.disk?.free ?? 0,
		diskFreeBackups: st.disk?.free ?? 0
	});
	if (server.metrics.length > 120) server.metrics.splice(0, server.metrics.length - 120);
	server.upsAvailable = false;
	SERVER.host.cpuCores = st.host.cores;
	SERVER.host.ramTotal = st.host.mem_total;
	if (st.host.arch) SERVER.arch = st.host.arch === 'aarch64' ? 'arm64' : 'x64';
	if (st.disk) {
		for (const d of [SERVER.disks.data, SERVER.disks.backups]) {
			d.total = st.disk.total;
			d.used = st.disk.total - st.disk.free;
		}
	}
}

/** Nouvelle partie : crée la carte côté serveur ; résout avec l'id de la save, ou une erreur. */
export async function createGame(body: {
	name: string;
	version: string;
	mods: { name: string; version: string; enabled: boolean }[];
	map_gen_settings?: unknown;
	map_settings?: unknown;
	seed?: number | null;
	mod_settings?: Record<string, Record<string, unknown>>;
}): Promise<{ saveId: string; jobId: string; done: Promise<boolean> }> {
	const { save_id, job } = await api<{ save_id: string; job: number }>('/games/new', { method: 'POST', json: body });
	await refreshJobs().catch(() => undefined);
	const done = (async () => {
		let missing = 0;
		for (;;) {
			await sleepMs(1500);
			const { jobs: list } = await api<{ jobs: ApiJob[] }>('/jobs').catch(() => ({ jobs: [] as ApiJob[] }));
			jobs.items = list.map(toJob);
			const j = list.find((x) => x.id === job);
			if (j && j.status !== 'running') {
				await refreshSaves().catch(() => undefined);
				return j.status === 'done';
			}
			if (!j && ++missing > 3) {
				await refreshSaves().catch(() => undefined);
				return saves.list.some((s) => s.id === save_id);
			}
		}
	})();
	return { saveId: save_id, jobId: `api-${job}`, done };
}

let apiJobs: ApiJob[] = [];

async function refreshJobs(): Promise<void> {
	const { jobs: list } = await api<{ jobs: ApiJob[] }>('/jobs');
	apiJobs = list;
	jobs.items = list.map(toJob);
}

/** Relance une tâche échouée (téléchargement des mods seulement) ; faux si impossible. */
export function retryJob(jobId: string): boolean {
	const j = apiJobs.find((x) => `api-${x.id}` === jobId);
	if (!j || j.kind !== 'resolve' || !j.target) return false;
	saves.retryDownload(j.target, '');
	return true;
}

/** Un téléchargement des mods de cette save est-il en cours ? */
export function resolving(saveId: string): boolean {
	return apiJobs.some((j) => j.kind === 'resolve' && j.status === 'running' && (j.target ?? '') === saveId);
}

async function refreshSaves(): Promise<void> {
	const { saves: list } = await api<{ saves: ApiSave[] }>('/saves');
	apiSaves = list;
	const downloading = (id: string) => resolving(id);
	saves.list = list.map(toSave);
	saves.packs = list.map(toPack);
	fill(core.SAVES, $state.snapshot(saves.list) as Save[]);
	fill(core.PACKS, $state.snapshot(saves.packs) as Pack[]);
	packStore.packs = saves.packs;
	liveData.tick++;
	saves.rows = list.flatMap((s) => s.mods.filter((m) => m.status !== 'builtin').map((m) => toRow(s, m, downloading(s.id))));
	type Detail = { autosaves: ApiAutosave[]; mod_settings: { size: number; sha1: string; at: number; source: 'upload' | 'save' } | null };
	const details = await Promise.all(list.map((s) => api<Detail>(`/saves/${s.id}`).catch(() => null)));
	saves.files = details.flatMap((d, i) => (d ? d.autosaves.map((a) => toFile(list[i], a)) : []));
	const metas: typeof saves.settingsMeta = {};
	details.forEach((d, i) => {
		const ms = d?.mod_settings;
		const save = saves.list.find((x) => x.id === list[i].id);
		if (!ms || !save) return;
		save.settingsSha1 = ms.sha1;
		metas[save.id] = { size: ms.size, at: ms.at * 1000, source: ms.source === 'upload' ? 'upload' : 'header', by: null };
	});
	saves.settingsMeta = metas;
}

async function loadLogs(): Promise<void> {
	const { lines } = await api<{ lines: ApiLog[] }>('/logs');
	server.logs = lines.map((l) => ({ id: l.seq, at: l.at * 1000, level: LOG_LEVELS[l.kind], text: l.text }));
	const es = new EventSource('/api/logs/stream');
	es.addEventListener('log', (e) => {
		const l = JSON.parse((e as MessageEvent).data) as ApiLog;
		server.logs.push({ id: l.seq, at: l.at * 1000, level: LOG_LEVELS[l.kind], text: l.text });
		if (server.logs.length > 2000) server.logs.splice(0, server.logs.length - 2000);
	});
}

let timers: ReturnType<typeof setInterval>[] = [];

function startPolling(): void {
	if (timers.length) return;
	const safe = (f: () => Promise<void>) => () => f().catch((e) => (live.error = String(e?.message ?? e)));
	safe(refreshStatus)();
	safe(refreshJobs)().then(safe(refreshSaves));
	safe(loadLogs)();
	safe(refreshHeadless)();
	safe(() => api<ApiSettings>('/settings').then(applyServerConfig))();
	safe(refreshAudit)();
	safe(refreshPlayers)();
	safe(refreshRepo)();
	safe(() => (session.can('settings.manage') ? checkUpdates().then(() => undefined) : Promise.resolve()))();
	safe(() => loadCatalog().then(refreshHeadless))();
	timers = [
		setInterval(safe(refreshStatus), 2000),
		setInterval(safe(refreshJobs), 2000),
		setInterval(safe(refreshSaves), 4000),
		setInterval(safe(refreshAudit), 10000),
		setInterval(safe(refreshPlayers), 5000),
		setInterval(safe(refreshRepo), 15000)
	];
}

function stopPolling(): void {
	timers.forEach(clearInterval);
	timers = [];
}

export async function refreshAll(): Promise<void> {
	await Promise.all([refreshStatus(), refreshJobs(), refreshSaves()]);
}

/* ------------------------------------------------------------------ actions */

function sleepMs(ms: number) {
	return new Promise((r) => setTimeout(r, ms));
}

async function waitStatus(target: string, timeoutMs = 240_000): Promise<boolean> {
	const end = Date.now() + timeoutMs;
	while (Date.now() < end) {
		await refreshStatus();
		if (server.state === target) return true;
		await sleepMs(1000);
	}
	return false;
}

function report(e: unknown): false {
	const msg = e instanceof Error ? e.message : String(e);
	server.log('error', msg, 'fmm-server');
	live.error = msg;
	return false;
}

/** Comme report, mais affiche aussi l'erreur : pour les commandes du serveur (démarrer, arrêter…). */
function reportShown(e: unknown): false {
	report(e);
	toast.error(e instanceof Error ? e.message : String(e));
	return false;
}

/**
 * Save à démarrer : l'active, sinon (manager qui vient de démarrer) la dernière jouée
 * parmi celles qui sont prêtes, sinon la dernière importée.
 */
function startTarget(): string {
	if (server.activeSaveId) return server.activeSaveId;
	if (apiSaves.length === 0) throw new Error('Aucune save : importez ou créez une partie dans « Saves ».');
	const ready = apiSaves.filter((s) => s.ready);
	if (ready.length === 0) throw new Error('Aucune save prête : des mods manquent encore (voir « Saves »).');
	ready.sort((a, b) => (b.last_played ?? 0) - (a.last_played ?? 0) || b.uploaded_at - a.uploaded_at);
	return ready[0].id;
}

async function countdown(options: StopOptions): Promise<void> {
	if (options.message && server.isRunning) {
		await api('/console', { method: 'POST', json: { command: options.message } }).catch(() => undefined);
	}
	const delay = options.delayS ?? 0;
	for (let s = delay; s > 0; s--) {
		server.countdown = s;
		await sleepMs(1000);
	}
	server.countdown = null;
}

function wire(): void {
	session.login = async (username, password) => {
		try {
			const r = await api<{ user: ApiAccount }>('/login', { method: 'POST', json: { username, password } });
			const account = toAccount(r.user);
			session.account = account;
			await loadServerConfig();
			startPolling();
			return { ok: true };
		} catch {
			return { ok: false, error: 'auth.invalid_credentials' };
		}
	};
	session.logout = () => {
		api('/logout', { method: 'POST' }).catch(() => undefined);
		session.account = null;
		stopPolling();
	};
	session.setup = async (token, username, password) => {
		try {
			const r = await api<{ user: ApiAccount }>('/setup', { method: 'POST', json: { token, username, password } });
			session.account = toAccount(r.user);
			session.setupDone = true;
			await loadServerConfig();
			startPolling();
			return { ok: true };
		} catch {
			return { ok: false, error: 'setup.invalid_token' };
		}
	};

	server.start = async () => {
		try {
			const id = startTarget();
			await api('/game/start', { method: 'POST', json: { save_id: id } });
			server.activeSaveId = id;
			await refreshAll();
			return true;
		} catch (e) {
			return reportShown(e);
		}
	};
	server.stop = async (options: StopOptions = {}) => {
		try {
			await countdown(options);
			await api('/game/stop', { method: 'POST' });
			await refreshStatus();
			return true;
		} catch (e) {
			return reportShown(e);
		}
	};
	server.restart = async (options: StopOptions = {}) => {
		try {
			await countdown(options);
			await api('/game/restart', { method: 'POST' });
			await refreshStatus();
			return true;
		} catch (e) {
			return reportShown(e);
		}
	};
	server.activate = async (saveId: string, options: StopOptions = {}) => {
		try {
			if (server.state !== 'stopped') {
				await countdown(options);
				await api('/game/stop', { method: 'POST' });
				if (!(await waitStatus('stopped'))) throw new Error('le serveur ne s’est pas arrêté');
			}
			server.activeSaveId = saveId;
			await api('/game/start', { method: 'POST', json: { save_id: saveId } });
			await refreshAll();
			return true;
		} catch (e) {
			return reportShown(e);
		}
	};
	server.saveNow = async () => {
		try {
			await api('/console', { method: 'POST', json: { command: '/server-save' } });
			return true;
		} catch (e) {
			return report(e);
		}
	};
	server.sendCommand = async (raw: string): Promise<CommandResult> => {
		try {
			const r = await api<{ output: string }>('/console', { method: 'POST', json: { command: raw } });
			return { ok: true, lines: r.output.split('\n').filter((l) => l.length > 0) };
		} catch (e) {
			if (e instanceof ApiError && e.status === 403) return { ok: false, error: 'console.forbidden' };
			return { ok: false, error: 'instance.not_running', lines: [e instanceof Error ? e.message : String(e)] };
		}
	};

	saves.upload = async (input, hooks) => {
		const form = new FormData();
		form.append('file', input.file, input.file.name);
		const r = await api<{ save: ApiSave }>('/saves', { method: 'POST', body: form });
		if (input.name.trim() && input.name.trim() !== r.save.name) {
			await api(`/saves/${r.save.id}`, { method: 'PATCH', json: { name: input.name.trim() } }).catch(() => undefined);
		}
		await refreshJobs();
		await refreshSaves();
		hooks.onAnalyzed?.(r.save.id);
		return r.save.id;
	};
	saves.reanalyze = async (saveId: string) => {
		await api(`/saves/${saveId}/resolve`, { method: 'POST' });
		await refreshJobs();
	};
	saves.retryDownload = (saveId: string) => {
		if (resolving(saveId)) return;
		// Marque la tâche tout de suite : un second clic ne relance rien.
		apiJobs = [...apiJobs, { id: -1, kind: 'resolve', title: '', status: 'running', progress: null, message: '', started_at: 0, finished_at: null, target: saveId }];
		api(`/saves/${saveId}/resolve`, { method: 'POST' })
			.then(refreshJobs)
			.then(refreshSaves)
			.catch((e) => {
				apiJobs = apiJobs.filter((j) => j.id !== -1);
				report(e);
			});
	};
	saves.searchNearest = async (saveId: string, name: string) => {
		const s = apiSaves.find((x) => x.id === saveId);
		const wanted = s?.mods.find((m) => m.name === name)?.version;
		if (!s || !wanted) return false;
		try {
			const r = await api<{ releases: { version: string; factorio_version: string }[] }>(`/portal/mods/${encodeURIComponent(name)}`);
			const branch = s.branch;
			const ok = r.releases.filter((x) => x.factorio_version === branch || (branch.startsWith('2.') && x.factorio_version.startsWith('2.') && compareVersions(x.factorio_version, branch) <= 0));
			// Même version majeure d'abord (la suivante, sinon la précédente), puis la plus proche en dessous.
			const sorted = ok.map((x) => x.version).sort(compareVersions);
			const major = (v: string) => v.split('.')[0];
			const above = sorted.filter((v) => compareVersions(v, wanted) > 0);
			const below = sorted.filter((v) => compareVersions(v, wanted) < 0);
			const pick =
				above.find((v) => major(v) === major(wanted)) ??
				below.filter((v) => major(v) === major(wanted)).at(-1) ??
				below.at(-1) ??
				above[0];
			if (!pick) return false;
			nearest.set(`${saveId}|${name}`, pick);
			await refreshSaves();
			return true;
		} catch (e) {
			report(e);
			return false;
		}
	};
	saves.remove = async (saveId: string, name: string) => {
		await putSaveMods(
			saveId,
			wantedOf(saveId).map((m) => (m.name === name ? { ...m, enabled: false } : m))
		);
	};
	saves.acceptNearest = async (saveId: string, name: string) => {
		const version = apiSaves.find((s) => s.id === saveId)?.mods.find((m) => m.name === name)?.suggestion ?? nearest.get(`${saveId}|${name}`);
		if (!version) return;
		await api(`/saves/${saveId}/mods/${encodeURIComponent(name)}`, { method: 'POST', json: { replacement: version } });
		await refreshSaves();
	};
	saves.undo = (saveId: string, name: string) => {
		nearest.delete(`${saveId}|${name}`);
		if (apiSaves.find((s) => s.id === saveId)?.mods.find((m) => m.name === name)?.enabled === false) {
			void putSaveMods(saveId, wantedOf(saveId).map((m) => (m.name === name ? { ...m, enabled: true } : m)));
			return;
		}
		api(`/saves/${saveId}/mods/${encodeURIComponent(name)}`, { method: 'POST', json: { replacement: null } })
			.then(refreshSaves)
			.catch(report);
	};
	saves.provide = async (saveId, _name, options) => {
		if (!options.file) return;
		const form = new FormData();
		form.append('file', options.file, options.fileName);
		await api('/mods', { method: 'POST', body: form });
		await refreshSaves();
	};
	saves.finishAnalysis = async (saveId: string) => {
		await refreshSaves();
		return apiSaves.find((s) => s.id === saveId)?.ready ? 'ready' : 'blocked';
	};
	saves.rename = (saveId: string, name: string) => {
		api(`/saves/${saveId}`, { method: 'PATCH', json: { name } }).then(refreshSaves).catch(reportShown);
	};
	saves.delete = (saveId: string) => {
		api(`/saves/${saveId}`, { method: 'DELETE' }).then(refreshSaves).catch(report);
	};
	saves.scheduleOf = (saveId: string) => {
		void liveData.tick;
		const sc = apiSaves.find((x) => x.id === saveId)?.schedule;
		return {
			useDefaults: false,
			enabled: sc?.enabled ?? false,
			mode: sc?.mode ?? 'interval',
			everyH: sc?.every_h ?? 6,
			hours: [...(sc?.hours ?? [4, 16])],
			keep: sc?.keep ?? 10,
			onlyWhenRunning: true
		};
	};
	saves.rulesOf = (saveId: string) => {
		const { useDefaults: _, ...rules } = saves.scheduleOf(saveId);
		return rules;
	};
	saves.setSchedule = async (saveId: string, sc: SaveSchedule) => {
		try {
			const { removed } = await api<{ removed: number }>(`/saves/${saveId}/schedule`, {
				method: 'PUT',
				json: { enabled: sc.enabled, mode: sc.mode, every_h: sc.everyH, hours: sc.hours, keep: sc.keep, tz_offset_min: -new Date().getTimezoneOffset() }
			});
			await refreshSaves();
			return removed;
		} catch (e) {
			report(e);
			return -1;
		}
	};
	const copy = async (saveId: string, body: Record<string, unknown>) => {
		try {
			const { file } = await api<{ file: string }>(`/saves/${saveId}/copies`, { method: 'POST', json: body });
			await refreshSaves();
			return saves.files.find((f) => f.id === `${saveId}:${file}`) ?? null;
		} catch (e) {
			report(e);
			return null;
		}
	};
	saves.saveNow = (saveId: string, name: string, note = '', kept = false) => copy(saveId, { name, note, keep: kept });
	saves.runScheduled = (saveId: string) => copy(saveId, { kind: 'scheduled' });
	saves.toggleKept = (fileId: string) => {
		const [saveId, file] = fileId.split(':');
		const kept = !saves.file(fileId)?.kept;
		api(`/saves/${saveId}/autosaves/${encodeURIComponent(file)}/keep`, { method: 'POST', json: { kept } }).then(refreshSaves).catch(report);
	};
	saves.deleteFile = (fileId: string) => {
		const [saveId, file] = fileId.split(':');
		api(`/saves/${saveId}/copies/${encodeURIComponent(file)}`, { method: 'DELETE' }).then(refreshSaves).catch(report);
	};
	saves.addSafety = (saveId: string, reason: SafetyReason) => {
		const note = { pre_mods: 'Avant changement de mods', pre_migration: 'Avant migration', pre_replace: 'Avant remplacement du fichier', pre_restore: 'Avant restauration' }[reason];
		return copy(saveId, { kind: 'safety', note });
	};
	saves.replaceFile = async (saveId: string, file: { name: string; size: number }) => {
		const form = new FormData();
		form.append('file', file as File);
		try {
			const { diff } = await api<{ diff: { name: string; from: string | null; to: string | null }[] }>(`/saves/${saveId}/replace`, { method: 'POST', body: form });
			saves.replacePreview = diff;
			return true;
		} catch (e) {
			return report(e);
		}
	};
	saves.applyReplaceDiff = (saveId: string, update: boolean) => {
		const done = update
			? api(`/saves/${saveId}/replace/apply`, { method: 'POST' })
			: api(`/saves/${saveId}/replace`, { method: 'DELETE' });
		saves.replacePreview = null;
		done.then(refreshSaves).then(refreshJobs).catch(report);
	};
	saves.migrationPlanFor = async (saveId: string, target: string) => {
		const { plan } = await api<{ plan: MigrationLine[] }>(`/saves/${saveId}/migrate?branch=${encodeURIComponent(target)}`);
		return plan;
	};
	saves.migrate = async (saveId: string, target: string) => {
		const installed = headless.installs.filter((i) => i.branch === target).sort((a, b) => compareVersions(b.version, a.version))[0]?.version;
		const version = installed ?? RELEASES.find((r) => r.branch === target && r.channel === 'stable')?.version ?? RELEASES.find((r) => r.branch === target)?.version;
		if (!version) return report(new Error(`aucune version ${target}.x connue`));
		try {
			await api(`/saves/${saveId}/migrate`, { method: 'POST', json: { version } });
			await refreshJobs();
			const ok = await waitJob('migrate');
			await refreshSaves();
			await refreshJobs();
			return ok;
		} catch (e) {
			return report(e);
		}
	};
	saves.uploadModSettings = (saveId: string, file: { name: string; size: number }) => {
		const form = new FormData();
		form.append('file', file as File);
		api(`/saves/${saveId}/mod-settings`, { method: 'POST', body: form }).then(refreshSaves).catch(report);
	};
	saves.deleteModSettings = (saveId: string) => {
		api(`/saves/${saveId}/mod-settings`, { method: 'DELETE' }).then(refreshSaves).catch(report);
	};
	saves.restoreFile = async (fileId: string) => {
		const [saveId, file] = fileId.split(':');
		try {
			await api(`/saves/${saveId}/autosaves/${encodeURIComponent(file)}/restore`, { method: 'POST' });
			await refreshSaves();
			return true;
		} catch (e) {
			return report(e);
		}
	};
}


/* ------------------------------------------------------------------ headless */

interface ApiCatalog {
	stable: string | null;
	experimental: string | null;
	versions: { version: string; branch: string; installed: boolean; released_at?: number | null }[];
}
interface ApiInstalled {
	version: string;
	branch: string;
	size: number;
	installed_at: number;
}

let catalog: ApiCatalog | null = null;

/** Remplace le catalogue fictif par celui de factorio.com (lu par fmm-server). */
async function loadCatalog(): Promise<void> {
	catalog = await api<ApiCatalog>('/headless/catalog');
	const stable = catalog.stable ?? '0';
	const list: ReleaseInfo[] = catalog.versions.map((v) => ({
		version: v.version,
		branch: v.branch,
		channel: compareVersions(v.version, stable) > 0 ? 'experimental' : 'stable',
		sha256Known: true,
		archiveSize: 0,
		installedSize: 0,
		releasedAt: v.released_at ? v.released_at * 1000 : 0
	}));
	const target = RELEASES as ReleaseInfo[];
	target.splice(0, target.length, ...list);
	refreshGameReleases();
	liveData.tick++;
}

/** Préférences de branche enregistrées par le serveur. */
let branchPrefs: Record<string, { pinned: string | null; experimental: boolean }> = {};

async function refreshHeadless(): Promise<void> {
	const {
		installed,
		branches: prefs = {},
		switch_when_empty: whenEmpty = []
	} = await api<{
		installed: ApiInstalled[];
		branches?: Record<string, { pinned: string | null; experimental: boolean }>;
		switch_when_empty?: string[];
	}>('/headless');
	branchPrefs = prefs;
	const installs: HeadlessInstall[] = installed.map((i, n) => ({
		id: n + 1,
		branch: i.branch,
		version: i.version,
		channel: 'stable',
		arch: 'x64',
		state: 'ready',
		installedAt: i.installed_at * 1000,
		size: i.size,
		builtins: builtinsOf(i.version)
	}));
	const branches: BranchState[] = [];
	const sorted = [...installs].sort((a, b) => compareVersions(b.version, a.version));
	for (const i of sorted) {
		if (branches.some((b) => b.branch === i.branch)) continue;
		const pref = prefs[i.branch] ?? { pinned: null, experimental: false };
		const channel = pref.experimental ? 'experimental' : 'stable';
		const latest = RELEASES.find((r) => r.branch === i.branch && (pref.experimental || r.channel === 'stable'))?.version ?? i.version;
		// Version qu'un prochain lancement utilisera : la figée si installée, sinon la plus récente.
		const chosen = sorted.find((x) => x.branch === i.branch && x.version === pref.pinned) ?? i;
		// Partie en cours sur une version plus ancienne : la nouvelle attend une bascule.
		const runningHere = server.state !== 'stopped' && !!server.installVersion && server.installVersion.startsWith(`${i.branch}.`);
		const running = runningHere ? sorted.find((x) => x.version === server.installVersion) : undefined;
		const pending = running && running.id !== chosen.id ? chosen : undefined;
		branches.push({
			branch: i.branch,
			channel,
			currentInstallId: (running ?? chosen).id,
			pendingInstallId: pending?.id ?? null,
			pinnedVersion: pref.pinned,
			latestAvailable: latest
		});
	}
	headless.installs = installs;
	headless.branches = branches;
	headless.scheduled = whenEmpty;
	headless.checkedAt = Date.now();
}

async function waitJob(kind: string): Promise<boolean> {
	for (;;) {
		await sleepMs(1500);
		const { jobs: list } = await api<{ jobs: ApiJob[] }>('/jobs');
		const j = list.find((x) => x.kind === kind);
		if (j && j.status !== 'running') return j.status === 'done';
	}
}

function wireHeadless(): void {
	headless.installVersion = async (version: string) => {
		try {
			await api('/headless/install', { method: 'POST', json: { version } });
			await refreshJobs();
			const ok = await waitJob('install');
			await refreshHeadless();
			return ok ? (headless.installs.find((i) => i.version === version) ?? null) : null;
		} catch (e) {
			report(e);
			return null;
		}
	};
	headless.remove = (id: number) => {
		const i = headless.install(id);
		if (!i) return false;
		api(`/headless/${encodeURIComponent(i.version)}`, { method: 'DELETE' })
			.then(refreshHeadless)
			.catch(report);
		headless.installs = headless.installs.filter((x) => x.id !== id);
		return true;
	};
	const putBranch = (branch: string, body: Record<string, unknown>) =>
		api(`/headless/branches/${encodeURIComponent(branch)}`, { method: 'PUT', json: body }).then(refreshHeadless);
	headless.pin = async (branch: string, version: string) => {
		try {
			if (!headless.installs.some((i) => i.version === version)) {
				const installed = await headless.installVersion(version);
				if (!installed) return { ok: false as const, saves: [] };
			}
			await putBranch(branch, { pinned: version });
			const running = server.state !== 'stopped' && server.installVersion?.startsWith(`${branch}.`) && server.installVersion !== version;
			return { ok: true as const, applied: running ? ('next_start' as const) : ('now' as const) };
		} catch (e) {
			report(e);
			return { ok: false as const, saves: saves.list.filter((s) => s.branch === branch && compareVersions(s.gameVersion, version) > 0) };
		}
	};
	headless.unpin = (branch: string) => {
		putBranch(branch, { pinned: null }).catch(report);
	};
	headless.setChannel = (branch: string, channel) => {
		putBranch(branch, { experimental: channel === 'experimental' }).catch(report);
	};
	headless.switchNow = async (branch: string) => {
		try {
			await api(`/headless/branches/${encodeURIComponent(branch)}/switch`, { method: 'POST', json: { when_empty: false } });
			await refreshAll();
			return true;
		} catch (e) {
			return report(e);
		}
	};
	headless.scheduleWhenEmpty = async (branch: string) => {
		try {
			const { result } = await api<{ result: 'done' | 'scheduled' }>(`/headless/branches/${encodeURIComponent(branch)}/switch`, {
				method: 'POST',
				json: { when_empty: true }
			});
			await refreshHeadless();
			return result;
		} catch (e) {
			report(e);
			return 'scheduled' as const;
		}
	};
	headless.cancelScheduled = (branch: string) => {
		api(`/headless/branches/${encodeURIComponent(branch)}/switch`, { method: 'DELETE' }).then(refreshHeadless).catch(report);
	};
	headless.canDelete = (i: HeadlessInstall) => !(server.installVersion === i.version && server.state !== 'stopped');
	headless.check = async () => {
		headless.checking = true;
		try {
			await loadCatalog();
			await refreshHeadless();
		} catch (e) {
			report(e);
		}
		headless.checking = false;
		return headless.sortedBranches.map((b) => ({ branch: b.branch, result: 'up_to_date' as const, version: headless.current(b.branch)?.version }));
	};
}


/* ------------------------------------------------------------------ paramètres et comptes */

interface ApiGame {
	name: string;
	description: string;
	tags: string[];
	max_players: number;
	visibility_public: boolean;
	visibility_lan: boolean;
	game_password: string;
	require_user_verification: boolean;
	autosave_interval: number;
	autosave_slots: number;
	autosave_only_on_server: boolean;
	non_blocking_saving: boolean;
	auto_pause: boolean;
	only_admins_can_pause_the_game: boolean;
	port: number;
	afk_autokick_interval: number;
	max_upload_in_kilobytes_per_second: number;
	allow_commands: string;
}
interface ApiSettings {
	factorio_username: string;
	factorio_token_set: boolean;
	game: ApiGame;
	public_url: string;
	game_host: string;
	discord: {
		configured: boolean;
		url_masked: string | null;
		locale: string;
		events: Record<string, boolean>;
		last_test: { at: number; ok: boolean; error: string } | null;
		updated_at: number | null;
		updated_by: string | null;
	};
	shutdown: {
		stop_timeout_s: number;
		default_delay_s: number;
		default_message: string;
		auto_restart: boolean;
		auto_restart_max: number;
		auto_restart_window_min: number;
	};
	schedule_defaults: { enabled_for_new_saves: boolean; every_h: number; keep: number };
}

function toDiscord(st: ApiSettings, base: DiscordSettings): DiscordSettings {
	const d = st.discord;
	return {
		...base,
		configured: d.configured,
		urlMasked: d.url_masked,
		locale: d.locale === 'en' ? 'en' : 'fr',
		events: { ...base.events, ...d.events } as DiscordSettings['events'],
		lastTest: d.last_test ? { at: d.last_test.at * 1000, ok: d.last_test.ok, errorCode: d.last_test.ok ? undefined : d.last_test.error } : null,
		updatedAt: d.updated_at ? d.updated_at * 1000 : null,
		updatedBy: d.updated_by
	};
}

function toShutdown(st: ApiSettings, base: ShutdownSettings): ShutdownSettings {
	const x = st.shutdown;
	return {
		...base,
		stopTimeoutS: x.stop_timeout_s,
		defaultDelayS: x.default_delay_s,
		defaultMessage: x.default_message,
		autoRestart: x.auto_restart,
		autoRestartMax: x.auto_restart_max,
		autoRestartWindowMin: x.auto_restart_window_min,
		hostGraceS: x.stop_timeout_s + base.hostMarginS + 15,
		timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
	};
}

/** URL publique effective : réglée par l'admin, sinon l'adresse vue par le navigateur. */
function publicUrlOf(st: ApiSettings): string {
	return st.public_url || window.location.origin;
}

function gameHostOf(st: ApiSettings): string {
	if (st.game_host) return st.game_host;
	try {
		return new URL(publicUrlOf(st)).hostname;
	} catch {
		return window.location.hostname;
	}
}

function toNetwork(st: ApiSettings): NetworkSettings {
	return {
		publicUrl: publicUrlOf(st),
		gameHost: gameHostOf(st),
		gamePort: st.game.port ?? 34197,
		publicListen: '0.0.0.0:8080',
		adminListen: '0.0.0.0:8080',
		adminListenSource: 'config',
		trustedProxies: [],
		allowInsecureAdmin: false,
		tlsMode: 'off',
		tlsDomains: [],
		tlsEmail: '',
		tlsListen: '',
		tlsCert: '',
		tlsKey: '',
		publishInMatchmaking: false,
		restartRequired: false
	};
}

let apiGame: ApiGame | null = null;

function credStatus(st: ApiSettings, kind: 'portal' | 'game'): CredentialStatus {
	const ok = st.factorio_token_set;
	return {
		kind,
		configured: ok,
		mode: ok ? 'token' : null,
		username: st.factorio_username || null,
		sameAsPortal: kind === 'game',
		verifyStatus: ok ? 'ok' : 'never',
		verifiedAt: null,
		verifyError: null,
		tokenObtainedAt: null,
		updatedAt: null,
		updatedBy: null
	};
}

function applyServerConfig(st: ApiSettings): void {
	const g = st.game;
	liveData.tick++;
	Object.assign(SERVER, {
		name: g.name,
		description: g.description,
		tags: g.tags,
		publicUrl: publicUrlOf(st),
		gameHost: gameHostOf(st),
		gamePort: g.port,
		maxPlayers: g.max_players,
		visibility: { public: g.visibility_public, lan: g.visibility_lan },
		hasGamePassword: g.game_password.length > 0,
		autosaveIntervalMin: g.autosave_interval,
		autosaveSlots: g.autosave_slots,
		autoPause: g.auto_pause,
		stopTimeoutS: st.shutdown.stop_timeout_s,
		hostStopGraceS: st.shutdown.stop_timeout_s + 30,
		credentials: {
			portal: { configured: st.factorio_token_set, username: st.factorio_username, mode: 'token' },
			factorio: { configured: st.factorio_token_set, username: st.factorio_username, mode: 'token' }
		}
	});
}

function applySettings(st: ApiSettings, bundle: SettingsBundle): SettingsBundle {
	apiGame = st.game;
	applyServerConfig(st);
	const g = st.game;
	bundle.game = {
		...bundle.game,
		name: g.name,
		description: g.description,
		tags: g.tags,
		visibilityPublic: g.visibility_public,
		visibilityLan: g.visibility_lan,
		maxPlayers: g.max_players,
		requireUserVerification: g.require_user_verification,
		autoPause: g.auto_pause,
		onlyAdminsCanPause: g.only_admins_can_pause_the_game,
		afkAutokickMin: g.afk_autokick_interval ?? 0,
		maxUploadKbps: g.max_upload_in_kilobytes_per_second ?? 0,
		allowCommands: (['admins-only', 'true', 'false'].includes(g.allow_commands) ? g.allow_commands : 'admins-only') as AllowCommands
	};
	bundle.gamePassword = { set: g.game_password.length > 0, updatedAt: null, updatedBy: null };
	bundle.saving = {
		...bundle.saving,
		autosaveIntervalMin: g.autosave_interval,
		autosaveSlots: g.autosave_slots,
		autosaveOnlyOnServer: g.autosave_only_on_server,
		nonBlockingSaving: g.non_blocking_saving,
		scheduled: {
			...bundle.saving.scheduled,
			enabledForNewSaves: st.schedule_defaults.enabled_for_new_saves,
			intervalH: st.schedule_defaults.every_h,
			retention: st.schedule_defaults.keep
		}
	};
	bundle.discord = toDiscord(st, bundle.discord);
	bundle.shutdown = toShutdown(st, bundle.shutdown);
	bundle.credentials = { portal: credStatus(st, 'portal'), game: credStatus(st, 'game') };
	bundle.network = toNetwork(st);
	return bundle;
}

async function putGameFields(patch: Partial<ApiGame>): Promise<ApiSettings> {
	if (!apiGame) apiGame = (await api<ApiSettings>('/settings')).game;
	return api<ApiSettings & { applied?: { live: number; restart_when_empty: boolean } }>('/settings', {
		method: 'PUT',
		json: { game: { ...apiGame, ...patch } }
	}).then((st) => {
		apiGame = st.game;
		// Partie lancée : réglages appliqués par RCON, ou au prochain redémarrage sans joueur.
		if (st.applied?.live) toast.info(t('live.appliedLive'));
		if (st.applied?.restart_when_empty) toast.info(t('live.restartWhenEmpty'));
		return st;
	});
}

function wireSettings(): void {
	const mockLoad = settingsApi.load.bind(settingsApi);
	settingsApi.load = async () => applySettings(await api<ApiSettings>('/settings'), await mockLoad());
	settingsApi.putGame = async (game: UiGame) => {
		await putGameFields({
			name: game.name.trim(),
			description: game.description,
			tags: game.tags.map((x) => x.trim()).filter(Boolean),
			visibility_public: game.visibilityPublic,
			visibility_lan: game.visibilityLan,
			max_players: game.maxPlayers,
			require_user_verification: game.requireUserVerification,
			auto_pause: game.autoPause,
			only_admins_can_pause_the_game: game.onlyAdminsCanPause,
			afk_autokick_interval: game.afkAutokickMin,
			max_upload_in_kilobytes_per_second: game.maxUploadKbps,
			allow_commands: game.allowCommands
		});
		return game;
	};
	settingsApi.putGamePassword = async (password: string) => {
		await putGameFields({ game_password: password });
		return { set: password.length > 0, updatedAt: Date.now(), updatedBy: session.account?.username ?? null };
	};
	settingsApi.putSaving = async (saving) => {
		await putGameFields({
			autosave_interval: saving.autosaveIntervalMin,
			autosave_slots: saving.autosaveSlots,
			autosave_only_on_server: saving.autosaveOnlyOnServer,
			non_blocking_saving: saving.nonBlockingSaving
		});
		await api('/settings', {
			method: 'PUT',
			json: {
				schedule_defaults: {
					enabled_for_new_saves: saving.scheduled.enabledForNewSaves,
					every_h: saving.scheduled.intervalH,
					keep: saving.scheduled.retention
				}
			}
		});
		return saving;
	};
	let discordBase: DiscordSettings | null = null;
	settingsApi.putDiscord = async (input) => {
		const st = await api<ApiSettings>('/settings', {
			method: 'PUT',
			json: { discord: { url: input.url === null ? undefined : input.url, locale: input.locale, events: input.events } }
		});
		discordBase ??= (await settingsApi.load()).discord;
		return toDiscord(st, discordBase);
	};
	settingsApi.testDiscord = async () => {
		try {
			await api('/settings/discord/test', { method: 'POST' });
		} catch {
			// L'échec est enregistré côté serveur (dernier test) : on le relit.
		}
		const st = await api<ApiSettings>('/settings');
		discordBase ??= (await settingsApi.load()).discord;
		return toDiscord(st, discordBase);
	};
	settingsApi.putShutdown = async (sd) => {
		const st = await api<ApiSettings>('/settings', {
			method: 'PUT',
			json: {
				shutdown: {
					stop_timeout_s: sd.stopTimeoutS,
					default_delay_s: sd.defaultDelayS,
					default_message: sd.defaultMessage,
					auto_restart: sd.autoRestart,
					auto_restart_max: sd.autoRestartMax,
					auto_restart_window_min: sd.autoRestartWindowMin
				}
			}
		});
		applyServerConfig(st);
		return toShutdown(st, sd);
	};
	settingsApi.putCredentials = async (kind, input, onStep) => {
		onStep?.('connecting');
		const body =
			input.mode === 'token'
				? { factorio_username: input.username.trim(), factorio_token: input.secret.trim() }
				: { factorio_username: input.username.trim(), factorio_password: input.secret };
		const st = await api<ApiSettings>('/settings', { method: 'PUT', json: body });
		onStep?.('encrypting');
		return { ...credStatus(st, kind), mode: input.mode, verifiedAt: Date.now() };
	};
	settingsApi.putNetwork = async (n: NetworkSettings) => {
		const url = n.publicUrl.trim().replace(/\/+$/, '');
		const host = n.gameHost.trim();
		const st = await api<ApiSettings>('/settings', {
			method: 'PUT',
			json: { public_url: url === window.location.origin ? '' : url, game_host: host === new URL(url).hostname ? '' : host }
		});
		applyServerConfig(st);
		return toNetwork(st);
	};
	settingsApi.verifyCredentials = async (kind) => credStatus(await api<ApiSettings>('/settings'), kind);
	settingsApi.setGameSameAsPortal = async () => credStatus(await api<ApiSettings>('/settings'), 'game');

	let names: string[] = [];
	const rowsOf = (list: ApiAccount[]): AccountRow[] => {
		names = list.map((a) => a.username);
		const owners = list.filter((a) => a.role === 'owner').length;
		return list.map((a, i) => ({ ...toAccount(a), id: i + 1, lastLoginAt: null, sessions: 0, lastOwner: a.role === 'owner' && owners === 1 }));
	};
	accountsApi.list = async () => {
		const { accounts } = await api<{ accounts: ApiAccount[] }>('/accounts');
		const rows = rowsOf(accounts);
		const me = rows.find((r) => r.username === session.account?.username);
		if (me && session.account) session.account.id = me.id;
		return { accounts: rows, sessions: [], meId: me?.id ?? null };
	};
	accountsApi.create = async (input) => {
		await api('/accounts', { method: 'POST', json: { username: input.username.trim(), password: input.password, role: input.role } });
		const { accounts } = await accountsApi.list();
		return accounts.find((a) => a.username === input.username.trim())!;
	};
	accountsApi.remove = async (id: number) => {
		const name = names[id - 1];
		if (name) await api(`/accounts/${encodeURIComponent(name)}`, { method: 'DELETE' });
	};
	accountsApi.mySessions = async () => ({ sessions: [], currentId: null, passwordChangedAt: null });
}


/* ------------------------------------------------------------------ journal */

interface ApiAudit {
	id: number;
	at: number;
	user: string | null;
	action: string;
	target: string;
	details: Record<string, unknown> | null;
}

const AUDIT_MAP: Record<string, [AuditAction, AuditEntry['targetKind'], Record<string, string>?]> = {
	'auth.login': ['auth.login', 'account'],
	'server.start': ['server.start', 'save'],
	'server.stop': ['server.stop', 'server'],
	'server.restart': ['server.restart', 'server'],
	'save.upload': ['save.upload', 'save'],
	'save.create': ['save.upload', 'save'],
	'save.delete': ['save.delete', 'save'],
	'pack.change': ['pack.change', 'pack'],
	'mod.upload': ['mod.upload', 'mod'],
	'mod.delete': ['mod.delete', 'mod'],
	'headless.install': ['headless.install', 'headless'],
	'headless.uninstall': ['headless.install', 'headless', { deleted: 'true' }],
	'settings.update': ['settings.update', 'settings'],
	'account.create': ['account.create', 'account'],
	'account.delete': ['account.update', 'account', { deleted: 'true' }],
	'player.admins.add': ['player.promote', 'player'],
	'player.admins.remove': ['player.demote', 'player'],
	'player.bans.add': ['player.ban', 'player'],
	'player.bans.remove': ['player.unban', 'player'],
	'player.whitelist.add': ['player.whitelist_add', 'player'],
	'player.whitelist.remove': ['player.whitelist_remove', 'player'],
	'player.whitelist.toggle': ['settings.update', 'settings']
};

function toAudit(e: ApiAudit): AuditEntry {
	let [action, kind, extra] = AUDIT_MAP[e.action] ?? (['settings.update', 'server'] as [AuditAction, AuditEntry['targetKind']]);
	if (e.action === 'server.command') {
		action = /^\/(c|command|sc|silent-command|mc|measured-command) /.test(e.target) ? 'console.lua' : 'console.command';
		kind = 'server';
	}
	const details: Record<string, string> = { ...(extra ?? {}) };
	for (const [k, v] of Object.entries(e.details ?? {})) details[k] = typeof v === 'string' ? v : JSON.stringify(v);
	if (e.action === 'server.command') details.command = e.target;
	return { id: e.id, at: e.at * 1000, account: e.user, ip: '', action, targetKind: kind, targetId: e.target || undefined, details };
}

async function refreshAudit(): Promise<void> {
	if (!session.can('settings.manage')) return;
	const { entries } = await api<{ entries: ApiAudit[] }>('/audit');
	audit.items = entries.map(toAudit);
}


/* ------------------------------------------------------------------ joueurs */

interface ApiListed {
	username: string;
	at: number;
	by: string | null;
	reason?: string;
}
interface ApiPlayers {
	known: { username: string; first_seen: number; last_seen: number; sessions: number; playtime: number; online: boolean }[];
	lists: { admins: ApiListed[]; bans: ApiListed[]; whitelist: ApiListed[]; whitelist_enabled: boolean };
}

const LIST_KIND: Record<PlayerListKind, 'admins' | 'bans' | 'whitelist'> = { admin: 'admins', ban: 'bans', whitelist: 'whitelist' };

function applyLists(lists: ApiPlayers['lists']): void {
	const of = (kind: PlayerListKind, l: ApiListed[]): PlayerListEntry[] =>
		l.map((e) => ({ kind, username: e.username, reason: e.reason || undefined, addedAt: e.at * 1000, addedBy: e.by ?? '' }));
	players.entries = [...of('admin', lists.admins), ...of('whitelist', lists.whitelist), ...of('ban', lists.bans)];
	players.whitelistEnabled = lists.whitelist_enabled;
}

async function refreshPlayers(): Promise<void> {
	const p = await api<ApiPlayers>('/players');
	players.known = p.known.map((k) => ({
		username: k.username,
		firstSeen: k.first_seen * 1000,
		lastSeen: k.last_seen * 1000,
		playTimeS: k.playtime,
		sessions: k.sessions
	}));
	players.sessions = [];
	applyLists(p.lists);
}

async function listOp(kind: PlayerListKind, op: 'add' | 'remove', username: string, reason = ''): Promise<'rcon' | 'next_start'> {
	const r = await api<{ applied: 'rcon' | 'next_start'; lists: ApiPlayers['lists'] }>('/players/list', {
		method: 'POST',
		json: { kind: LIST_KIND[kind], op, username, reason }
	});
	applyLists(r.lists);
	return r.applied;
}

function wirePlayers(): void {
	players.add = async (kind, rawName, rawReason = '') => {
		const error = players.validate(kind, rawName, rawReason);
		if (error) return { ok: false, error };
		try {
			return { ok: true, applied: await listOp(kind, 'add', sanitizeName(rawName), sanitizeReason(rawReason)) };
		} catch (e) {
			report(e);
			return { ok: false, error: 'forbidden' };
		}
	};
	players.remove = async (kind, usernames) => {
		let applied: 'rcon' | 'next_start' = 'next_start';
		let count = 0;
		for (const u of usernames) {
			try {
				applied = await listOp(kind, 'remove', u);
				count++;
			} catch (e) {
				report(e);
			}
		}
		return { count, applied };
	};
	players.importMany = async (kind, items) => {
		let applied: 'rcon' | 'next_start' = 'next_start';
		for (const i of items) {
			try {
				applied = await listOp(kind, 'add', i.username, i.reason);
			} catch (e) {
				report(e);
			}
		}
		return applied;
	};
	players.setWhitelistEnabled = async (value: boolean) => {
		try {
			const r = await api<{ lists: ApiPlayers['lists'] }>('/players/whitelist', { method: 'PUT', json: { enabled: value } });
			applyLists(r.lists);
		} catch (e) {
			report(e);
		}
	};
	server.kick = (username: string, reason = '') => {
		void api('/console', { method: 'POST', json: { command: `/kick ${username} ${reason}`.trim() } }).catch(report);
	};
	server.ban = (username: string, reason = '') => {
		void listOp('ban', 'add', username, reason).catch(report);
	};
}


/* ------------------------------------------------------------------ dépôt de mods */

interface ApiRepoMod {
	name: string;
	version: string;
	title: string;
	author: string;
	description: string;
	factorio_version: string;
	dependencies: string[];
	size: number;
	sha1: string;
	added_at: number;
	refs: { save_id: string; save_name: string }[];
	distributed: boolean;
	serve_public: boolean;
	license_ack: boolean;
}

/** SHA-1 des zips du dépôt, par « nom@version ». */
const repoSha = new Map<string, string>();
let repoRefs = new Map<string, ApiRepoMod>();

function isPatchVersion(v: string): boolean {
	return Number(v.split('.').at(-1)) >= 65000;
}

function toRepoFile(m: ApiRepoMod): RepoFile {
	return {
		sha1: m.sha1,
		name: m.name,
		title: m.title || m.name,
		author: m.author,
		version: m.version,
		size: m.size,
		origin: isPatchVersion(m.version) ? 'patched' : 'portal',
		portalStatus: 'unknown',
		portalCheckedAt: 0,
		factorioVersion: m.factorio_version,
		licenseId: '',
		licenseTitle: '',
		redistributable: true,
		servePublic: m.serve_public,
		licenseAck: m.license_ack ? { by: '—', at: 0 } : undefined,
		addedAt: m.added_at * 1000,
		addedBy: null,
		summary: m.description,
		dependencies: m.dependencies,
		revisionRefs: []
	};
}

async function refreshRepo(): Promise<void> {
	const { mods } = await api<{ mods: ApiRepoMod[] }>('/repo');
	repoSha.clear();
	for (const m of mods) repoSha.set(`${m.name}@${m.version}`, m.sha1);
	repoRefs = new Map(mods.map((m) => [m.sha1, m]));
	repository.files = mods.map(toRepoFile);
	fill(core.MOD_FILES, mods.map(toRepoFile) as ModFile[]);
	liveData.tick++;
	repository.packs = saves.packs;
	repository.requests = [];
}

/** Envoie un zip au dépôt (patché sous `patchVersion` si donné) ; renvoie le fichier ajouté. */
export async function uploadModFile(file: File, patchVersion: string | null): Promise<RepoFile | null> {
	const form = new FormData();
	form.append('file', file);
	try {
		const q = patchVersion ? `?patch_version=${encodeURIComponent(patchVersion)}` : '';
		const r = await api<{ name: string; version: string }>(`/mods${q}`, { method: 'POST', body: form });
		await refreshRepo();
		await refreshSaves();
		return repository.files.find((f) => f.name === r.name && f.version === r.version) ?? null;
	} catch (e) {
		report(e);
		return null;
	}
}

/** Liste voulue des mods d'une save, pour PUT /saves/{id}/mods. */
function wantedOf(saveId: string): { name: string; version: string; enabled: boolean }[] {
	const s = apiSaves.find((x) => x.id === saveId);
	return (s?.mods ?? []).map((m) => ({ name: m.name, version: m.replacement ?? m.version, enabled: m.enabled }));
}

export async function putSaveMods(saveId: string, mods: { name: string; version: string; enabled: boolean }[]): Promise<boolean> {
	try {
		await api(`/saves/${saveId}/mods`, { method: 'PUT', json: mods });
		await refreshSaves();
		return true;
	} catch (e) {
		return report(e);
	}
}

/** Active ou désactive les DLC d'une save (entrées intégrées de sa liste de mods). */
/** Historique des ressources échantillonné par le manager (une mesure par minute, 7 jours). */
export async function fetchMetrics(range: 'day' | 'week'): Promise<MetricsPoint[]> {
	const r = await api<{ samples: { at: number; cpu: number; cpu_game: number; ram: number; players: number; disk_free: number }[] }>(
		`/metrics?range=${range}`
	);
	return r.samples.map((s) => ({
		at: s.at * 1000,
		cpu: s.cpu,
		cpuGame: s.cpu_game,
		ram: s.ram,
		ups: null,
		players: s.players,
		diskFreeData: s.disk_free,
		diskFreeBackups: s.disk_free
	}));
}

export async function setSaveDlc(saveId: string, dlc: Record<BuiltinMod, boolean>): Promise<boolean> {
	const s = apiSaves.find((x) => x.id === saveId);
	if (!s) return false;
	const list = wantedOf(saveId);
	for (const b of BUILTINS) {
		const m = list.find((x) => x.name === b);
		if (m) m.enabled = dlc[b];
		else if (dlc[b]) list.push({ name: b, version: s.game_version, enabled: true });
	}
	return putSaveMods(saveId, list);
}

function wireRepository(): void {
	repository.refs = (file: RepoFile) => {
		const refs = repoRefs.get(file.sha1)?.refs ?? [];
		const packs = refs.map((r) => ({ id: packId(r.save_id), name: r.save_name, enabled: true, pinned: true, revision: 1 }));
		return { packs, revisions: [], lastRuns: [], backups: 0, total: packs.length };
	};
	repository.distributedNow = (file: RepoFile) => !!repoRefs.get(file.sha1)?.distributed;
	repository.graceRemaining = () => 0;
	const repoPost = async (file: RepoFile, what: string, json?: unknown) => {
		try {
			await api(`/repo/${encodeURIComponent(file.name)}/${encodeURIComponent(file.version)}/${what}`, { method: 'POST', json });
			await refreshRepo();
		} catch (e) {
			report(e);
		}
	};
	repository.setServePublic = async (sha1: string, value: boolean) => {
		const f = repository.get(sha1);
		if (f) await repoPost(f, 'public', { serve: value });
	};
	repository.acknowledgeLicense = async (sha1: string) => {
		const f = repository.get(sha1);
		if (f) await repoPost(f, 'ack');
	};
	packStore.acknowledge = (sha1: string) => {
		const f = repository.get(sha1);
		packStore.acks = { ...packStore.acks, [sha1]: { by: session.account?.username ?? '—', at: Date.now() } };
		if (f) void repoPost(f, 'ack');
	};
	repository.issues = () => [];
	repository.remove = async (sha1s: string[]) => {
		let n = 0;
		for (const sha1 of sha1s) {
			const f = repository.get(sha1);
			if (!f) continue;
			try {
				await api(`/repo/${encodeURIComponent(f.name)}/${encodeURIComponent(f.version)}`, { method: 'DELETE' });
				n++;
			} catch (e) {
				report(e);
			}
		}
		await refreshRepo();
		return n;
	};
	repository.replaceInPacks = async (file: RepoFile, packIds: string[]) => {
		for (const id of packIds) {
			const saveId = id.replace(/^save-/, '');
			const wanted = wantedOf(saveId).map((m) => (m.name === file.name ? { ...m, version: file.version } : m));
			await putSaveMods(saveId, wanted);
		}
		await refreshRepo();
	};
}


/* ------------------------------------------------------------------ données de la maquette */

/** Compteur réactif : les calculs qui lisent les tableaux de la maquette se refont à chaque synchro. */
export const liveData = $state({ tick: 0 });

/** Remplace le contenu d'un tableau de la maquette (les modules le lisent par référence). */
function fill<T>(target: readonly T[], items: T[]): void {
	(target as T[]).splice(0, target.length, ...items);
}

/** Vide les données fictives qu'aucun écran branché ne doit plus montrer. */
function clearMock(): void {
	for (const arr of [
		core.ACCOUNTS,
		core.HEADLESS_INSTALLS,
		core.BRANCHES,
		core.MOD_FILES,
		core.PACKS,
		core.PACK_REVISIONS,
		core.SAVES,
		core.SAVE_RESOLUTIONS,
		core.SAVE_LAST_RUNS,
		core.KNOWN_PLAYERS,
		core.PLAYER_LISTS,
		core.INITIAL_ONLINE,
		core.PLAYER_SESSIONS,
		core.JOBS,
		core.UPDATE_PROPOSALS,
		core.AUDIT_LOG,
		CATALOG,
		PORTAL_ONLY_MODS,
		PORTAL_STATUS_CHANGES,
		EXTRA_MOD_FILES,
		OLDER_AUDIT,
		PORTAL_MODS
	] as unknown[][]) {
		fill(arr, []);
	}
	CHANGELOGS.clear();
}

/* ------------------------------------------------------------------ portail */

const searched = new Set<string>();
const loadedMods = new Set<string>();

function seedPortalMod(m: { name: string; title: string; owner: string; summary: string }): void {
	if (PORTAL_ONLY_MODS.some((x) => x.name === m.name)) return;
	(PORTAL_ONLY_MODS as (typeof PORTAL_ONLY_MODS)[number][]).push({
		name: m.name,
		title: m.title || m.name,
		author: m.owner,
		summary: m.summary,
		licenseId: '',
		licenseTitle: '',
		redistributable: true
	});
}

let searchTimer: ReturnType<typeof setTimeout> | null = null;

function portalSearch(query: string, branch: string): void {
	const key = `${branch}|${query.trim().toLowerCase()}`;
	if (searched.has(key)) return;
	if (searchTimer) clearTimeout(searchTimer);
	searchTimer = setTimeout(async () => {
		searched.add(key);
		try {
			const { results } = await api<{ results: { name: string; title: string; owner: string; summary: string; latest_version: string | null; factorio_version: string | null }[] }>(
				`/portal/search?q=${encodeURIComponent(query.trim())}&branch=${encodeURIComponent(branch)}`
			);
			for (const r of results) {
				seedPortalMod(r);
				if (!PORTAL_MODS.some((p) => p.name === r.name)) {
					PORTAL_MODS.push({
						name: r.name,
						title: r.title || r.name,
						author: r.owner,
						summary: r.summary,
						downloads: 0,
						releases: r.latest_version ? [{ version: r.latest_version, factorioVersion: r.factorio_version ?? '2.0', releasedAt: 0, size: 0, dependencies: [] }] : []
					});
				}
				if (r.latest_version && !CATALOG.some((c) => c.name === r.name && c.version === r.latest_version)) {
					CATALOG.push({ name: r.name, version: r.latest_version, releasedAt: 0, size: 0, factorio: r.factorio_version ?? undefined });
				}
			}
			liveData.tick++;
		} catch {
			searched.delete(key);
		}
	}, 300);
}

function portalVersions(name: string): void {
	if (loadedMods.has(name) || BUILTINS.includes(name as BuiltinMod) || name === 'base') return;
	loadedMods.add(name);
	void api<{
		name: string;
		title: string;
		owner: string;
		summary: string;
		releases: { version: string; factorio_version: string; released_at: string; dependencies: string[] }[];
	}>(`/portal/mods/${encodeURIComponent(name)}`)
		.then((m) => {
			seedPortalMod(m);
			for (const r of m.releases) {
				const existing = CATALOG.find((c) => c.name === name && c.version === r.version);
				const seed = { name, version: r.version, releasedAt: Date.parse(r.released_at) || 0, size: 0, deps: r.dependencies, factorio: r.factorio_version };
				if (existing) Object.assign(existing, seed);
				else CATALOG.push(seed);
			}
			const pm: PortalMod = {
				name,
				title: m.title || name,
				author: m.owner,
				summary: m.summary,
				downloads: 0,
				releases: m.releases
					.map((r) => ({ version: r.version, factorioVersion: r.factorio_version, releasedAt: Date.parse(r.released_at) || 0, size: 0, dependencies: r.dependencies }))
					.sort((a, b) => compareVersions(b.version, a.version))
			};
			const i = PORTAL_MODS.findIndex((p) => p.name === name);
			if (i >= 0) PORTAL_MODS[i] = pm;
			else PORTAL_MODS.push(pm);
			liveData.tick++;
		})
		.catch(() => undefined);
}

/* ------------------------------------------------------------------ modpacks et mises à jour */

interface ApiUpdate {
	save_id: string;
	save_name: string;
	name: string;
	from: string;
	to: string;
	released_at: string;
	dependencies: string[];
}

/** Changelog publié d'un mod entre deux versions (portail, chargé à la demande). */
export async function fetchChangelog(name: string, from: string | null, to: string): Promise<ChangelogEntry[]> {
	const q = new URLSearchParams({ to });
	if (from) q.set('from', from);
	const { entries } = await api<{ entries: ChangelogEntry[] }>(`/portal/mods/${encodeURIComponent(name)}/changelog?${q}`);
	return entries;
}

export async function checkUpdates(): Promise<number> {
	const { updates, checked_at } = await api<{ updates: ApiUpdate[]; checked_at: number }>('/updates');
	const dismissed = new Set(packStore.proposals.filter((p) => p.status === 'dismissed').map((p) => `${p.packId}|${p.name}|${p.toVersion}`));
	const list: UpdateProposal[] = updates.map((u, i) => ({
		id: i + 1,
		createdAt: (Date.parse(u.released_at) || checked_at * 1000) as number,
		packId: packId(u.save_id),
		name: u.name,
		fromVersion: u.from,
		toVersion: u.to,
		important: false,
		newDeps: [],
		replacesPatch: isPatchVersion(u.from),
		status: dismissed.has(`${packId(u.save_id)}|${u.name}|${u.to}`) ? 'dismissed' : 'open',
		changelog: []
	}));
	const fresh = list.filter((p) => !packStore.proposals.some((x) => x.packId === p.packId && x.name === p.name && x.toVersion === p.toVersion)).length;
	packStore.proposals = list;
	packStore.lastCheckAt = checked_at * 1000;
	return fresh;
}

function wirePacks(): void {
	packStore.revisions = [];
	packStore.proposals = [];
	const unsupported = async (): Promise<never> => {
		const e = new ApiError(400, 'chaque save a son propre modpack : modifiez-le depuis la save');
		report(e);
		throw e;
	};
	packStore.create = unsupported;
	packStore.importPack = unsupported;
	packStore.duplicate = unsupported;
	packStore.share = unsupported;
	packStore.remove = async () => false;
	packStore.updateMeta = async (id, patch) => {
		await saves.rename(id.replace(/^save-/, ''), patch.name);
	};
	packStore.apply = async (id: string, _preview, after: PackMod[]) => {
		const saveId = id.replace(/^save-/, '');
		// Tous les mods intégrés de la save (base, core, recycler, DLC), pas seulement les DLC affichés.
		const builtinNames = new Set((apiSaves.find((x) => x.id === saveId)?.mods ?? []).filter((m) => m.status === 'builtin' || m.name === 'base').map((m) => m.name));
		const builtins = wantedOf(saveId).filter((m) => builtinNames.has(m.name));
		const mods = [...builtins, ...after.map((m) => ({ name: m.name, version: m.version, enabled: m.enabled }))];
		if (!(await putSaveMods(saveId, mods))) throw new Error('apply.failed');
		packStore.discardDraft(id);
		await refreshRepo();
		return packStore.get(id)?.revision ?? 1;
	};
	packStore.checkNow = async () => {
		try {
			return await checkUpdates();
		} catch (e) {
			report(e);
			return 0;
		}
	};
}

/** Détecte un fmm-server ; s'il répond, bascule l'interface en mode live. */
export async function initLive(): Promise<void> {
	let s: ApiSession;
	try {
		const res = await fetch('/api/session', { credentials: 'same-origin' });
		if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return;
		s = await res.json();
		if (typeof s.setup_needed !== 'boolean') return;
	} catch {
		return;
	}
	mode.live = true;
	mode.saveLookup = (id) => saves.list.find((x) => x.id === id);
	live.enabled = true;
	live.version = s.version;
	jobs.items = [];
	server.logs = [];
	server.events = [];
	server.metrics = [];
	server.online = [];
	server.state = 'stopped';
	server.activeSaveId = null;
	saves.list = [];
	saves.packs = [];
	saves.rows = [];
	saves.files = [];
	session.setupDone = !s.setup_needed;
	session.account = s.user ? toAccount(s.user) : null;
	wire();
	wireHeadless();
	wireSettings();
	wirePlayers();
	wireRepository();
	wirePacks();
	clearMock();
	portalHooks.track = () => void liveData.tick;
	portalHooks.search = portalSearch;
	portalHooks.versions = portalVersions;
	// Le serveur tient le journal : les entrées simulées des écrans sont ignorées.
	audit.items = [];
	audit.record = (action) => ({ id: 0, at: Date.now(), account: session.account?.username ?? null, ip: '', action });
	resetServerConfig();
	if (session.account) {
		await loadServerConfig();
		startPolling();
	}
}

/** Nom du serveur, URL publique... avant le premier affichage des écrans. */
async function loadServerConfig(): Promise<void> {
	if (session.can('settings.manage')) await api<ApiSettings>('/settings').then(applyServerConfig).catch(() => undefined);
	else await api<{ server: string }>('/public/modpack').then((m) => (SERVER.name = m.server)).catch(() => undefined);
}

/** Efface la configuration fictive de la maquette (remplie ensuite par le serveur). */
function resetServerConfig(): void {
	Object.assign(SERVER, {
		name: '',
		description: '',
		tags: [],
		publicUrl: window.location.origin,
		gameHost: window.location.hostname,
		gamePort: 34197,
		maxPlayers: 0,
		hasGamePassword: false,
		credentials: {
			portal: { configured: false, username: null, mode: null },
			factorio: { configured: false, username: null, mode: null }
		},
		discord: { configured: false, locale: 'fr' }
	});
}
