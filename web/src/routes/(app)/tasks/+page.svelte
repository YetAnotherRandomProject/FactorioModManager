<!--
	Écran 17 : tâches (PLAN.md §6.2, §3.0 et §3.9). Progression en direct, annulation, erreurs,
	tâches interrompues par un redémarrage du manager à relancer, historique filtrable.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { Activity, Archive, CircleAlert, CircleCheck, CircleX, FlaskConical, History, ListChecks, Lock, LockOpen, Radio } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatDuration, formatPercent, formatRelative, t } from '#lib/i18n/index.ts';
	import { JOB_STATUS_TONE, jobErrorText, tm } from '#lib/mock/console-taches-journal.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { Job, JobKind, JobStatus } from '#lib/mock/types.ts';
	import { DAY, sleep } from '#lib/mock/util.ts';
	import { Alert, Badge, Button, ConfirmDialog, EmptyState, Menu, PageHeader, Panel, Segmented, Select, StatTile, Table, Tooltip } from '#lib/ui/index.ts';
	import type { Column, MenuItem } from '#lib/ui/types.ts';
	import JobCard from './JobCard.svelte';
	import JobDetail from './JobDetail.svelte';
	import { DEMO_JOBS, taskScreen } from './task-actions.svelte.ts';

	type StatusFilter = 'all' | 'running' | 'done' | 'failed' | 'interrupted' | 'cancelled';
	const STATUS_FILTERS: StatusFilter[] = ['all', 'running', 'done', 'failed', 'interrupted', 'cancelled'];

	let statusFilter = $state<StatusFilter>('all');
	let kindFilter = $state<JobKind | ''>('');
	let sortKey = $state<string | null>('started');
	let sortDir = $state<'asc' | 'desc'>('desc');
	let cancelId = $state<string | null>(null);
	let cancelOpen = $state(false);

	const isActive = (j: Job) => j.status === 'running' || j.status === 'queued';
	const matchesStatus = (j: Job, f: StatusFilter) => f === 'all' || (f === 'running' ? isActive(j) : j.status === f);

	const running = $derived(jobs.items.filter(isActive));
	const attention = $derived(
		jobs.items.filter((j) => (j.status === 'failed' || j.status === 'interrupted') && !taskScreen.dismissed.includes(j.id))
	);
	const doneDay = $derived(jobs.items.filter((j) => j.status === 'done' && (j.finishedAt ?? 0) > clock.now - DAY).length);
	const failedWeek = $derived(jobs.items.filter((j) => j.status === 'failed' && (j.finishedAt ?? 0) > clock.now - 7 * DAY).length);
	const busy = $derived(server.busyJob);

	const statusOptions = $derived(
		STATUS_FILTERS.map((f) => ({
			value: f,
			label: f === 'all' ? tm('tasks.history.all') : t(`common.status.${f}`),
			count: jobs.items.filter((j) => matchesStatus(j, f)).length
		}))
	);

	const kindOptions = $derived([
		{ value: '' as JobKind | '', label: tm('tasks.history.kindAll') },
		...[...new Set(jobs.items.map((j) => j.kind))].map((k) => ({ value: k as JobKind | '', label: t(`common.jobKind.${k}`) }))
	]);

	const rows = $derived(jobs.items.filter((j) => matchesStatus(j, statusFilter) && (!kindFilter || j.kind === kindFilter)));

	const cancelJob = $derived(cancelId ? jobs.get(cancelId) : undefined);

	function askCancel(id: string) {
		cancelId = id;
		cancelOpen = true;
	}

	const canDemo = $derived(session.can('game.manage'));
	const demoItems = $derived<MenuItem[]>([
		...DEMO_JOBS.map((d) => ({ label: tm(`tasks.demo.${d.id}`), icon: d.failWith ? CircleX : Activity, disabled: !canDemo, onclick: () => taskScreen.launch(d) })),
		{
			label: tm('tasks.demo.backupNow'),
			icon: Archive,
			separator: true,
			disabled: !session.can('server.control') || !!busy || !server.isRunning,
			onclick: () => void taskScreen.backupNow()
		}
	]);

	function duration(job: Job): number {
		return Math.max(1, ((job.finishedAt ?? clock.now) - job.startedAt) / 1000);
	}

	function resultText(job: Job): string {
		switch (job.status) {
			case 'done':
				return tm('tasks.result.done', { duration: formatDuration(duration(job)) });
			case 'cancelled':
				return tm('tasks.result.cancelled');
			case 'queued':
				return tm('tasks.result.queued');
			case 'running':
				return tm('tasks.result.running', {
					percent: job.progress === null ? '…' : formatPercent(job.progress / 100),
					step: job.step ? t(job.step.key, job.step.params) : ''
				});
			default:
				return jobErrorText(job);
		}
	}

	const statusOrder: Record<JobStatus, number> = { running: 0, queued: 1, failed: 2, interrupted: 3, cancelled: 4, done: 5 };

	const columns = $derived<Column<Job>[]>([
		{ key: 'kind', label: tm('tasks.fields.kind'), cell: kindCell, sortable: true, sortValue: (j) => t(`common.jobKind.${j.kind}`) },
		{ key: 'target', label: tm('tasks.fields.target'), value: (j) => j.target ?? '—', sortable: true, hideOnNarrow: true },
		{ key: 'status', label: tm('tasks.fields.status'), cell: statusCell, sortable: true, sortValue: (j) => statusOrder[j.status], width: '130px' },
		{ key: 'account', label: tm('tasks.fields.account'), value: (j) => j.account ?? tm('tasks.system'), sortable: true, hideOnNarrow: true },
		{ key: 'started', label: tm('tasks.fields.started'), cell: startedCell, sortable: true, sortValue: (j) => j.startedAt, width: '150px' },
		{ key: 'duration', label: tm('tasks.fields.duration'), value: (j) => formatDuration(duration(j)), sortable: true, sortValue: (j) => duration(j), align: 'right', width: '100px' },
		{ key: 'result', label: tm('tasks.fields.result'), cell: resultCell }
	]);
