<!--
	Tableau des mods d'un pack (PLAN.md §6.2) : version, source (portail, serveur ou patché),
	statut sur le portail, licence, SHA1 court, CRC, épinglage. En édition, les changements
	s'accumulent dans un brouillon puis passent par la boîte d'aperçu.
-->
<script lang="ts">
	import {
		ArrowUpCircle,
		Ban,
		CircleAlert,
		Eye,
		FileWarning,
		History,
		Package,
		Pin,
		PinOff,
		Plus,
		Power,
		PowerOff,
		Replace,
		Search,
		ShieldAlert,
		Trash,
		Undo2
	} from '@lucide/svelte';
	import { shortHash, t } from '#lib/i18n/index.ts';
	import type { PackRow } from '#lib/mock/modpacks-majs.ts';
	import type { Pack } from '#lib/mock/types.ts';
	import { Badge, Button, Checkbox, EmptyState, IconButton, Menu, Panel, Segmented, Table, TextInput, Tooltip } from '#lib/ui/index.ts';
	import type { Column, MenuItem } from '#lib/ui/types.ts';
	import { CHANGE_STATUS, PORTAL_STATUS, SOURCE_STATUS, formatCrc, sourceLabel, tm } from '../labels.ts';
	import { packs } from '../packs.svelte.ts';

	type Filter = 'all' | 'issues' | 'changes';

	interface Props {
		pack: Pack;
		canEdit: boolean;
		/** Nom du mod sélectionné (liable). */
		selected?: string | null;
		onversion: (name: string) => void;
		onadd: () => void;
		onpreview: () => void;
	}

	let { pack, canEdit, selected = $bindable(null), onversion, onadd, onpreview }: Props = $props();

	let query = $state('');
	let filter = $state<Filter>('all');

	const rows = $derived(packs.rows(pack.id));
	const dirty = $derived(packs.isDirty(pack.id));
	const changeCount = $derived(rows.filter((r) => r.change !== 'same').length);

	function hasIssue(r: PackRow): boolean {
		return (
			r.source === 'missing' ||
			r.hashMismatch ||
			!!r.crcMismatch ||
			(r.restrictive && !r.licenseAck) ||
			!r.servable ||
			r.portalStatus === 'mod_deleted' ||
			r.portalStatus === 'version_deleted'
		);
	}

	const issueCount = $derived(rows.filter(hasIssue).length);

	const filterOptions = $derived([
		{ value: 'all' as Filter, label: tm('detail.mods.filterAll'), count: rows.length },
		{ value: 'issues' as Filter, label: tm('detail.mods.filterIssues'), count: issueCount },
		{ value: 'changes' as Filter, label: tm('detail.mods.filterChanges'), count: changeCount }
	]);

	const visible = $derived(
		rows.filter((r) => {
			if (filter === 'issues' && !hasIssue(r)) return false;
			if (filter === 'changes' && r.change === 'same') return false;
			const q = query.trim().toLowerCase();
			return !q || r.name.toLowerCase().includes(q) || r.title.toLowerCase().includes(q) || r.author.toLowerCase().includes(q);
		})
	);

	function edit(fn: Parameters<typeof packs.editDraft>[1]) {
		packs.editDraft(pack.id, fn);
	}

	function toggle(name: string, enabled: boolean) {
		edit((mods) => mods.map((m) => (m.name === name ? { ...m, enabled } : m)));
	}

	function togglePin(name: string) {
		edit((mods) => mods.map((m) => (m.name === name ? { ...m, pinned: !m.pinned } : m)));
	}

	function remove(name: string) {
		edit((mods) => mods.filter((m) => m.name !== name));
	}

	/** Annule le changement d'une ligne (retour à la version du pack). */
	function revert(r: PackRow) {
		edit((mods) => {
			if (!r.base) return mods.filter((m) => m.name !== r.name);
			if (r.change === 'removed') return [...mods, { ...r.base }];
			return mods.map((m) => (m.name === r.name ? { ...(r.base as typeof m) } : m));
		});
	}

	function menuFor(r: PackRow): MenuItem[] {
		const items: MenuItem[] = [{ label: tm('detail.mods.details'), icon: Eye, onclick: () => (selected = r.name) }];
		if (canEdit && r.change !== 'removed') {
			items.push(
				{ label: tm('detail.mods.changeVersion'), icon: Replace, onclick: () => onversion(r.name) },
				r.entry.enabled
					? { label: t('common.actions.disable'), icon: PowerOff, onclick: () => toggle(r.name, false) }
					: { label: t('common.actions.enable'), icon: Power, onclick: () => toggle(r.name, true) },
				{ label: r.entry.pinned ? t('common.actions.unpin') : t('common.actions.pin'), icon: r.entry.pinned ? PinOff : Pin, onclick: () => togglePin(r.name) }
			);
		}
		items.push({ label: tm('detail.mods.inRepository'), icon: Package, href: `/mods?q=${encodeURIComponent(r.name)}` });
		if (canEdit && r.change !== 'same') items.push({ label: tm('detail.mods.revert'), icon: Undo2, separator: true, onclick: () => revert(r) });
		if (canEdit && r.change !== 'removed') items.push({ label: t('common.actions.remove'), icon: Trash, danger: true, separator: r.change === 'same', onclick: () => remove(r.name) });
		return items;
	}

	function rowClass(r: PackRow): string {
		if (r.change === 'removed' || !r.entry.enabled) return 'muted';
		if (r.source === 'missing' || !r.servable) return 'error';
		if (hasIssue(r)) return 'warn';
		return '';
	}

	const columns = $derived<Column<PackRow>[]>([
		{ key: 'enabled', label: '', cell: enabledCell, width: '36px', align: 'center' },
		{ key: 'name', label: t('common.fields.name'), sortable: true, sortValue: (r) => r.title.toLowerCase(), cell: nameCell },
		{ key: 'version', label: t('common.fields.version'), sortable: true, sortValue: (r) => r.entry.version, cell: versionCell, width: '170px' },
		{ key: 'source', label: t('common.fields.source'), sortable: true, sortValue: (r) => r.source, cell: sourceCell, width: '110px' },
		{ key: 'portal', label: tm('detail.mods.portal'), sortable: true, sortValue: (r) => r.portalStatus ?? '', cell: portalCell, width: '170px', hideOnNarrow: true },
		{ key: 'license', label: t('common.fields.license'), sortable: true, sortValue: (r) => r.licenseTitle, cell: licenseCell, width: '160px', hideOnNarrow: true },
		{ key: 'sha1', label: t('common.fields.sha1'), cell: sha1Cell, width: '100px' },
		{ key: 'crc', label: t('common.fields.crc'), cell: crcCell, width: '100px', hideOnNarrow: true },
		{ key: 'actions', label: '', cell: actionsCell, width: '76px', align: 'right' }
	]);
