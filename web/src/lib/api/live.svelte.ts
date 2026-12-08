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
import type { Account, BuiltinMod, InstanceState, Job, JobKind, Pack, Role, Save, SaveResolution } from '#lib/mock/types.ts';
import type { LogLevel } from '#lib/ui/types.ts';
import type { SaveFile } from '#lib/mock/saves.ts';
import { SERVER } from '#lib/mock/core.ts';
import { RELEASES, builtinsOf, compareVersions, type ReleaseInfo } from '#lib/mock/partie-headless-copies.ts';
import { headless } from '../../routes/(app)/headless/headless.svelte.ts';
import type { BranchState, HeadlessInstall } from '#lib/mock/types.ts';
import { accountsApi, settingsApi, type AccountRow, type CredentialStatus, type GameSettings as UiGame, type SettingsBundle } from '#lib/mock/parametres-comptes.ts';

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
}
interface ApiAutosave {
	file: string;
	size: number;
	modified: number;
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
	host: { mem_total: number; cores: number };
	disk: { total: number; free: number } | null;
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
}
interface ApiLog {
	seq: number;
	at: number;
	kind: 'log' | 'chat' | 'join' | 'leave' | 'error' | 'manager';
	text: string;
}

/* ------------------------------------------------------------------ conversions */

export const live = $state({ enabled: false, version: '', error: '' });

const BUILTINS: BuiltinMod[] = ['space-age', 'quality', 'elevated-rails'];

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
	const names = new Set(s.mods.map((m) => m.name));
	const blocked = s.mods.some((m) => m.status === 'not_found' || m.status === 'error');
	return {
		id: s.id,
		slug: s.id,
		name: s.name,
		branch: s.branch,
		gameVersion: s.game_version,
		packId: packId(s.id),
		settingsSha1: null,
		builtins: Object.fromEntries(BUILTINS.map((b) => [b, names.has(b)])) as Record<BuiltinMod, boolean>,
		status: s.ready ? 'ready' : blocked ? 'needs_mods' : 'needs_mods',
		size: s.size,
		fileSha256: '',
		createdAt: s.uploaded_at * 1000,
		lastStarted: s.last_played ? s.last_played * 1000 : null,
		playTimeS: 0,
		serverSettingsOverride: null,
		headerMods: s.mods.map((m) => ({ name: m.name, version: m.version, crc: m.crc }))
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
			.map((m) => ({ name: m.name, version: m.replacement ?? m.version, sha1: null, enabled: true, pinned: true }))
	};
}

function toRow(s: ApiSave, m: ApiSaveMod, downloading: boolean) {
	let status: SaveResolution['status'];
	switch (m.status) {
		case 'present':
			status = m.replacement ? 'accepted' : 'found';
			break;
		case 'missing':
			status = 'downloading';
			break;
		case 'not_found':
			status = m.suggestion ? 'nearest_proposed' : 'mod_deleted';
			break;
		default:
			status = 'version_deleted';
	}
	return {
		saveId: s.id,
		name: m.name,
		wantedVersion: m.version,
		wantedCrc: m.crc,
		status,
		proposedVersion: m.suggestion,
		proposedSource: m.suggestion ? ('portal' as const) : undefined,
		original: status,
		originalProposal: m.suggestion ? { version: m.suggestion, source: 'portal' as const } : undefined,
		finalVersion: m.replacement,
		via: m.replacement ? ('nearest' as const) : undefined,
		downloadFailed: m.status === 'error' || (m.status === 'missing' && !downloading)
	};
}

function toFile(s: ApiSave, a: ApiAutosave): SaveFile {
	const slot = Number(/_autosave(\d+)/.exec(a.file)?.[1] ?? 0) || undefined;
	return {
		id: `${s.id}:${a.file}`,
		saveId: s.id,
		kind: 'autosave',
		file: a.file,
		slot,
		createdAt: a.modified * 1000,
		size: a.size,
		gameVersion: s.game_version,
		packRevision: 1,
		by: null,
		status: 'ok',
		kept: false
	};
}

const JOB_KINDS: Record<string, JobKind> = {
	start: 'start',
	resolve: 'download_mods',
	install: 'install_headless'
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
	server.online = g.players.map((u) => known.get(u) ?? { username: u, joinedAt: Date.now(), admin: false });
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
	if (st.disk) {
		for (const d of [SERVER.disks.data, SERVER.disks.backups]) {
			d.total = st.disk.total;
			d.used = st.disk.total - st.disk.free;
		}
	}
}

async function refreshJobs(): Promise<void> {
	const { jobs: list } = await api<{ jobs: ApiJob[] }>('/jobs');
	jobs.items = list.map(toJob);
}

