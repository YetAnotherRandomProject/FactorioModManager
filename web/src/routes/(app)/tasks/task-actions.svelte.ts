/**
 * Actions de l'écran Tâches : droits, relance, annulation, tâches de démonstration et
 * liste « À traiter » (tâches ignorées, conservées le temps de la navigation).
 */
import { mode } from '#lib/api/mode.ts';
import { retryJob } from '#lib/api/live.svelte.ts';
import { t } from '#lib/i18n/index.ts';
import { DEMO_JOBS, jobErrorText, jobTrace, tm, type DemoJob } from '#lib/mock/console-taches-journal.ts';
import { server } from '#lib/mock/instance.svelte.ts';
import { jobs } from '#lib/mock/jobs.svelte.ts';
import { session } from '#lib/mock/session.svelte.ts';
import type { Job, JobKind } from '#lib/mock/types.ts';
import { toast } from '#lib/ui/index.ts';

/** Durée simulée d'une relance, selon le type de tâche. */
const RETRY_DURATION: Partial<Record<JobKind, number>> = {
	backup: 5000,
	measure_crc: 9000,
	download_mods: 12_000,
	install_headless: 10_000,
	analyze_save: 8000
};

class TaskScreen {
	/** Tâches retirées de « À traiter » (ignorées ou relancées). */
	dismissed = $state<string[]>([]);
	/** Tâche affichée dans la fenêtre de détail. */
	detailId = $state<string | null>(null);
	detailOpen = $state(false);

	/** Les tâches qui occupent l'instance relèvent du pilotage ; les autres de la gestion des parties. */
	canAct(job: Job): boolean {
		return session.can(job.holdsInstance ? 'server.control' : 'game.manage');
	}

	/** Relance impossible tant qu'une autre tâche occupe l'instance. */
	blockedByInstance(job: Job): boolean {
		return job.holdsInstance && !!server.busyJob;
	}

	open(id: string): void {
		this.detailId = id;
		this.detailOpen = true;
	}

	dismiss(job: Job): void {
		this.dismissed = [...this.dismissed, job.id];
		toast.info(tm('tasks.attention.dismissed'), {
			action: { label: tm('tasks.attention.undo'), onclick: () => (this.dismissed = this.dismissed.filter((id) => id !== job.id)) }
		});
	}

	retry(job: Job): void {
		if (!this.canAct(job) || this.blockedByInstance(job)) return;
		if (mode.live) {
			this.dismissed = [...this.dismissed, job.id];
			if (retryJob(job.id)) toast.success(tm('tasks.toast.retried', { job: this.label(job.kind) }));
			else toast.error(t('common.errors.unknown'));
			return;
		}
		const run = jobs.simulate(job.kind, {
			target: job.target,
			holdsInstance: job.holdsInstance,
			cancellable: job.kind === 'download_mods' || job.kind === 'measure_crc',
			durationMs: RETRY_DURATION[job.kind] ?? 6000,
			steps: jobTrace(job.kind, job.target)
		});
		this.dismissed = [...this.dismissed, job.id];
		const label = this.label(job.kind);
		toast.success(tm('tasks.toast.retried', { job: label }), {
			action: { label: tm('tasks.toast.view'), onclick: () => this.open(run.id) }
		});
		this.#notify(run.id, run.done);
	}

	cancel(job: Job): void {
		jobs.cancel(job.id);
		toast.info(tm('tasks.toast.cancelled', { job: this.label(job.kind) }));
	}

	/** Lance une tâche de démonstration (réussite, échec, longue et annulable). */
	launch(demo: DemoJob): void {
		const run = jobs.simulate(demo.kind, {
			target: demo.target,
			durationMs: demo.durationMs,
			cancellable: demo.cancellable,
			failWith: demo.failWith,
			steps: jobTrace(demo.kind, demo.target)
		});
		toast.info(tm('tasks.toast.launched', { job: this.label(demo.kind) }), {
			action: { label: tm('tasks.toast.view'), onclick: () => this.open(run.id) }
		});
		this.#notify(run.id, run.done);
	}

	/** Copie manuelle : passe par le serveur (occupe l'instance, `/server-save`). */
	async backupNow(): Promise<void> {
		const ok = await server.saveNow();
		if (ok) toast.success(tm('tasks.toast.done', { job: this.label('backup') }));
		else toast.error(t('common.errors.instance.busy'));
	}

	label(kind: JobKind): string {
		return t(`common.jobKind.${kind}`);
	}

	#notify(id: string, done: Promise<string>): void {
		void done.then((status) => {
			const job = jobs.get(id);
			if (!job) return;
			const view = { label: tm('tasks.toast.view'), onclick: () => this.open(id) };
			if (status === 'done') toast.success(tm('tasks.toast.done', { job: this.label(job.kind) }), { action: view });
			else if (status === 'failed')
				toast.error(tm('tasks.toast.failed', { job: this.label(job.kind), error: jobErrorText(job) }), { action: view, timeout: 9000 });
		});
	}
}

export const taskScreen = new TaskScreen();
export { DEMO_JOBS };
