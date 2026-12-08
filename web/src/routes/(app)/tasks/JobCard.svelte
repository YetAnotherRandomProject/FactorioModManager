<!-- Tâches : carte d'une tâche en cours (progression, étape, annulation) ou à traiter (erreur, relance). -->
<script lang="ts">
	import { Ban, Eye, Lock, RotateCcw, X } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDuration, formatRelative, t } from '#lib/i18n/index.ts';
	import { JOB_ERROR_HELP, JOB_STATUS_TONE, jobErrorText, tm } from '#lib/mock/console-taches-journal.ts';
	import type { Job } from '#lib/mock/types.ts';
	import { Badge, Button, IconButton, ProgressBar } from '#lib/ui/index.ts';
	import { taskScreen } from './task-actions.svelte.ts';

	interface Props {
		job: Job;
		oncancel: (id: string) => void;
	}

	let { job, oncancel }: Props = $props();

	const active = $derived(job.status === 'running' || job.status === 'queued');
	const allowed = $derived(taskScreen.canAct(job));
	const blocked = $derived(taskScreen.blockedByInstance(job));
	const help = $derived(job.errorCode ? JOB_ERROR_HELP[job.errorCode] : undefined);
	const elapsed = $derived(formatDuration(Math.max(1, ((job.finishedAt ?? clock.now) - job.startedAt) / 1000)));
</script>

<article class="card" class:failed={job.status === 'failed'} class:interrupted={job.status === 'interrupted'}>
	<header class="head">
		<div class="title">
			<button type="button" class="name" onclick={() => taskScreen.open(job.id)}>{t(`common.jobKind.${job.kind}`)}</button>
			{#if job.target}<span class="target">{job.target}</span>{/if}
		</div>
		<div class="badges">
			{#if job.holdsInstance}
				<Badge status="warn" icon={Lock} title={tm('tasks.holdsInstanceHint')}>{tm('tasks.holdsInstance')}</Badge>
			{/if}
			<Badge status={JOB_STATUS_TONE[job.status]} dot>{t(`common.status.${job.status}`)}</Badge>
		</div>
	</header>

	{#if active}
		<ProgressBar
			value={job.progress ?? undefined}
			indeterminate={job.progress === null}
			label={job.step ? t(job.step.key, job.step.params) : t('common.jobSteps.queued')}
			status="info"
			size="sm"
		/>
	{:else}
		<p class="error">{jobErrorText(job)}</p>
		{#if help}<p class="help">{tm(help.key)}</p>{/if}
	{/if}

	<footer class="foot">
		<span class="meta">
			{tm('tasks.startedBy', { account: job.account ?? tm('tasks.system'), when: formatRelative(job.startedAt, clock.now) })}
			{#if active}· {tm('tasks.elapsed', { duration: elapsed })}{/if}
		</span>
		<span class="spacer"></span>
		<IconButton icon={Eye} label={t('common.actions.details')} size="sm" onclick={() => taskScreen.open(job.id)} />
		{#if active && job.cancellable}
			<Button size="sm" variant="danger" icon={Ban} disabled={!allowed} title={allowed ? undefined : tm('tasks.notAllowed')} onclick={() => oncancel(job.id)}>
				{t('common.actions.cancel')}
			</Button>
		{:else if !active}
			{#if help?.href && help.linkKey}
				<Button size="sm" variant="ghost" href={help.href}>{tm(help.linkKey)}</Button>
			{/if}
			<Button size="sm" variant="ghost" icon={X} onclick={() => taskScreen.dismiss(job)}>{tm('tasks.attention.dismiss')}</Button>
			<Button
				size="sm"
				variant="primary"
				icon={RotateCcw}
				disabled={!allowed || blocked}
				title={!allowed ? tm('tasks.notAllowed') : blocked ? tm('tasks.instanceBusy') : undefined}
				onclick={() => taskScreen.retry(job)}>{tm('tasks.attention.retry')}</Button
			>
		{/if}
	</footer>
</article>

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		padding: var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-left: 3px solid var(--c-info);
		border-radius: var(--radius);
	}

	.card.failed {
		border-left-color: var(--c-error);
	}

	.card.interrupted {
		border-left-color: var(--c-warn);
	}

	.head,
	.foot {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.title {
		display: flex;
		align-items: baseline;
		gap: var(--sp-2);
		min-width: 0;
		flex: 1;
	}

	.name {
		font-weight: 700;
		color: var(--c-heading);
		text-align: left;
	}

	.name:hover,
	.name:focus-visible {
		color: var(--c-orange-hi);
		text-decoration: underline;
	}

	.target {
		overflow: hidden;
		font-size: var(--fs-sm);
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--c-text-muted);
	}

	.badges {
		display: flex;
		gap: var(--sp-2);
	}

	.error {
		font-size: var(--fs-sm);
		color: var(--c-error);
	}

	.card.interrupted .error {
		color: var(--c-warn);
	}

	.help {
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}

	.meta {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}
</style>
