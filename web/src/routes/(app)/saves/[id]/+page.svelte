<!--
	Écran 5 : détail d'une save (PLAN.md §6.2). Mods de l'en-tête avec CRC et ce qui a réellement
	tourné, pack lié, DLC, `mod-settings.dat`, surcharge de `server-settings`, connexion des
	joueurs, sauvegardes (autosaves natives, manuelles, planifiées, de sécurité) ; actions :
	activer (aperçu), sauvegarder maintenant, migrer, remplacer le fichier, détacher le pack,
	télécharger, supprimer. Une save en `needs_mods` affiche l'assistant d'analyse en tête.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { page } from '$app/state';
	import {
		CircleArrowUp,
		Download,
		FileUp,
		FolderOpen,
		GitCompare,
		Info,
		LayoutGrid,
		ListChecks,
		Pencil,
		Play,
		RefreshCw,
		Save as SaveIcon,
		Scissors,
		Settings2,
		Boxes,
		Trash2
	} from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatDate, formatDuration, formatRelative, shortHash, t } from '#lib/i18n/index.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { compareVersions, latestBranch } from '#lib/mock/saves.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { latency } from '#lib/mock/util.ts';
	import {
		Alert,
		Badge,
		Button,
		EmptyState,
		KeyValue,
		Menu,
		PageHeader,
		Panel,
		ProgressBar,
		Tabs,
		toast
	} from '#lib/ui/index.ts';
	import type { KeyValueItem, MenuItem } from '#lib/ui/types.ts';
	import ActivateDialog from '../ActivateDialog.svelte';
	import AnalysisWizard from '../AnalysisWizard.svelte';
	import DeleteSaveDialog from '../DeleteSaveDialog.svelte';
	import SaveStatusBadge from '../SaveStatusBadge.svelte';
	import { headless } from '../../headless/headless.svelte.ts';
	import { saveErrorText } from '../text.ts';
	import DlcPanel from './DlcPanel.svelte';
	import MigrateDialog from './MigrateDialog.svelte';
	import ModSettingsPanel from './ModSettingsPanel.svelte';
	import ModsPanel from './ModsPanel.svelte';
	import OverridePanel from './OverridePanel.svelte';
	import PackPanel from './PackPanel.svelte';
	import PlayersPanel from './PlayersPanel.svelte';
	import RenameDialog from './RenameDialog.svelte';
	import ReplaceFileDialog from './ReplaceFileDialog.svelte';
	import SaveFilesTab from './SaveFilesTab.svelte';

	let tab = $state('overview');
	let activateOpen = $state(false);
	let migrateOpen = $state(false);
	let replaceOpen = $state(false);
	let renameOpen = $state(false);
	let deleteOpen = $state(false);
	let detachOpen = $state(false);
	let restoreId = $state<string | null>(null);
	let saveNowOpen = $state(false);

	const save = $derived(saves.get(page.params.id));
	const pack = $derived(saves.pack(save?.packId));
	const canManage = $derived(session.can('game.manage'));
	const isActive = $derived(saves.isActive(save));
	const runningHere = $derived(isActive && server.isRunning);
	/** Installation qui chargera la save, lue dans l'état de l'écran Headless (une version installée ensuite compte). */
	const install = $derived.by(() => {
		if (!save) return undefined;
		const s = save;
		const current = headless.current(s.branch);
		if (current && compareVersions(current.version, s.gameVersion) >= 0) return current;
		return headless.installs
			.filter((i) => i.branch === s.branch && i.state === 'ready' && compareVersions(i.version, s.gameVersion) >= 0)
			.sort((a, b) => compareVersions(a.version, b.version))[0];
	});
	const pending = $derived(save ? headless.pending(save.branch) : undefined);
	const target = $derived(latestBranch());
	const canMigrate = $derived(!!save && save.status === 'ready' && compareVersions(save.branch, target) < 0);
	const job = $derived(save ? jobs.running.find((j) => j.target === save.name) : undefined);
	const preMigration = $derived(save ? saves.filesFor(save.id, 'safety').find((f) => f.reason === 'pre_migration' && f.status === 'ok') : undefined);
	const fileCount = $derived(save ? saves.filesFor(save.id).length : 0);

	const tabs = $derived([
		{ id: 'overview', label: t('saves.detail.tabs.overview'), icon: LayoutGrid },
		{ id: 'mods', label: t('saves.detail.tabs.mods'), icon: Boxes, badge: save?.headerMods.length },
		{ id: 'settings', label: t('saves.detail.tabs.settings'), icon: Settings2 },
		{ id: 'files', label: t('saves.detail.tabs.files'), icon: SaveIcon, badge: fileCount }
	]);

	async function download() {
		if (!save) return;
		await latency(200, 400);
		toast.info(t('saves.detail.downloadStarted', { file: `${save.slug}.zip`, size: formatBytes(save.size) }));
	}

	async function reanalyze() {
		if (!save) return;
		toast.info(t('saves.list.reanalyzing', { save: save.name }));
		await saves.reanalyze(save.id, headless.canRun(save));
		if (save.status === 'error') toast.error(t('saves.list.reanalyzeFailed', { save: save.name }));
		else toast.success(t('saves.list.reanalyzed', { save: save.name }));
	}

	function restorePreMigration() {
		if (!preMigration) return;
		tab = 'files';
		restoreId = preMigration.id;
	}

	const menu = $derived.by((): MenuItem[] => {
		if (!save) return [];
		const items: MenuItem[] = [];
		if (canManage) {
			items.push({ label: t('saves.actions.rename'), icon: Pencil, onclick: () => (renameOpen = true) });
			items.push({
				label: t('saves.files.saveNow'),
				icon: SaveIcon,
				disabled: save.status === 'analyzing' || save.status === 'migrating' || save.status === 'error',
				onclick: () => ((tab = 'files'), (saveNowOpen = true))
			});
			items.push({
				label: canMigrate ? t('saves.actions.migrate', { branch: target }) : t('saves.actions.migrateNone'),
				icon: CircleArrowUp,
				disabled: !canMigrate || !!server.busyJob,
				onclick: () => (migrateOpen = true)
			});
			items.push({ label: t('saves.actions.replace'), icon: FileUp, disabled: save.status === 'analyzing' || save.status === 'migrating', onclick: () => (replaceOpen = true) });
			items.push({ label: t('saves.actions.detach'), icon: Scissors, disabled: pack?.kind !== 'shared', onclick: () => ((tab = 'overview'), (detachOpen = true)) });
		}
		items.push({ label: t('saves.actions.download'), icon: Download, onclick: () => void download() });
		const active = server.activeSave;
		if (active && active.id !== save.id && save.headerMods.length) {
			items.push({ label: t('saves.actions.compareActive'), icon: GitCompare, href: `/saves/compare?a=${active.id}&b=${save.id}` });
		} else if (save.headerMods.length) {
			items.push({ label: t('saves.actions.compare'), icon: GitCompare, href: `/saves/compare?a=${save.id}` });
		}
		if (canManage) {
			items.push({ label: t('common.actions.delete'), icon: Trash2, danger: true, separator: true, disabled: isActive, onclick: () => (deleteOpen = true) });
		}
		return items;
	});

	const info = $derived<KeyValueItem[]>(
		save
			? [
					{ label: t('saves.detail.slug'), value: save.slug, mono: true, hint: t('saves.detail.slugHint') },
					{ label: t('common.fields.branch'), value: save.branch, mono: true },
					{ label: t('saves.detail.gameVersion'), value: save.gameVersion, mono: true, hint: t('saves.detail.gameVersionHint') },
					{ label: t('saves.detail.install'), snippet: installSnippet },
					{ label: t('common.fields.size'), value: formatBytes(save.size) },
					{ label: t('saves.detail.sha256'), value: shortHash(save.fileSha256, 16), mono: true },
					{ label: t('saves.detail.created'), value: formatDate(save.createdAt) },
					{ label: t('saves.detail.lastStarted'), snippet: lastStarted },
					{ label: t('saves.detail.playTime'), value: formatDuration(save.playTimeS) },
					{ label: t('saves.detail.modSettings'), value: save.settingsSha1 ? shortHash(save.settingsSha1) : t('saves.detail.noModSettings'), mono: !!save.settingsSha1 }
				]
			: []
	);
