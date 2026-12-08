<!--
	Assistant d'analyse d'une save (PLAN.md §3.1 étapes 5 à 10, écran 4) : une ligne par mod de
	`save_resolutions` (trouvé, téléchargement, introuvable, version retirée, hash différent,
	version voisine, CRC différent), avec les actions fournir le zip, accepter, retirer ; puis
	contrôle de closure (dépendances, DLC), choix des réglages startup et mesure des CRC.
-->
<script lang="ts">
	import {
		Ban,
		CircleCheck,
		CircleX,
		FileCog,
		Gauge,
		Globe,
		Link2,
		LoaderCircle,
		RefreshCw,
		Scale,
		Search,
		Server,
		TriangleAlert,
		Undo2,
		Upload,
		Wrench
	} from '@lucide/svelte';
	import { formatBytes, shortHash, t } from '#lib/i18n/index.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { SERVER, modFile } from '#lib/mock/core.ts';
	import { mode } from '#lib/api/mode.ts';
	import { saves, type ResolutionRow, type SettingsChoice } from '#lib/mock/saves.svelte.ts';
	import { BLOCKING, dlcIssues, licenseOf, modDependencies, startupSettings } from '#lib/mock/saves.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { ResolutionStatus } from '#lib/mock/types.ts';
	import {
		Alert,
		Badge,
		Button,
		ConfirmDialog,
		Diff,
		FileDrop,
		ProgressBar,
		Segmented,
		Table,
		Tooltip,
		toast
	} from '#lib/ui/index.ts';
	import type { Column, DiffItem, IconComponent, Status } from '#lib/ui/types.ts';
	import ProvideZipDialog from './ProvideZipDialog.svelte';
	import { crcHex } from './text.ts';

	interface Props {
		saveId: string;
		/** Appelé quand la save passe en `ready`. */
		onfinished?: () => void;
	}

	let { saveId, onfinished }: Props = $props();

	const look: Record<ResolutionStatus, { status: Status; icon: IconComponent }> = {
		found: { status: 'ok', icon: CircleCheck },
		downloading: { status: 'info', icon: LoaderCircle },
		mod_deleted: { status: 'error', icon: CircleX },
		version_deleted: { status: 'error', icon: CircleX },
		hash_mismatch: { status: 'warn', icon: TriangleAlert },
		nearest_proposed: { status: 'warn', icon: TriangleAlert },
		crc_mismatch: { status: 'warn', icon: TriangleAlert },
		provided: { status: 'ok', icon: Upload },
		removed: { status: 'neutral', icon: Ban },
		accepted: { status: 'ok', icon: CircleCheck }
	};

	let busy = $state<Record<string, boolean>>({});
	let provideOpen = $state(false);
	let provideMod = $state('');
	let provideMode = $state<'as_is' | 'patch'>('as_is');
	let removeOpen = $state(false);
	let removeMod = $state('');
	let finishing = $state(false);
	let syncing = $state(false);

	const save = $derived(saves.get(saveId));
	const rows = $derived(saves.rowsFor(saveId));
	const failedCount = $derived(rows.filter((r) => r.downloadFailed).length);
	let retryClicked = $state(false);
	const retryingAll = $derived(retryClicked && failedCount > 0);
	$effect(() => {
		if (failedCount === 0) retryClicked = false;
	});

	function retryAll() {
		if (retryingAll) return;
		retryClicked = true;
		saves.retryDownload(saveId, '');
		setTimeout(() => (retryClicked = false), 8000);
	}
	const pack = $derived(saves.pack(save?.packId));
	const analysis = $derived(saves.analysisOf(saveId));
	const canManage = $derived(session.can('game.manage'));
	const pending = $derived(rows.filter((r) => BLOCKING.includes(r.status)).length);
	const done = $derived(rows.length - pending);
	const kept = $derived(rows.filter((r) => r.status !== 'removed').map((r) => r.name));
	const removed = $derived(rows.filter((r) => r.status === 'removed'));
	const restrictedFound = $derived(rows.filter((r) => r.status !== 'removed' && !licenseOf(r.name).redistributable));

	const dlc = $derived(save ? dlcIssues(kept, save.builtins) : []);
	const missingDeps = $derived(
		kept.flatMap((name) => modDependencies(name).filter((d) => !kept.includes(d.target)).map((d) => ({ mod: name, ...d })))
	);

	const settings = $derived(startupSettings(kept));
	const headerDiff = $derived<DiffItem[]>(
		settings.map((s) => ({
			kind: s.def === s.header ? 'same' : 'changed',
			label: `${s.mod} · ${s.key}`,
			from: s.def,
			to: s.header
		}))
	);
	const unresolvedNames = $derived(rows.filter((r) => BLOCKING.includes(r.status) && r.status !== 'crc_mismatch').map((r) => r.name));

	const settingsOptions = $derived(
		[
			save?.settingsSha1 ? { value: 'existing' as SettingsChoice, label: t('saves.wizard.settings.choice.existing') } : null,
			{ value: 'header' as SettingsChoice, label: t('saves.wizard.settings.choice.header') },
			{ value: 'sync' as SettingsChoice, label: t('saves.wizard.settings.choice.sync') },
			{ value: 'upload' as SettingsChoice, label: t('saves.wizard.settings.choice.upload') },
			{ value: 'defaults' as SettingsChoice, label: t('saves.wizard.settings.choice.defaults') }
		].filter((o) => o !== null)
	);

	let settingsChoice = $state<SettingsChoice>('header');
	$effect(() => {
		settingsChoice = analysis.settingsChoice ?? 'header';
	});

	function chooseSettings(choice: SettingsChoice) {
		saves.setSettingsChoice(saveId, choice);
	}

	const canFinish = $derived(canManage && pending === 0 && !!analysis.settingsChoice && !finishing && (analysis.settingsChoice !== 'sync' || analysis.syncChecked) && (analysis.settingsChoice !== 'upload' || !!analysis.settingsFile));

	async function run(name: string, action: () => Promise<unknown>) {
		busy[name] = true;
		try {
			await action();
		} finally {
			busy[name] = false;
		}
	}

	function provide(name: string, mode: 'as_is' | 'patch' = 'as_is') {
		provideMod = name;
		provideMode = mode;
		provideOpen = true;
	}

	function askRemove(name: string) {
		removeMod = name;
		removeOpen = true;
	}

	async function searchNearest(row: ResolutionRow) {
		await run(row.name, async () => {
			const found = await saves.searchNearest(saveId, row.name);
			if (found) toast.info(t('saves.res.nearestFound', { mod: row.name, version: saves.row(saveId, row.name)?.proposedVersion ?? '' }));
			else toast.warn(t('saves.res.nearestNone', { mod: row.name }));
		});
	}

	async function acceptNearest(row: ResolutionRow) {
		const version = row.proposedVersion ?? '';
		await run(row.name, () => saves.acceptNearest(saveId, row.name));
		toast.success(t('saves.res.nearestAccepted', { mod: row.name, version }));
	}

	async function serveAsIs(row: ResolutionRow) {
		await run(row.name, () => saves.serveAsIs(saveId, row.name));
		toast.success(t('saves.res.servedAsIs', { mod: row.name }));
	}

	async function usePortal(row: ResolutionRow) {
		await run(row.name, () => saves.usePortal(saveId, row.name));
		toast.success(t('saves.res.portalTaken', { mod: row.name }));
	}

	async function acceptCrc(row: ResolutionRow) {
		await run(row.name, () => saves.acceptCrc(saveId, row.name));
		toast.success(t('saves.res.crcAccepted', { mod: row.name }));
	}

	async function confirmRemove() {
		const name = removeMod;
		await saves.remove(saveId, name);
		toast.success(t('saves.res.removedToast', { mod: name }));
	}

	function undo(row: ResolutionRow) {
		saves.undo(saveId, row.name);
		toast.info(t('saves.res.undone', { mod: row.name }));
	}

	function cancelDownload(row: ResolutionRow) {
		if (row.jobId) jobs.cancel(row.jobId);
		toast.info(t('saves.res.downloadCancelled', { mod: row.name }));
	}

	async function runSync() {
		syncing = true;
		const ok = await saves.runSyncMods(saveId);
		syncing = false;
		if (ok) toast.success(t('saves.wizard.settings.syncDone'));
	}

	function settingsFile(files: File[]) {
		const f = files[0];
		if (!f) return;
		saves.setSettingsChoice(saveId, 'upload', f.name);
		toast.success(t('saves.wizard.settings.uploaded', { file: f.name, size: formatBytes(f.size) }));
	}

	async function finish() {
		if (!canFinish) return;
		finishing = true;
		toast.info(t('saves.wizard.measuring'));
		const result = await saves.finishAnalysis(saveId);
		finishing = false;
		if (result === 'crc_mismatch') {
			toast.warn(t('saves.wizard.crcFound'), { title: t('saves.wizard.crcFoundTitle') });
		} else if (result === 'ready') {
			toast.success(t('saves.wizard.ready', { save: save?.name ?? '' }));
			onfinished?.();
		}
	}

	function rowClass(row: ResolutionRow): string {
		if (row.status === 'removed') return 'muted';
		if (row.status === 'mod_deleted' || row.status === 'version_deleted') return 'error';
		if (BLOCKING.includes(row.status)) return 'warn';
		return '';
	}

	const columns = $derived<Column<ResolutionRow>[]>([
		{ key: 'name', label: t('saves.wizard.col.mod'), cell: modCell, sortable: true, sortValue: (r) => r.name.toLowerCase() },
		{ key: 'wanted', label: t('saves.wizard.col.wanted'), cell: wantedCell, width: '150px' },
		{
			key: 'status',
			label: t('common.fields.status'),
			cell: statusCell,
			sortable: true,
			sortValue: (r) => (BLOCKING.includes(r.status) ? 0 : 1)
		},
		{ key: 'actions', label: t('common.fields.actions'), cell: actionsCell, align: 'right' }
	]);
