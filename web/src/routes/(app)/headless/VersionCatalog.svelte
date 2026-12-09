<!--
	Headless : catalogue de toutes les versions publiées du headless Linux (0.13 à 2.2), groupées
	par branche majeure (2.x, 1.x, 0.x), filtrables par canal et par recherche. Chaque version
	peut être installée ; une branche installée peut être épinglée sur n'importe laquelle.
-->
<script lang="ts">
	import { Download, FlaskConical, Layers, Pin, Search, ShieldCheck } from '@lucide/svelte';
	import { formatBytes, formatDate, t } from '#lib/i18n/index.ts';
	import {
		RELEASES,
		isStrictVersion,
		knownBranches,
		latestInBranch,
		majorOf,
		releaseOf,
		versionKey,
		type ReleaseInfo
	} from '#lib/mock/partie-headless-copies.ts';
	import { liveData } from '#lib/api/live.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Badge, Button, EmptyState, IconButton, Pagination, Segmented, Table, TextInput } from '#lib/ui/index.ts';
	import type { Column, Status } from '#lib/ui/types.ts';
	import { headless } from './headless.svelte.ts';

	type ChannelFilter = 'all' | 'stable' | 'experimental';
	type VersionState = 'current' | 'pending' | 'installed' | 'retired' | 'downloading' | 'noHash' | 'available';

	interface Props {
		/** Branche affichée (« all » : toutes). */
		branch?: string;
		/** Champ de recherche (pour lui donner le focus depuis l'en-tête de page). */
		searchEl?: HTMLInputElement;
		oninstall: (version: string) => void;
		onpin: (branch: string, version: string) => void;
	}

	let { branch = $bindable('all'), searchEl = $bindable(), oninstall, onpin }: Props = $props();

	const canManage = $derived(session.can('game.manage'));
	const PAGE_SIZE = 15;

	let query = $state('');
	let channel = $state<ChannelFilter>('all');
	let page = $state(1);

	const q = $derived(query.trim());

	function matches(r: ReleaseInfo, withChannel = true): boolean {
		if (withChannel && channel !== 'all' && r.channel !== channel) return false;
		return !q || r.version.startsWith(q) || r.version.includes(q);
	}

	// Serveur réel : le catalogue de factorio.com remplace la liste fictive après le chargement.
	const releases = $derived.by(() => {
		void liveData.tick;
		return [...RELEASES];
	});
	const filtered = $derived(releases.filter((r) => matches(r)));
	const branches = $derived.by(() => {
		void liveData.tick;
		return knownBranches();
	});
	const majors = $derived([...new Set(branches.map(majorOf))]);
	const counts = $derived(
		filtered.reduce<Record<string, number>>((acc, r) => {
			acc[r.branch] = (acc[r.branch] ?? 0) + 1;
			return acc;
		}, {})
	);

	const rows = $derived(
		[...(branch === 'all' ? filtered : filtered.filter((r) => r.branch === branch))].sort((a, b) => versionKey(b.version) - versionKey(a.version))
	);
	const pageRows = $derived(rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE));

	const channelCounts = $derived({
		all: releases.filter((r) => matches(r, false) && (branch === 'all' || r.branch === branch)).length,
		stable: releases.filter((r) => matches(r, false) && r.channel === 'stable' && (branch === 'all' || r.branch === branch)).length,
		experimental: releases.filter((r) => matches(r, false) && r.channel === 'experimental' && (branch === 'all' || r.branch === branch)).length
	});

	const unknownExact = $derived(isStrictVersion(q) && !releaseOf(q));

	/* Retour en page 1 dès que la sélection change. */
	$effect(() => {
		void branch;
		void q;
		void channel;
		page = 1;
	});

	function onQuery(value: string) {
		if (value.trim()) branch = 'all';
	}

	/** Version de référence d'une branche (dernière stable, sinon dernière expérimentale). */
	function latestOf(b: string): ReleaseInfo | undefined {
		return latestInBranch(b, 'stable') ?? latestInBranch(b, 'experimental');
	}

	const selected = $derived(branch === 'all' ? null : branch);
	const selectedReleases = $derived(selected ? releases.filter((r) => r.branch === selected).sort((a, b) => versionKey(a.version) - versionKey(b.version)) : []);
	const selectedLatest = $derived(selected ? latestOf(selected) : undefined);
	const selectedLatestInstalled = $derived(!!selectedLatest && headless.installs.some((i) => i.version === selectedLatest.version));

	function stateOf(r: ReleaseInfo): VersionState {
		const install = headless.installs.find((i) => i.version === r.version);
		if (install) {
			const role = headless.role(install);
			return role === 'unused' ? 'installed' : role;
		}
		return r.sha256Known ? 'available' : 'noHash';
	}

	const stateStatus: Record<VersionState, Status> = {
		current: 'ok',
		pending: 'info',
		installed: 'ok',
		retired: 'neutral',
		downloading: 'info',
		noHash: 'warn',
		available: 'neutral'
	};

	const columns = $derived<Column<ReleaseInfo>[]>([
		{ key: 'version', label: t('common.fields.version'), cell: versionCell, width: '150px' },
		...(branch === 'all' ? [{ key: 'branch', label: t('common.fields.branch'), cell: branchCell, width: '90px' }] : []),
		{ key: 'channel', label: t('partie-headless-copies.headless.catalog.channel'), cell: channelCell, width: '140px' },
		{ key: 'releasedAt', label: t('partie-headless-copies.headless.catalog.released'), cell: dateCell, width: '130px', hideOnNarrow: true },
		{ key: 'archiveSize', label: t('partie-headless-copies.headless.catalog.archive'), cell: sizeCell, align: 'right', width: '100px', hideOnNarrow: true },
		{ key: 'state', label: t('common.fields.status'), cell: stateCell },
		{ key: 'actions', label: '', cell: actionsCell, align: 'right', width: '150px' }
	]);
