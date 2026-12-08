/**
 * État simulé des installations du headless (écran 11), lu aussi par l'assistant Nouvelle
 * partie. Copies de `HEADLESS_INSTALLS` et `BRANCHES` (core.ts), jamais mutés. Toutes les
 * versions publiées (`RELEASES`, de 0.13 à 2.2) sont installables, chacune dans sa branche.
 */
import { BRANCHES, HEADLESS_INSTALLS, SERVER } from '#lib/mock/core.ts';
import { audit } from '#lib/mock/audit.svelte.ts';
import { server, type StopOptions } from '#lib/mock/instance.svelte.ts';
import { jobs } from '#lib/mock/jobs.svelte.ts';
import { saves } from '#lib/mock/saves.svelte.ts';
import {
	DEFAULT_SWITCH_POLICY,
	RELEASES_CHECKED_AT,
	announcedWithoutHash,
	builtinsOf,
	compareVersions,
	latestInBranch,
	releaseOf,
	savesNewerThan,
	savesOfBranch,
	type SwitchPolicy
} from '#lib/mock/partie-headless-copies.ts';
import type { BranchState, Channel, HeadlessInstall, Save } from '#lib/mock/types.ts';
import { sleep } from '#lib/mock/util.ts';

export type InstallRole = 'current' | 'pending' | 'unused' | 'retired' | 'downloading';

export interface CheckResult {
	branch: string;
	result: 'pinned' | 'up_to_date' | 'pending' | 'downloaded';
	version?: string;
	/** Version annoncée mais absente de `sha256sums` (nouvel essai plus tard). */
	noHash?: string;
}

class HeadlessStore {
	installs = $state<HeadlessInstall[]>(structuredClone(HEADLESS_INSTALLS as HeadlessInstall[]));
	branches = $state<BranchState[]>(structuredClone(BRANCHES as BranchState[]));
	policy = $state<SwitchPolicy>(DEFAULT_SWITCH_POLICY);
	/** Bascules programmées « dès que le serveur est vide ». */
	scheduled = $state<string[]>([]);
	checkedAt = $state(RELEASES_CHECKED_AT);
	checking = $state(false);
	#nextId = 100;

