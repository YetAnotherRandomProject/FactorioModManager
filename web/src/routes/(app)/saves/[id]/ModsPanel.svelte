<!--
	Détail d'une save : mods de l'en-tête (version, CRC) comparés à ce qui a réellement tourné
	(`save_last_run` : version, SHA1, CRC mesuré) ou à la configuration cible (pack lié).
	La colonne Source indique d'où les joueurs obtiendront le fichier (portail, serveur, patché).
-->
<script lang="ts">
	import { Boxes, Globe, Server, Wrench } from '@lucide/svelte';
	import { formatDate, shortHash, t } from '#lib/i18n/index.ts';
	import { SAVE_LAST_RUNS, modFile } from '#lib/mock/core.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { compareMods, headerSnapshot, lastRunSnapshot, packSnapshot, serveReason, type CompareRow } from '#lib/mock/saves.ts';
	import type { Save } from '#lib/mock/types.ts';
	import { Alert, Badge, Panel, Segmented, Table, Toggle, Tooltip } from '#lib/ui/index.ts';
	import type { Column, Status } from '#lib/ui/types.ts';
	import { crcHex } from '../text.ts';

	interface Props {
		save: Save;
	}

	let { save }: Props = $props();

	let against = $state<'lastRun' | 'pack'>('lastRun');
	let onlyDiff = $state(false);

	const pack = $derived(saves.pack(save.packId));
	const lastRunMeta = $derived(SAVE_LAST_RUNS.find((r) => r.saveId === save.id));
	const lastRun = $derived(lastRunSnapshot(save));
	const header = $derived(headerSnapshot(save, pack, saves.rows));
	const other = $derived(against === 'lastRun' ? (lastRun ?? []) : packSnapshot(pack));
	const all = $derived(compareMods(header, other));
	const rows = $derived(onlyDiff ? all.filter((r) => r.kind !== 'same') : all);
	const diffCount = $derived(all.filter((r) => r.kind !== 'same').length);

	const kindStatus: Record<CompareRow['kind'], Status> = {
		same: 'ok',
		added: 'info',
		removed: 'error',
		version: 'warn',
		sha1: 'warn',
		crc: 'warn'
	};

	const columns = $derived<Column<CompareRow>[]>([
		{ key: 'name', label: t('saves.mods.col.mod'), sortable: true, sortValue: (r) => r.name.toLowerCase(), cell: nameCell },
		{ key: 'hv', label: t('saves.mods.col.headerVersion'), value: (r) => r.a?.version ?? '—', mono: true },
		{ key: 'hc', label: t('saves.mods.col.headerCrc'), value: (r) => crcHex(r.a?.crc), mono: true, hideOnNarrow: true },
		{ key: 'ov', label: against === 'lastRun' ? t('saves.mods.col.runVersion') : t('saves.mods.col.packVersion'), value: (r) => r.b?.version ?? '—', mono: true },
		{ key: 'os', label: t('common.fields.sha1'), value: (r) => shortHash(r.b?.sha1 ?? r.a?.sha1), mono: true, hideOnNarrow: true },
		{ key: 'oc', label: against === 'lastRun' ? t('saves.mods.col.runCrc') : t('saves.mods.col.packCrc'), value: (r) => crcHex(r.b?.crc), mono: true, hideOnNarrow: true },
		{ key: 'source', label: t('common.fields.source'), cell: sourceCell },
		{ key: 'kind', label: t('saves.mods.col.state'), cell: kindCell, sortable: true, sortValue: (r) => (r.kind === 'same' ? 1 : 0) }
	]);
</script>

{#snippet nameCell(row: CompareRow)}
	<span class="strong">{row.name}</span>
{/snippet}

{#snippet sourceCell(row: CompareRow)}
	{@const version = row.b?.version ?? row.a?.version ?? ''}
	{@const file = modFile(row.name, version)}
	{@const reason = serveReason(file)}
	{#if !file}
		<Tooltip text={t('saves.mods.source.unknownHint')}><Badge status="neutral">{t('saves.mods.source.unknown')}</Badge></Tooltip>
	{:else if reason === 'patched'}
		<Tooltip text={t('saves.mods.source.patchedHint', { from: file.patchedFrom ?? '', note: file.patchNote ?? '' })}>
			<Badge status="warn" icon={Wrench}>{t('common.source.patched')}</Badge>
		</Tooltip>
	{:else if reason}
		<Tooltip text={t(`saves.mods.source.reason.${reason}`)}>
			<Badge status={file.servePublic ? 'info' : 'error'} icon={Server}>
				{file.servePublic ? t('common.source.server') : t('saves.mods.source.notServed')}
			</Badge>
		</Tooltip>
	{:else}
		<Badge status="neutral" icon={Globe}>{t('common.source.portal')}</Badge>
	{/if}
{/snippet}

{#snippet kindCell(row: CompareRow)}
	<Badge status={kindStatus[row.kind]}>{t(`saves.compare.kind.${row.kind}`)}</Badge>
{/snippet}

<Panel title={t('saves.mods.title')} icon={Boxes} subtitle={t('common.units.mods', { count: header.length })}>
	{#snippet actions()}
		<Segmented
			size="sm"
			bind:value={against}
			label={t('saves.mods.against')}
			options={[
				{ value: 'lastRun', label: t('saves.mods.againstLastRun') },
				{ value: 'pack', label: t('saves.mods.againstPack') }
			]}
		/>
		<Toggle bind:checked={onlyDiff} size="sm" label={t('saves.mods.onlyDiff', { count: diffCount })} />
	{/snippet}

	<div class="stack">
		{#if against === 'lastRun'}
			{#if lastRunMeta}
				<p class="dim small">
					{t('saves.mods.lastRunInfo', { date: formatDate(lastRunMeta.at), version: lastRunMeta.installVersion, file: lastRunMeta.loadedFile })}
				</p>
			{:else}
				<Alert kind="info" compact>{t('saves.mods.neverRun')}</Alert>
			{/if}
		{:else}
			<p class="dim small">{t('saves.mods.packInfo', { pack: pack?.name ?? '—', revision: pack?.revision ?? 0 })}</p>
		{/if}
		{#if diffCount > 0}
			<Alert kind="warn" compact>{t(against === 'lastRun' ? 'saves.mods.diffLastRun' : 'saves.mods.diffPack', { count: diffCount })}</Alert>
		{/if}
		<Table {columns} {rows} rowKey={(r) => r.name} maxHeight="520px" rowClass={(r) => (r.kind === 'removed' ? 'error' : r.kind !== 'same' ? 'warn' : '')} emptyText={t('saves.mods.empty')} />
		<p class="dim small">{t('saves.mods.crcNote')}</p>
	</div>
</Panel>

<style>
	.strong {
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
		margin: 0;
	}
</style>
