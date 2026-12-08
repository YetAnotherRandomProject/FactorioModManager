<!--
	Écran 9 : dépôt de mods (PLAN.md §6.2, §3.6, §2.4). Fichiers et références, envoi d'un zip
	(servir tel quel ou patcher quand le hash diffère), rappel de licence, interrupteur
	« ne jamais servir publiquement », suppression des fichiers non référencés.
-->
<script lang="ts">
	import {
		Archive,
		CircleCheck,
		EyeOff,
		Globe,
		Lock,
		Package,
		Radio,
		Search,
		ShieldAlert,
		Trash2,
		TriangleAlert,
		Upload
	} from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatRelative, shortHash, t } from '#lib/i18n/index.ts';
	import { serveReason, servedByServer } from '#lib/mock/mods-joueurs.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import {
		Alert,
		Badge,
		Button,
		EmptyState,
		PageHeader,
		Panel,
		Segmented,
		StatTile,
		Table,
		TextInput,
		Tooltip
	} from '#lib/ui/index.ts';
	import type { Column, Status } from '#lib/ui/types.ts';
	import CleanupDialog from './CleanupDialog.svelte';
	import ModDetail from './ModDetail.svelte';
	import RequestsPanel from './RequestsPanel.svelte';
	import UploadDialog from './UploadDialog.svelte';
	import { repository, type RepoFile } from './repository.svelte.ts';

	type Filter = 'all' | 'served' | 'restricted' | 'issues' | 'unreferenced';

	let filter = $state<Filter>('all');
	let query = $state('');
	let selected = $state<string | null>(repository.files.find((f) => f.origin === 'patched')?.sha1 ?? null);
	let sortKey = $state<string | null>('name');
	let sortDir = $state<'asc' | 'desc'>('asc');

	let uploadOpen = $state(false);
	let uploadPreset = $state<{ name: string; version: string } | null>(null);
	let convertSha1 = $state<string | null>(null);
	let cleanupOpen = $state(false);

	const canManage = $derived(session.can('game.manage'));
	const files = $derived(repository.files);

	const counts = $derived({
		all: files.length,
		served: files.filter((f) => servedByServer(f)).length,
		restricted: files.filter((f) => repository.isRestricted(f)).length,
		issues: files.filter((f) => repository.issues(f).length > 0).length,
		unreferenced: repository.unreferenced.length
	});

	const totalSize = $derived(files.reduce((n, f) => n + f.size, 0));
	const liveCount = $derived(files.filter((f) => repository.distributedNow(f)).length);
	const unackedCount = $derived(files.filter((f) => repository.issues(f).includes('license_unacked')).length);
	const reclaimable = $derived(repository.unreferenced.reduce((n, f) => n + f.size, 0));

	const visible = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return files.filter((f) => {
			if (filter === 'served' && !servedByServer(f)) return false;
			if (filter === 'restricted' && !repository.isRestricted(f)) return false;
			if (filter === 'issues' && repository.issues(f).length === 0) return false;
			if (filter === 'unreferenced' && repository.isReferenced(f)) return false;
			if (!q) return true;
			return [f.name, f.title, f.author, f.sha1, f.version].some((v) => v.toLowerCase().includes(q));
		});
	});

	const current = $derived(repository.get(selected));

	const filterOptions = $derived([
		{ value: 'all' as Filter, label: t('mods-joueurs.mods.filters.all'), count: counts.all },
		{ value: 'served' as Filter, label: t('mods-joueurs.mods.filters.served'), count: counts.served },
		{ value: 'restricted' as Filter, label: t('mods-joueurs.mods.filters.restricted'), count: counts.restricted },
		{ value: 'issues' as Filter, label: t('mods-joueurs.mods.filters.issues'), count: counts.issues },
		{ value: 'unreferenced' as Filter, label: t('mods-joueurs.mods.filters.unreferenced'), count: counts.unreferenced }
	]);

	function sourceStatus(f: RepoFile): Status {
		if (f.origin === 'patched') return 'info';
		if (f.origin === 'upload') return serveReason(f) === 'hash_mismatch' ? 'warn' : 'info';
		return 'neutral';
	}

	function portalStatus(f: RepoFile): Status {
		switch (f.portalStatus) {
			case 'available':
				return 'ok';
			case 'version_deleted':
			case 'mod_deleted':
				return 'error';
			case 'deprecated':
				return 'warn';
			default:
				return 'neutral';
		}
	}

	const columns: Column<RepoFile>[] = $derived([
		{ key: 'name', label: t('common.fields.name'), cell: nameCell, sortable: true, sortValue: (f) => f.name.toLowerCase() },
		{ key: 'version', label: t('common.fields.version'), cell: versionCell, sortable: true, width: '130px' },
		{ key: 'origin', label: t('common.fields.source'), cell: sourceCell, sortable: true, width: '110px' },
		{ key: 'portalStatus', label: t('mods-joueurs.mods.columns.portal'), cell: portalCell, sortable: true, hideOnNarrow: true },
		{ key: 'license', label: t('common.fields.license'), cell: licenseCell, sortable: true, sortValue: (f) => f.licenseTitle, hideOnNarrow: true },
		{ key: 'served', label: t('mods-joueurs.mods.columns.served'), cell: servedCell, align: 'center', width: '70px' },
		{ key: 'refs', label: t('mods-joueurs.mods.columns.refs'), cell: refsCell, sortable: true, sortValue: (f) => repository.refs(f).total, align: 'right', width: '110px' },
		{ key: 'size', label: t('common.fields.size'), value: (f) => formatBytes(f.size), sortable: true, sortValue: (f) => f.size, align: 'right', width: '90px' },
		{ key: 'sha1', label: t('common.fields.sha1'), value: (f) => shortHash(f.sha1), mono: true, hideOnNarrow: true, width: '90px' }
	]);

	function rowClass(f: RepoFile): string {
		if (!repository.isReferenced(f)) return 'muted';
		const issues = repository.issues(f);
		if (issues.includes('portal_gone') || issues.includes('crc_mismatch') || issues.includes('license_unacked')) return 'warn';
		return '';
	}

	function openUpload(preset: { name: string; version: string } | null = null) {
		convertSha1 = null;
		uploadPreset = preset;
		uploadOpen = true;
	}

	function openConvert(sha1: string) {
		uploadPreset = null;
		convertSha1 = sha1;
		uploadOpen = true;
	}