</script>

{#snippet versionCell(r: ReleaseInfo)}
	<span class="mono strong">{r.version}</span>
{/snippet}

{#snippet branchCell(r: ReleaseInfo)}
	<span class="mono">{r.branch}</span>
{/snippet}

{#snippet channelCell(r: ReleaseInfo)}
	<Badge status={r.channel === 'experimental' ? 'warn' : 'neutral'} icon={r.channel === 'experimental' ? FlaskConical : ShieldCheck}>
		{t(`common.channel.${r.channel}`)}
	</Badge>
{/snippet}

{#snippet dateCell(r: ReleaseInfo)}
	<span class="nowrap">{formatDate(r.releasedAt, 'date')}</span>
{/snippet}

{#snippet sizeCell(r: ReleaseInfo)}
	<span class="nowrap num">{r.archiveSize ? formatBytes(r.archiveSize) : '—'}</span>
{/snippet}

{#snippet stateCell(r: ReleaseInfo)}
	{@const state = stateOf(r)}
	<span class="states">
		{#if state === 'available'}
			<span class="dim">{t('partie-headless-copies.headless.catalog.state.available')}</span>
		{:else}
			<Badge status={stateStatus[state]} dot={state === 'current'}>{t(`partie-headless-copies.headless.catalog.state.${state}`)}</Badge>
		{/if}
		{#if headless.branch(r.branch)?.pinnedVersion === r.version}
			<Badge status="warn" icon={Pin}>{t('partie-headless-copies.headless.role.pinned')}</Badge>
		{/if}
	</span>
{/snippet}

{#snippet actionsCell(r: ReleaseInfo)}
	{#if canManage}
		{@const state = stateOf(r)}
		{@const b = headless.branch(r.branch)}
		<span class="actions">
			{#if b && r.sha256Known && state !== 'downloading' && b.pinnedVersion !== r.version}
				<IconButton
					icon={Pin}
					size="sm"
					label={t('partie-headless-copies.headless.catalog.pin', { branch: r.branch, version: r.version })}
					onclick={() => onpin(r.branch, r.version)}
				/>
			{/if}
			{#if state === 'available'}
				<Button size="sm" icon={Download} onclick={() => oninstall(r.version)}>{t('partie-headless-copies.headless.catalog.install')}</Button>
			{/if}
		</span>
	{/if}
{/snippet}

<div class="catalog">
	<div class="toolbar">
		<TextInput
			type="search"
			icon={Search}
			label={t('partie-headless-copies.headless.catalog.search')}
			placeholder={t('partie-headless-copies.headless.catalog.searchPlaceholder')}
			bind:value={query}
			bind:inputEl={searchEl}
			oninput={onQuery}
			mono
			maxlength={16}
		/>
		<div class="filter">
			<span class="label">{t('partie-headless-copies.headless.catalog.channel')}</span>
			<Segmented
				label={t('partie-headless-copies.headless.catalog.channel')}
				options={[
					{ value: 'all' as ChannelFilter, label: t('partie-headless-copies.headless.catalog.all'), count: channelCounts.all },
					{ value: 'stable' as ChannelFilter, label: t('common.channel.stable'), icon: ShieldCheck, count: channelCounts.stable },
					{ value: 'experimental' as ChannelFilter, label: t('common.channel.experimental'), icon: FlaskConical, count: channelCounts.experimental }
				]}
				bind:value={channel}
			/>
		</div>
	</div>

	{#if unknownExact}
		<Alert kind="warn" compact>{t('partie-headless-copies.headless.catalog.unknownExact', { version: q })}</Alert>
	{/if}

	<div class="body">
		<nav class="rail" aria-label={t('partie-headless-copies.headless.catalog.branches')}>
			<button class="item" class:active={branch === 'all'} aria-pressed={branch === 'all'} onclick={() => (branch = 'all')}>
				<span class="name">{t('partie-headless-copies.headless.catalog.allBranches')}</span>
				<span class="count num">{filtered.length}</span>
			</button>
			{#each majors as major (major)}
				<div class="major">{t('partie-headless-copies.headless.catalog.major', { major })}</div>
				{#each branches.filter((b) => majorOf(b) === major) as b (b)}
					{@const installed = headless.branch(b)}
					{@const cur = headless.current(b)}
					{@const latest = latestOf(b)}
					<button
						class="item"
						class:active={branch === b}
						class:empty={!counts[b]}
						aria-pressed={branch === b}
						onclick={() => (branch = b)}
					>
						<span class="name mono">{b}</span>
						<span class="count num">{counts[b] ?? 0}</span>
						<span class="sub">
							{#if installed && cur}
								<span class="installed">{t('partie-headless-copies.headless.catalog.currentIs', { version: cur.version })}</span>
							{:else if latest}
								{t('partie-headless-copies.headless.catalog.latestIs', { version: latest.version })}
							{/if}
						</span>
					</button>
				{/each}
			{/each}
		</nav>

		<div class="list">
			{#if selected}
				<div class="head">
					<div class="title">
						<Layers size={16} aria-hidden="true" />
						<strong>{t('partie-headless-copies.headless.catalog.branchTitle', { branch: selected })}</strong>
						{#if headless.branch(selected)}
							<Badge status="ok" dot>{t('partie-headless-copies.headless.catalog.branchInstalled')}</Badge>
						{/if}
						<span class="dim small">
							{t('partie-headless-copies.headless.catalog.branchRange', {
								count: selectedReleases.length,
								from: formatDate(selectedReleases[0]?.releasedAt ?? 0, 'date'),
								to: formatDate(selectedReleases.at(-1)?.releasedAt ?? 0, 'date')
							})}
						</span>
					</div>
					{#if canManage && selectedLatest && !selectedLatestInstalled}
						<Button size="sm" variant="primary" icon={Download} onclick={() => oninstall(selectedLatest.version)}>
							{t('partie-headless-copies.headless.catalog.installLatest', { version: selectedLatest.version })}
						</Button>
					{/if}
				</div>
			{/if}

			{#if rows.length}
				<Table {columns} rows={pageRows} rowKey={(r) => r.version} rowClass={(r) => (stateOf(r) === 'retired' ? 'muted' : '')} />
				<Pagination bind:page pageSize={PAGE_SIZE} total={rows.length} />
			{:else}
				<EmptyState
					compact
					icon={Search}
					title={t('partie-headless-copies.headless.catalog.empty')}
					description={t('partie-headless-copies.headless.catalog.emptyText')}
				/>
			{/if}
		</div>
	</div>
</div>

<style>
	.catalog {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
	}

	.toolbar {
		display: grid;
		grid-template-columns: minmax(220px, 320px) auto;
		justify-content: space-between;
		align-items: end;
		gap: var(--sp-4);
	}

	.filter {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.label {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--c-text-muted);
	}

	.body {
		display: grid;
		grid-template-columns: 200px minmax(0, 1fr);
		gap: var(--sp-4);
		align-items: start;
	}

	.rail {
		display: flex;
		flex-direction: column;
		gap: 2px;
		max-height: 620px;
		overflow-y: auto;
		padding: var(--sp-2);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.major {
		margin: var(--sp-3) var(--sp-2) var(--sp-1);
		font-size: var(--fs-xs);
		font-weight: 700;
		letter-spacing: 0.04em;
		color: var(--c-ocre);
	}

	.item {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: baseline;
		column-gap: var(--sp-2);
		padding: var(--sp-2) var(--sp-3);
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--c-text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.item:hover {
		background: var(--c-row-hover);
	}

	.item.active {
		background: var(--c-row-selected);
		box-shadow: inset 3px 0 0 var(--c-orange);
	}

	.item.empty {
		opacity: 0.5;
	}

	.item:focus-visible {
		outline: none;
		box-shadow: var(--sh-focus);
	}

	.name {
		font-weight: 600;
	}

	.count {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}

	.sub {
		grid-column: 1 / -1;
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}

	.installed {
		color: var(--c-orange-hi);
	}

	.list {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
		min-width: 0;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--sp-3);
	}

	.title {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2);
		color: var(--c-heading);
	}

	.strong {
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
	}

	.states,
	.actions {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
	}

	@media (max-width: 900px) {
		.toolbar,
		.body {
			grid-template-columns: 1fr;
		}

		.rail {
			max-height: 240px;
		}
	}
</style>
