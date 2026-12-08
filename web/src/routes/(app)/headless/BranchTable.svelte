<!--
	Headless : version courante de chaque branche installée (en attente, épinglage, canal, saves).
	Un tableau plutôt que des cartes : il y a autant de lignes que de branches installées
	(2.1, 2.0, mais aussi 1.1, 0.17… pour de vieilles saves).
-->
<script lang="ts">
	import { ArrowRightLeft, FlaskConical, ListTree, Pin, PinOff, Play, ShieldCheck } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { announcedWithoutHash, versionKey } from '#lib/mock/partie-headless-copies.ts';
	import { saves as savesStore } from '#lib/mock/saves.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { BranchState } from '#lib/mock/types.ts';
	import { Alert, Badge, ConfirmDialog, Menu, Table, Tooltip, toast } from '#lib/ui/index.ts';
	import type { Column, MenuItem } from '#lib/ui/types.ts';
	import { headless } from './headless.svelte.ts';

	interface Props {
		onswitch: (branch: string) => void;
		onpin: (branch: string, version?: string) => void;
		onbrowse: (branch: string) => void;
	}

	let { onswitch, onpin, onbrowse }: Props = $props();

	const canManage = $derived(session.can('game.manage'));

	let experimentalBranch = $state<BranchState | null>(null);
	let experimentalOpen = $state(false);

	function askExperimental(b: BranchState) {
		experimentalBranch = b;
		experimentalOpen = true;
	}

	function toStable(b: BranchState) {
		headless.setChannel(b.branch, 'stable');
		toast.success(t('partie-headless-copies.headless.branches.channelStable', { branch: b.branch }));
	}

	function confirmExperimental() {
		const b = experimentalBranch;
		if (!b) return;
		headless.setChannel(b.branch, 'experimental');
		toast.warn(t('partie-headless-copies.headless.branches.channelExperimental', { branch: b.branch, version: b.latestAvailable }));
	}

	function unpin(b: BranchState) {
		headless.unpin(b.branch);
		toast.info(t('partie-headless-copies.headless.branches.unpinned', { branch: b.branch }));
	}

	function menu(b: BranchState): MenuItem[] {
		const pending = headless.pending(b.branch);
		const items: MenuItem[] = [];
		if (pending && pending.state === 'ready') {
			items.push({
				label: t('partie-headless-copies.headless.branches.switch', { version: pending.version }),
				icon: ArrowRightLeft,
				disabled: server.activeSave?.branch === b.branch && !!server.busyJob,
				onclick: () => onswitch(b.branch)
			});
		}
		items.push({
			label: b.pinnedVersion ? t('partie-headless-copies.headless.branches.changePin') : t('partie-headless-copies.headless.branches.pin'),
			icon: Pin,
			onclick: () => onpin(b.branch)
		});
		if (b.pinnedVersion) items.push({ label: t('partie-headless-copies.headless.branches.unpin'), icon: PinOff, onclick: () => unpin(b) });
		items.push(
			b.channel === 'stable'
				? { label: t('partie-headless-copies.headless.branches.toExperimental'), icon: FlaskConical, separator: true, onclick: () => askExperimental(b) }
				: { label: t('partie-headless-copies.headless.branches.toStable'), icon: ShieldCheck, separator: true, onclick: () => toStable(b) }
		);
		items.push({ label: t('partie-headless-copies.headless.branches.browse', { branch: b.branch }), icon: ListTree, onclick: () => onbrowse(b.branch) });
		return items;
	}

	const columns = $derived<Column<BranchState>[]>([
		{ key: 'branch', label: t('common.fields.branch'), cell: branchCell, width: '120px', sortable: true, sortValue: (b) => versionKey(b.branch) },
		{ key: 'current', label: t('partie-headless-copies.headless.branches.current'), cell: currentCell },
		{ key: 'pending', label: t('partie-headless-copies.headless.branches.pending'), cell: pendingCell },
		{ key: 'pinned', label: t('partie-headless-copies.headless.branches.pinned'), cell: pinnedCell },
		{ key: 'latest', label: t('partie-headless-copies.headless.branches.latest'), cell: latestCell, hideOnNarrow: true },
		{ key: 'saves', label: t('partie-headless-copies.headless.branches.saves'), cell: savesCell, hideOnNarrow: true },
		{ key: 'actions', label: '', cell: actionsCell, align: 'right', width: '56px' }
	]);
</script>