</script>

{#snippet installSnippet()}
	{#if install}
		<span class="mono">{install.version}</span>
		{#if pending && pending.id !== install.id}
			<Badge status="info">{t('saves.detail.pendingInstall', { version: pending.version })}</Badge>
		{/if}
	{:else if save && save.status !== 'error'}
		<Badge status="error">{t('saves.detail.noInstall')}</Badge>
	{:else}
		—
	{/if}
{/snippet}

{#snippet lastStarted()}
	{#if runningHere}
		<span class="ok-text">{t('saves.list.runningFor', { duration: formatDuration(server.uptimeS) })}</span>
	{:else if save?.lastStarted}
		{formatDate(save.lastStarted)} <span class="dim">· {formatRelative(save.lastStarted, clock.now)}</span>
	{:else}
		<span class="dim">{t('saves.list.never')}</span>
	{/if}
{/snippet}

<svelte:head><title>{save?.name ?? t('saves.detail.notFoundTitle')} · {t('common.app.name')}</title></svelte:head>

{#if !save}
	<div class="stack">
		<PageHeader title={t('saves.detail.notFoundTitle')} icon={FolderOpen} back={{ href: '/saves', label: t('saves.title') }} />
		<Panel>
			<EmptyState icon={FolderOpen} title={t('saves.detail.notFoundTitle')} description={t('saves.detail.notFoundText', { id: page.params.id ?? '' })}>
				<Button href="/saves" variant="primary">{t('saves.detail.backToList')}</Button>
			</EmptyState>
		</Panel>
	</div>
{:else}
	<div class="stack">
		<PageHeader title={save.name} icon={FolderOpen} back={{ href: '/saves', label: t('saves.title') }}>
			{#snippet meta()}
				<SaveStatusBadge {save} />
				{#if isActive}<Badge status="ok" solid>{t('saves.list.active')}</Badge>{/if}
				<span class="dim small">{t('saves.detail.meta', { branch: save.branch, version: save.gameVersion })}</span>
			{/snippet}
			{#snippet actions()}
				{#if canManage}
					<Button
						variant="confirm"
						icon={Play}
						disabled={save.status !== 'ready' || runningHere || !!server.busyJob}
						title={runningHere ? t('saves.detail.alreadyRunning') : server.busyJob ? t('saves.activate.busy', { job: t(`common.jobKind.${server.busyJob.kind}`) }) : undefined}
						onclick={() => (activateOpen = true)}
					>
						{isActive ? t('saves.actions.start') : t('saves.actions.activate')}
					</Button>
				{/if}
				<Menu ariaLabel={t('common.actions.more')} items={menu} size="md" />
			{/snippet}
		</PageHeader>

		{#if save.status === 'error'}
			<Alert kind="error" title={t('saves.detail.errorTitle')}>
				{saveErrorText(save)}
				{#snippet actions()}
					{#if canManage}
						{#if save.errorCode === 'save.migration_failed' && preMigration}
							<Button size="sm" variant="primary" onclick={restorePreMigration}>{t('saves.detail.restorePreMigration')}</Button>
						{/if}
						{#if save.errorCode === 'save.headless_missing' && !headless.canRun(save)}
							<Button size="sm" variant="primary" icon={Download} href="/headless">{t('saves.detail.installHeadless', { version: save.gameVersion })}</Button>
						{/if}
						<Button size="sm" icon={RefreshCw} onclick={reanalyze}>{t('saves.actions.reanalyze')}</Button>
					{/if}
				{/snippet}
			</Alert>
		{:else if save.status === 'analyzing' || save.status === 'migrating'}
			<Alert kind="info" title={t(`saves.detail.busy.${save.status}`)}>
				{#if job}
					<ProgressBar value={job.progress} label={job.step ? t(job.step.key, job.step.params) : t(`common.jobKind.${job.kind}`)} status="info" />
				{:else}
					{t('saves.detail.busyText')}
				{/if}
			</Alert>
		{/if}

		{#if save.status === 'needs_mods'}
			<Panel title={t('saves.wizard.title', { save: save.name })} icon={ListChecks} subtitle={t('saves.wizard.subtitle')}>
				<AnalysisWizard saveId={save.id} />
			</Panel>
		{/if}

		<Tabs {tabs} bind:active={tab} label={t('saves.detail.tabsLabel')} />

		{#if tab === 'overview'}
			<div class="grid-2">
				<Panel title={t('saves.detail.infoTitle')} icon={Info}>
					<KeyValue items={info} columns={1} labelWidth="40%" />
				</Panel>
				<PlayersPanel {save} />
			</div>
			{#if save.status !== 'error'}
				<div class="grid-2">
					<PackPanel {save} bind:detachOpen />
					<DlcPanel {save} />
				</div>
			{/if}
		{:else if tab === 'mods'}
			{#if save.headerMods.length}
				<ModsPanel {save} />
			{:else}
				<Panel>
					<EmptyState icon={Boxes} title={t('saves.mods.noneTitle')} description={t('saves.mods.noneText')} />
				</Panel>
			{/if}
		{:else if tab === 'settings'}
			<div class="grid-2">
				<ModSettingsPanel {save} />
				<!-- Surcharge réglage par réglage : pas encore gérée par le serveur. -->
				{#if !mode.live}<OverridePanel {save} />{/if}
			</div>
		{:else if tab === 'files'}
			<SaveFilesTab {save} bind:restoreId bind:saveNowOpen />
		{/if}
	</div>

	<ActivateDialog bind:open={activateOpen} saveId={save.id} />
	<MigrateDialog bind:open={migrateOpen} saveId={save.id} />
	<ReplaceFileDialog bind:open={replaceOpen} saveId={save.id} />
		<RenameDialog bind:open={renameOpen} saveId={save.id} />
	<DeleteSaveDialog bind:open={deleteOpen} saveId={save.id} redirect="/saves" />
{/if}

<style>
	.small {
		font-size: var(--fs-sm);
	}

	.ok-text {
		color: var(--c-ok);
	}
</style>