</script>

<svelte:head><title>{t('mods-joueurs.mods.title')} · {t('common.app.name')}</title></svelte:head>

{#snippet nameCell(f: RepoFile)}
	<span class="name-cell">
		<strong>{f.name}</strong>
		<span class="dim title">{f.title}</span>
	</span>
{/snippet}

{#snippet versionCell(f: RepoFile)}
	<span class="mono">{f.version}</span>
	{#if f.patchedFrom}
		<span class="dim from">← {f.patchedFrom}</span>
	{/if}
{/snippet}

{#snippet sourceCell(f: RepoFile)}
	<Badge status={sourceStatus(f)}>{t(`common.source.${f.origin}`)}</Badge>
{/snippet}

{#snippet portalCell(f: RepoFile)}
	<Badge status={portalStatus(f)} dot>{t(`common.portalStatus.${f.portalStatus}`)}</Badge>
{/snippet}

{#snippet licenseCell(f: RepoFile)}
	<span class="license" class:restricted={repository.isRestricted(f)}>
		{#if repository.isRestricted(f)}
			{#if f.licenseAck}
				<Tooltip text={t('mods-joueurs.mods.license.acked', { account: f.licenseAck.by, when: formatRelative(f.licenseAck.at, clock.now) })}>
					<CircleCheck size={13} class="ok-icon" aria-hidden="true" />
				</Tooltip>
			{:else}
				<Tooltip text={t('mods-joueurs.mods.license.restricted')}>
					<Lock size={13} aria-hidden="true" />
				</Tooltip>
			{/if}
		{/if}
		{f.licenseTitle || t('mods-joueurs.mods.license.unknown')}
	</span>
{/snippet}

{#snippet servedCell(f: RepoFile)}
	{#if repository.distributedNow(f)}
		<Tooltip text={t('mods-joueurs.mods.served.live')}><Radio size={15} class="live-icon" aria-label={t('mods-joueurs.mods.served.live')} /></Tooltip>
	{:else if servedByServer(f) && !f.servePublic}
		<Tooltip text={t('mods-joueurs.mods.served.never')}><EyeOff size={15} class="dim" aria-label={t('mods-joueurs.mods.served.never')} /></Tooltip>
	{:else if servedByServer(f)}
		<Tooltip text={t('mods-joueurs.mods.served.server')}><Globe size={15} class="ocre" aria-label={t('mods-joueurs.mods.served.server')} /></Tooltip>
	{:else}
		<Tooltip text={t('mods-joueurs.mods.served.portal')}><span class="dim">—</span></Tooltip>
	{/if}
{/snippet}

{#snippet refsCell(f: RepoFile)}
	{@const total = repository.refs(f).total}
	{#if total === 0}
		<Badge status="neutral">{t('mods-joueurs.mods.refsCount', { count: 0 })}</Badge>
	{:else}
		<span class="num">{total}</span>
	{/if}
{/snippet}

<div class="stack">
	<PageHeader title={t('mods-joueurs.mods.title')} description={t('mods-joueurs.mods.description')} icon={Package}>
		{#snippet actions()}
			{#if canManage}
				<Button icon={Trash2} onclick={() => (cleanupOpen = true)} disabled={counts.unreferenced === 0}>
					{t('mods-joueurs.mods.actions.cleanup', { count: counts.unreferenced })}
				</Button>
				<Button variant="primary" icon={Upload} onclick={() => openUpload()}>{t('mods-joueurs.mods.actions.upload')}</Button>
			{/if}
		{/snippet}
	</PageHeader>

	{#if !canManage}
		<Alert kind="info" compact icon={Lock}>{t('mods-joueurs.mods.readOnly')}</Alert>
	{/if}

	<div class="tiles">
		<StatTile label={t('mods-joueurs.mods.tiles.files')} icon={Archive} value={String(files.length)} hint={t('mods-joueurs.mods.tiles.filesHint', { size: formatBytes(totalSize) })} />
		<StatTile
			label={t('mods-joueurs.mods.tiles.served')}
			icon={Globe}
			value={String(counts.served)}
			hint={t('mods-joueurs.mods.tiles.servedHint', { count: liveCount })}
		/>
		<StatTile
			label={t('mods-joueurs.mods.tiles.restricted')}
			icon={ShieldAlert}
			value={String(counts.restricted)}
			status={unackedCount > 0 ? 'warn' : undefined}
			hint={t('mods-joueurs.mods.tiles.restrictedHint', { count: unackedCount })}
		/>
		<StatTile
			label={t('mods-joueurs.mods.tiles.issues')}
			icon={TriangleAlert}
			value={String(counts.issues)}
			status={counts.issues > 0 ? 'warn' : 'ok'}
			hint={t('mods-joueurs.mods.tiles.issuesHint')}
		/>
		<StatTile
			label={t('mods-joueurs.mods.tiles.unreferenced')}
			icon={Trash2}
			value={String(counts.unreferenced)}
			hint={t('mods-joueurs.mods.tiles.unreferencedHint', { size: formatBytes(reclaimable) })}
		/>
	</div>

	<RequestsPanel onprovide={(name, version) => openUpload({ name, version })} onselect={(sha1) => (selected = sha1)} />

	<div class="layout">
		<Panel title={t('mods-joueurs.mods.list.title')} icon={Archive} inset>
			{#snippet actions()}
				<span class="muted count">{t('mods-joueurs.mods.list.count', { count: visible.length, total: files.length })}</span>
			{/snippet}
			<div class="toolbar">
				<div class="search">
					<TextInput bind:value={query} icon={Search} size="sm" placeholder={t('mods-joueurs.mods.filters.search')} />
				</div>
				<Segmented options={filterOptions} bind:value={filter} size="sm" label={t('mods-joueurs.mods.filters.label')} />
			</div>
			<Table
				{columns}
				rows={visible}
				rowKey={(f) => f.sha1}
				selectable
				bind:selected
				bind:sortKey
				bind:sortDir
				{rowClass}
				maxHeight="620px"
				caption={t('mods-joueurs.mods.list.title')}
			>
				{#snippet empty()}
					<EmptyState compact icon={Search} title={t('mods-joueurs.mods.empty.title')} description={t('mods-joueurs.mods.empty.text')}>
						<Button size="sm" onclick={() => ((query = ''), (filter = 'all'))}>{t('common.actions.reset')}</Button>
					</EmptyState>
				{/snippet}
			</Table>
		</Panel>

		<div class="detail">
			{#if current}
				<ModDetail
					file={current}
					onconvert={() => openConvert(current.sha1)}
					ondeleted={() => (selected = null)}
				/>
			{:else}
				<Panel title={t('mods-joueurs.mods.detail.title')} icon={Package}>
					<EmptyState compact icon={Package} title={t('mods-joueurs.mods.detail.empty')} />
				</Panel>
			{/if}
		</div>
	</div>
</div>

<UploadDialog
	bind:open={uploadOpen}
	preset={uploadPreset}
	convertSha1={convertSha1}
	ondone={(sha1) => {
		selected = sha1;
		filter = 'all';
		query = '';
	}}
/>
<CleanupDialog bind:open={cleanupOpen} />

<style>
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: var(--sp-3);
	}

	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1.7fr) minmax(340px, 1fr);
		gap: var(--sp-4);
		align-items: start;
	}

	.detail {
		position: sticky;
		top: var(--sp-4);
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-3);
		align-items: center;
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
		background: var(--c-frame);
	}

	.search {
		flex: 1 1 220px;
		max-width: 340px;
	}

	.count {
		font-size: var(--fs-sm);
	}

	.name-cell {
		display: inline-flex;
		align-items: baseline;
		gap: var(--sp-2);
		min-width: 0;
	}

	.title {
		font-size: var(--fs-sm);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 22ch;
	}

	.from {
		font-size: var(--fs-xs);
		margin-left: var(--sp-1);
	}

	.license {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
		white-space: nowrap;
	}

	.license.restricted {
		color: var(--c-warn);
	}

	.license :global(.ok-icon) {
		color: var(--c-ok);
	}

	:global(.live-icon) {
		color: var(--c-ok);
	}

	@media (max-width: 1280px) {
		.layout {
			grid-template-columns: 1fr;
		}

		.detail {
			position: static;
		}
	}
</style>
