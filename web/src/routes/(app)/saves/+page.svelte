<!--
	Écran 4 : Saves (PLAN.md §6.2). Liste (active, branche, pack figé ou partagé, taille, dernière
	partie), envoi par glisser-déposer et assistant d'analyse des mods après envoi. Les saves ne
	sont pas distribuées : le jeu transmet la carte aux joueurs à la connexion ; seuls les mods de
	la partie en cours sont proposés au mod manager de bureau (lien `fmm://join`).
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import {
		CirclePlay,
		ExternalLink,
		FolderOpen,
		GitCompare,
		ListChecks,
		Play,
		Plus,
		RefreshCw,
		Radio,
		Search,
		Trash2
	} from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatDuration, formatRelative, t } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { joinLink } from '#lib/mock/saves.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { Save } from '#lib/mock/types.ts';
	import {
		Alert,
		Badge,
		Button,
		CodeBlock,
		EmptyState,
		Menu,
		Modal,
		PageHeader,
		Panel,
		Segmented,
		StatusDot,
		Table,
		TextInput,
		toast
	} from '#lib/ui/index.ts';
	import type { Column, MenuItem } from '#lib/ui/types.ts';
	import ActivateDialog from './ActivateDialog.svelte';
	import AnalysisWizard from './AnalysisWizard.svelte';
	import DeleteSaveDialog from './DeleteSaveDialog.svelte';
	import DlcBadges from './DlcBadges.svelte';
	import SaveStatusBadge from './SaveStatusBadge.svelte';
	import UploadPanel from './UploadPanel.svelte';

	type Filter = 'all' | 'ready' | 'attention' | 'error';

	let filter = $state<Filter>('all');
	let query = $state('');
	let sortKey = $state<string | null>('lastStarted');
	let sortDir = $state<'asc' | 'desc'>('desc');

	let wizardId = $state<string | null>(null);
	let wizardOpen = $state(false);
	let activateId = $state<string | null>(null);
	let activateOpen = $state(false);
	let deleteId = $state<string | null>(null);
	let deleteOpen = $state(false);

	const canManage = $derived(session.can('game.manage'));
	const active = $derived(server.activeSave);
	const attention = (s: Save) => s.status === 'needs_mods' || s.status === 'analyzing' || s.status === 'migrating';

	const counts = $derived({
		all: saves.list.length,
		ready: saves.list.filter((s) => s.status === 'ready').length,
		attention: saves.list.filter(attention).length,
		error: saves.list.filter((s) => s.status === 'error').length
	});

	const rows = $derived(
		saves.list.filter((s) => {
			if (filter === 'ready' && s.status !== 'ready') return false;
			if (filter === 'attention' && !attention(s)) return false;
			if (filter === 'error' && s.status !== 'error') return false;
			const q = query.trim().toLowerCase();
			if (!q) return true;
			const pack = saves.pack(s.packId);
			return [s.name, s.slug, s.branch, s.gameVersion, pack?.name ?? ''].some((v) => v.toLowerCase().includes(q));
		})
	);

	const needsMods = $derived(saves.list.filter((s) => s.status === 'needs_mods'));
	const wizardSave = $derived(saves.get(wizardId));

	function openWizard(id: string) {
		wizardId = id;
		wizardOpen = true;
	}

	function openActivate(id: string) {
		activateId = id;
		activateOpen = true;
	}

	function openDelete(id: string) {
		deleteId = id;
		deleteOpen = true;
	}

	async function reanalyze(save: Save) {
		toast.info(t('saves.list.reanalyzing', { save: save.name }));
		await saves.reanalyze(save.id);
		const after = saves.get(save.id);
		if (after?.status === 'error') toast.error(t('saves.list.reanalyzeFailed', { save: save.name }));
		else toast.success(t('saves.list.reanalyzed', { save: save.name }));
	}

	function menuFor(save: Save): MenuItem[] {
		const isActive = saves.isActive(save);
		const items: MenuItem[] = [{ label: t('saves.actions.open'), icon: ExternalLink, href: `/saves/${save.id}` }];
		if (canManage) {
			items.push({
				label: isActive && !server.isRunning ? t('saves.actions.start') : t('saves.actions.activate'),
				icon: Play,
				disabled: save.status !== 'ready' || (isActive && server.isRunning) || !!server.busyJob,
				onclick: () => openActivate(save.id)
			});
			if (save.status === 'needs_mods') items.push({ label: t('saves.actions.resolve'), icon: ListChecks, onclick: () => openWizard(save.id) });
			if (save.status === 'error') items.push({ label: t('saves.actions.reanalyze'), icon: RefreshCw, onclick: () => void reanalyze(save) });
		}
		if (active && active.id !== save.id && save.headerMods.length) {
			items.push({ label: t('saves.actions.compareActive'), icon: GitCompare, href: `/saves/compare?a=${active.id}&b=${save.id}` });
		}
		if (canManage) {
			items.push({ label: t('common.actions.delete'), icon: Trash2, danger: true, separator: true, disabled: isActive, onclick: () => openDelete(save.id) });
		}
		return items;
	}

	const columns = $derived<Column<Save>[]>([
		{ key: 'name', label: t('common.fields.name'), cell: nameCell, sortable: true, sortValue: (s) => s.name.toLowerCase() },
		{ key: 'status', label: t('common.fields.status'), cell: statusCell, sortable: true, sortValue: (s) => s.status },
		{ key: 'version', label: t('saves.list.col.version'), cell: versionCell, sortable: true, sortValue: (s) => s.gameVersion, width: '120px' },
		{ key: 'pack', label: t('common.fields.modpack'), cell: packCell, hideOnNarrow: true },
		{ key: 'dlc', label: t('saves.list.col.dlc'), cell: dlcCell, hideOnNarrow: true },
		{ key: 'size', label: t('common.fields.size'), value: (s) => formatBytes(s.size), sortable: true, sortValue: (s) => s.size, align: 'right', width: '90px' },
		{
			key: 'lastStarted',
			label: t('saves.list.col.lastPlayed'),
			cell: lastCell,
			sortable: true,
			sortValue: (s) => (saves.isActive(s) && server.isRunning ? Number.MAX_SAFE_INTEGER : (s.lastStarted ?? 0)),
			width: '140px'
		},
		{ key: 'menu', label: t('common.fields.actions'), cell: menuCell, align: 'right', width: '56px' }
	]);
