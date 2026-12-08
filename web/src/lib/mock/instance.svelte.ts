/**
 * Instance Factorio simulée (acteur superviseur, PLAN.md §5.1). Une seule partie active.
 *
 * État réactif : `server.state`, `server.activeSave`, `server.uptimeS`, `server.online`,
 * `server.metrics`, `server.logs`, `server.events`, `server.countdown`, `server.busyJob`.
 * Actions (toutes async, avec faux délais et tâche visible dans l'écran Tâches) :
 * `start()`, `stop({ delayS, message })`, `restart({ delayS, message })`, `saveNow()`,
 * `activate(saveId, { delayS, message })`, `sendCommand(cmd)`, `kick()`, `ban()`.
 */
import { mode } from '#lib/api/mode.ts';
import { formatBytes, t } from '#lib/i18n/index.ts';
import { clock } from '#lib/clock.svelte.ts';
import type { LogLevel, LogLine } from '#lib/ui/types.ts';
import { audit } from './audit.svelte.ts';
import {
	BRANCHES,
	HEADLESS_INSTALLS,
	INITIAL_ACTIVE_SAVE_ID,
	INITIAL_ONLINE,
	KNOWN_PLAYERS,
	PLAYER_LISTS,
	SERVER,
	packById,
	saveById
} from './core.ts';
import { jobs } from './jobs.svelte.ts';
import { session } from './session.svelte.ts';
import type {
	I18nMessage,
	InstanceState,
	Job,
	MetricsPoint,
	OnlinePlayer,
	Save,
	ServerEvent,
	ServerEventKind
} from './types.ts';
import { ago, drift, pick, sleep } from './util.ts';

const GiB = 1024 ** 3;
const METRIC_INTERVAL_MS = 5000;
const METRIC_POINTS = 120;
const MAX_LOGS = 600;
const MAX_EVENTS = 60;

export interface StopOptions {
	/** Compte à rebours avant l'arrêt (s). */
	delayS?: number;
	/** Message envoyé dans le chat du jeu avant l'arrêt. */
	message?: string;
}

export type CommandResult =
	| { ok: true; lines: string[] }
	| { ok: false; error: 'console.forbidden' | 'instance.not_running'; lines?: string[] };

const CHAT_SAMPLES = [
	'qui a encore mis des splitters partout ?',
	'il manque du cuivre sur la ligne 3',
	'je pars sur Vulcanus, quelqu’un vient ?',
	'les biters attaquent le mur nord',
	'nouvelle usine de modules terminée',
	'gg pour la fusée !',
	'je refais les gares de la base principale',
	'attention, je coupe le courant 2 min'
];

const ADMIN_NAMES = new Set(PLAYER_LISTS.filter((p) => p.kind === 'admin').map((p) => p.username));

function stamp(at: number): string {
	return new Date(at).toISOString().replace('T', ' ').slice(0, 19);
}

function seedMetrics(): MetricsPoint[] {
	const out: MetricsPoint[] = [];
	let cpu = 34;
	let cpuGame = 22;
	let ram = 5.6 * GiB;
	let ups = 60;
	const now = Date.now();
	for (let i = METRIC_POINTS - 1; i >= 0; i--) {
		cpu = drift(cpu, 34, 9, 8, 96);
		cpuGame = drift(cpuGame, 22, 6, 4, 90);
		ram = drift(ram, 5.8 * GiB, 0.05 * GiB, 4.8 * GiB, 9 * GiB);
		ups = i % 37 === 3 ? 53 : drift(ups, 60, 1.2, 40, 60);
		out.push({
			at: now - i * METRIC_INTERVAL_MS,
			cpu,
			cpuGame,
			ram,
			ups: Math.round(ups * 10) / 10,
			players: INITIAL_ONLINE.length,
			diskFreeData: SERVER.disks.data.total - SERVER.disks.data.used,
			diskFreeBackups: SERVER.disks.backups.total - SERVER.disks.backups.used
		});
	}
	return out;
}

