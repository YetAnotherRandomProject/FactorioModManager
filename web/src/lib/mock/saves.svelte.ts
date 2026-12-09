/**
 * État simulé des écrans Saves : liste des saves (copie de `core.ts`), envois et analyses,
 * lignes de résolution (`save_resolutions`), packs figés créés, sauvegardes de chaque save
 * (autosaves natives, manuelles, planifiées, de sécurité) et leur planification.
 *
 * Les actions longues passent par `jobs`, les actions d'admin par `audit`. La partie en cours
 * reste pilotée par `server` (instance.svelte.ts) : ce store ne fait que s'y référer.
 */
import { mode } from '#lib/api/mode.ts';
import { formatBytes } from '#lib/i18n/index.ts';
import { audit } from './audit.svelte.ts';
import { PACKS, SAVES, SAVE_RESOLUTIONS, modFile } from './core.ts';
import { server } from './instance.svelte.ts';
import { jobs } from './jobs.svelte.ts';
import {
	BLOCKING,
	EXPERIMENTAL_VERSION,
	NEAREST,
	SCENARIO_BUILTINS,
	SCENARIO_MODS,
	SCENARIO_VERSION,
	SCHEDULE_DEFAULTS,
	SEED_SCHEDULES,
	UNSUPPORTED_VERSION,
	autosaveConfig,
	branchOf,
	effectiveSchedule,
	nextScheduledRun,
	detectScenario,
	enabledBuiltins,
	installFor,
	licenseOf,
	migrationPlan,
	readZipInfo,
	replaceDiff,
	saveFileName,
	seedAutosaves,
	seedSaveFiles,
	sha1For,
	slugify,
	type License,
	type MigrationLine,
	type OverrideValue,
	type SafetyReason,
	type SaveFile,
	type SaveFileKind,
	type SaveSchedule,
	type ScheduleRules
} from './saves.ts';
import type {
	Branch,
	BuiltinMod,
	Pack,
	PackMod,
	ResolutionStatus,
	Save,
	SaveResolution
} from './types.ts';
import { session } from './session.svelte.ts';
import { MINUTE, ago, fakeCrc, fakeHash, latency, sleep, ulid } from './util.ts';

/** Comment une ligne a été résolue (affiché dans l'assistant). */
export type ResolvedVia = 'nearest' | 'serve_as_is' | 'patched' | 'portal' | 'upload' | 'accept_crc' | 'download';

export interface ResolutionRow extends SaveResolution {
	/** Statut avant l'action de l'admin (pour annuler). */
	original: ResolutionStatus;
	originalProposal?: { version?: string; source?: 'portal' | 'repository' };
	via?: ResolvedVia;
	/** Version finalement retenue (voisine acceptée, version patchée). */
	finalVersion?: string;
	fileName?: string;
	patchNote?: string;
	license?: License;
	licenseAck?: boolean;
	servePublic?: boolean;
	/** Tâche de téléchargement en cours. */
	jobId?: string;
	downloadFailed?: boolean;
}

export type SettingsChoice = 'existing' | 'upload' | 'header' | 'sync' | 'defaults';

export interface AnalysisState {
	settingsChoice: SettingsChoice | null;
	settingsFile?: string;
	syncChecked: boolean;
	/** Mods qui passeront en `crc_mismatch` à la mesure. */
	crcPending: string[];
	crcMeasured: boolean;
}

export interface UploadProgress {
	saveId: string;
	jobId: string;
	fileName: string;
}

export interface UploadInput {
	file: File;
	settingsFile?: File | null;
	name: string;
}

export interface UploadHooks {
	/** Demande la confirmation d'installer un headless expérimental. */
	confirmExperimental: (version: string) => Promise<boolean>;
	/** Appelé à la fin de l'analyse (save `needs_mods` ou `ready`). */
	onAnalyzed?: (saveId: string) => void;
}

export interface SettingsMeta {
	size: number;
	at: number;
	source: 'upload' | 'header' | 'sync';
	by: string | null;
}

const KiB = 1024;
const DOWNLOAD_JOB_ID = '01JFJOB0000000000000000001';

function rowFrom(res: SaveResolution, extra: Partial<ResolutionRow> = {}): ResolutionRow {
	return {
		...res,
		original: res.status,
		originalProposal: res.proposedVersion ? { version: res.proposedVersion, source: res.proposedSource } : undefined,
		license: licenseOf(res.name),
		...extra
	};
}

class SavesStore {
	list = $state<Save[]>(structuredClone(SAVES as Save[]));
	packs = $state<Pack[]>(structuredClone(PACKS as Pack[]));
	/** Sauvegardes de toutes les saves (autosaves comprises). */
	files = $state<SaveFile[]>(initialFiles());
	schedules = $state<Record<string, SaveSchedule>>(structuredClone(SEED_SCHEDULES));
	/** Réglages par défaut des sauvegardes planifiées (Paramètres). */
	scheduleDefaults = $state<ScheduleRules>(structuredClone(SCHEDULE_DEFAULTS));
	rows = $state<ResolutionRow[]>(
		(SAVE_RESOLUTIONS as SaveResolution[]).map((r) =>
			rowFrom(structuredClone(r), r.status === 'downloading' ? { jobId: DOWNLOAD_JOB_ID } : {})
		)
	);
	analysis = $state<Record<string, AnalysisState>>({});
	uploads = $state<UploadProgress[]>([]);
	settingsMeta = $state<Record<string, SettingsMeta>>(
		Object.fromEntries(
			SAVES.filter((s) => s.settingsSha1).map((s) => [s.id, { size: 3.4 * KiB, at: s.createdAt, source: 'upload', by: 'theo' }])
		)
	);
	/** Écarts de mods du fichier en attente de remplacement (mode réel : calculés par le serveur). */
	replacePreview = $state<{ name: string; from: string | null; to: string | null }[] | null>(null);