</script>

{#snippet kindCell(job: Job)}
	<span class="kind">
		{t(`common.jobKind.${job.kind}`)}
		{#if job.holdsInstance}
			<Tooltip text={tm('tasks.holdsInstanceHint')}><Lock size={12} aria-label={tm('tasks.holdsInstance')} /></Tooltip>
		{/if}
	</span>
{/snippet}

{#snippet statusCell(job: Job)}
	<Badge status={JOB_STATUS_TONE[job.status]} dot>{t(`common.status.${job.status}`)}</Badge>
{/snippet}

{#snippet startedCell(job: Job)}
	<Tooltip text={formatDate(job.startedAt, 'long')}>
		<time datetime={new Date(job.startedAt).toISOString()}>{formatRelative(job.startedAt, clock.now)}</time>
	</Tooltip>
{/snippet}

{#snippet resultCell(job: Job)}
	<span class="result status-{JOB_STATUS_TONE[job.status]}">{resultText(job)}</span>
{/snippet}

<svelte:head><title>{tm('tasks.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={tm('tasks.title')} description={tm('tasks.description')} icon={ListChecks}>
		{#snippet meta()}
			<Tooltip text={tm('tasks.liveHint')}><Badge status="ok" icon={Radio}>{tm('tasks.live')}</Badge></Tooltip>
		{/snippet}
		{#snippet actions()}
			{#if !mode.live}<Menu label={tm('tasks.demo.menu')} icon={FlaskConical} variant="default" items={demoItems} />{/if}
		{/snippet}
	</PageHeader>

	{#if busy}
		<Alert kind="info" icon={Lock}>
			{tm('tasks.busy', { job: t(`common.jobKind.${busy.kind}`) })}
			{#snippet actions()}
				<Button size="sm" variant="ghost" onclick={() => taskScreen.open(busy.id)}>{tm('tasks.busyView')}</Button>
			{/snippet}
		</Alert>
	{/if}

	<div class="tiles">
		<StatTile label={tm('tasks.tiles.running')} icon={Activity} value={String(running.length)} status={running.length ? 'info' : undefined} />
		<StatTile
			label={busy ? tm('tasks.tiles.instanceBusy') : tm('tasks.tiles.instanceFree')}
			icon={busy ? Lock : LockOpen}
			value={busy ? t(`common.jobKind.${busy.kind}`) : t(`common.status.${server.state}`)}
			status={busy ? 'warn' : 'ok'}
		/>
		<StatTile
			label={tm('tasks.tiles.attention')}
			icon={CircleAlert}
			value={String(attention.length)}
			hint={tm('tasks.tiles.attentionHint')}
			status={attention.length ? 'warn' : 'ok'}
		/>
		<StatTile label={tm('tasks.tiles.done')} icon={CircleCheck} value={String(doneDay)} hint={tm('tasks.tiles.doneHint')} />
		<StatTile
			label={tm('tasks.tiles.failed')}
			icon={CircleX}
			value={String(failedWeek)}
			hint={tm('tasks.tiles.failedHint')}
			status={failedWeek ? 'error' : undefined}
		/>
	</div>

	<div class="grid-2">
		<Panel title={tm('tasks.running.title')} icon={Activity}>
			{#if running.length === 0}
				<EmptyState compact icon={CircleCheck} title={tm('tasks.running.empty')} description={tm('tasks.running.emptyText')} />
			{:else}
				<div class="cards">
					{#each running as job (job.id)}
						<JobCard {job} oncancel={askCancel} />
					{/each}
				</div>
			{/if}
		</Panel>

		<Panel title={tm('tasks.attention.title')} subtitle={tm('tasks.attention.subtitle')} icon={CircleAlert}>
			{#if attention.length === 0}
				<EmptyState compact icon={CircleCheck} title={tm('tasks.attention.empty')} description={tm('tasks.attention.emptyText')} />
			{:else}
				<div class="cards">
					{#each attention as job (job.id)}
						<JobCard {job} oncancel={askCancel} />
					{/each}
				</div>
			{/if}
		</Panel>
	</div>

	<Panel title={tm('tasks.history.title')} icon={History}>
		{#snippet actions()}
			<Select bind:value={kindFilter} options={kindOptions} size="sm" />
		{/snippet}
		<div class="stack">
			<Segmented options={statusOptions} bind:value={statusFilter} label={tm('tasks.history.statusLabel')} size="sm" />
			<Table
				{columns}
				{rows}
				rowKey={(j) => j.id}
				selectable
				selected={taskScreen.detailOpen ? taskScreen.detailId : null}
				onselect={(j) => taskScreen.open(j.id)}
				bind:sortKey
				bind:sortDir
				rowClass={(j) => (j.status === 'failed' ? 'error' : j.status === 'interrupted' ? 'warn' : j.status === 'cancelled' ? 'muted' : '')}
				caption={tm('tasks.history.title')}
				maxHeight="520px"
			>
				{#snippet empty()}
					<EmptyState compact title={tm('tasks.history.empty')}>
						<Button
							size="sm"
							onclick={() => {
								statusFilter = 'all';
								kindFilter = '';
							}}>{tm('tasks.history.resetFilters')}</Button
						>
					</EmptyState>
				{/snippet}
			</Table>
		</div>
	</Panel>
</div>

<JobDetail oncancel={askCancel} />

<ConfirmDialog
	bind:open={cancelOpen}
	title={tm('tasks.cancel.title')}
	message={tm('tasks.cancel.message', { job: cancelJob ? t(`common.jobKind.${cancelJob.kind}`) : '' })}
	confirmLabel={tm('tasks.cancel.confirm')}
	cancelLabel={tm('tasks.cancel.keep')}
	variant="danger"
	onconfirm={async () => {
		await sleep(400);
		if (cancelJob && (cancelJob.status === 'running' || cancelJob.status === 'queued')) taskScreen.cancel(cancelJob);
	}}
/>

<style>
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: var(--sp-3);
	}

	.cards {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}

	.kind {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		color: var(--c-heading);
	}

	.result {
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}

	.result.status-error {
		color: var(--c-error);
	}

	.result.status-warn {
		color: var(--c-warn);
	}

	.result.status-info {
		color: var(--c-info);
	}
</style>