async function refreshSaves(): Promise<void> {
	const { saves: list } = await api<{ saves: ApiSave[] }>('/saves');
	apiSaves = list;
	const downloading = jobs.items.some((j) => j.kind === 'download_mods' && j.status === 'running');
	saves.list = list.map(toSave);
	saves.packs = list.map(toPack);
	saves.rows = list.flatMap((s) => s.mods.filter((m) => m.status !== 'builtin').map((m) => toRow(s, m, downloading)));
	const details = await Promise.all(
		list.map((s) => api<{ autosaves: ApiAutosave[] }>(`/saves/${s.id}`).then((d) => d.autosaves.map((a) => toFile(s, a))).catch(() => []))
	);
	saves.files = details.flat();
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
	safe(() => loadCatalog().then(refreshHeadless))();
	timers = [setInterval(safe(refreshStatus), 2000), setInterval(safe(refreshJobs), 2000), setInterval(safe(refreshSaves), 4000)];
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
			session.account = toAccount(r.user);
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
			startPolling();
			return { ok: true };
		} catch {
			return { ok: false, error: 'setup.invalid_token' };
		}
	};

	server.start = async () => {
		const id = server.activeSaveId;
		if (!id) return false;
		try {
			await api('/game/start', { method: 'POST', json: { save_id: id } });
			await refreshAll();
			return true;
		} catch (e) {
			return report(e);
		}
	};
	server.stop = async (options: StopOptions = {}) => {
		try {
			await countdown(options);
			await api('/game/stop', { method: 'POST' });
			await refreshStatus();
			return true;
		} catch (e) {
			return report(e);
		}
	};
	server.restart = async (options: StopOptions = {}) => {
		try {
			await countdown(options);
			await api('/game/restart', { method: 'POST' });
			await refreshStatus();
			return true;
		} catch (e) {
			return report(e);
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
			return report(e);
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
		api(`/saves/${saveId}/resolve`, { method: 'POST' }).then(refreshJobs).catch(report);
	};
	saves.acceptNearest = async (saveId: string, name: string) => {
		const version = apiSaves.find((s) => s.id === saveId)?.mods.find((m) => m.name === name)?.suggestion;
		if (!version) return;
		await api(`/saves/${saveId}/mods/${encodeURIComponent(name)}`, { method: 'POST', json: { replacement: version } });
		await refreshSaves();
	};
	saves.undo = (saveId: string, name: string) => {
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
		api(`/saves/${saveId}`, { method: 'PATCH', json: { name } }).then(refreshSaves).catch(report);
	};
	saves.delete = (saveId: string) => {
		api(`/saves/${saveId}`, { method: 'DELETE' }).then(refreshSaves).catch(report);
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
	versions: { version: string; branch: string; installed: boolean }[];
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
		releasedAt: 0
	}));
	const target = RELEASES as ReleaseInfo[];
	target.splice(0, target.length, ...list);
}

async function refreshHeadless(): Promise<void> {
	const { installed } = await api<{ installed: ApiInstalled[] }>('/headless');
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
	for (const i of [...installs].sort((a, b) => compareVersions(b.version, a.version))) {
		if (branches.some((b) => b.branch === i.branch)) continue;
		const latest = RELEASES.find((r) => r.branch === i.branch && r.channel === 'stable')?.version ?? i.version;
		branches.push({ branch: i.branch, channel: 'stable', currentInstallId: i.id, pendingInstallId: null, pinnedVersion: null, latestAvailable: latest });
	}
	headless.installs = installs;
	headless.branches = branches;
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
}
interface ApiSettings {
	factorio_username: string;
	factorio_token_set: boolean;
	game: ApiGame;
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
	Object.assign(SERVER, {
		name: g.name,
		description: g.description,
		tags: g.tags,
		publicUrl: location.origin,
		gameHost: location.hostname,
		gamePort: g.port,
		maxPlayers: g.max_players,
		visibility: { public: g.visibility_public, lan: g.visibility_lan },
		hasGamePassword: g.game_password.length > 0,
		autosaveIntervalMin: g.autosave_interval,
		autosaveSlots: g.autosave_slots,
		autoPause: g.auto_pause,
		stopTimeoutS: 180,
		hostStopGraceS: 180,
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
		onlyAdminsCanPause: g.only_admins_can_pause_the_game
	};
	bundle.gamePassword = { set: g.game_password.length > 0, updatedAt: null, updatedBy: null };
	bundle.saving = {
		...bundle.saving,
		autosaveIntervalMin: g.autosave_interval,
		autosaveSlots: g.autosave_slots,
		autosaveOnlyOnServer: g.autosave_only_on_server,
		nonBlockingSaving: g.non_blocking_saving
	};
	bundle.credentials = { portal: credStatus(st, 'portal'), game: credStatus(st, 'game') };
	return bundle;
}

async function putGameFields(patch: Partial<ApiGame>): Promise<ApiSettings> {
	if (!apiGame) apiGame = (await api<ApiSettings>('/settings')).game;
	return api<ApiSettings>('/settings', { method: 'PUT', json: { game: { ...apiGame, ...patch } } }).then((st) => {
		apiGame = st.game;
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
			only_admins_can_pause_the_game: game.onlyAdminsCanPause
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
		return saving;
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
	if (session.account) {
		startPolling();
	}
}