	/** Save dont l'assistant d'analyse est ouvert dans une fenêtre (écran liste). */
	wizardFor = $state<string | null>(null);

	constructor() {
		if (typeof window !== 'undefined') {
			setInterval(() => !mode.live && this.#watchDownloads(), 700);
			setInterval(() => !mode.live && this.#tickSaves(), 5000);
		}
	}

	/* ---------------------------------------------------------- lecture */

	get(id: string | null | undefined): Save | undefined {
		return this.list.find((s) => s.id === id || s.slug === id);
	}

	pack(id: string | null | undefined): Pack | undefined {
		return this.packs.find((p) => p.id === id);
	}

	isActive(save: Save | undefined): boolean {
		return !!save && server.activeSaveId === save.id;
	}

	savesUsingPack(packId: string): Save[] {
		return this.list.filter((s) => s.packId === packId);
	}

	rowsFor(saveId: string): ResolutionRow[] {
		return this.rows.filter((r) => r.saveId === saveId);
	}

	pendingCount(saveId: string): number {
		return this.rowsFor(saveId).filter((r) => BLOCKING.includes(r.status)).length;
	}

	/** État de l'assistant d'une save (lecture seule : utilisable dans un `$derived`). */
	analysisOf(saveId: string): AnalysisState {
		return this.analysis[saveId] ?? this.#defaultAnalysis(saveId);
	}

	#defaultAnalysis(saveId: string): AnalysisState {
		return {
			settingsChoice: this.get(saveId)?.settingsSha1 ? 'existing' : null,
			syncChecked: false,
			crcPending: [],
			crcMeasured: false
		};
	}

	/** État modifiable de l'assistant (créé au premier changement). */
	#analysis(saveId: string): AnalysisState {
		if (!this.analysis[saveId]) this.analysis[saveId] = this.#defaultAnalysis(saveId);
		return this.analysis[saveId];
	}

	/** Sauvegardes d'une save, les plus récentes d'abord (filtrées par type si demandé). */
	filesFor(saveId: string, kind?: SaveFileKind): SaveFile[] {
		return this.files
			.filter((f) => f.saveId === saveId && (!kind || f.kind === kind))
			.sort((a, b) => b.createdAt - a.createdAt);
	}

	file(id: string | null | undefined): SaveFile | undefined {
		return this.files.find((f) => f.id === id);
	}

	scheduleOf(saveId: string): SaveSchedule {
		return this.schedules[saveId] ?? { ...this.scheduleDefaults, hours: [...this.scheduleDefaults.hours], useDefaults: true };
	}

	/** Règles de planification réellement appliquées (défauts des Paramètres ou propres à la save). */
	rulesOf(saveId: string): ScheduleRules {
		return effectiveSchedule(this.scheduleOf(saveId), this.scheduleDefaults);
	}

	lastScheduledAt(saveId: string): number | null {
		return this.filesFor(saveId, 'scheduled').find((f) => f.status === 'ok')?.createdAt ?? null;
	}

	nextScheduledAt(saveId: string, now = Date.now()): number | null {
		return nextScheduledRun(this.rulesOf(saveId), this.lastScheduledAt(saveId), now);
	}

	/** Sauvegardes planifiées qui seraient supprimées si l'on n'en gardait que `keep`. */
	prunableCount(saveId: string, keep: number): number {
		return this.#prunable(saveId, keep).length;
	}