function seedLogs(save: Save | undefined, version: string, startedAt: number): LogLine[] {
	const lines: [number, LogLevel, string][] = [];
	const t0 = startedAt;
	const at = (s: number) => t0 + s * 1000;
	lines.push([at(0), 'info', `   0.000 ${stamp(t0)}; Factorio ${version} (build 81234, linux64, headless, space-age)`]);
	lines.push([at(0.05), 'info', '   0.045 Operating system: Linux (Docker, kernel 6.8.0-49-generic)']);
	lines.push([at(0.1), 'info', `   0.061 Program arguments: "--start-server" "/data/saves/${save?.id ?? '?'}/saves/_autosave3.zip" "--server-settings" "…/server-settings.json"`]);
	lines.push([at(0.5), 'info', '   0.512 Loading mod core 0.0.0 (data.lua)']);
	lines.push([at(1.2), 'info', `   1.203 Loading mod base ${version} (data.lua)`]);
	const pack = packById(save?.packId);
	let s = 1.4;
	for (const m of pack?.mods.filter((m) => m.enabled) ?? []) {
		s += 0.21;
		lines.push([at(s), 'info', `   ${s.toFixed(3)} Loading mod ${m.name} ${m.version} (data.lua)`]);
	}
	lines.push([at(s + 2), 'info', `  ${(s + 2).toFixed(3)} Checksum for core: 3264152014`]);
	for (const m of pack?.mods.filter((m) => m.enabled).slice(0, 6) ?? []) {
		lines.push([at(s + 2.1), 'debug', `Checksum of ${m.name}: ${(m.name.length * 179424673) % 4294967291}`]);
	}
	lines.push([at(s + 9), 'info', `  ${(s + 9).toFixed(3)} Info ServerMultiplayerManager.cpp: Hosting game at IP ADDR:({0.0.0.0:${SERVER.gamePort}})`]);
	lines.push([at(s + 9.1), 'info', `  ${(s + 9.1).toFixed(3)} Info RemoteCommandProcessor.cpp: Starting RCON interface at IP ADDR:({127.0.0.1:27841})`]);
	lines.push([at(s + 9.2), 'system', 'changing state from(CreatingGame) to(InGame)']);
	lines.push([ago({ h: 1, m: 2 }), 'info', 'Info AppManagerStates.cpp: Saving game as /data/saves/…/saves/_autosave2.zip']);
	lines.push([ago({ h: 1, m: 2 }) + 3200, 'info', 'Info AppManagerStates.cpp: Saving finished']);
	lines.push([ago({ h: 7, m: 1 }), 'error', '[fmm] Scheduled save failed: not enough free space on /backups (9.6 GiB free, 12.1 GiB needed)']);
	for (const p of INITIAL_ONLINE) {
		lines.push([ago({ m: p.minutesAgo }), 'join', `[JOIN] ${p.username} joined the game`]);
	}
	lines.push([ago({ m: 40 }), 'chat', '[CHAT] Kraken: qui vient m’aider sur Gleba ?']);
	lines.push([ago({ m: 31 }), 'chat', '[CHAT] TheoBuilder: j’arrive après les trains']);
	lines.push([ago({ m: 18 }), 'warn', 'Warning: Script @__cybersyn__/scripts/main.lua: mod is disabled, skipping event registration']);
	lines.push([ago({ m: 6 }), 'info', 'Info AppManagerStates.cpp: Saving game as /data/saves/…/saves/_autosave3.zip']);
	lines.push([ago({ m: 6 }) + 2900, 'info', 'Info AppManagerStates.cpp: Saving finished']);
	return lines
		.sort((a, b) => a[0] - b[0])
		.map(([at, level, text], i) => ({ id: i + 1, at, level, text }));
}

function seedEvents(save: Save | undefined): ServerEvent[] {
	const list: [number, ServerEventKind, I18nMessage][] = [
		[save?.lastStarted ?? ago({ d: 2 }), 'start', { key: 'common.events.serverStarted', params: { save: save?.name ?? '' } }],
		[ago({ h: 7, m: 9 }), 'updates', { key: 'common.events.updatesProposed', params: { count: 6 } }],
		[ago({ h: 7, m: 9 }), 'mod_vanished', { key: 'common.events.modVanished', params: { mod: 'loader-redux-classic' } }],
		[ago({ h: 7, m: 1 }), 'backup_failed', { key: 'common.events.backupFailed', params: { reason: 'scheduled', error: 'backup.disk_full' } }],
		[ago({ h: 3 }), 'headless', { key: 'common.events.headlessPending', params: { version: '2.1.26' } }],
		[ago({ h: 1, m: 1 }), 'backup', { key: 'common.events.backupDone', params: { reason: 'scheduled', size: 171 * 1024 ** 2 } }],
		[ago({ m: 6 }), 'autosave', { key: 'common.events.autosave' }]
	];
	for (const p of INITIAL_ONLINE) {
		list.push([ago({ m: p.minutesAgo }), 'join', { key: 'common.events.playerJoined', params: { player: p.username } }]);
	}
	return list
		.sort((a, b) => b[0] - a[0])
		.map(([at, kind, message], i) => ({ id: i + 1, at, kind, message }));
}

