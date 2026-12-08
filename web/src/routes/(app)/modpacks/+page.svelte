<!--
	Écran 8 : liste des modpacks (PLAN.md §6.2), avec les saves liées, les problèmes et les
	mises à jour proposées. Création, import .fmpack, partage, duplication, suppression.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { Boxes, Copy, Download, Eye, FileUp, Plus, Search, Share2, Snowflake, Trash } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatRelative, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { fileFor, packIssues } from '#lib/mock/modpacks-majs.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { Pack } from '#lib/mock/types.ts';
	import { Alert, Badge, Button, ConfirmDialog, EmptyState, Menu, PageHeader, Panel, Segmented, StatusDot, Table, TextInput, Tooltip, toast } from '#lib/ui/index.ts';
	import type { Column, MenuItem } from '#lib/ui/types.ts';
	import CreatePackDialog from './CreatePackDialog.svelte';
	import ImportPackDialog from './ImportPackDialog.svelte';
	import { tm } from './labels.ts';
	import { packs } from './packs.svelte.ts';

	type KindFilter = 'all' | 'shared' | 'frozen';

	interface Row {
		pack: Pack;
		enabled: number;
		size: number;
		issues: ReturnType<typeof packIssues>;
		updates: number;
		pending: boolean;
	}

	let query = $state('');
	let kind = $state<KindFilter>('all');
	let createOpen = $state(false);
	let copyFrom = $state<string | null>(null);
	let importOpen = $state(false);
	let shareTarget = $state<Pack | null>(null);
	let shareOpen = $state(false);
	let deleteTarget = $state<Pack | null>(null);
	let deleteOpen = $state(false);

	const canEdit = $derived(session.can('game.manage'));

	const rows = $derived<Row[]>(
		packs.packs.map((pack) => ({
			pack,
			enabled: pack.mods.filter((m) => m.enabled).length,
			size: pack.mods.reduce((n, m) => n + (m.sha1 ? (fileFor(m.name, m.version, m.sha1, packs.extraFiles)?.size ?? 0) : 0), 0),
			issues: packIssues(pack, packs.savesOf(pack.id), packs.extraFiles),
			updates: packs.openProposals(pack.id).length,
			pending: packs.publishedRevision(pack.id) !== null && packs.publishedRevision(pack.id) !== pack.revision
		}))
	);

	const filtered = $derived(
		rows.filter((r) => {
			if (kind !== 'all' && r.pack.kind !== kind) return false;
			const q = query.trim().toLowerCase();
			if (!q) return true;
			return r.pack.name.toLowerCase().includes(q) || r.pack.description.toLowerCase().includes(q) || r.pack.mods.some((m) => m.name.toLowerCase().includes(q));
		})
	);

	const kindOptions = $derived([
		{ value: 'all' as KindFilter, label: tm('list.filterAll'), count: rows.length },
		{ value: 'shared' as KindFilter, label: t('common.packKind.shared'), count: rows.filter((r) => r.pack.kind === 'shared').length },
		{ value: 'frozen' as KindFilter, label: t('common.packKind.frozen'), count: rows.filter((r) => r.pack.kind === 'frozen').length }
	]);

	function menuFor(pack: Pack): MenuItem[] {
		const used = packs.savesOf(pack.id).length > 0;
		// Serveur réel : un modpack par save (ni partage, ni copie, ni suppression).
		if (mode.live)
			return [
				{ label: t('common.actions.open'), icon: Eye, href: `/modpacks/${pack.id}` },
				{ label: tm('actions.export'), icon: Download, href: `/modpacks/${pack.id}?tab=export` }
			];
		return [
			{ label: t('common.actions.open'), icon: Eye, href: `/modpacks/${pack.id}` },
			{ label: tm('actions.export'), icon: Download, href: `/modpacks/${pack.id}?tab=export` },
			{ label: tm('actions.share'), icon: Share2, disabled: !canEdit || pack.kind === 'shared', onclick: () => { shareTarget = pack; shareOpen = true; } },
			{ label: tm('actions.duplicate'), icon: Copy, disabled: !canEdit, onclick: () => { copyFrom = pack.id; createOpen = true; } },
			{ label: used ? tm('actions.deleteUsed') : t('common.actions.delete'), icon: Trash, danger: true, separator: true, disabled: !canEdit || used, onclick: () => { deleteTarget = pack; deleteOpen = true; } }
		];
	}

	function openCreate() {
		copyFrom = null;
		createOpen = true;
	}

	async function confirmShare() {
		if (!shareTarget) return;
		await packs.share(shareTarget.id);
		toast.success(tm('share.done', { name: shareTarget.name }));
	}

	async function confirmDelete() {
		if (!deleteTarget) return;
		const name = deleteTarget.name;
		if (await packs.remove(deleteTarget.id)) toast.success(tm('delete.done', { name }));
		else toast.error(tm('delete.refused'));
	}

	const columns = $derived<Column<Row>[]>([
		{ key: 'name', label: t('common.fields.name'), sortable: true, sortValue: (r) => r.pack.name, cell: nameCell },
		{ key: 'kind', label: tm('list.kind'), sortable: true, sortValue: (r) => r.pack.kind, cell: kindCell, width: '110px' },
		{ key: 'branch', label: t('common.fields.branch'), sortable: true, value: (r) => r.pack.branch, width: '80px', mono: true },
		{ key: 'revision', label: tm('list.revision'), sortable: true, sortValue: (r) => r.pack.revision, cell: revisionCell, width: '110px', align: 'right' },
		{ key: 'mods', label: tm('list.mods'), sortable: true, sortValue: (r) => r.enabled, cell: modsCell, width: '90px', align: 'right' },
		{ key: 'size', label: t('common.fields.size'), sortable: true, sortValue: (r) => r.size, value: (r) => formatBytes(r.size), width: '90px', align: 'right', hideOnNarrow: true },
		{ key: 'issues', label: tm('list.issues'), cell: issuesCell, width: '170px' },
		{ key: 'saves', label: tm('list.saves'), cell: savesCell },
		{ key: 'updates', label: tm('list.updates'), sortable: true, sortValue: (r) => r.updates, cell: updatesCell, width: '110px' },
		{ key: 'updatedAt', label: t('common.fields.updatedAt'), sortable: true, sortValue: (r) => r.pack.updatedAt, value: (r) => formatRelative(r.pack.updatedAt, clock.now), width: '120px', hideOnNarrow: true },
		{ key: 'actions', label: '', cell: actionsCell, width: '44px', align: 'right' }
	]);
