<!-- Tâches : fenêtre de détail d'une tâche (champs, déroulé des étapes, erreur, actions). -->
<script lang="ts">
	import { Ban, Check, Circle, CircleX, ListChecks, LoaderCircle, RotateCcw } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatDuration, formatRelative, t } from '#lib/i18n/index.ts';
	import { JOB_ERROR_HELP, JOB_STATUS_TONE, jobErrorText, jobTrace, tm, traceIndex } from '#lib/mock/console-taches-journal.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { Alert, Badge, Button, KeyValue, Modal, ProgressBar } from '#lib/ui/index.ts';
	import type { KeyValueItem } from '#lib/ui/types.ts';
	import { taskScreen } from './task-actions.svelte.ts';

	interface Props {
		oncancel: (id: string) => void;
	}

	let { oncancel }: Props = $props();

	const job = $derived(taskScreen.detailId ? jobs.get(taskScreen.detailId) : undefined);
	const active = $derived(job?.status === 'running' || job?.status === 'queued');
	const trace = $derived(job ? jobTrace(job.kind, job.target) : []);
	const reached = $derived(job ? traceIndex(job, trace) : 0);
	const help = $derived(job?.errorCode ? JOB_ERROR_HELP[job.errorCode] : undefined);

	const items = $derived.by((): KeyValueItem[] => {
		if (!job) return [];
		const end = job.finishedAt ?? clock.now;
		return [
			{ label: tm('tasks.fields.kind'), value: t(`common.jobKind.${job.kind}`) },
			{ label: tm('tasks.fields.target'), value: job.target ?? '—' },
			{ label: tm('tasks.fields.account'), value: job.account ?? tm('tasks.system') },
			{ label: tm('tasks.fields.started'), value: `${formatDate(job.startedAt, 'long')} (${formatRelative(job.startedAt, clock.now)})` },
			{ label: tm('tasks.fields.finished'), value: job.finishedAt ? formatDate(job.finishedAt, 'long') : '—' },
			{ label: tm('tasks.fields.duration'), value: formatDuration(Math.max(1, (end - job.startedAt) / 1000)) },
			{
				label: tm('tasks.fields.holdsInstance'),
				value: job.holdsInstance ? t('common.actions.yes') : t('common.actions.no'),
				hint: job.holdsInstance ? tm('tasks.holdsInstanceHint') : undefined
			},
			{ label: tm('tasks.fields.cancellable'), value: job.cancellable ? t('common.actions.yes') : t('common.actions.no') },
			{ label: tm('tasks.fields.id'), value: job.id, mono: true }
		];
	});

	function stepState(i: number): 'done' | 'current' | 'failed' | 'todo' {
		if (!job) return 'todo';
		if (job.status === 'done' || i < reached) return 'done';
		if (i === reached) {
			if (active) return 'current';
			if (job.status === 'failed' || job.status === 'interrupted' || job.status === 'cancelled') return 'failed';
		}
		return 'todo';
	}
</script>

<Modal bind:open={taskScreen.detailOpen} title={job ? t(`common.jobKind.${job.kind}`) : ''} icon={ListChecks} size="lg">
	{#if job}
		<div class="stack">
			<div class="row">
				<Badge status={JOB_STATUS_TONE[job.status]} dot>{t(`common.status.${job.status}`)}</Badge>
				{#if job.holdsInstance}<Badge status="warn">{tm('tasks.holdsInstance')}</Badge>{/if}
				{#if job.target}<span class="muted">{job.target}</span>{/if}
			</div>

			{#if active}
				<ProgressBar
					value={job.progress ?? undefined}
					indeterminate={job.progress === null}
					label={job.step ? t(job.step.key, job.step.params) : t('common.jobSteps.queued')}
					status="info"
				/>
			{/if}

			{#if job.status === 'failed' || job.status === 'interrupted'}
				<Alert kind={job.status === 'failed' ? 'error' : 'warn'} title={tm('tasks.fields.error')}>
					<p>{jobErrorText(job)}</p>
					{#if job.errorCode}<p class="mono dim small">{job.errorCode}</p>{/if}
					{#if help}<p class="small">{tm(help.key)}</p>{/if}
					{#snippet actions()}
						{#if help?.href && help.linkKey}
							<Button size="sm" variant="ghost" href={help.href}>{tm(help.linkKey)}</Button>
						{/if}
					{/snippet}
				</Alert>
			{/if}

			<KeyValue {items} columns={2} />

			<section>
				<h3 class="section">{tm('tasks.detail.trace')}</h3>
				<p class="dim small">{tm('tasks.detail.traceHint')}</p>
				<ol class="trace" role="list">
					{#each trace as step, i (i)}
						{@const state = stepState(i)}
						<li class="step {state}">
							<span class="mark" aria-hidden="true">
								{#if state === 'done'}<Check size={14} />
								{:else if state === 'current'}<LoaderCircle size={14} class="spin" />
								{:else if state === 'failed'}<CircleX size={14} />
								{:else}<Circle size={14} />{/if}
							</span>
							<span>{t(step.key, step.params)}</span>
							{#if state === 'failed'}<span class="failed-note">{tm('tasks.detail.stepFailed')}</span>{/if}
						</li>
					{/each}
				</ol>
			</section>
		</div>
	{/if}

	{#snippet footer()}
		{#if job && active && job.cancellable && taskScreen.canAct(job)}
			<Button variant="danger" icon={Ban} onclick={() => oncancel(job.id)}>{t('common.actions.cancelJob')}</Button>
		{/if}
		{#if job && (job.status === 'failed' || job.status === 'interrupted') && taskScreen.canAct(job)}
			<Button
				variant="primary"
				icon={RotateCcw}
				disabled={taskScreen.blockedByInstance(job)}
				title={taskScreen.blockedByInstance(job) ? tm('tasks.instanceBusy') : undefined}
				onclick={() => {
					if (job) taskScreen.retry(job);
					taskScreen.detailOpen = false;
				}}>{tm('tasks.attention.retry')}</Button
			>
		{/if}
		<span class="spacer"></span>
		<Button onclick={() => (taskScreen.detailOpen = false)}>{t('common.actions.close')}</Button>
	{/snippet}
</Modal>

<style>
	.small {
		font-size: var(--fs-sm);
	}

	.section {
		font-size: var(--fs-sm);
		font-weight: 700;
		color: var(--c-ocre);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.trace {
		margin-top: var(--sp-2);
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.step {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		min-height: var(--row-h);
		font-size: var(--fs-sm);
		color: var(--c-text-dim);
	}

	.mark {
		display: inline-flex;
	}

	.step.done {
		color: var(--c-text);
	}

	.step.done .mark {
		color: var(--c-ok);
	}

	.step.current {
		color: var(--c-heading);
	}

	.step.current .mark {
		color: var(--c-info);
	}

	.step.failed,
	.step.failed .mark {
		color: var(--c-error);
	}

	.failed-note {
		margin-left: auto;
		font-size: var(--fs-xs);
	}

	.step :global(.spin) {
		animation: spin 1s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