</script>

{#snippet enabledCell(r: PackRow)}
	<Checkbox
		checked={r.entry.enabled && r.change !== 'removed'}
		disabled={!canEdit || r.change === 'removed'}
		ariaLabel={r.entry.enabled ? tm('detail.mods.disableMod', { name: r.name }) : tm('detail.mods.enableMod', { name: r.name })}
		onchange={(v) => toggle(r.name, v)}
	/>
{/snippet}

{#snippet nameCell(r: PackRow)}
	<div class="name">
		<span class="title-line">
			<button type="button" class="link strong" onclick={() => (selected = r.name)}>{r.title}</button>
			{#if r.change !== 'same'}<Badge status={CHANGE_STATUS[r.change]} dot>{t(`common.ui.diff.${r.change}`)}</Badge>{/if}
			{#if !r.entry.enabled && r.change !== 'removed'}<Badge status="neutral">{t('common.status.disabled')}</Badge>{/if}
		</span>
		<span class="mono dim small">{r.name} · {r.author}</span>
	</div>
{/snippet}

{#snippet versionCell(r: PackRow)}
	<span class="version">
		{#if r.base && r.change === 'changed' && r.base.version !== r.entry.version}
			<span class="mono dim strike">{r.base.version}</span><span class="dim">→</span>
		{/if}
		<span class="mono">{r.entry.version}</span>
		{#if r.latest && r.change !== 'removed'}
			<Tooltip text={tm('detail.mods.latestHint', { version: r.latest })}>
				<span class="latest"><ArrowUpCircle size={14} aria-label={tm('detail.mods.latestHint', { version: r.latest })} /></span>
			</Tooltip>
		{/if}
	</span>
{/snippet}

{#snippet sourceCell(r: PackRow)}
	<Tooltip text={tm(`source.hint.${r.source}`, { from: r.file?.patchedFrom ?? '' })}>
		<Badge status={SOURCE_STATUS[r.source]}>{sourceLabel(r.source)}</Badge>
	</Tooltip>
{/snippet}

{#snippet portalCell(r: PackRow)}
	{#if r.portalStatus}
		<Badge status={PORTAL_STATUS[r.portalStatus]} dot>{t(`common.portalStatus.${r.portalStatus}`)}</Badge>
	{:else if r.resolution}
		<Badge status="error" dot>{tm(`resolution.${r.resolution.status}`)}</Badge>
	{:else}
		<span class="dim">—</span>
	{/if}
{/snippet}

{#snippet licenseCell(r: PackRow)}
	<span class="licence">
		<span class="ellipsis">{r.licenseTitle}</span>
		{#if r.restrictive}
			<Tooltip text={r.licenseAck ? tm('detail.mods.licenseAcked', { by: r.licenseAck.by }) : tm('detail.mods.licenseToConfirm')}>
				<Badge status={r.licenseAck ? 'neutral' : 'warn'} icon={ShieldAlert}>{tm('detail.mods.restrictive')}</Badge>
			</Tooltip>
		{/if}
	</span>
{/snippet}

{#snippet sha1Cell(r: PackRow)}
	{#if r.entry.sha1}
		<span class="mono">{shortHash(r.entry.sha1)}</span>
		{#if r.hashMismatch}
			<Tooltip text={tm('detail.mods.hashMismatchHint')}><span class="warn-icon"><FileWarning size={14} aria-label={tm('detail.mods.hashMismatch')} /></span></Tooltip>
		{/if}
	{:else}
		<Tooltip text={tm('detail.mods.unresolvedHint')}><Badge status="error">{tm('detail.mods.unresolved')}</Badge></Tooltip>
	{/if}
{/snippet}

{#snippet crcCell(r: PackRow)}
	{#if r.crc !== null}
		<span class="mono">{formatCrc(r.crc)}</span>
		{#if r.crcMismatch}
			<Tooltip text={tm('detail.mods.crcMismatchHint', { header: formatCrc(r.crcMismatch.headerCrc) })}><span class="error-icon"><CircleAlert size={14} aria-label={tm('detail.mods.crcMismatch')} /></span></Tooltip>
		{/if}
	{:else}
		<Tooltip text={tm('detail.mods.crcPending')}><span class="dim">—</span></Tooltip>
	{/if}
{/snippet}

{#snippet actionsCell(r: PackRow)}
	<span class="row-actions">
		{#if r.change !== 'removed'}
			<IconButton
				icon={r.entry.pinned ? Pin : PinOff}
				label={r.entry.pinned ? tm('detail.mods.pinnedHint') : tm('detail.mods.notPinned')}
				size="sm"
				pressed={r.entry.pinned}
				disabled={!canEdit}
				onclick={() => togglePin(r.name)}
			/>
		{:else}
			<Ban size={14} class="dim" aria-hidden="true" />
		{/if}
		<Menu ariaLabel={t('common.actions.more')} size="sm" items={menuFor(r)} />
	</span>
{/snippet}

<Panel title={tm('detail.mods.title')} subtitle={tm('detail.mods.subtitle', { count: rows.filter((r) => r.entry.enabled && r.change !== 'removed').length, total: rows.filter((r) => r.change !== 'removed').length })} icon={Package}>
	{#snippet actions()}
		<Segmented options={filterOptions} bind:value={filter} size="sm" label={tm('detail.mods.filter')} />
	{/snippet}
	<div class="stack">
		<div class="toolbar">
			<TextInput type="search" icon={Search} placeholder={tm('detail.mods.search')} bind:value={query} size="sm" />
			<span class="spacer"></span>
			{#if canEdit}
				{#if dirty}
					<span class="dirty"><History size={14} aria-hidden="true" />{tm('detail.mods.draft', { count: changeCount })}</span>
					<Button size="sm" icon={Undo2} onclick={() => packs.discardDraft(pack.id)}>{tm('detail.mods.discard')}</Button>
				{/if}
				<Button size="sm" icon={Plus} onclick={onadd}>{tm('detail.mods.add')}</Button>
				<Button size="sm" variant="primary" icon={Eye} disabled={!dirty} onclick={onpreview}>{tm('detail.mods.preview', { count: changeCount })}</Button>
			{/if}
		</div>
		<Table
			{columns}
			rows={visible}
			rowKey={(r) => r.name}
			selectable
			bind:selected
			sortKey="name"
			{rowClass}
			maxHeight="560px"
		>
			{#snippet empty()}
				{#if rows.length === 0}
					<EmptyState icon={Package} title={tm('detail.mods.emptyTitle')} description={tm('detail.mods.emptyText')}>
						{#if canEdit}<Button variant="primary" icon={Plus} onclick={onadd}>{tm('detail.mods.add')}</Button>{/if}
					</EmptyState>
				{:else}
					<EmptyState compact icon={Search} title={tm('detail.mods.noMatch')}>
						<Button size="sm" onclick={() => { query = ''; filter = 'all'; }}>{t('common.actions.reset')}</Button>
					</EmptyState>
				{/if}
			{/snippet}
		</Table>
	</div>
</Panel>

<style>
	.toolbar {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.toolbar :global(.field) {
		min-width: 240px;
	}

	.dirty {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
		color: var(--c-warn);
		font-size: var(--fs-sm);
	}

	.name {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.title-line {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.link {
		background: none;
		border: 0;
		padding: 0;
		color: inherit;
		font: inherit;
		cursor: pointer;
		text-align: left;
	}

	.link:hover {
		color: var(--c-heading);
		text-decoration: underline;
	}

	.strong {
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
	}

	.version,
	.licence,
	.row-actions {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
	}

	.row-actions {
		justify-content: flex-end;
	}

	.strike {
		text-decoration: line-through;
	}

	.latest {
		display: inline-flex;
		color: var(--c-info);
	}

	.warn-icon {
		display: inline-flex;
		color: var(--c-warn);
		vertical-align: middle;
	}

	.error-icon {
		display: inline-flex;
		color: var(--c-error);
		vertical-align: middle;
	}

	.ellipsis {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		max-width: 9em;
	}
</style>