</script>

{#snippet nameCell(r: Row)}
	<div class="name">
		<a href="/modpacks/{r.pack.id}" class="strong">{r.pack.name}</a>
		{#if r.pack.description}<span class="dim small">{r.pack.description}</span>{/if}
	</div>
{/snippet}

{#snippet kindCell(r: Row)}
	<Tooltip text={tm(`kindHint.${r.pack.kind}`)}>
		<Badge status={r.pack.kind === 'shared' ? 'info' : 'neutral'} icon={r.pack.kind === 'shared' ? Share2 : Snowflake}>{t(`common.packKind.${r.pack.kind}`)}</Badge>
	</Tooltip>
{/snippet}

{#snippet revisionCell(r: Row)}
	<span class="num">{tm('list.revisionValue', { revision: r.pack.revision })}</span>
	{#if r.pending}
		<Tooltip text={tm('list.pendingHint', { published: packs.publishedRevision(r.pack.id) ?? 0 })}><Badge status="warn" dot>{tm('list.pending')}</Badge></Tooltip>
	{/if}
{/snippet}

{#snippet modsCell(r: Row)}
	<span class="num">{r.enabled}</span><span class="dim small"> / {r.pack.mods.length}</span>
{/snippet}

{#snippet issuesCell(r: Row)}
	<span class="badges">
		{#if r.issues.unresolved}<Badge status="error">{tm('issues.unresolvedShort', { count: r.issues.unresolved })}</Badge>{/if}
		{#if r.issues.unservable}<Badge status="error">{tm('issues.unservableShort', { count: r.issues.unservable })}</Badge>{/if}
		{#if r.issues.vanished}<Badge status="warn">{tm('issues.vanishedShort', { count: r.issues.vanished })}</Badge>{/if}
		{#if r.issues.restrictive}<Badge status="neutral">{tm('issues.restrictiveShort', { count: r.issues.restrictive })}</Badge>{/if}
		{#if !r.issues.unresolved && !r.issues.unservable && !r.issues.vanished && !r.issues.restrictive}<Badge status="ok">{t('common.status.ok')}</Badge>{/if}
	</span>
{/snippet}

{#snippet savesCell(r: Row)}
	{@const saves = packs.savesOf(r.pack.id)}
	<span class="saves">
		{#each saves as save (save.id)}
			<a href="/saves/{save.id}" class="save-link">
				{#if save.id === server.activeSaveId}<StatusDot status={server.isRunning ? 'ok' : 'neutral'} size={8} label={tm('list.activeSave')} />{/if}
				{save.name}
			</a>
		{:else}
			<span class="dim">{tm('list.noSave')}</span>
		{/each}
	</span>
{/snippet}

{#snippet updatesCell(r: Row)}
	{#if r.updates}
		<a href="/updates"><Badge status="info">{tm('list.updatesCount', { count: r.updates })}</Badge></a>
	{:else}
		<span class="dim">—</span>
	{/if}
{/snippet}

{#snippet actionsCell(r: Row)}
	<Menu ariaLabel={t('common.actions.more')} size="sm" items={menuFor(r.pack)} />
{/snippet}

<svelte:head><title>{tm('list.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={tm('list.title')} description={tm('list.description')} icon={Boxes}>
		{#snippet actions()}
			{#if canEdit && !mode.live}
				<Button icon={FileUp} onclick={() => (importOpen = true)}>{tm('actions.import')}</Button>
				<Button variant="primary" icon={Plus} onclick={openCreate}>{tm('actions.create')}</Button>
			{/if}
		{/snippet}
	</PageHeader>

	{#if !canEdit}
		<Alert kind="info" compact>{tm('readOnly')}</Alert>
	{/if}

	<Panel title={tm('list.panel')} icon={Boxes} padded>
		{#snippet actions()}
			<Segmented options={kindOptions} bind:value={kind} size="sm" label={tm('list.kind')} />
		{/snippet}
		<div class="stack">
			<div class="toolbar">
				<TextInput type="search" icon={Search} placeholder={tm('list.search')} bind:value={query} size="sm" />
				<span class="dim small">{tm('list.legend')}</span>
			</div>
			<Table columns={columns} rows={filtered} rowKey={(r) => r.pack.id} sortKey="name" rowClass={(r) => (r.issues.unresolved || r.issues.unservable ? 'error' : '')}>
				{#snippet empty()}
					{#if rows.length === 0}
						<EmptyState icon={Boxes} title={tm('list.emptyTitle')} description={tm('list.emptyText')}>
							{#if canEdit && !mode.live}<Button variant="primary" icon={Plus} onclick={openCreate}>{tm('actions.create')}</Button>{/if}
						</EmptyState>
					{:else}
						<EmptyState compact icon={Search} title={tm('list.noMatch')}>
							<Button size="sm" onclick={() => { query = ''; kind = 'all'; }}>{t('common.actions.reset')}</Button>
						</EmptyState>
					{/if}
				{/snippet}
			</Table>
		</div>
	</Panel>
</div>

<CreatePackDialog bind:open={createOpen} {copyFrom} oncreated={(p) => goto(`/modpacks/${p.id}`)} />
<ImportPackDialog bind:open={importOpen} />

<ConfirmDialog
	bind:open={shareOpen}
	title={tm('share.title')}
	message={tm('share.text', { name: shareTarget?.name ?? '' })}
	confirmLabel={tm('actions.share')}
	onconfirm={confirmShare}
/>

<ConfirmDialog
	bind:open={deleteOpen}
	title={tm('delete.title')}
	message={tm('delete.text', { name: deleteTarget?.name ?? '' })}
	confirmLabel={t('common.actions.delete')}
	variant="danger"
	requireText={deleteTarget?.name}
	irreversible
	onconfirm={confirmDelete}
/>

<style>
	.toolbar {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		flex-wrap: wrap;
	}

	.toolbar :global(.field) {
		min-width: 260px;
	}

	.name {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.strong {
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
	}

	.badges,
	.saves {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--sp-1) var(--sp-2);
		align-items: center;
	}

	.save-link {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
		white-space: nowrap;
	}
</style>
