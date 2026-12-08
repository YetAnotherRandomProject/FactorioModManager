<!--
	Écran 7 : comparaison de deux saves (PLAN.md §6.2). Mods ajoutés, retirés, de version, de
	SHA1 ou de CRC différents ; DLC et configuration différents. Chaque côté peut être lu depuis
	l'en-tête, le dernier lancement (`save_last_run`) ou le pack lié.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ArrowLeftRight, GitCompare, Minus, Plus, Tag, Fingerprint, Cpu, Equal } from '@lucide/svelte';
	import { shortHash, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import {
		compareMods,
		enabledBuiltins,
		headerSnapshot,
		lastRunSnapshot,
		packSnapshot,
		type CompareKind,
		type CompareRow,
		type SnapshotMod,
		type SnapshotSource
	} from '#lib/mock/saves.ts';
	import { BUILTIN_MODS, type Save } from '#lib/mock/types.ts';
	import { Alert, Badge, Button, Diff, EmptyState, PageHeader, Panel, Segmented, Select, StatTile, Table } from '#lib/ui/index.ts';
	import type { Column, DiffItem, IconComponent, Status } from '#lib/ui/types.ts';
	import { crcHex } from '../text.ts';

	type Filter = 'diff' | 'all' | CompareKind;

	const eligible = $derived(saves.list.filter((s) => s.headerMods.length > 0));

	function initial(param: string, fallback: string | undefined): string {
		const value = page.url.searchParams.get(param);
		return saves.get(value)?.id ?? fallback ?? '';
	}

	function defaultSource(save: Save | undefined): SnapshotSource {
		return save && lastRunSnapshot(save) ? 'lastRun' : 'header';
	}

	const activeId = server.activeSave?.id;
	const initA = initial('a', activeId ?? saves.list.find((s) => s.headerMods.length)?.id);
	const initB = initial('b', saves.list.find((s) => s.headerMods.length && s.id !== initA)?.id);
	let aId = $state(initA);
	let bId = $state(initB);
	let aSource = $state<SnapshotSource>(defaultSource(saves.get(initA)));
	let bSource = $state<SnapshotSource>(defaultSource(saves.get(initB)));
	let filter = $state<Filter>('diff');

	const a = $derived(saves.get(aId));
	const b = $derived(saves.get(bId));

	function snapshot(save: Save | undefined, source: SnapshotSource): SnapshotMod[] | null {
		if (!save) return null;
		if (source === 'lastRun') return lastRunSnapshot(save);
		if (source === 'pack') return packSnapshot(saves.pack(save.packId));
		return headerSnapshot(save, saves.pack(save.packId), saves.rows);
	}

	// Une save jamais lancée n'a pas de `save_last_run` : on revient à l'en-tête.
	$effect(() => {
		if (aSource === 'lastRun' && a && !lastRunSnapshot(a)) aSource = 'header';
		if (bSource === 'lastRun' && b && !lastRunSnapshot(b)) bSource = 'header';
	});

	const snapA = $derived(snapshot(a, aSource));
	const snapB = $derived(snapshot(b, bSource));
	const all = $derived(snapA && snapB ? compareMods(snapA, snapB) : []);

	const counts = $derived(
		all.reduce(
			(acc, r) => ({ ...acc, [r.kind]: acc[r.kind] + 1 }),
			{ added: 0, removed: 0, version: 0, sha1: 0, crc: 0, same: 0 } as Record<CompareKind, number>
		)
	);
	const diffCount = $derived(all.length - counts.same);

	const rows = $derived(
		filter === 'all' ? all : filter === 'diff' ? all.filter((r) => r.kind !== 'same') : all.filter((r) => r.kind === filter)
	);

	function sync() {
		const url = new URL(page.url.href);
		url.searchParams.set('a', aId);
		url.searchParams.set('b', bId);
		void goto(url, { replace: true, shallow: true });
	}

	function swap() {
		[aId, bId] = [bId, aId];
		[aSource, bSource] = [bSource, aSource];
		sync();
	}

	const options = $derived(
		eligible.map((s) => ({ value: s.id, label: `${s.name} · ${s.gameVersion}${saves.isActive(s) ? ` · ${t('saves.list.active')}` : ''}` }))
	);

	function sourceOptions(save: Save | undefined) {
		return [
			{ value: 'header' as SnapshotSource, label: t('saves.compare.source.header') },
			...(save && lastRunSnapshot(save) ? [{ value: 'lastRun' as SnapshotSource, label: t('saves.compare.source.lastRun') }] : []),
			{ value: 'pack' as SnapshotSource, label: t('saves.compare.source.pack') }
		];
	}

	const config = $derived.by((): DiffItem[] => {
		if (!a || !b) return [];
		const pa = saves.pack(a.packId);
		const pb = saves.pack(b.packId);
		const item = (label: string, from: string, to: string): DiffItem => ({ kind: from === to ? 'same' : 'changed', label, from, to });
		return [
			item(t('common.fields.branch'), a.branch, b.branch),
			item(t('saves.detail.gameVersion'), a.gameVersion, b.gameVersion),
			item(t('common.fields.modpack'), pa ? `${pa.name} · rev ${pa.revision}` : '—', pb ? `${pb.name} · rev ${pb.revision}` : '—'),
			item(t('saves.compare.packKind'), pa ? t(`common.packKind.${pa.kind}`) : '—', pb ? t(`common.packKind.${pb.kind}`) : '—'),
			item(t('saves.detail.modSettings'), a.settingsSha1 ? shortHash(a.settingsSha1) : t('saves.detail.noModSettings'), b.settingsSha1 ? shortHash(b.settingsSha1) : t('saves.detail.noModSettings'))
		];
	});

	const dlc = $derived.by((): DiffItem[] => {
		if (!a || !b) return [];
		return BUILTIN_MODS.map((d) => {
			const on = (s: Save) => (s.builtins[d] ? t('saves.compare.on') : t('saves.compare.off'));
			return { kind: a.builtins[d] === b.builtins[d] ? 'same' : 'changed', label: t(`common.dlc.${d}`), from: on(a), to: on(b) };
		});
	});
	const dlcDiff = $derived(dlc.filter((d) => d.kind !== 'same').length);

	const look: Record<CompareKind, { status: Status; icon: IconComponent }> = {
		added: { status: 'info', icon: Plus },
		removed: { status: 'error', icon: Minus },
		version: { status: 'warn', icon: Tag },
		sha1: { status: 'warn', icon: Fingerprint },
		crc: { status: 'warn', icon: Cpu },
		same: { status: 'ok', icon: Equal }
	};

	const columns = $derived<Column<CompareRow>[]>([
		{ key: 'name', label: t('saves.mods.col.mod'), cell: nameCell, sortable: true, sortValue: (r) => r.name.toLowerCase() },
		{ key: 'version', label: t('common.fields.version'), cell: versionCell },
		{ key: 'sha1', label: t('common.fields.sha1'), cell: sha1Cell, hideOnNarrow: true },
		{ key: 'crc', label: t('common.fields.crc'), cell: crcCell, hideOnNarrow: true },
		{ key: 'kind', label: t('saves.compare.col.diff'), cell: kindCell, sortable: true, sortValue: (r) => Object.keys(look).indexOf(r.kind) }
	]);
</script>

{#snippet pair(x: string, y: string, differ: boolean)}
	<span class="pair mono" class:differ>
		<span class="a">{x}</span>
		<span class="arrow" aria-hidden="true">→</span>
		<span class="b">{y}</span>
	</span>
{/snippet}

{#snippet nameCell(r: CompareRow)}
	<span class="strong">{r.name}</span>
{/snippet}

{#snippet versionCell(r: CompareRow)}
	{@render pair(r.a?.version ?? '—', r.b?.version ?? '—', !!r.a && !!r.b && r.a.version !== r.b.version)}
{/snippet}

{#snippet sha1Cell(r: CompareRow)}
	{@render pair(shortHash(r.a?.sha1), shortHash(r.b?.sha1), !!r.a?.sha1 && !!r.b?.sha1 && r.a.sha1 !== r.b.sha1)}
{/snippet}

{#snippet crcCell(r: CompareRow)}
	{@render pair(crcHex(r.a?.crc), crcHex(r.b?.crc), r.a?.crc != null && r.b?.crc != null && r.a.crc !== r.b.crc)}
{/snippet}

{#snippet kindCell(r: CompareRow)}
	<Badge status={look[r.kind].status} icon={look[r.kind].icon}>{t(`saves.compare.kind.${r.kind}`)}</Badge>
{/snippet}

<svelte:head><title>{t('saves.compare.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={t('saves.compare.title')} description={t('saves.compare.description')} icon={GitCompare} back={{ href: '/saves', label: t('saves.title') }} />

	{#if eligible.length < 2}
		<Panel>
			<EmptyState icon={GitCompare} title={t('saves.compare.notEnoughTitle')} description={t('saves.compare.notEnoughText')}>
				<Button href="/saves" variant="primary">{t('saves.detail.backToList')}</Button>
			</EmptyState>
		</Panel>
	{:else}
		<Panel title={t('saves.compare.pickTitle')} icon={ArrowLeftRight}>
			<div class="pick">
				<div class="side">
					<Select bind:value={aId} label={t('saves.compare.a')} {options} onchange={sync} />
					<Segmented size="sm" bind:value={aSource} label={t('saves.compare.sourceLabel')} options={sourceOptions(a)} />
				</div>
				<div class="swap">
					<Button icon={ArrowLeftRight} onclick={swap} aria-label={t('saves.compare.swap')}>{t('saves.compare.swap')}</Button>
				</div>
				<div class="side">
					<Select bind:value={bId} label={t('saves.compare.b')} {options} onchange={sync} />
					<Segmented size="sm" bind:value={bSource} label={t('saves.compare.sourceLabel')} options={sourceOptions(b)} />
				</div>
			</div>
			<p class="dim small">{t('saves.compare.sourceHint')}</p>
		</Panel>

		{#if aId === bId && aSource === bSource}
			<Alert kind="info">{t('saves.compare.same')}</Alert>
		{:else if !snapA || !snapB}
			<Alert kind="warn">{t('saves.compare.noSnapshot')}</Alert>
		{:else}
			<div class="tiles">
				<StatTile label={t('saves.compare.kind.added')} icon={Plus} value={String(counts.added)} status={counts.added ? 'info' : undefined} hint={t('saves.compare.hint.added')} />
				<StatTile label={t('saves.compare.kind.removed')} icon={Minus} value={String(counts.removed)} status={counts.removed ? 'error' : undefined} hint={t('saves.compare.hint.removed')} />
				<StatTile label={t('saves.compare.kind.version')} icon={Tag} value={String(counts.version)} status={counts.version ? 'warn' : undefined} />
				<StatTile label={t('saves.compare.kind.sha1')} icon={Fingerprint} value={String(counts.sha1)} status={counts.sha1 ? 'warn' : undefined} hint={t('saves.compare.hint.sha1')} />
				<StatTile label={t('saves.compare.kind.crc')} icon={Cpu} value={String(counts.crc)} status={counts.crc ? 'warn' : undefined} hint={t('saves.compare.hint.crc')} />
				<StatTile label={t('saves.compare.kind.dlc')} icon={GitCompare} value={String(dlcDiff)} status={dlcDiff ? 'warn' : undefined} />
			</div>

			<Panel title={t('saves.compare.modsTitle')} subtitle={t('saves.compare.modsSubtitle', { a: a?.name ?? '', b: b?.name ?? '' })}>
				{#snippet actions()}
					<Segmented
						size="sm"
						bind:value={filter}
						label={t('common.actions.filter')}
						options={[
							{ value: 'diff', label: t('saves.compare.filter.diff'), count: diffCount },
							{ value: 'added', label: t('saves.compare.kind.added'), count: counts.added },
							{ value: 'removed', label: t('saves.compare.kind.removed'), count: counts.removed },
							{ value: 'version', label: t('saves.compare.kind.version'), count: counts.version },
							{ value: 'sha1', label: t('saves.compare.kind.sha1'), count: counts.sha1 },
							{ value: 'crc', label: t('saves.compare.kind.crc'), count: counts.crc },
							{ value: 'all', label: t('saves.compare.filter.all'), count: all.length }
						]}
					/>
				{/snippet}
				{#if diffCount === 0}
					<Alert kind="ok" compact>{t('saves.compare.identical', { count: all.length })}</Alert>
				{/if}
				<Table
					{columns}
					{rows}
					rowKey={(r) => r.name}
					maxHeight="560px"
					rowClass={(r) => (r.kind === 'removed' ? 'error' : r.kind === 'same' ? '' : 'warn')}
					emptyText={t('saves.compare.emptyFilter')}
				/>
				<p class="dim small">{t('saves.compare.legend')}</p>
			</Panel>

			<div class="grid-2">
				<Panel title={t('saves.compare.dlcTitle')}>
					<Diff items={dlc} showSame summary={false} />
					{#if a && b && (a.builtins['space-age'] || b.builtins['space-age'])}
						<p class="dim small">{t('saves.compare.dlcNote', { a: enabledBuiltins(a.builtins).length, b: enabledBuiltins(b.builtins).length })}</p>
					{/if}
				</Panel>
				<Panel title={t('saves.compare.configTitle')}>
					<Diff items={config} showSame summary={false} />
				</Panel>
			</div>
		{/if}
	{/if}
</div>

<style>
	.pick {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		gap: var(--sp-4);
		align-items: end;
	}

	.side {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		min-width: 0;
	}

	.swap {
		padding-bottom: var(--sp-6);
	}

	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: var(--sp-3);
	}

	.pair {
		display: inline-flex;
		gap: var(--sp-1);
		align-items: baseline;
		white-space: nowrap;
	}

	.arrow {
		color: var(--c-text-dim);
	}

	.pair.differ .b {
		color: var(--c-orange-hi);
		font-weight: 700;
	}

	.strong {
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
		margin: var(--sp-2) 0 0;
	}

	@media (max-width: 900px) {
		.pick {
			grid-template-columns: 1fr;
		}

		.swap {
			padding-bottom: 0;
		}
	}
</style>