	constructor() {
		if (typeof window !== 'undefined') setInterval(() => this.#watchEmpty(), 2000);
	}

	/* ---------------------------------------------------------- lecture */

	install(id: number | null | undefined): HeadlessInstall | undefined {
		return this.installs.find((i) => i.id === id);
	}

	branch(name: string): BranchState | undefined {
		return this.branches.find((b) => b.branch === name);
	}

	current(name: string): HeadlessInstall | undefined {
		return this.install(this.branch(name)?.currentInstallId);
	}

	pending(name: string): HeadlessInstall | undefined {
		return this.install(this.branch(name)?.pendingInstallId);
	}

	get sortedBranches(): BranchState[] {
		return [...this.branches].sort((a, b) => compareVersions(b.branch, a.branch));
	}

	get installedVersions(): string[] {
		return this.installs.map((i) => i.version);
	}

	role(i: HeadlessInstall): InstallRole {
		if (i.state === 'downloading') return 'downloading';
		if (i.state === 'retired') return 'retired';
		const b = this.branch(i.branch);
		if (b?.currentInstallId === i.id) return 'current';
		if (b?.pendingInstallId === i.id) return 'pending';
		return 'unused';
	}

	/** Installation prête capable de charger une save (même branche, version ≥ celle de la save). */
	canRun(save: Save): boolean {
		return this.installs.some((i) => i.state !== 'downloading' && i.branch === save.branch && compareVersions(i.version, save.gameVersion) >= 0);
	}

	/** Saves qu'aucune installation ne peut charger (branche jamais installée, ou version trop ancienne). */
	get orphanSaves(): Save[] {
		return saves.list.filter((s) => !this.canRun(s));
	}

	/** Saves qui empêchent de supprimer une installation : aucune autre installation ne peut les charger. */
	blockers(i: HeadlessInstall): Save[] {
		const others = this.installs.filter((o) => o.id !== i.id && o.branch === i.branch && o.state !== 'downloading');
		return savesOfBranch(i.branch, saves.list).filter(
			(s) => compareVersions(i.version, s.gameVersion) >= 0 && !others.some((o) => compareVersions(o.version, s.gameVersion) >= 0)
		);
	}

	canDelete(i: HeadlessInstall): boolean {
		const role = this.role(i);
		if (role !== 'retired' && role !== 'unused') return false;
		return this.blockers(i).length === 0;
	}

	/* ---------------------------------------------------------- actions */

	/**
	 * Télécharge, vérifie (SHA-256 obligatoire), extrait et installe une version exacte. Une version
	 * plus récente que la courante devient « en attente » (sauf `asPending: false`).
	 */
	async installVersion(version: string, options: { asPending?: boolean; channel?: Channel } = {}): Promise<HeadlessInstall | null> {
		const rel = releaseOf(version);
		if (!rel || !rel.sha256Known) return null;
		const install: HeadlessInstall = {
			id: ++this.#nextId,
			branch: rel.branch,
			version: rel.version,
			channel: rel.channel,
			arch: SERVER.arch,
			state: 'downloading',
			installedAt: Date.now(),
			size: rel.installedSize,
			builtins: builtinsOf(rel.version)
		};
		this.installs = [...this.installs, install];
		const isNewBranch = !this.branch(rel.branch);
		if (isNewBranch) {
			this.branches = [
				...this.branches,
				{
					branch: rel.branch,
					channel: options.channel ?? rel.channel,
					currentInstallId: install.id,
					pendingInstallId: null,
					pinnedVersion: null,
					latestAvailable: latestInBranch(rel.branch, options.channel ?? rel.channel)?.version ?? rel.version
				}
			];
		}
		const archive = rel.archiveSize;
		const job = jobs.simulate('install_headless', {
			target: rel.version,
			durationMs: 7000,
			cancellable: true,
			steps: [
				{ key: 'partie-headless-copies.headless.steps.space' },
				{ key: 'common.jobSteps.downloading', params: { name: 'factorio-headless_linux64', version: rel.version } },
				{ key: 'common.jobSteps.downloading', params: { name: 'factorio-headless_linux64', version: rel.version } },
				{ key: 'partie-headless-copies.headless.steps.sha256', params: { size: Math.round(archive / 1024 ** 2) } },
				{ key: 'partie-headless-copies.headless.steps.extract' },
				{ key: 'partie-headless-copies.headless.steps.builtins' },
				{ key: 'partie-headless-copies.headless.steps.readonly' }
			]
		});
		const status = await job.done;
		const live = this.install(install.id);
		if (status !== 'done' || !live) {
			this.installs = this.installs.filter((i) => i.id !== install.id);
			if (isNewBranch) this.branches = this.branches.filter((b) => b.branch !== rel.branch);
			return null;
		}
		live.state = 'ready';
		live.installedAt = Date.now();
		audit.record('headless.install', { kind: 'headless', id: rel.version }, { branch: rel.branch, channel: rel.channel });
		const b = this.branch(rel.branch);
		const cur = this.current(rel.branch);
		if (b && !isNewBranch && options.asPending !== false && !b.pinnedVersion && cur && compareVersions(rel.version, cur.version) > 0) {
			b.pendingInstallId = live.id;
			server.event('headless', { key: 'common.events.headlessPending', params: { version: rel.version } });
		}
		return live;
	}

	/**
	 * Bascule la branche sur sa version en attente. Si la partie en cours utilise la branche, elle
	 * est arrêtée proprement (délai, message), puis relancée sur la nouvelle version.
	 */
	async switchNow(branchName: string, stop: StopOptions = {}): Promise<boolean> {
		const b = this.branch(branchName);
		const from = this.current(branchName);
		const to = this.pending(branchName);
		if (!b || !from || !to) return false;
		const onBranch = server.activeSave?.branch === branchName;
		const wasRunning = onBranch && server.state === 'running';
		if (wasRunning) {
			const ok = await server.stop(stop);
			if (!ok) return false;
		}
		if (server.busyJob && onBranch) return false;
		const id = jobs.create('install_headless', { target: `${from.version} → ${to.version}`, holdsInstance: onBranch });
		jobs.progress(id, 30, { key: 'partie-headless-copies.headless.steps.checkSaves' });
		await sleep(900);
		jobs.progress(id, 70, { key: 'partie-headless-copies.headless.steps.switching', params: { version: to.version } });
		await sleep(700);
		from.state = 'retired';
		b.currentInstallId = to.id;
		b.pendingInstallId = null;
		this.scheduled = this.scheduled.filter((x) => x !== branchName);
		jobs.finish(id);
		audit.record('headless.switch', { kind: 'headless', id: branchName }, { from: from.version, to: to.version });
		server.event('headless', { key: 'partie-headless-copies.headless.events.switched', params: { version: to.version } });
		server.log('system', `Headless ${branchName}: ${from.version} -> ${to.version}`);
		if (wasRunning) {
			await server.start();
			server.installVersion = to.version;
		}
		return true;
	}

	/** Programme la bascule « dès que le serveur est vide » (exécutée tout de suite s'il l'est déjà). */
	async scheduleWhenEmpty(branchName: string): Promise<'done' | 'scheduled'> {
		const onBranch = server.activeSave?.branch === branchName;
		if (!onBranch || server.state !== 'running' || server.online.length === 0) {
			await this.switchNow(branchName);
			return 'done';
		}
		if (!this.scheduled.includes(branchName)) this.scheduled = [...this.scheduled, branchName];
		return 'scheduled';
	}

	cancelScheduled(branchName: string): void {
		this.scheduled = this.scheduled.filter((x) => x !== branchName);
	}

	#watchEmpty(): void {
		if (!this.scheduled.length || server.busyJob || server.state !== 'running' || server.online.length > 0) return;
		const branch = this.scheduled.find((b) => server.activeSave?.branch === b);
		if (branch) void this.switchNow(branch);
	}