</script>

{#snippet modCell(row: ResolutionRow)}
	{@const file = modFile(row.name)}
	<div class="mod">
		<span class="name">{row.name}</span>
		{#if file}<span class="dim small">{file.title}</span>{/if}
		{#if !licenseOf(row.name).redistributable && row.status !== 'removed'}
			<Tooltip text={t('saves.license.restrictedShort', { license: licenseOf(row.name).title })}>
				<Badge status="warn" icon={Scale}>{t('saves.license.badge')}</Badge>
			</Tooltip>
		{/if}
	</div>
{/snippet}

{#snippet wantedCell(row: ResolutionRow)}
	<div class="mod">
		<span class="mono">{row.wantedVersion}</span>
		<span class="dim small mono">{t('saves.wizard.crcShort', { crc: crcHex(row.wantedCrc) })}</span>
	</div>
{/snippet}

{#snippet statusCell(row: ResolutionRow)}
	{@const job = row.jobId ? jobs.get(row.jobId) : undefined}
	<div class="status">
		<Badge status={look[row.status].status} icon={look[row.status].icon}>{t(`saves.res.status.${row.status}`)}</Badge>
		<span class="detail">
			{#if row.status === 'found'}
				{row.via ? t(`saves.res.via.${row.via}`) : t('saves.res.detail.found', { sha1: shortHash(row.sha1) })}
			{:else if row.status === 'downloading'}
				<ProgressBar value={job?.progress ?? null} size="sm" showValue />
			{:else if row.status === 'mod_deleted' || row.status === 'version_deleted'}
				{row.downloadFailed ? t('saves.res.detail.downloadFailed') : t(`saves.res.detail.${row.status}`)}
			{:else if row.status === 'hash_mismatch'}
				{t('saves.res.detail.hash_mismatch', {
					repo: shortHash(modFile(row.name, row.wantedVersion)?.sha1 ?? row.sha1),
					portal: shortHash(modFile(row.name, row.wantedVersion)?.portalSha1)
				})}
			{:else if row.status === 'nearest_proposed'}
				<span class="warn-text">
					{t('saves.res.detail.nearest_proposed', {
						version: row.proposedVersion ?? '',
						source: t(`saves.res.source.${row.proposedSource ?? 'portal'}`)
					})}
				</span>
			{:else if row.status === 'crc_mismatch'}
				{t('saves.res.detail.crc_mismatch', { header: crcHex(row.wantedCrc), measured: crcHex(row.measuredCrc) })}
			{:else if row.status === 'provided'}
				{row.via === 'patched'
					? t('saves.res.detail.providedPatched', { file: row.fileName ?? '', version: row.finalVersion ?? '' })
					: t('saves.res.detail.provided', { file: row.fileName ?? '' })}
				{#if row.servePublic === false}<Badge status="neutral">{t('saves.license.notServed')}</Badge>{/if}
			{:else if row.status === 'accepted'}
				{row.via === 'nearest'
					? t('saves.res.via.nearest', { version: row.finalVersion ?? '' })
					: row.via
						? t(`saves.res.via.${row.via}`)
						: t('saves.res.detail.accepted')}
			{:else if row.status === 'removed'}
				{t('saves.res.detail.removed')}
			{/if}
		</span>
	</div>
{/snippet}

{#snippet actionsCell(row: ResolutionRow)}
	{#if canManage}
		<div class="actions">
			{#if row.status === 'downloading' && row.jobId}
				<Button size="sm" variant="ghost" onclick={() => cancelDownload(row)}>{t('common.actions.cancelJob')}</Button>
			{:else if row.downloadFailed}
				<Button size="sm" icon={RefreshCw} onclick={() => saves.retryDownload(saveId, row.name)}>{t('common.actions.retry')}</Button>
			{/if}
			{#if row.status === 'mod_deleted' || row.status === 'version_deleted'}
				<Button size="sm" icon={Search} loading={busy[row.name]} onclick={() => searchNearest(row)}>{t('saves.res.action.searchNearest')}</Button>
				<Button size="sm" icon={Upload} onclick={() => provide(row.name)}>{t('saves.res.action.provide')}</Button>
				<Button size="sm" variant="danger" icon={Ban} onclick={() => askRemove(row.name)}>{t('saves.res.action.remove')}</Button>
			{:else if row.status === 'nearest_proposed'}
				<Button size="sm" variant="confirm" icon={CircleCheck} loading={busy[row.name]} onclick={() => acceptNearest(row)}>
					{t('saves.res.action.acceptNearest', { version: row.proposedVersion ?? '' })}
				</Button>
				<Button size="sm" icon={Upload} onclick={() => provide(row.name)}>{t('saves.res.action.provide')}</Button>
				<Button size="sm" variant="danger" icon={Ban} onclick={() => askRemove(row.name)}>{t('saves.res.action.remove')}</Button>
			{:else if row.status === 'hash_mismatch'}
				<Tooltip text={t('saves.res.action.serveAsIsHint')}>
					<Button size="sm" variant="confirm" icon={Server} loading={busy[row.name]} onclick={() => serveAsIs(row)}>{t('saves.res.action.serveAsIs')}</Button>
				</Tooltip>
				<Tooltip text={t('saves.res.action.patchHint')}>
					<Button size="sm" icon={Wrench} onclick={() => provide(row.name, 'patch')}>{t('saves.res.action.patch')}</Button>
				</Tooltip>
				<Button size="sm" variant="ghost" icon={Globe} onclick={() => usePortal(row)}>{t('saves.res.action.usePortal')}</Button>
			{:else if row.status === 'crc_mismatch'}
				<Button size="sm" icon={Upload} onclick={() => provide(row.name)}>{t('saves.res.action.provideOriginal')}</Button>
				<Button size="sm" variant="confirm" icon={CircleCheck} loading={busy[row.name]} onclick={() => acceptCrc(row)}>{t('saves.res.action.acceptCrc')}</Button>
			{:else if row.status === 'provided' || row.status === 'accepted' || row.status === 'removed'}
				{#if row.original !== row.status}
					<Button size="sm" variant="ghost" icon={Undo2} onclick={() => undo(row)}>{t('saves.res.action.undo')}</Button>
				{/if}
			{/if}
		</div>
	{/if}
{/snippet}

{#if save}
	<div class="stack">
		<div class="summary">
			<div class="grow">
				<ProgressBar
					value={done}
					max={Math.max(1, rows.length)}
					showValue={false}
					status={pending ? 'warn' : 'ok'}
					label={t('saves.wizard.progress', { done, total: rows.length })}
					detail={pending ? t('saves.wizard.pending', { count: pending }) : t('saves.wizard.allResolved')}
				/>
			</div>
			<div class="meta">
				<Badge status="neutral">{t('saves.wizard.version', { version: save.gameVersion })}</Badge>
				{#if pack}<Badge status="neutral">{t('saves.wizard.pack', { pack: pack.name, revision: pack.revision })}</Badge>{/if}
			</div>
		</div>

		{#if !canManage}
			<Alert kind="info" compact>{t('saves.wizard.readOnly')}</Alert>
		{/if}

		{#if canManage && failedCount}
			{#if mode.live && !SERVER.credentials.portal.configured}
				<Alert kind="warn" compact>
					{t('saves.wizard.noCredentials')}
					{#snippet actions()}
						<Button size="sm" href="/settings?tab=credentials">{t('saves.wizard.setCredentials')}</Button>
					{/snippet}
				</Alert>
			{/if}
			<div class="retry-all">
				<Button icon={RefreshCw} loading={retryingAll} disabled={retryingAll} onclick={retryAll}>
					{retryingAll ? t('saves.wizard.retrying') : t('saves.wizard.retryAll')}
				</Button>
			</div>
		{/if}

		<Table {columns} {rows} rowKey={(r) => r.name} {rowClass} emptyText={t('saves.wizard.empty')} />

		<p class="dim small legend">{t('saves.wizard.legend')}</p>

		{#if restrictedFound.length}
			<Alert kind="warn" icon={Scale} compact title={t('saves.license.summaryTitle', { count: restrictedFound.length })}>
				{t('saves.license.summaryText', { mods: restrictedFound.map((r) => r.name).join(', ') })}
				<a href="/mods">{t('saves.license.toRepo')}</a>
			</Alert>
		{/if}

		{#if removed.length}
			<Alert kind="error" compact title={t('saves.wizard.removedTitle', { count: removed.length })}>
				{t('saves.wizard.removedText', { mods: removed.map((r) => r.name).join(', ') })}
			</Alert>
		{/if}

		<section class="block">
			<h4><Link2 size={16} aria-hidden="true" /> {t('saves.wizard.closure.title')}</h4>
			{#if dlc.length === 0 && missingDeps.length === 0}
				<p class="ok-text small">{t('saves.wizard.closure.ok')}</p>
			{/if}
			{#each dlc as issue (issue.mod + issue.dlc)}
				<Alert kind="error" compact>
					{t(`saves.wizard.closure.${issue.kind}`, { mod: issue.mod, dlc: t(`common.dlc.${issue.dlc}`) })}
				</Alert>
			{/each}
			{#each missingDeps as dep (dep.mod + dep.target)}
				<Alert kind="error" compact>
					{t('saves.wizard.closure.dependency', { mod: dep.mod, target: dep.target, constraint: dep.constraint })}
				</Alert>
			{/each}
		</section>

		<section class="block">
			<h4><FileCog size={16} aria-hidden="true" /> {t('saves.wizard.settings.title')}</h4>
			<p class="dim small">{t('saves.wizard.settings.intro')}</p>
			<Segmented options={settingsOptions} bind:value={settingsChoice} size="sm" onchange={chooseSettings} />

			{#if analysis.settingsChoice === 'existing'}
				<Alert kind="ok" compact>{t('saves.wizard.settings.existing', { sha1: shortHash(save.settingsSha1) })}</Alert>
			{:else if analysis.settingsChoice === 'header' || analysis.settingsChoice === null}
				<Alert kind="info" compact>{t('saves.wizard.settings.headerText')}</Alert>
				<Diff items={headerDiff} maxHeight="180px" />
				{#if analysis.settingsChoice === null}
					<div><Button size="sm" variant="confirm" icon={CircleCheck} onclick={() => chooseSettings('header')}>{t('saves.wizard.settings.useHeader')}</Button></div>
				{/if}
			{:else if analysis.settingsChoice === 'sync'}
				<Alert kind="info" compact>{t('saves.wizard.settings.syncText')}</Alert>
				{#if analysis.syncChecked}
					<Diff items={headerDiff} maxHeight="180px" />
					{#if unresolvedNames.length}
						<Alert kind="warn" compact>{t('saves.wizard.settings.syncDisabled', { mods: unresolvedNames.join(', ') })}</Alert>
					{/if}
				{:else}
					<div>
						<Button size="sm" icon={Gauge} loading={syncing} disabled={!canManage} onclick={runSync}>{t('saves.wizard.settings.runSync')}</Button>
					</div>
				{/if}
			{:else if analysis.settingsChoice === 'upload'}
				{#if analysis.settingsFile}
					<Alert kind="ok" compact>{t('saves.wizard.settings.fileChosen', { file: analysis.settingsFile })}</Alert>
				{/if}
				<FileDrop accept=".dat" compact icon={FileCog} title={t('saves.wizard.settings.drop')} disabled={!canManage} onfiles={settingsFile} />
			{:else if analysis.settingsChoice === 'defaults'}
				<Alert kind="warn" compact title={t('saves.wizard.settings.defaultsTitle')}>{t('saves.wizard.settings.defaultsText')}</Alert>
			{/if}
			<p class="dim small">{t('saves.wizard.settings.preMods')}</p>
		</section>

		<section class="block">
			<h4><Gauge size={16} aria-hidden="true" /> {t('saves.wizard.crc.title')}</h4>
			<p class="dim small">{analysis.crcMeasured ? t('saves.wizard.crc.measured') : t('saves.wizard.crc.text')}</p>
		</section>

		<div class="row end">
			{#if pending > 0}
				<span class="dim small">{t('saves.wizard.finishBlocked', { count: pending })}</span>
			{:else if !analysis.settingsChoice}
				<span class="dim small">{t('saves.wizard.finishNeedsSettings')}</span>
			{/if}
			<Button variant="confirm" icon={CircleCheck} loading={finishing} disabled={!canFinish} onclick={finish}>
				{t('saves.wizard.finish')}
			</Button>
		</div>
	</div>

	{#if provideOpen}
		<ProvideZipDialog bind:open={provideOpen} {saveId} mod={provideMod} initialMode={provideMode} />
	{/if}

	<ConfirmDialog
		bind:open={removeOpen}
		title={t('saves.res.removeTitle', { mod: removeMod })}
		variant="danger"
		confirmLabel={t('saves.res.action.remove')}
		checkboxLabel={t('saves.res.removeCheckbox')}
		onconfirm={confirmRemove}
	>
		<Alert kind="error">{t('saves.res.removeText', { mod: removeMod })}</Alert>
	</ConfirmDialog>
{/if}

<style>
	.retry-all {
		display: flex;
		justify-content: flex-end;
	}

	.summary {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		flex-wrap: wrap;
	}

	.grow {
		flex: 1 1 280px;
	}

	.meta {
		display: flex;
		gap: var(--sp-2);
	}

	.mod {
		display: flex;
		flex-direction: column;
		gap: 2px;
		align-items: flex-start;
	}

	.name {
		font-weight: 700;
		color: var(--c-text);
	}

	.status {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		align-items: flex-start;
		min-width: 200px;
	}

	.detail {
		font-size: var(--fs-xs);
		color: var(--c-text-muted);
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-1);
		align-items: center;
		width: 100%;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: var(--sp-1);
	}

	.block {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		padding: var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.block h4 {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin: 0;
	}

	.small {
		font-size: var(--fs-xs);
	}

	.legend {
		margin: 0;
	}

	.warn-text {
		color: var(--c-warn);
	}

	.ok-text {
		color: var(--c-ok);
	}

	.end {
		justify-content: flex-end;
		align-items: center;
	}
</style>
