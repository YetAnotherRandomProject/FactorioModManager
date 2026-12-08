<!--
	Détail d'une save, onglet Sauvegardes. Pas de « copies » séparées : on s'appuie sur les
	autosaves natives de Factorio (`_autosaveN.zip`, dans le dossier de la save), complétées par
	des sauvegardes manuelles (`/server-save`), des sauvegardes planifiées propres à la save
	(réglages par défaut dans les Paramètres) et les sauvegardes de sécurité faites avant une
	opération risquée. Chaque fichier se restaure ou se télécharge.
-->
<script lang="ts">
	import { ArchiveRestore, Download, History, Lock, LockOpen, Save as SaveIcon, Trash2 } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatDate, formatDuration, formatRelative, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { autosaveConfig, type SaveFile, type SaveFileKind } from '#lib/mock/saves.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { Save } from '#lib/mock/types.ts';
	import { latency } from '#lib/mock/util.ts';
	import { Badge, Button, ConfirmDialog, EmptyState, IconButton, Menu, Panel, Segmented, Table, Tooltip, toast } from '#lib/ui/index.ts';
	import type { Column, MenuItem } from '#lib/ui/types.ts';
	import RestoreDialog from './RestoreDialog.svelte';
	import SaveNowDialog from './SaveNowDialog.svelte';
	import SchedulePanel from './SchedulePanel.svelte';

	interface Props {
		save: Save;
		/** Ouvre la restauration d'un fichier donné (depuis la page). */
		restoreId?: string | null;
		/** Ouvre la fenêtre « Sauvegarder maintenant » (depuis le menu de la page). */
		saveNowOpen?: boolean;
	}

	let { save, restoreId = $bindable(null), saveNowOpen = $bindable(false) }: Props = $props();

	type Filter = 'all' | Exclude<SaveFileKind, 'autosave'>;

	let filter = $state<Filter>('all');
	let restoreOpen = $state(false);
	let deleteTarget = $state<SaveFile | null>(null);
	let deleteOpen = $state(false);

	$effect(() => {
		if (restoreId) restoreOpen = true;
	});

	$effect(() => {
		if (!restoreOpen) restoreId = null;
	});

	const canManage = $derived(session.can('game.manage'));
	const running = $derived(saves.isActive(save) && server.isRunning);
	const config = $derived(autosaveConfig(save));
	const overridden = $derived(
		!!save.serverSettingsOverride && ('autosave_interval' in save.serverSettingsOverride || 'autosave_slots' in save.serverSettingsOverride)
	);
	const autosaves = $derived(saves.filesFor(save.id, 'autosave'));
	const others = $derived(saves.filesFor(save.id).filter((f) => f.kind !== 'autosave'));
	const shown = $derived(filter === 'all' ? others : others.filter((f) => f.kind === filter));
	const total = $derived(saves.filesFor(save.id).reduce((sum, f) => sum + f.size, 0));
	const nextAutosaveS = $derived(
		running && autosaves[0] ? Math.max(0, (autosaves[0].createdAt + config.intervalMin * 60_000 - clock.now) / 1000) : null
	);

	function openRestore(f: SaveFile) {
		restoreId = f.id;
		restoreOpen = true;
	}

	async function download(f: SaveFile) {
		await latency(200, 400);
		toast.info(t('saves.files.downloadStarted', { file: f.file, size: formatBytes(f.size) }));
	}

	function toggleKept(f: SaveFile) {
		saves.toggleKept(f.id);
		toast.info(f.kept ? t('saves.files.kept', { file: f.file }) : t('saves.files.unkept', { file: f.file }));
	}

	async function remove() {
		if (!deleteTarget) return;
		const file = deleteTarget.file;
		await latency(300, 600);
		saves.deleteFile(deleteTarget.id);
		toast.success(t('saves.files.deleted', { file }));
	}

	function who(f: SaveFile): string {
		if (f.by) return t('saves.files.by', { name: f.by });
		return f.kind === 'scheduled' ? t('saves.files.byScheduler') : t('saves.files.byGame');
	}

	function menu(f: SaveFile): MenuItem[] {
		const ok = f.status === 'ok';
		const items: MenuItem[] = [];
		if (canManage) {
			items.push({ label: t('saves.files.restore'), icon: ArchiveRestore, disabled: !ok, onclick: () => openRestore(f) });
			items.push({ label: f.kept ? t('saves.files.unkeep') : t('saves.files.keep'), icon: f.kept ? LockOpen : Lock, disabled: !ok, onclick: () => toggleKept(f) });
		}
		items.push({ label: t('saves.files.download'), icon: Download, disabled: !ok, onclick: () => void download(f) });
		if (canManage) {
			items.push({
				label: t('common.actions.delete'),
				icon: Trash2,
				danger: true,
				separator: true,
				disabled: f.kept,
				onclick: () => ((deleteTarget = f), (deleteOpen = true))
			});
		}
		return items;
	}

	const autosaveColumns = $derived<Column<SaveFile>[]>([
		{ key: 'file', label: t('saves.files.col.file'), cell: autosaveFileCell },
		{ key: 'createdAt', label: t('common.fields.date'), cell: dateCell },
		{ key: 'size', label: t('common.fields.size'), value: (f) => formatBytes(f.size), align: 'right', width: '90px' },
		{ key: 'actions', label: t('common.fields.actions'), cell: autosaveActions, align: 'right', width: '84px' }
	]);

	const otherColumns = $derived<Column<SaveFile>[]>([
		{ key: 'createdAt', label: t('common.fields.date'), cell: dateCell, sortable: true, sortValue: (f) => f.createdAt },
		{ key: 'file', label: t('saves.files.col.file'), cell: fileCell },
		{ key: 'kind', label: t('saves.files.col.kind'), cell: kindCell },
		{ key: 'version', label: t('saves.files.col.version'), value: (f) => `${f.gameVersion} · rev ${f.packRevision}`, mono: true, hideOnNarrow: true },
		{ key: 'size', label: t('common.fields.size'), value: (f) => (f.status === 'ok' ? formatBytes(f.size) : '—'), align: 'right', sortable: true, sortValue: (f) => f.size, width: '90px' },
		{ key: 'menu', label: t('common.fields.actions'), cell: menuCell, align: 'right', width: '56px' }
	]);