	/**
	 * Épingle une branche sur une version exacte (installée au besoin). Refusé si une save de la
	 * branche a une version plus récente (PLAN.md §5.9).
	 */
	async pin(branchName: string, version: string): Promise<{ ok: true; applied: 'now' | 'next_start' } | { ok: false; saves: Save[] }> {
		const newer = savesNewerThan(branchName, version, saves.list);
		if (newer.length) return { ok: false, saves: newer };
		const b = this.branch(branchName);
		if (!b) return { ok: false, saves: [] };
		let target = this.installs.find((i) => i.branch === branchName && i.version === version && i.state !== 'downloading');
		if (!target) {
			const installed = await this.installVersion(version, { asPending: false });
			if (!installed) return { ok: false, saves: [] };
			target = installed;
		}
		const from = this.current(branchName);
		const changes = from?.id !== target.id;
		if (changes && from) from.state = 'retired';
		const live = this.install(target.id);
		if (live) live.state = 'ready';
		b.currentInstallId = target.id;
		b.pendingInstallId = null;
		b.pinnedVersion = version;
		this.scheduled = this.scheduled.filter((x) => x !== branchName);
		audit.record('headless.pin', { kind: 'headless', id: branchName }, { version });
		const running = server.activeSave?.branch === branchName && server.isRunning;
		return { ok: true, applied: changes && running ? 'next_start' : 'now' };
	}

	unpin(branchName: string): void {
		const b = this.branch(branchName);
		if (!b) return;
		b.pinnedVersion = null;
		audit.record('headless.pin', { kind: 'headless', id: branchName }, { version: '—' });
	}

	setChannel(branchName: string, channel: Channel): void {
		const b = this.branch(branchName);
		if (!b) return;
		b.channel = channel;
		b.latestAvailable = latestInBranch(branchName, channel)?.version ?? b.latestAvailable;
		audit.record('settings.update', { kind: 'headless', id: branchName }, { channel });
	}

	setPolicy(policy: SwitchPolicy): void {
		this.policy = policy;
		audit.record('settings.update', { kind: 'settings', id: 'headless.switch_policy' }, { policy });
	}

	remove(id: number): boolean {
		const i = this.install(id);
		if (!i || !this.canDelete(i)) return false;
		this.installs = this.installs.filter((x) => x.id !== id);
		audit.record('headless.install', { kind: 'headless', id: i.version }, { deleted: 'true' });
		return true;
	}

	/** Une version installée plus récente que la courante devient la version en attente de bascule. */
	makePending(id: number): boolean {
		const i = this.install(id);
		const b = i ? this.branch(i.branch) : undefined;
		const cur = i ? this.current(i.branch) : undefined;
		if (!i || !b || !cur || b.pinnedVersion || i.state === 'downloading' || compareVersions(i.version, cur.version) <= 0) return false;
		i.state = 'ready';
		b.pendingInstallId = i.id;
		server.event('headless', { key: 'common.events.headlessPending', params: { version: i.version } });
		return true;
	}

	/** Vérifie factorio.com (hors branches épinglées) et télécharge la dernière patch en attente. */
	async check(): Promise<CheckResult[]> {
		this.checking = true;
		const job = jobs.simulate('update_check', {
			target: 'factorio.com',
			durationMs: 2200,
			steps: [{ key: 'partie-headless-copies.headless.steps.latest' }, { key: 'partie-headless-copies.headless.steps.sums' }]
		});
		await job.done;
		this.checkedAt = Date.now();
		const results: CheckResult[] = [];
		const downloads: Promise<unknown>[] = [];
		for (const b of this.sortedBranches) {
			const noHash = announcedWithoutHash(b.branch, b.channel)?.version;
			if (b.pinnedVersion) {
				results.push({ branch: b.branch, result: 'pinned', version: b.pinnedVersion });
				continue;
			}
			const latest = latestInBranch(b.branch, b.channel);
			b.latestAvailable = latest?.version ?? b.latestAvailable;
			const cur = this.current(b.branch);
			const pend = this.pending(b.branch);
			if (!latest || !cur || compareVersions(latest.version, cur.version) <= 0) {
				results.push({ branch: b.branch, result: 'up_to_date', version: cur?.version, noHash });
			} else if (pend && compareVersions(pend.version, latest.version) >= 0) {
				results.push({ branch: b.branch, result: 'pending', version: pend.version, noHash });
			} else {
				const existing = this.installs.find((i) => i.version === latest.version && i.state === 'ready');
				if (existing) b.pendingInstallId = existing.id;
				else downloads.push(this.installVersion(latest.version));
				results.push({ branch: b.branch, result: 'downloaded', version: latest.version, noHash });
			}
		}
		this.checking = false;
		void Promise.all(downloads);
		return results;
	}
}

export const headless = new HeadlessStore();