class ServerSim {
	state = $state<InstanceState>('running');
	activeSaveId = $state<string | null>(INITIAL_ACTIVE_SAVE_ID);
	/** Version du headless qui fait tourner la partie (celle que les joueurs doivent avoir). */
	installVersion = $state('2.1.25');
	startedAt = $state<number | null>(saveById(INITIAL_ACTIVE_SAVE_ID)?.lastStarted ?? Date.now());
	online = $state<OnlinePlayer[]>(
		INITIAL_ONLINE.map((p) => ({ username: p.username, joinedAt: ago({ m: p.minutesAgo }), admin: ADMIN_NAMES.has(p.username) }))
	);
	metrics = $state<MetricsPoint[]>(seedMetrics());
	logs = $state<LogLine[]>(seedLogs(saveById(INITIAL_ACTIVE_SAVE_ID), '2.1.25', saveById(INITIAL_ACTIVE_SAVE_ID)?.lastStarted ?? Date.now()));
	events = $state<ServerEvent[]>(seedEvents(saveById(INITIAL_ACTIVE_SAVE_ID)));
	/** Secondes restantes avant l'arrêt (compte à rebours en cours), sinon null. */
	countdown = $state<number | null>(null);
	/** Faux si le format de `/time` n'est pas exploitable (UPS « indisponible »). */
	upsAvailable = $state(true);
	lastExitCode = $state<number | null>(null);

	#logId = 10_000;
	#eventId = 10_000;
	#ticks = 0;

