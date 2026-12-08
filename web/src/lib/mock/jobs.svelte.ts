/**
 * File de tâches simulée (PLAN.md §3.0). Toute action longue d'un écran devrait passer par ici
 * pour apparaître dans l'écran Tâches et, si elle occupe l'instance, griser les boutons
 * Démarrer / Arrêter partout.
 *
 *   const job = jobs.simulate('install_headless', { target: '2.1.26', durationMs: 6000,
 *     steps: [{ key: 'common.jobSteps.downloading', params: { name: 'headless', version: '2.1.26' } }] });
 *   await job.done; // résolu quand la tâche est terminée (status 'done' ou 'failed')
 */
import { JOBS } from './core.ts';
import { session } from './session.svelte.ts';
import type { I18nMessage, Job, JobKind, JobStatus } from './types.ts';
import { ulid } from './util.ts';

export interface SimulateOptions {
	target?: string | null;
	/** Durée totale simulée (ms). */
	durationMs?: number;
	/** Étapes successives affichées pendant la progression. */
	steps?: I18nMessage[];
	holdsInstance?: boolean;
	cancellable?: boolean;
	/** Simule un échec à la fin, avec ce code d'erreur. */
	failWith?: { code: string; params?: Record<string, string> };
	/** Progression indéterminée (pas de pourcentage). */
	indeterminate?: boolean;
}

export interface SimulatedJob {
	id: string;
	/** Résolu avec le statut final (`done`, `failed` ou `cancelled`). */
	done: Promise<JobStatus>;
}

class JobStore {
	items = $state<Job[]>(structuredClone(JOBS as Job[]));
	#cancelled = new Set<string>();

	constructor() {
		// Fait avancer les tâches « running » du scénario initial.
		for (const job of this.items) {
			if (job.status === 'running') this.#animate(job.id, 45_000, [], undefined, job.progress ?? 0);
		}
	}

	get running(): Job[] {
		return this.items.filter((j) => j.status === 'running' || j.status === 'queued');
	}

	/** Tâche qui occupe l'instance (Démarrer / Arrêter désactivés), s'il y en a une. */
	get instanceJob(): Job | undefined {
		return this.items.find((j) => j.holdsInstance && (j.status === 'running' || j.status === 'queued'));
	}

	get(id: string): Job | undefined {
		return this.items.find((j) => j.id === id);
	}

	/** Crée une tâche « running » pilotée à la main (progress / finish). */
	create(kind: JobKind, options: Pick<SimulateOptions, 'target' | 'holdsInstance' | 'cancellable'> = {}): string {
		const job: Job = {
			id: ulid(),
			kind,
			status: 'running',
			account: session.account?.username ?? null,
			startedAt: Date.now(),
			finishedAt: null,
			progress: 0,
			step: null,
			target: options.target ?? null,
			holdsInstance: options.holdsInstance ?? false,
			cancellable: options.cancellable ?? false
		};
		this.items = [job, ...this.items];
		return job.id;
	}

	update(id: string, patch: Partial<Job>): void {
		const job = this.items.find((j) => j.id === id);
		if (job) Object.assign(job, patch);
	}

	progress(id: string, progress: number | null, step?: I18nMessage | null): void {
		this.update(id, step === undefined ? { progress } : { progress, step });
	}

	finish(id: string, status: Exclude<JobStatus, 'queued' | 'running'> = 'done', error?: SimulateOptions['failWith']): void {
		const job = this.items.find((j) => j.id === id);
		if (!job || (job.status !== 'running' && job.status !== 'queued')) return;
		job.status = status;
		job.finishedAt = Date.now();
		job.step = null;
		if (status === 'done') job.progress = 100;
		if (error) {
			job.errorCode = error.code;
			job.errorParams = error.params;
		}
	}

	cancel(id: string): void {
		this.#cancelled.add(id);
		this.finish(id, 'cancelled');
	}

	/** Relance une tâche interrompue ou en échec (nouvelle tâche du même type). */
	retry(id: string): SimulatedJob | undefined {
		const job = this.get(id);
		if (!job) return undefined;
		return this.simulate(job.kind, { target: job.target, holdsInstance: job.holdsInstance });
	}

	/** Crée une tâche qui progresse toute seule jusqu'à la fin. */
	simulate(kind: JobKind, options: SimulateOptions = {}): SimulatedJob {
		const id = this.create(kind, options);
		const done = this.#animate(id, options.durationMs ?? 4000, options.steps ?? [], options.failWith, 0, options.indeterminate);
		return { id, done };
	}

	#animate(
		id: string,
		durationMs: number,
		steps: I18nMessage[],
		failWith: SimulateOptions['failWith'],
		from = 0,
		indeterminate = false
	): Promise<JobStatus> {
		return new Promise((resolve) => {
			const started = Date.now() - (from / 100) * durationMs;
			const timer = setInterval(() => {
				if (this.#cancelled.has(id)) {
					clearInterval(timer);
					resolve('cancelled');
					return;
				}
				const ratio = Math.min(1, (Date.now() - started) / durationMs);
				const stepIndex = Math.min(steps.length - 1, Math.floor(ratio * steps.length));
				this.progress(id, indeterminate ? null : Math.round(ratio * 100), steps[stepIndex] ?? undefined);
				if (ratio >= 1) {
					clearInterval(timer);
					if (failWith) {
						this.finish(id, 'failed', failWith);
						resolve('failed');
					} else {
						this.finish(id, 'done');
						resolve('done');
					}
				}
			}, 250);
		});
	}
}

export const jobs = new JobStore();