</script>

{#snippet nameCell(save: Save)}
	<div class="name-cell">
		<div class="row-inline">
			{#if saves.isActive(save)}
				<StatusDot status={server.isRunning ? 'ok' : 'neutral'} pulse={server.isRunning} label={t('saves.list.activeDot')} />
			{/if}
			<a href="/saves/{save.id}" class="save-name">{save.name}</a>
			{#if saves.isActive(save)}<Badge status="ok" solid>{t('saves.list.active')}</Badge>{/if}
		</div>
		<span class="mono dim small">{save.slug}</span>
	</div>
{/snippet}

{#snippet statusCell(save: Save)}
	<SaveStatusBadge {save} />
{/snippet}

{#snippet versionCell(save: Save)}
	<div class="name-cell">
		<span class="mono">{save.gameVersion}</span>
		<span class="dim small">{t('saves.list.branch', { branch: save.branch })}</span>
	</div>
{/snippet}

{#snippet packCell(save: Save)}
	{@const pack = saves.pack(save.packId)}
	{#if pack && save.status !== 'error'}
		<div class="name-cell">
			<a href="/modpacks/{pack.id}">{pack.name}</a>
			<span class="row-inline">
				<Badge status={pack.kind === 'shared' ? 'info' : 'neutral'}>{t(`common.packKind.${pack.kind}`)}</Badge>
				<span class="dim small">{t('common.units.mods', { count: pack.mods.filter((m) => m.enabled).length })}</span>
			</span>
		</div>
	{:else}
		<span class="dim">—</span>
	{/if}
{/snippet}

{#snippet dlcCell(save: Save)}
	{#if save.status === 'error' || save.status === 'analyzing'}<span class="dim">—</span>{:else}<DlcBadges builtins={save.builtins} />{/if}
{/snippet}

{#snippet lastCell(save: Save)}
	{#if saves.isActive(save) && server.isRunning}
		<span class="ok-text">{t('saves.list.runningFor', { duration: formatDuration(server.uptimeS) })}</span>
	{:else if save.lastStarted}
		<span title={t('saves.list.playTime', { duration: formatDuration(save.playTimeS) })}>{formatRelative(save.lastStarted, clock.now)}</span>
	{:else}
		<span class="dim">{t('saves.list.never')}</span>
	{/if}
{/snippet}

{#snippet menuCell(save: Save)}
	<Menu ariaLabel={t('saves.list.menu', { save: save.name })} items={menuFor(save)} size="sm" />
{/snippet}

<svelte:head><title>{t('saves.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={t('saves.title')} description={t('saves.description')} icon={FolderOpen}>
		{#snippet actions()}
			<Button href="/saves/compare" icon={GitCompare}>{t('saves.actions.compare')}</Button>
			{#if canManage}
				<Button href="/new-game" variant="primary" icon={Plus}>{t('saves.actions.newGame')}</Button>
			{/if}
		{/snippet}
	</PageHeader>

	{#each needsMods as save (save.id)}
		<Alert kind="warn" title={t('saves.list.needsModsTitle', { save: save.name })}>
			{t('saves.list.needsModsText', { count: saves.pendingCount(save.id) })}
			{#snippet actions()}
				<Button size="sm" variant="primary" icon={ListChecks} onclick={() => openWizard(save.id)}>{t('saves.actions.resolve')}</Button>
			{/snippet}
		</Alert>
	{/each}

	<div class="layout">
		<Panel title={t('saves.list.title')} icon={FolderOpen} subtitle={t('common.units.saves', { count: saves.list.length })}>
			{#snippet actions()}
				<div class="filters">
					<Segmented
						size="sm"
						bind:value={filter}
						label={t('common.actions.filter')}
						options={[
							{ value: 'all', label: t('saves.list.filter.all'), count: counts.all },
							{ value: 'ready', label: t('saves.list.filter.ready'), count: counts.ready },
							{ value: 'attention', label: t('saves.list.filter.attention'), count: counts.attention },
							{ value: 'error', label: t('saves.list.filter.error'), count: counts.error }
						]}
					/>
					<TextInput bind:value={query} size="sm" type="search" icon={Search} placeholder={t('saves.list.search')} />
				</div>
			{/snippet}

			{#if saves.list.length === 0}
				<EmptyState title={t('saves.list.emptyTitle')} description={t('saves.list.emptyText')} icon={FolderOpen}>
					{#if canManage}<Button href="/new-game" variant="primary" icon={Plus}>{t('saves.actions.newGame')}</Button>{/if}
				</EmptyState>
			{:else}
				<Table
					{columns}
					{rows}
					rowKey={(s) => s.id}
					bind:sortKey
					bind:sortDir
					rowClass={(s) => (s.status === 'error' ? 'error' : s.status === 'needs_mods' ? 'warn' : '')}
					emptyText={t('saves.list.noMatch')}
				/>
			{/if}
		</Panel>

		<div class="side">
			<UploadPanel onanalyze={openWizard} />

			<Panel title={t('saves.live.title')} icon={Radio}>
				<div class="stack">
					{#if active}
						<div class="current">
							<StatusDot status={server.isRunning ? 'ok' : 'neutral'} pulse={server.isRunning} />
							<div class="name-cell">
								<a href="/saves/{active.id}" class="save-name">{active.name}</a>
								<span class="dim small">
									{server.isRunning ? t('saves.live.running', { duration: formatDuration(server.uptimeS) }) : t('saves.live.stopped')}
								</span>
							</div>
						</div>
					{:else}
						<p class="dim">{t('saves.live.noActive')}</p>
					{/if}
					<p class="small">{t('saves.live.rule')}</p>
					{#if active && !server.isRunning && canManage}
						<Button variant="confirm" icon={CirclePlay} disabled={!!server.busyJob || active.status !== 'ready'} onclick={() => openActivate(active.id)}>
							{t('saves.actions.start')}
						</Button>
					{/if}
					<div class="mods-link">
						<span class="label">{t('saves.live.modsTitle')}</span>
						<p class="dim small">{t('saves.live.modsText')}</p>
						<CodeBlock code={joinLink()} title={t('saves.live.joinLink')} />
						<p class="dim small">{t('saves.live.joinPage', { url: mode.live ? `${SERVER.publicUrl}/api/public/modpack` : `${SERVER.publicUrl}/join` })}</p>
					</div>
				</div>
			</Panel>
		</div>
	</div>
</div>

{#if wizardSave}
	<Modal bind:open={wizardOpen} title={t('saves.wizard.title', { save: wizardSave.name })} icon={ListChecks} size="xl">
		<AnalysisWizard saveId={wizardSave.id} onfinished={() => (wizardOpen = false)} />
		{#snippet footer()}
			<Button href="/saves/{wizardSave.id}" variant="ghost" icon={ExternalLink}>{t('saves.actions.openDetail')}</Button>
			<span class="spacer"></span>
			<Button onclick={() => (wizardOpen = false)}>{t('saves.wizard.later')}</Button>
		{/snippet}
	</Modal>
{/if}

{#if activateId}
	<ActivateDialog bind:open={activateOpen} saveId={activateId} />
{/if}

{#if deleteId}
	<DeleteSaveDialog bind:open={deleteOpen} saveId={deleteId} />
{/if}

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(300px, 380px);
		gap: var(--sp-4);
		align-items: start;
	}

	.side {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
		min-width: 0;
	}

	.filters {
		display: flex;
		gap: var(--sp-2);
		align-items: center;
		flex-wrap: wrap;
	}

	.name-cell {
		display: flex;
		flex-direction: column;
		gap: 2px;
		align-items: flex-start;
		min-width: 0;
	}

	.row-inline {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.save-name {
		font-weight: 700;
		color: var(--c-heading);
		white-space: nowrap;
	}

	.current {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.small {
		font-size: var(--fs-xs);
		margin: 0;
	}

	.mods-link {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		padding-top: var(--sp-3);
		border-top: 1px solid var(--c-divider-light);
	}

	.label {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--c-text-muted);
	}

	.ok-text {
		color: var(--c-ok);
	}

	@media (max-width: 1200px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
</style>