</script>

{#snippet dateCell(f: SaveFile)}
	<div class="cell">
		<span>{formatDate(f.createdAt)}</span>
		<span class="dim small">{formatRelative(f.createdAt, clock.now)}</span>
	</div>
{/snippet}

{#snippet autosaveFileCell(f: SaveFile)}
	<span class="row-inline">
		<span class="mono">{f.file}</span>
		{#if f.id === autosaves[0]?.id}<Badge status="ok">{t('saves.files.autosaves.newest')}</Badge>{/if}
	</span>
{/snippet}

{#snippet autosaveActions(f: SaveFile)}
	<span class="actions">
		{#if canManage}
			<IconButton icon={ArchiveRestore} label={t('saves.files.restore')} size="sm" variant="ghost" onclick={() => openRestore(f)} />
		{/if}
		<IconButton icon={Download} label={t('saves.files.download')} size="sm" variant="ghost" onclick={() => void download(f)} />
	</span>
{/snippet}

{#snippet fileCell(f: SaveFile)}
	<div class="cell">
		<span class="row-inline">
			{#if f.kept}<Tooltip text={t('saves.files.keptHint')}><Lock size={13} class="kept-icon" aria-label={t('saves.files.keptHint')} /></Tooltip>{/if}
			<span class="mono">{f.file}</span>
		</span>
		<span class="dim small">{who(f)}{f.note ? ` · ${f.note}` : ''}</span>
	</div>
{/snippet}

{#snippet kindCell(f: SaveFile)}
	<div class="cell">
		<span class="row-inline">
			<Badge status={f.kind === 'safety' ? 'warn' : f.kind === 'manual' ? 'info' : 'neutral'}>{t(`saves.files.kind.${f.kind}`)}</Badge>
			{#if f.status === 'failed'}<Badge status="error">{t('common.status.failed')}</Badge>{/if}
		</span>
		{#if f.reason}<span class="dim small">{t(`saves.files.reason.${f.reason}`)}</span>{/if}
		{#if f.status === 'failed' && f.error}<span class="err small">{t(`saves.files.errors.${f.error}`)}</span>{/if}
	</div>
{/snippet}

{#snippet menuCell(f: SaveFile)}
	<Menu ariaLabel={t('saves.files.menu', { file: f.file })} items={menu(f)} size="sm" />
{/snippet}

<div class="stack">
	<div class="grid-2">
		<Panel title={t('saves.files.autosaves.title')} subtitle={t('saves.files.autosaves.subtitle')} icon={History}>
			<div class="stack">
				<div class="config">
					<span class="row-inline">
						<span class="strong">{t('saves.files.autosaves.config', { interval: config.intervalMin, slots: config.slots })}</span>
						{#if overridden}<Badge status="info">{t('saves.files.autosaves.overridden')}</Badge>{/if}
					</span>
					<span class="dim small">{t('saves.files.autosaves.configHint')} {t('saves.files.autosaves.onlyServer')}</span>
					<span class="small" class:ok-text={running}>
						{nextAutosaveS !== null
							? t('saves.files.autosaves.running', { duration: formatDuration(Math.round(nextAutosaveS)) })
							: t('saves.files.autosaves.stopped')}
					</span>
				</div>
				{#if autosaves.length === 0}
					<EmptyState compact icon={History} title={t('saves.files.autosaves.emptyTitle')} description={t('saves.files.autosaves.emptyText')} />
				{:else}
					<Table columns={autosaveColumns} rows={autosaves} rowKey={(f) => f.id} />
				{/if}
			</div>
		</Panel>

		<SchedulePanel {save} />
	</div>

	<Panel
		title={t('saves.files.others.title')}
		subtitle={`${t('saves.files.count', { count: others.length })} · ${t('saves.files.total', { size: formatBytes(total) })}`}
		icon={SaveIcon}
	>
		{#snippet actions()}
			<Segmented
				size="sm"
				bind:value={filter}
				label={t('common.actions.filter')}
				options={[
					{ value: 'all', label: t('saves.files.others.filter.all'), count: others.length },
					{ value: 'manual', label: t('saves.files.kind.manual'), count: others.filter((f) => f.kind === 'manual').length },
					{ value: 'scheduled', label: t('saves.files.kind.scheduled'), count: others.filter((f) => f.kind === 'scheduled').length },
					{ value: 'safety', label: t('saves.files.kind.safety'), count: others.filter((f) => f.kind === 'safety').length }
				]}
			/>
			{#if canManage}
				<Button size="sm" variant="primary" icon={SaveIcon} disabled={save.status === 'analyzing' || save.status === 'migrating'} onclick={() => (saveNowOpen = true)}>
					{t('saves.files.saveNow')}
				</Button>
			{/if}
		{/snippet}

		{#if others.length === 0}
			<EmptyState compact icon={SaveIcon} title={t('saves.files.others.emptyTitle')} description={t('saves.files.others.emptyText')} />
		{:else}
			<Table
				columns={otherColumns}
				rows={shown}
				rowKey={(f) => f.id}
				rowClass={(f) => (f.status === 'failed' ? 'error' : '')}
				emptyText={t('saves.files.others.emptyFilter')}
				maxHeight="460px"
			/>
		{/if}
	</Panel>
</div>

{#if restoreId}
	<RestoreDialog bind:open={restoreOpen} fileId={restoreId} />
{/if}

<SaveNowDialog bind:open={saveNowOpen} saveId={save.id} />

<ConfirmDialog
	bind:open={deleteOpen}
	title={t('saves.files.deleteTitle')}
	message={t('saves.files.deleteText', { file: deleteTarget?.file ?? '' })}
	variant="danger"
	irreversible
	confirmLabel={t('common.actions.delete')}
	onconfirm={remove}
/>

<style>
	.cell {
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

	.row-inline :global(.kept-icon) {
		color: var(--c-ocre);
	}

	.actions {
		display: inline-flex;
		gap: var(--sp-1);
	}

	.config {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.strong {
		font-weight: 600;
		color: var(--c-heading);
	}

	.small {
		font-size: var(--fs-xs);
	}

	.ok-text {
		color: var(--c-ok);
	}

	.err {
		color: var(--c-error);
	}
</style>