{#snippet branchCell(b: BranchState)}
	<div class="cell">
		<span class="mono strong">{b.branch}</span>
		<Badge status={b.channel === 'experimental' ? 'warn' : 'neutral'} icon={b.channel === 'experimental' ? FlaskConical : ShieldCheck}>
			{t(`common.channel.${b.channel}`)}
		</Badge>
	</div>
{/snippet}

{#snippet currentCell(b: BranchState)}
	{@const cur = headless.current(b.branch)}
	{@const active = server.activeSave?.branch === b.branch}
	<div class="cell">
		<span class="mono current">{cur?.version ?? '—'}</span>
		{#if active}<Badge status="ok" dot>{t('partie-headless-copies.headless.branches.activeGame')}</Badge>{/if}
		{#if active && server.isRunning && cur && server.installVersion !== cur.version}
			<Tooltip text={t('partie-headless-copies.headless.branches.runningOtherHint')}>
				<Badge status="info" icon={Play}>{t('partie-headless-copies.headless.branches.runningOther', { version: server.installVersion })}</Badge>
			</Tooltip>
		{/if}
	</div>
{/snippet}

{#snippet pendingCell(b: BranchState)}
	{@const pending = headless.pending(b.branch)}
	{#if pending}
		<div class="cell">
			<span class="mono">{pending.version}</span>
			{#if pending.state === 'downloading'}
				<Badge status="info">{t('common.status.downloading')}</Badge>
			{:else if headless.scheduled.includes(b.branch)}
				<Badge status="info">{t('partie-headless-copies.headless.branches.scheduled')}</Badge>
			{/if}
		</div>
	{:else}
		<span class="dim">{t('common.ui.none')}</span>
	{/if}
{/snippet}

{#snippet pinnedCell(b: BranchState)}
	{#if b.pinnedVersion}
		<Tooltip text={t('partie-headless-copies.headless.branches.pinnedHint')}>
			<Badge status="warn" icon={Pin}>{b.pinnedVersion}</Badge>
		</Tooltip>
	{:else}
		<span class="dim">{t('partie-headless-copies.headless.branches.notPinned')}</span>
	{/if}
{/snippet}

{#snippet latestCell(b: BranchState)}
	{@const noHash = announcedWithoutHash(b.branch, b.channel)}
	<div class="cell">
		<span class="mono">{b.latestAvailable}</span>
		{#if noHash}
			<Tooltip text={t('partie-headless-copies.headless.branches.noHashHint')}>
				<Badge status="neutral">{t('partie-headless-copies.headless.branches.noHash', { version: noHash.version })}</Badge>
			</Tooltip>
		{/if}
	</div>
{/snippet}

{#snippet savesCell(b: BranchState)}
	{@const list = savesStore.list.filter((s) => s.branch === b.branch)}
	{#if list.length}
		<span class="saves">
			{#each list as s, i (s.id)}
				<a href="/saves/{s.id}">{s.name}</a><span class="dim small mono">&nbsp;{s.gameVersion}</span>{#if i < list.length - 1}<span>,&nbsp;</span>{/if}
			{/each}
		</span>
	{:else}
		<span class="dim">{t('partie-headless-copies.headless.branches.noSaves')}</span>
	{/if}
{/snippet}

{#snippet actionsCell(b: BranchState)}
	{#if canManage}
		<Menu ariaLabel={t('partie-headless-copies.headless.branches.actions', { branch: b.branch })} size="sm" items={menu(b)} />
	{/if}
{/snippet}

<Table
	{columns}
	rows={headless.sortedBranches}
	rowKey={(b) => b.branch}
	rowClass={(b) => (headless.pending(b.branch)?.state === 'ready' ? 'warn' : '')}
	emptyText={t('partie-headless-copies.headless.empty.title')}
/>

<ConfirmDialog
	bind:open={experimentalOpen}
	title={t('partie-headless-copies.headless.experimental.title', { branch: experimentalBranch?.branch ?? '' })}
	variant="danger"
	confirmLabel={t('partie-headless-copies.headless.experimental.confirm')}
	checkboxLabel={t('partie-headless-copies.headless.experimental.checkbox')}
	onconfirm={confirmExperimental}
>
	<div class="stack">
		<Alert kind="error" title={t('partie-headless-copies.headless.experimental.alertTitle')}>
			<ul class="warn-list">
				<li>{t('partie-headless-copies.headless.experimental.sameVersion')}</li>
				<li>{t('partie-headless-copies.headless.experimental.unstable')}</li>
				<li>{t('partie-headless-copies.headless.experimental.noReturn')}</li>
				<li>{t('partie-headless-copies.headless.experimental.steam')}</li>
			</ul>
		</Alert>
		<p class="muted">{t('partie-headless-copies.headless.experimental.effect')}</p>
	</div>
</ConfirmDialog>

<style>
	.cell {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}

	.strong {
		font-weight: 700;
	}

	.current {
		font-weight: 700;
		color: var(--c-orange-hi);
	}

	.small {
		font-size: var(--fs-xs);
	}

	.warn-list {
		margin: var(--sp-2) 0 0;
		padding-left: var(--sp-5);
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}
</style>