	constructor() {
		if (typeof window !== 'undefined') setInterval(() => !mode.live && this.#tick(), METRIC_INTERVAL_MS);
	}

	/* ---------------------------------------------------------- lecture */

	get activeSave(): Save | undefined {
		return mode.live ? mode.saveLookup(this.activeSaveId) : saveById(this.activeSaveId);
	}

	get isRunning(): boolean {
		return this.state === 'running' || this.state === 'saving';
	}

	/** Durée de fonctionnement (s), réactive via l'horloge partagée. */
	get uptimeS(): number {
		return this.isRunning && this.startedAt ? Math.max(0, (clock.now - this.startedAt) / 1000) : 0;
	}

	/** Tâche qui occupe l'instance (boutons de pilotage désactivés). */
	get busyJob(): Job | undefined {
		return jobs.instanceJob;
	}

	get latestMetrics(): MetricsPoint | undefined {
		return this.metrics[this.metrics.length - 1];
	}

	/** La partie en cours est distribuée aux joueurs (manifeste public) seulement si elle tourne. */
	get distributed(): boolean {
		return this.isRunning && !!this.activeSaveId;
	}

	/* ---------------------------------------------------------- journal */

	log(level: LogLevel, text: string, source?: string): void {
		this.logs.push({ id: ++this.#logId, at: Date.now(), level, text, source });
		if (this.logs.length > MAX_LOGS) this.logs.splice(0, this.logs.length - MAX_LOGS);
	}

	event(kind: ServerEventKind, message: I18nMessage): void {
		this.events.unshift({ id: ++this.#eventId, at: Date.now(), kind, message });
		if (this.events.length > MAX_EVENTS) this.events.length = MAX_EVENTS;
	}

	/* ---------------------------------------------------------- pilotage */

	#installFor(save: Save | undefined): string {
		const branch = BRANCHES.find((b) => b.branch === save?.branch);
		const install = HEADLESS_INSTALLS.find((i) => i.id === branch?.currentInstallId);
		return install?.version ?? this.installVersion;
	}

	async #startSequence(jobId: string): Promise<void> {
		const save = this.activeSave;
		const version = this.#installFor(save);
		this.state = 'starting';
		jobs.progress(jobId, 10, { key: 'common.jobSteps.preflight' });
		await sleep(700);
		jobs.progress(jobId, 25, { key: 'common.jobSteps.buildingMods' });
		await sleep(700);
		jobs.progress(jobId, 45, { key: 'common.jobSteps.launching', params: { version } });
		this.installVersion = version;
		this.log('info', `   0.000 ${stamp(Date.now())}; Factorio ${version} (build 81234, linux64, headless, space-age)`);
		for (const m of packById(save?.packId)?.mods.filter((x) => x.enabled).slice(0, 5) ?? []) {
			await sleep(120);
			this.log('info', `Loading mod ${m.name} ${m.version} (data.lua)`);
		}
		jobs.progress(jobId, 75, { key: 'common.jobSteps.waitingHosting' });
		await sleep(900);
		this.log('info', `Info ServerMultiplayerManager.cpp: Hosting game at IP ADDR:({0.0.0.0:${SERVER.gamePort}})`);
		jobs.progress(jobId, 90, { key: 'common.jobSteps.waitingRcon' });
		await sleep(500);
		this.log('info', 'Info RemoteCommandProcessor.cpp: Starting RCON interface at IP ADDR:({127.0.0.1:27841})');
		this.log('system', 'changing state from(CreatingGame) to(InGame)');
		this.state = 'running';
		this.startedAt = Date.now();
		this.event('start', { key: 'common.events.serverStarted', params: { save: save?.name ?? '' } });
	}

	async #stopSequence(jobId: string, options: StopOptions): Promise<void> {
		const delay = Math.max(0, Math.round(options.delayS ?? 0));
		if (options.message?.trim()) {
			jobs.progress(jobId, 5, { key: 'common.jobSteps.chatMessage' });
			this.log('chat', `[CHAT] <server>: ${options.message.trim().slice(0, 200)}`);
		}
		for (let left = delay; left > 0; left--) {
			this.countdown = left;
			jobs.progress(jobId, Math.round(5 + ((delay - left) / delay) * 45), {
				key: 'common.jobSteps.countdown',
				params: { seconds: left }
			});
			await sleep(1000);
		}
		this.countdown = null;
		this.state = 'stopping';
		jobs.progress(jobId, 60, { key: 'common.jobSteps.stopping' });
		this.log('system', 'Received SIGINT, shutting down');
		await sleep(600);
		this.state = 'saving';
		jobs.progress(jobId, 75, { key: 'common.jobSteps.saving' });
		this.log('info', 'Info AppManagerStates.cpp: Saving game as /data/saves/…/saves/_autosave4.zip');
		await sleep(1400);
		this.log('info', 'Info AppManagerStates.cpp: Saving finished');
		for (const p of this.online) this.log('leave', `[LEAVE] ${p.username} left the game`);
		this.online = [];
		jobs.progress(jobId, 95, { key: 'common.jobSteps.readingHeader' });
		await sleep(400);
		this.log('system', 'Goodbye');
		this.state = 'stopped';
		this.startedAt = null;
		this.lastExitCode = 0;
	}

	async start(): Promise<boolean> {
		if (this.busyJob || (this.state !== 'stopped' && this.state !== 'crashed')) return false;
		const id = jobs.create('start', { target: this.activeSave?.name, holdsInstance: true });
		await this.#startSequence(id);
		jobs.finish(id);
		audit.record('server.start', { kind: 'save', id: this.activeSave?.slug ?? '' });
		return true;
	}

	async stop(options: StopOptions = {}): Promise<boolean> {
		if (this.busyJob || this.state !== 'running') return false;
		const id = jobs.create('stop', { target: this.activeSave?.name, holdsInstance: true });
		await this.#stopSequence(id, options);
		jobs.finish(id);
		this.event('stop', { key: 'common.events.serverStopped' });
		audit.record('server.stop', { kind: 'save', id: this.activeSave?.slug ?? '' }, options.delayS ? { delay: String(options.delayS) } : undefined);
		return true;
	}

	async restart(options: StopOptions = {}): Promise<boolean> {
		if (this.busyJob || this.state !== 'running') return false;
		const id = jobs.create('restart', { target: this.activeSave?.name, holdsInstance: true });
		await this.#stopSequence(id, options);
		await this.#startSequence(id);
		jobs.finish(id);
		this.event('restart', { key: 'common.events.serverRestarted' });
		audit.record('server.restart', { kind: 'save', id: this.activeSave?.slug ?? '' });
		return true;
	}

	/** `/server-save` : sauvegarde immédiate sans arrêter la partie. */
	async saveNow(): Promise<boolean> {
		if (this.busyJob || this.state !== 'running') return false;
		const id = jobs.create('backup', { target: this.activeSave?.name, holdsInstance: true });
		this.state = 'saving';
		jobs.progress(id, 30, { key: 'common.jobSteps.saving' });
		this.log('command', '> /server-save');
		this.log('info', 'Info AppManagerStates.cpp: Saving game as /data/saves/…/saves/main.zip');
		await sleep(1500);
		this.log('info', 'Info AppManagerStates.cpp: Saving finished');
		jobs.progress(id, 70, { key: 'common.jobSteps.copying' });
		await sleep(900);
		jobs.progress(id, 90, { key: 'common.jobSteps.verifying' });
		await sleep(500);
		this.state = 'running';
		jobs.finish(id);
		this.event('backup', { key: 'common.events.backupDone', params: { reason: 'manual', size: 187 * 1024 ** 2 } });
		audit.record('backup.create', { kind: 'backup', id: this.activeSave?.slug ?? '' }, { reason: 'manual' });
		return true;
	}

	/** Active une autre save : arrêt propre de la partie en cours si besoin, puis démarrage. */
	async activate(saveId: string, options: StopOptions = {}): Promise<boolean> {
		const target = saveById(saveId);
		if (!target || target.status !== 'ready' || this.busyJob) return false;
		const id = jobs.create('activate', { target: target.name, holdsInstance: true });
		if (this.state === 'running') await this.#stopSequence(id, options);
		this.activeSaveId = target.id;
		this.event('activate', { key: 'common.events.saveActivated', params: { save: target.name } });
		await this.#startSequence(id);
		jobs.finish(id);
		audit.record('save.activate', { kind: 'save', id: target.slug });
		return true;
	}

	/** Démo : simule un plantage du headless. */
	simulateCrash(code = 139): void {
		if (this.state !== 'running') return;
		this.log('error', `Error: process exited with code ${code} (SIGSEGV)`);
		this.online = [];
		this.state = 'crashed';
		this.startedAt = null;
		this.lastExitCode = code;
		this.event('crash', { key: 'common.events.serverCrashed', params: { code } });
	}

	/* ---------------------------------------------------------- console */

	/**
	 * Envoie une commande RCON simulée. Les modérateurs n'ont droit qu'à la liste d'autorisations
	 * (PLAN.md §5.10) ; les commandes Lua exigent le rôle admin.
	 */
	async sendCommand(raw: string): Promise<CommandResult> {
		const command = raw.trim().replace(/[\r\n\u0000-\u001f]/g, '');
		if (!command) return { ok: true, lines: [] };
		if (!this.isRunning) return { ok: false, error: 'instance.not_running' };
		const name = command.startsWith('/') ? command.split(/\s+/)[0].toLowerCase() : '';
		const allowed = ['', '/players', '/kick', '/ban', '/unban', '/bans', '/whitelist', '/server-save', '/time', '/version', '/admins'];
		if (!session.can('console.all') && !allowed.includes(name)) {
			this.log('command', `> ${command}`, session.account?.username);
			return { ok: false, error: 'console.forbidden' };
		}
		this.log('command', `> ${command}`, session.account?.username);
		await sleep(250);
		let lines: string[];
		switch (name) {
			case '':
				this.log('chat', `[CHAT] <server>: ${command}`);
				lines = [];
				break;
			case '/players':
				lines = [
					`Players (${KNOWN_PLAYERS.length}):`,
					...KNOWN_PLAYERS.map((p) => `  ${p.username}${this.online.some((o) => o.username === p.username) ? ' (online)' : ''}`)
				];
				break;
			case '/time':
				lines = [this.isRunning ? `${Math.floor(this.uptimeS / 3600)} hours, ${Math.floor((this.uptimeS % 3600) / 60)} minutes and ${Math.floor(this.uptimeS % 60)} seconds` : ''];
				break;
			case '/version':
				lines = [this.installVersion];
				break;
			case '/admins':
				lines = [];
				break;
			case '/c':
			case '/command':
			case '/sc':
			case '/silent-command':
				lines = command.includes('print') ? ['42'] : [];
				audit.record('console.lua', { kind: 'server', id: 'console' }, { command });
				break;
			default:
				lines = [];
		}
		for (const line of lines) if (line) this.log('info', line);
		if (name !== '' && !name.startsWith('/c') && !name.startsWith('/sc') && !name.startsWith('/silent')) {
			audit.record('console.command', { kind: 'server', id: 'console' }, { command });
		}
		return { ok: true, lines };
	}

	kick(username: string, reason = ''): void {
		this.#leave(username);
		this.log('system', `[KICK] ${username} was kicked by ${session.account?.username ?? 'server'}. Reason: ${reason}`);
		audit.record('player.kick', { kind: 'player', id: username }, reason ? { reason } : undefined);
	}

	ban(username: string, reason = ''): void {
		this.#leave(username);
		this.log('system', `[BAN] ${username} was banned by ${session.account?.username ?? 'server'}. Reason: ${reason}`);
		audit.record('player.ban', { kind: 'player', id: username }, reason ? { reason } : undefined);
	}

	#leave(username: string) {
		if (!this.online.some((p) => p.username === username)) return;
		this.online = this.online.filter((p) => p.username !== username);
		this.log('leave', `[LEAVE] ${username} left the game`);
		this.event('leave', { key: 'common.events.playerLeft', params: { player: username } });
	}

	/* ---------------------------------------------------------- simulation */

	#tick(): void {
		this.#ticks++;
		const last = this.latestMetrics;
		const running = this.isRunning;
		const players = this.online.length;
		const point: MetricsPoint = {
			at: Date.now(),
			cpu: drift(last?.cpu ?? 30, running ? 28 + players * 2.5 : 3, running ? 9 : 1.5, 1, 99),
			cpuGame: running ? drift(last?.cpuGame ?? 20, 16 + players * 2, 6, 2, 95) : 0,
			ram: running ? drift(last?.ram || 5.6 * GiB, 5.7 * GiB + players * 0.08 * GiB, 0.06 * GiB, 3 * GiB, 12 * GiB) : 0,
			ups: running && this.upsAvailable ? Math.round(drift(last?.ups ?? 60, Math.random() < 0.06 ? 50 : 60, 1.5, 30, 60) * 10) / 10 : null,
			players,
			diskFreeData: drift(last?.diskFreeData ?? 54 * GiB, 54 * GiB, 0.02 * GiB, 40 * GiB, 60 * GiB),
			diskFreeBackups: drift(last?.diskFreeBackups ?? 10 * GiB, 10 * GiB, 0.01 * GiB, 8 * GiB, 12 * GiB)
		};
		this.metrics.push(point);
		if (this.metrics.length > METRIC_POINTS) this.metrics.splice(0, this.metrics.length - METRIC_POINTS);

		if (this.state !== 'running') return;

		// Arrivées et départs de joueurs.
		const roll = Math.random();
		if (roll < 0.05 && this.online.length < 9) {
			const candidates = KNOWN_PLAYERS.filter(
				(p) => p.username !== 'GriefKing' && !this.online.some((o) => o.username === p.username)
			);
			if (candidates.length) {
				const p = pick(candidates);
				this.online = [...this.online, { username: p.username, joinedAt: Date.now(), admin: ADMIN_NAMES.has(p.username) }];
				this.log('join', `[JOIN] ${p.username} joined the game`);
				this.event('join', { key: 'common.events.playerJoined', params: { player: p.username } });
			}
		} else if (roll > 0.96 && this.online.length > 1) {
			this.#leave(pick(this.online).username);
		}

		// Chat et sauvegardes automatiques.
		if (Math.random() < 0.12 && this.online.length) {
			this.log('chat', `[CHAT] ${pick(this.online).username}: ${pick(CHAT_SAMPLES)}`);
		}
		if (this.#ticks % 36 === 0) {
			this.log('info', 'Info AppManagerStates.cpp: Saving game as /data/saves/…/saves/_autosave1.zip');
			setTimeout(() => this.log('info', 'Info AppManagerStates.cpp: Saving finished'), 2500);
			this.event('autosave', { key: 'common.events.autosave' });
		}
	}
}

export const server = new ServerSim();

/** Message de chat par défaut proposé avant un arrêt ou un redémarrage. */
export function defaultStopMessage(kind: 'stop' | 'restart', delayS: number): string {
	return t(kind === 'stop' ? 'common.chat.stopIn' : 'common.chat.restartIn', { seconds: delayS });
}

/** Texte traduit d'un événement serveur (les codes de raison et d'erreur sont traduits aussi). */
export function eventText(event: ServerEvent): string {
	const params: Record<string, string | number> = { ...event.message.params };
	if (typeof params.reason === 'string') params.reason = t(`common.backupReason.${params.reason}`);
	if (typeof params.size === 'number') params.size = formatBytes(params.size);
	if (typeof params.error === 'string') params.error = t(`common.errors.${params.error}`, { free: formatBytes(9.6 * GiB), needed: formatBytes(12.1 * GiB) });
	return t(event.message.key, params);
}