	/**
	 * Rotation : on garde les `keep` sauvegardes planifiées réussies les plus récentes (hors
	 * conservées) ; les échecs plus anciens que la dernière gardée disparaissent avec elles.
	 */
	#prunable(saveId: string, keep: number): string[] {
		const list = this.filesFor(saveId, 'scheduled').filter((f) => !f.kept);
		const ok = list.filter((f) => f.status === 'ok');
		if (ok.length <= keep) return [];
		const oldestKept = ok[keep - 1]?.createdAt ?? Number.POSITIVE_INFINITY;
		return list.filter((f) => f.createdAt < oldestKept).map((f) => f.id);
	}

	uploadOf(saveId: string): UploadProgress | undefined {
		return this.uploads.find((u) => u.saveId === saveId);
	}

	uniqueSlug(name: string, except?: string): string {
		const base = slugify(name);
		let slug = base;
		for (let n = 2; this.list.some((s) => s.slug === slug && s.id !== except); n++) slug = `${base}-${n}`;
		return slug;
	}

	/** Save existante dont le fichier aurait le même SHA256 (démo : même nom de fichier). */
	duplicateOf(fileName: string): Save | undefined {
		const slug = slugify(fileName.replace(/\.zip$/i, ''));
		return this.list.find((s) => s.slug === slug);
	}

	/* ---------------------------------------------------------- envoi et analyse */

	async upload(input: UploadInput, hooks: UploadHooks): Promise<string> {
		const id = ulid();
		const name = input.name.trim() || input.file.name;
		const slug = this.uniqueSlug(name);
		const scenario = detectScenario(input.file.name);
		const settingsSha1 = input.settingsFile ? fakeHash(`settings:${input.settingsFile.name}:${input.settingsFile.size}`) : null;
		this.list.unshift({
			id,
			slug,
			name,
			branch: '—',
			gameVersion: '—',
			packId: '',
			settingsSha1,
			builtins: { 'space-age': false, quality: false, 'elevated-rails': false, recycler: false },
			status: 'analyzing',
			size: input.file.size,
			fileSha256: fakeHash(`save:${input.file.name}:${input.file.size}`, 64),
			createdAt: Date.now(),
			lastStarted: null,
			playTimeS: 57 * 3600 + 20 * 60,
			serverSettingsOverride: null,
			headerMods: []
		});
		if (input.settingsFile) {
			this.settingsMeta[id] = { size: input.settingsFile.size, at: Date.now(), source: 'upload', by: this.#who() };
		}
		const jobId = jobs.create('analyze_save', { target: name });
		this.uploads.push({ saveId: id, jobId, fileName: input.file.name });
		audit.record('save.upload', { kind: 'save', id: slug }, { name, size: formatBytes(input.file.size) });

		const total = formatBytes(input.file.size);
		for (let p = 0; p <= 10; p++) {
			jobs.progress(jobId, p * 3, { key: 'saves.steps.receiving', params: { done: formatBytes((input.file.size * p) / 10), total } });
			await sleep(140);
		}
		jobs.progress(jobId, 33, { key: 'saves.steps.hashing' });
		await sleep(500);
		jobs.progress(jobId, 38, { key: 'saves.steps.moving' });
		await sleep(350);
		jobs.progress(jobId, 42, { key: 'common.jobSteps.readingHeader' });
		await sleep(600);

		if (scenario === 'unsupported') {
			this.#patch(id, { status: 'error', errorCode: 'save.unsupported_version', branch: branchOf(UNSUPPORTED_VERSION), gameVersion: UNSUPPORTED_VERSION });
			jobs.finish(jobId, 'failed', { code: 'save.unsupported_version', params: { version: UNSUPPORTED_VERSION } });
			this.#endUpload(id);
			hooks.onAnalyzed?.(id);
			return id;
		}

		const version = scenario === 'experimental' ? EXPERIMENTAL_VERSION : SCENARIO_VERSION;
		const branch = branchOf(version);
		this.#patch(id, { gameVersion: version, branch });

		if (scenario === 'experimental' && !installFor(branch, version)) {
			jobs.progress(jobId, 45, { key: 'saves.steps.waitingConfirmation', params: { version } });
			const ok = await hooks.confirmExperimental(version);
			if (!ok) {
				this.#patch(id, { status: 'error', errorCode: 'save.newer_than_headless' });
				jobs.finish(jobId, 'cancelled');
				this.#endUpload(id);
				hooks.onAnalyzed?.(id);
				return id;
			}
			const install = jobs.simulate('install_headless', {
				target: version,
				durationMs: 4500,
				steps: [
					{ key: 'common.jobSteps.downloading', params: { name: 'factorio-headless', version } },
					{ key: 'common.jobSteps.verifying' },
					{ key: 'saves.steps.extracting' }
				]
			});
			jobs.progress(jobId, 48, { key: 'saves.steps.waitingInstall', params: { version } });
			await install.done;
			audit.record('headless.install', { kind: 'headless', id: branch }, { version, channel: 'experimental' });
		}

		jobs.progress(jobId, 55, { key: 'saves.steps.builtins' });
		this.#patch(id, { builtins: { ...SCENARIO_BUILTINS } });
		await sleep(400);

		const headerMods = SCENARIO_MODS.map((m) => ({ name: m.name, version: m.version, crc: fakeCrc(`${m.name}@${m.version}`) }));
		this.#patch(id, { headerMods });
		let p = 58;
		for (const m of SCENARIO_MODS) {
			jobs.progress(jobId, Math.round(p), { key: 'saves.steps.resolving', params: { name: m.name, version: m.version } });
			p += 30 / SCENARIO_MODS.length;
			await sleep(260);
		}

		// Pack figé rev 1 avec les versions exactes ; sha1 NULL tant que le fichier n'est pas là.
		const packId = ulid();
		const now = Date.now();
		this.packs.push({
			id: packId,
			name,
			description: '',
			kind: 'frozen',
			branch,
			revision: 1,
			createdAt: now,
			updatedAt: now,
			mods: SCENARIO_MODS.map((m) => ({
				name: m.name,
				version: m.version,
				sha1: m.status === 'found' ? sha1For(m.name, m.version) : null,
				enabled: true,
				pinned: false
			}))
		});
		this.#patch(id, { packId });

		for (const m of SCENARIO_MODS) {
			const res: SaveResolution = {
				saveId: id,
				name: m.name,
				wantedVersion: m.version,
				wantedCrc: fakeCrc(`${m.name}@${m.version}`),
				status: m.status,
				proposedVersion: m.proposedVersion,
				proposedSource: m.proposedSource,
				sha1: m.status === 'found' || m.status === 'hash_mismatch' ? sha1For(m.name, m.version) : undefined
			};
			let jobForRow: string | undefined;
			if (m.backgroundDownload) {
				jobForRow = jobs.simulate('download_mods', {
					target: name,
					durationMs: 9000,
					cancellable: true,
					steps: [{ key: 'common.jobSteps.downloading', params: { name: m.name, version: m.version } }]
				}).id;
			}
			this.rows.push(rowFrom(res, jobForRow ? { jobId: jobForRow } : {}));
		}
		const analysis = this.#analysis(id);
		analysis.crcPending = SCENARIO_MODS.filter((m) => m.crcMismatchOnMeasure).map((m) => m.name);

		jobs.progress(jobId, 92, { key: 'saves.steps.packCreated' });
		await sleep(400);
		this.#patch(id, { status: this.pendingCount(id) > 0 ? 'needs_mods' : 'ready' });
		jobs.finish(jobId);
		this.#endUpload(id);
		hooks.onAnalyzed?.(id);
		return id;
	}

	/** Relance une analyse (save en erreur ou interrompue). */
	async reanalyze(saveId: string, headlessReady = true): Promise<void> {
		const save = this.get(saveId);
		if (!save) return;
		const job = jobs.simulate('analyze_save', {
			target: save.name,
			durationMs: 2500,
			steps: [{ key: 'common.jobSteps.readingHeader' }, { key: 'saves.steps.builtins' }],
			failWith:
				save.errorCode === 'save.unsupported_version' || (save.errorCode === 'save.headless_missing' && !headlessReady)
					? { code: save.errorCode, params: { version: save.gameVersion } }
					: undefined
		});
		this.#patch(saveId, { status: 'analyzing' });
		const status = await job.done;
		if (status === 'failed') this.#patch(saveId, { status: 'error' });
		else this.#patch(saveId, { status: this.pendingCount(saveId) > 0 ? 'needs_mods' : 'ready', errorCode: undefined });
	}

	/* ---------------------------------------------------------- résolution */

	row(saveId: string, name: string): ResolutionRow | undefined {
		return this.rows.find((r) => r.saveId === saveId && r.name === name);
	}

	/** Cherche une version voisine (`nearest_candidate`) : proposée, pas appliquée. */
	async searchNearest(saveId: string, name: string): Promise<boolean> {
		const row = this.row(saveId, name);
		if (!row) return false;
		await latency(500, 1100);
		const found = NEAREST[`${name}@${row.wantedVersion}`];
		if (!found) return false;
		row.status = 'nearest_proposed';
		row.proposedVersion = found.version;
		row.proposedSource = found.source;
		return true;
	}

	async acceptNearest(saveId: string, name: string): Promise<void> {
		const row = this.row(saveId, name);
		if (!row?.proposedVersion) return;
		await latency();
		row.status = 'accepted';
		row.via = 'nearest';
		row.finalVersion = row.proposedVersion;
		row.sha1 = sha1For(name, row.proposedVersion);
		this.#resolved(saveId, name, 'accept_nearest', row.proposedVersion);
	}

	/** `hash_mismatch` : servir le fichier du dépôt tel quel (même version). */
	async serveAsIs(saveId: string, name: string): Promise<void> {
		const row = this.row(saveId, name);
		if (!row) return;
		await latency();
		row.status = 'accepted';
		row.via = 'serve_as_is';
		row.sha1 = modFile(name, row.wantedVersion)?.sha1 ?? sha1For(name, row.wantedVersion);
		this.#resolved(saveId, name, 'serve_as_is');
	}

	/** `hash_mismatch` : prendre plutôt le fichier du portail. */
	async usePortal(saveId: string, name: string): Promise<void> {
		const row = this.row(saveId, name);
		if (!row) return;
		const job = jobs.simulate('download_mods', {
			target: this.get(saveId)?.name,
			durationMs: 2200,
			steps: [{ key: 'common.jobSteps.downloading', params: { name, version: row.wantedVersion } }]
		});
		row.status = 'downloading';
		row.jobId = job.id;
		await job.done;
		row.jobId = undefined;
		row.status = 'found';
		row.via = 'portal';
		row.sha1 = modFile(name, row.wantedVersion)?.portalSha1 ?? sha1For(name, row.wantedVersion);
		this.#resolved(saveId, name, 'portal');
	}

	async acceptCrc(saveId: string, name: string): Promise<void> {
		const row = this.row(saveId, name);
		if (!row) return;
		await latency();
		row.status = 'accepted';
		row.via = 'accept_crc';
		this.#resolved(saveId, name, 'accept_crc');
	}

	async remove(saveId: string, name: string): Promise<void> {
		const row = this.row(saveId, name);
		if (!row) return;
		await latency();
		row.status = 'removed';
		this.#resolved(saveId, name, 'remove');
	}

	/** Zip fourni à la main (`POST /mods/upload`), éventuellement re-versionné en mod patché. */
	async provide(
		saveId: string,
		name: string,
		options: { file?: File; fileName: string; size: number; patch: boolean; patchVersion?: string; note?: string; licenseAck: boolean; servePublic: boolean }
	): Promise<void> {
		const row = this.row(saveId, name);
		if (!row) return;
		const job = jobs.simulate('download_mods', {
			target: this.get(saveId)?.name,
			durationMs: 1800,
			steps: [{ key: 'saves.steps.storingZip', params: { name: options.fileName } }, { key: 'common.jobSteps.verifying' }]
		});
		await job.done;
		row.status = 'provided';
		row.via = options.patch ? 'patched' : 'upload';
		row.finalVersion = options.patch ? options.patchVersion : undefined;
		row.fileName = options.fileName;
		row.patchNote = options.note;
		row.licenseAck = options.licenseAck;
		row.servePublic = options.servePublic;
		row.sha1 = fakeHash(`upload:${saveId}:${name}:${options.fileName}:${options.size}`);
		audit.record(options.patch ? 'mod.patch' : 'mod.upload', { kind: 'mod', id: name }, options.patch ? { from: row.wantedVersion, to: options.patchVersion ?? '' } : { version: row.wantedVersion });
		if (row.license && !row.license.redistributable && options.licenseAck) {
			audit.record('mod.license_ack', { kind: 'mod', id: name }, { license: row.license.title });
		}
		this.#resolved(saveId, name, 'provided', options.patch ? options.patchVersion : undefined);
	}

	/** Annule le choix de l'admin et remet la ligne dans son état d'origine. */
	undo(saveId: string, name: string): void {
		const row = this.row(saveId, name);
		if (!row) return;
		row.status = row.original;
		row.proposedVersion = row.originalProposal?.version;
		row.proposedSource = row.originalProposal?.source;
		row.via = undefined;
		row.finalVersion = undefined;
		row.fileName = undefined;
		row.patchNote = undefined;
		row.licenseAck = undefined;
	}

	retryDownload(saveId: string, name: string): void {
		const row = this.row(saveId, name);
		if (!row) return;
		row.downloadFailed = false;
		row.jobId = jobs.simulate('download_mods', {
			target: this.get(saveId)?.name,
			durationMs: 5000,
			cancellable: true,
			steps: [{ key: 'common.jobSteps.downloading', params: { name, version: row.wantedVersion } }]
		}).id;
	}

	setSettingsChoice(saveId: string, choice: SettingsChoice, fileName?: string): void {
		const state = this.#analysis(saveId);
		state.settingsChoice = choice;
		if (fileName) state.settingsFile = fileName;
	}

	/** Vérification croisée `--sync-mods` dans une instance jetable (PLAN.md §3.1, étape 10). */
	async runSyncMods(saveId: string): Promise<boolean> {
		const save = this.get(saveId);
		if (!save) return false;
		const job = jobs.simulate('analyze_save', {
			target: save.name,
			durationMs: 3200,
			steps: [{ key: 'saves.steps.checkInstance' }, { key: 'common.jobSteps.buildingMods' }, { key: 'saves.steps.syncMods' }]
		});
		const status = await job.done;
		if (status !== 'done') return false;
		this.#analysis(saveId).syncChecked = true;
		return true;
	}

	/** Mesure des CRC (instance jetable) puis passage en `ready`, ou retour aux mods si un CRC diffère. */
	async finishAnalysis(saveId: string): Promise<'ready' | 'crc_mismatch' | 'blocked'> {
		const save = this.get(saveId);
		if (!save || this.pendingCount(saveId) > 0) return 'blocked';
		const state = this.#analysis(saveId);
		const job = jobs.simulate('measure_crc', {
			target: save.name,
			durationMs: 3800,
			steps: [
				{ key: 'saves.steps.checkInstance' },
				{ key: 'common.jobSteps.buildingMods' },
				{ key: 'common.jobSteps.measuringCrc' },
				{ key: 'saves.steps.readingChecksums' }
			]
		});
		await job.done;
		state.crcMeasured = true;
		const pending = state.crcPending.filter((n) => this.row(saveId, n)?.status === 'found');
		if (pending.length) {
			for (const name of pending) {
				const row = this.row(saveId, name);
				if (!row) continue;
				row.status = 'crc_mismatch';
				row.original = 'crc_mismatch';
				row.measuredCrc = fakeCrc(`${name}@${row.wantedVersion}:measured`);
			}
			state.crcPending = [];
			return 'crc_mismatch';
		}
		this.#applyResolutions(saveId);
		this.#patch(saveId, { status: 'ready' });
		if (state.settingsChoice && state.settingsChoice !== 'existing' && state.settingsChoice !== 'defaults') {
			this.#patch(saveId, { settingsSha1: fakeHash(`settings:${saveId}:${state.settingsChoice}`) });
			this.settingsMeta[saveId] = { size: 3.1 * KiB, at: Date.now(), source: state.settingsChoice === 'upload' ? 'upload' : state.settingsChoice, by: this.#who() };
		}
		audit.record('save.resolve', { kind: 'save', id: save.slug }, { mods: String(this.rowsFor(saveId).length) });
		return 'ready';
	}

	/* ---------------------------------------------------------- détail */

	rename(saveId: string, name: string): void {
		const save = this.get(saveId);
		if (!save) return;
		const from = save.name;
		save.name = name.trim();
		audit.record('settings.update', { kind: 'save', id: save.slug }, { name: save.name, from });
	}

	setBuiltins(saveId: string, builtins: Record<BuiltinMod, boolean>): void {
		const save = this.get(saveId);
		if (!save) return;
		save.builtins = { ...builtins };
		audit.record('settings.update', { kind: 'save', id: save.slug }, { builtins: enabledBuiltins(builtins).join(', ') || '—' });
	}

	setOverride(saveId: string, override: Record<string, OverrideValue> | null): void {
		const save = this.get(saveId);
		if (!save) return;
		save.serverSettingsOverride = override && Object.keys(override).length ? { ...override } : null;
		audit.record('settings.update', { kind: 'save', id: save.slug }, { serverSettings: Object.keys(override ?? {}).join(', ') || '—' });
	}

	uploadModSettings(saveId: string, file: { name: string; size: number }, source: SettingsMeta['source'] = 'upload'): void {
		const save = this.get(saveId);
		if (!save) return;
		if (save.settingsSha1) this.addSafety(saveId, 'pre_mods');
		save.settingsSha1 = fakeHash(`settings:${saveId}:${file.name}:${file.size}:${Date.now()}`);
		this.settingsMeta[saveId] = { size: file.size, at: Date.now(), source, by: this.#who() };
		audit.record('settings.update', { kind: 'save', id: save.slug }, { modSettings: save.settingsSha1.slice(0, 8) });
	}

	deleteModSettings(saveId: string): void {
		const save = this.get(saveId);
		if (!save) return;
		this.addSafety(saveId, 'pre_mods');
		save.settingsSha1 = null;
		delete this.settingsMeta[saveId];
		audit.record('settings.update', { kind: 'save', id: save.slug }, { modSettings: '—' });
	}

	/** Copie un pack partagé en pack figé propre à la save (`detach-pack`). */
	detachPack(saveId: string, name: string): Pack | undefined {
		const save = this.get(saveId);
		const pack = this.pack(save?.packId);
		if (!save || !pack || pack.kind !== 'shared') return undefined;
		const now = Date.now();
		const copy: Pack = { ...$state.snapshot(pack), id: ulid(), name, kind: 'frozen', revision: 1, createdAt: now, updatedAt: now };
		this.packs.push(copy);
		save.packId = copy.id;
		audit.record('pack.change', { kind: 'pack', id: copy.name }, { detachedFrom: pack.name, save: save.slug });
		return copy;
	}

	setPack(saveId: string, packId: string): void {
		const save = this.get(saveId);
		const pack = this.pack(packId);
		if (!save || !pack || pack.branch !== save.branch) return;
		save.packId = pack.id;
		audit.record('pack.change', { kind: 'pack', id: pack.name }, { save: save.slug });
	}

	/** Supprime la save et tout son dossier (autosaves et sauvegardes comprises). */
	delete(saveId: string): void {
		const save = this.get(saveId);
		if (!save || this.isActive(save)) return;
		const count = this.files.filter((f) => f.saveId === saveId).length;
		this.list = this.list.filter((s) => s.id !== saveId);
		this.rows = this.rows.filter((r) => r.saveId !== saveId);
		this.files = this.files.filter((f) => f.saveId !== saveId);
		delete this.schedules[saveId];
		audit.record('save.delete', { kind: 'save', id: save.slug }, { files: String(count) });
	}

	/* ---------------------------------------------------------- sauvegardes */

	/** Sauvegarde de sécurité faite automatiquement avant une opération risquée. */
	/** Aperçu de migration (mode réel : versions publiées sur le portail pour la branche). */
	async migrationPlanFor(saveId: string, _target: Branch): Promise<MigrationLine[]> {
		return migrationPlan(this.pack(this.get(saveId)?.packId));
	}

	addSafety(saveId: string, reason: SafetyReason): SaveFile | undefined | Promise<SaveFile | null> {
		const save = this.get(saveId);
		if (!save) return undefined;
		const now = Date.now();
		const file: SaveFile = {
			id: ulid(),
			saveId,
			kind: 'safety',
			reason,
			file: saveFileName(reason.replace('_', '-'), now),
			createdAt: now,
			size: Math.round(save.size * 0.97),
			gameVersion: save.gameVersion,
			packRevision: this.pack(save.packId)?.revision ?? 1,
			by: this.#who(),
			status: 'ok',
			kept: false
		};
		this.files.unshift(file);
		return file;
	}

	/**
	 * Sauvegarde manuelle : `/server-save <nom>` par RCON si la partie tourne (sans l'arrêter),
	 * sinon copie du fichier de la save.
	 */
	async saveNow(saveId: string, name: string, note = '', kept = false): Promise<SaveFile | null> {
		const save = this.get(saveId);
		if (!save) return null;
		const hot = this.isActive(save) && server.isRunning;
		const fileName = name.endsWith('.zip') ? name : `${name}.zip`;
		const job = jobs.simulate('backup', {
			target: save.name,
			durationMs: hot ? 3000 : 1800,
			steps: hot
				? [{ key: 'saves.steps.serverSaveNamed', params: { name: fileName.replace(/\.zip$/, '') } }, { key: 'common.jobSteps.verifying' }]
				: [{ key: 'common.jobSteps.copying' }, { key: 'common.jobSteps.verifying' }]
		});
		const status = await job.done;
		const current = this.get(saveId);
		if (status !== 'done' || !current) return null;
		const now = Date.now();
		const file: SaveFile = {
			id: ulid(),
			saveId,
			kind: 'manual',
			file: fileName,
			note: note.trim() || undefined,
			createdAt: now,
			size: Math.round(current.size * (hot ? 1.003 : 1)),
			gameVersion: current.gameVersion,
			packRevision: this.pack(current.packId)?.revision ?? 1,
			by: this.#who(),
			status: 'ok',
			kept
		};
		this.files.unshift(file);
		audit.record('backup.create', { kind: 'save', id: current.slug }, { file: fileName, kind: 'manual' });
		return file;
	}

	/** Sauvegarde planifiée (déclenchée par le planificateur ou à la main), puis rotation. */
	async runScheduled(saveId: string, by: string | null = null): Promise<SaveFile | null> {
		const save = this.get(saveId);
		if (!save) return null;
		const hot = this.isActive(save) && server.isRunning;
		const now = Date.now();
		const name = saveFileName('scheduled', now);
		const job = jobs.simulate('backup', {
			target: save.name,
			durationMs: 2400,
			steps: hot
				? [{ key: 'saves.steps.serverSaveNamed', params: { name: name.replace(/\.zip$/, '') } }, { key: 'common.jobSteps.verifying' }]
				: [{ key: 'common.jobSteps.copying' }, { key: 'common.jobSteps.verifying' }]
		});
		const status = await job.done;
		const current = this.get(saveId);
		if (status !== 'done' || !current) return null;
		const file: SaveFile = {
			id: ulid(),
			saveId,
			kind: 'scheduled',
			file: name,
			createdAt: Date.now(),
			size: Math.round(current.size * 0.99),
			gameVersion: current.gameVersion,
			packRevision: this.pack(current.packId)?.revision ?? 1,
			by,
			status: 'ok',
			kept: false
		};
		this.files.unshift(file);
		this.#prune(saveId, this.rulesOf(saveId).keep);
		audit.record('backup.create', { kind: 'save', id: current.slug }, { file: name, kind: 'scheduled' });
		return file;
	}

	/** Enregistre la planification d'une save ; renvoie le nombre de sauvegardes retirées par la rotation. */
	setSchedule(saveId: string, schedule: SaveSchedule): number | Promise<number> {
		const save = this.get(saveId);
		if (!save) return 0;
		this.schedules[saveId] = { ...schedule, hours: [...schedule.hours].sort((a, b) => a - b) };
		const removed = this.#prune(saveId, this.rulesOf(saveId).keep);
		const rules = this.rulesOf(saveId);
		audit.record('settings.update', { kind: 'save', id: save.slug }, {
			schedule: schedule.useDefaults ? 'defaults' : rules.enabled ? (rules.mode === 'interval' ? `${rules.everyH}h` : rules.hours.map((h) => `${h}h`).join(',')) : 'off',
			keep: String(rules.keep)
		});
		return removed;
	}

	toggleKept(fileId: string): void {
		const file = this.file(fileId);
		if (file && file.kind !== 'autosave') file.kept = !file.kept;
	}

	/** Supprime une sauvegarde (les autosaves sont gérées par le jeu, les conservées sont protégées). */
	deleteFile(fileId: string): void {
		const file = this.file(fileId);
		if (!file || file.kind === 'autosave' || file.kept) return;
		this.files = this.files.filter((f) => f.id !== fileId);
		audit.record('backup.delete', { kind: 'save', id: this.get(file.saveId)?.slug ?? file.saveId }, { file: file.file });
	}

	/**
	 * Restauration : l'état actuel est d'abord gardé en sauvegarde de sécurité, puis le fichier
	 * choisi (autosave ou sauvegarde) devient le fichier de la save. Les mods restent ceux du pack.
	 */
	async restoreFile(fileId: string): Promise<boolean> {
		const file = this.file(fileId);
		const save = this.get(file?.saveId);
		if (!file || !save || file.status !== 'ok') return false;
		if (this.isActive(save) && server.isRunning) return false;
		const job = jobs.simulate('restore', {
			target: save.name,
			durationMs: 3200,
			steps: [
				{ key: 'saves.steps.preRestore' },
				{ key: 'saves.steps.restoringFile', params: { file: file.file } },
				{ key: 'common.jobSteps.readingHeader' }
			]
		});
		const status = await job.done;
		if (status !== 'done') return false;
		this.addSafety(save.id, 'pre_restore');
		const target = this.get(save.id);
		if (!target) return false;
		target.gameVersion = file.gameVersion;
		target.branch = branchOf(file.gameVersion);
		target.size = file.size;
		target.fileSha256 = fakeHash(`restore:${file.id}:${Date.now()}`, 64);
		target.status = 'ready';
		target.errorCode = undefined;
		audit.record('backup.restore', { kind: 'save', id: save.slug }, { file: file.file });
		return true;
	}

	/* ---------------------------------------------------------- migration et remplacement */

	async migrate(saveId: string, target: Branch, keepRunning: boolean): Promise<boolean> {
		const save = this.get(saveId);
		const pack = this.pack(save?.packId);
		if (!save || !pack) return false;
		const plan = migrationPlan(pack);
		const install = installFor(target, '0');
		this.addSafety(saveId, 'pre_migration');
		this.#patch(saveId, { status: 'migrating' });
		const job = jobs.simulate('migrate', {
			target: save.name,
			durationMs: 7000,
			steps: [
				{ key: 'saves.steps.preMigration' },
				{ key: 'saves.steps.newPack' },
				{ key: 'common.jobSteps.downloading', params: { name: 'Krastorio2', version: '2.1.0' } },
				{ key: 'common.jobSteps.measuringCrc' },
				{ key: 'common.jobSteps.launching', params: { version: install?.version ?? target } },
				{ key: 'saves.steps.serverSave' },
				{ key: 'common.jobSteps.readingHeader' }
			]
		});
		const status = await job.done;
		if (status !== 'done') {
			this.#patch(saveId, { status: 'error', errorCode: 'save.migration_failed' });
			return false;
		}
		const now = Date.now();
		const mods: PackMod[] = plan
			.filter((l) => l.result === 'ok' && l.to)
			.map((l) => ({ name: l.name, version: l.to ?? l.from, sha1: sha1For(l.name, l.to ?? l.from), enabled: true, pinned: false }));
		const newPack: Pack = {
			id: ulid(),
			name: `${pack.name} (${target})`,
			description: pack.description,
			kind: 'frozen',
			branch: target,
			revision: 1,
			createdAt: now,
			updatedAt: now,
			mods
		};
		this.packs.push(newPack);
		this.#patch(saveId, {
			status: 'ready',
			branch: target,
			gameVersion: install?.version ?? save.gameVersion,
			packId: newPack.id,
			headerMods: mods.map((m) => ({ name: m.name, version: m.version, crc: fakeCrc(`${m.name}@${m.version}`) }))
		});
		audit.record('save.migrate', { kind: 'save', id: save.slug }, { to: target, keepRunning: String(keepRunning) });
		return true;
	}

	/** Remplacement du fichier (PLAN.md §3.10) : copie `pre_replace`, nouvelle analyse, diff. */
	async replaceFile(saveId: string, file: { name: string; size: number }): Promise<boolean> {
		const save = this.get(saveId);
		if (!save) return false;
		this.addSafety(saveId, 'pre_replace');
		const job = jobs.simulate('analyze_save', {
			target: save.name,
			durationMs: 3500,
			steps: [
				{ key: 'saves.steps.receiving', params: { done: formatBytes(file.size), total: formatBytes(file.size) } },
				{ key: 'saves.steps.hashing' },
				{ key: 'common.jobSteps.readingHeader' },
				{ key: 'saves.steps.comparing' }
			]
		});
		const status = await job.done;
		if (status !== 'done') return false;
		this.#patch(saveId, { size: file.size, fileSha256: fakeHash(`save:${file.name}:${file.size}:${Date.now()}`, 64) });
		audit.record('save.upload', { kind: 'save', id: save.slug }, { name: save.name, size: formatBytes(file.size), replace: 'true' });
		return true;
	}

	/** Applique (ou non) au pack figé les écarts lus dans le nouveau fichier. */
	applyReplaceDiff(saveId: string, update: boolean): void {
		const save = this.get(saveId);
		const pack = this.pack(save?.packId);
		if (!save || !pack) return;
		const diff = replaceDiff(pack);
		if (update && pack.kind === 'frozen') {
			for (const d of diff) {
				const entry = pack.mods.find((m) => m.name === d.name);
				if (d.to === null) pack.mods = pack.mods.filter((m) => m.name !== d.name);
				else if (entry) {
					entry.version = d.to;
					entry.sha1 = sha1For(d.name, d.to);
				} else pack.mods.push({ name: d.name, version: d.to, sha1: sha1For(d.name, d.to), enabled: true, pinned: false });
			}
			pack.revision += 1;
			pack.updatedAt = Date.now();
			audit.record('pack.change', { kind: 'pack', id: pack.name }, { revision: String(pack.revision), changes: String(diff.length) });
		}
		save.headerMods = (pack.mods ?? []).map((m) => ({ name: m.name, version: m.version, crc: fakeCrc(`${m.name}@${m.version}`) }));
	}

	/** Après activation par le serveur : date de dernier lancement. */
	markStarted(saveId: string): void {
		const save = this.get(saveId);
		if (save) save.lastStarted = Date.now();
	}

	/* ---------------------------------------------------------- interne */

	#who(): string | null {
		return session.account?.username ?? null;
	}

	#patch(saveId: string, patch: Partial<Save>): void {
		const save = this.get(saveId);
		if (save) Object.assign(save, patch);
	}

	#endUpload(saveId: string): void {
		this.uploads = this.uploads.filter((u) => u.saveId !== saveId);
	}

	#resolved(saveId: string, name: string, action: string, version?: string): void {
		const save = this.get(saveId);
		audit.record('save.resolve', { kind: 'save', id: save?.slug ?? saveId }, { mod: name, action, ...(version ? { version } : {}) });
	}

	/** Remplit le pack figé à partir des choix : versions retenues, mods retirés, SHA1 connus. */
	#applyResolutions(saveId: string): void {
		const save = this.get(saveId);
		const pack = this.pack(save?.packId);
		if (!save || !pack) return;
		const rows = this.rowsFor(saveId);
		pack.mods = pack.mods
			.filter((m) => rows.find((r) => r.name === m.name)?.status !== 'removed')
			.map((m) => {
				const row = rows.find((r) => r.name === m.name);
				if (!row) return m;
				const version = row.finalVersion ?? m.version;
				return { ...m, version, sha1: row.sha1 ?? sha1For(m.name, version) };
			});
		pack.updatedAt = Date.now();
	}

	/** Garde les `keep` sauvegardes planifiées les plus récentes (hors conservées). */
	#prune(saveId: string, keep: number): number {
		const extra = this.#prunable(saveId, keep);
		if (extra.length) this.files = this.files.filter((f) => !extra.includes(f.id));
		return extra.length;
	}

	/** Autosaves natives du jeu (rotation) et sauvegardes planifiées échues. */
	#tickSaves(): void {
		const now = Date.now();
		const active = this.get(server.activeSaveId);
		if (active && server.isRunning) {
			const { intervalMin, slots } = autosaveConfig(active);
			const autosaves = this.filesFor(active.id, 'autosave');
			const newest = autosaves[0];
			if (!newest || now - newest.createdAt >= intervalMin * MINUTE) {
				const slot = newest?.slot ? (newest.slot % slots) + 1 : 1;
				const file: SaveFile = {
					id: `autosave-${active.id}-${slot}`,
					saveId: active.id,
					kind: 'autosave',
					file: `_autosave${slot}.zip`,
					slot,
					createdAt: now,
					size: Math.round(active.size * 0.99),
					gameVersion: active.gameVersion,
					packRevision: this.pack(active.packId)?.revision ?? 1,
					by: null,
					status: 'ok',
					kept: false
				};
				this.files = [file, ...this.files.filter((f) => f.id !== file.id)];
			}
		}
		for (const save of this.list) {
			if (save.status !== 'ready') continue;
			const rules = this.rulesOf(save.id);
			const running = this.isActive(save) && server.isRunning;
			if (!rules.enabled || (rules.onlyWhenRunning && !running)) continue;
			const next = nextScheduledRun(rules, this.lastScheduledAt(save.id), this.lastScheduledAt(save.id) ?? now - 1);
			if (next !== null && next <= now && !jobs.running.some((j) => j.kind === 'backup' && j.target === save.name)) {
				void this.runScheduled(save.id);
			}
		}
	}

	#watchDownloads(): void {
		for (const row of this.rows) {
			if (row.status !== 'downloading' || !row.jobId) continue;
			const job = jobs.get(row.jobId);
			if (!job || job.status === 'running' || job.status === 'queued') continue;
			if (job.status === 'done') {
				row.status = 'found';
				row.via = 'download';
				row.sha1 = sha1For(row.name, row.wantedVersion);
				row.jobId = undefined;
				const pack = this.pack(this.get(row.saveId)?.packId);
				const entry = pack?.mods.find((m) => m.name === row.name);
				if (entry) entry.sha1 = row.sha1;
			} else {
				row.downloadFailed = true;
				row.jobId = undefined;
			}
		}
	}
}

/** Sauvegardes initiales : autosaves natives des saves déjà jouées + sauvegardes de `seedSaveFiles`. */
function initialFiles(): SaveFile[] {
	const out: SaveFile[] = [];
	for (const save of SAVES) {
		if (!save.lastStarted) continue;
		const revision = PACKS.find((p) => p.id === save.packId)?.revision ?? 1;
		// La partie active tourne : dernière autosave il y a 6 min (cf. journal du serveur).
		const newest = save.id === server.activeSaveId ? ago({ m: 6 }) : save.lastStarted + 3 * 3600_000 + 12 * MINUTE;
		out.push(...seedAutosaves(save, newest, 3, revision));
	}
	return [...out, ...seedSaveFiles()];
}

export const saves = new SavesStore();
