<!--
	Écran 8 : détail d'un modpack (PLAN.md §6.2) : mods (version, source, statut sur le portail,
	licence, SHA1 court, CRC, épinglage), édition avec boîte d'aperçu, révisions et
	restauration, export .fmpack. Ouvert depuis Mises à jour avec `?prepare=<ids>`.
-->
<script lang="ts">
	import {
		ArrowLeft,
		Boxes,
		CalendarClock,
		Copy,
		FileDown,
		Gamepad2,
		History,
		Package,
		Pencil,
		RefreshCw,
		RotateCw,
		Share2,
		Snowflake,
		Trash,
		X
	} from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import ServerControlDialog from '#lib/layout/ServerControlDialog.svelte';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { fileFor, snapshotAt, type VersionOption } from '#lib/mock/modpacks-majs.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import {
		Alert,
		Badge,
		Button,
		ConfirmDialog,
		EmptyState,
		KeyValue,
		Menu,
		Modal,
		PageHeader,
		Panel,
		StatusDot,
		Tabs,
		TextInput,
		Textarea,
		Tooltip,
		toast
	} from '#lib/ui/index.ts';
	import type { KeyValueItem, MenuItem, TabItem } from '#lib/ui/types.ts';
	import CreatePackDialog from '../CreatePackDialog.svelte';
	import { tm } from '../labels.ts';
	import { packs } from '../packs.svelte.ts';
	import AddModDialog from './AddModDialog.svelte';
	import ExportPanel from './ExportPanel.svelte';
	import ModDetail from './ModDetail.svelte';
	import ModsPanel from './ModsPanel.svelte';
	import PreviewDialog from './PreviewDialog.svelte';
	import RevisionsPanel from './RevisionsPanel.svelte';
	import VersionDialog from './VersionDialog.svelte';

	const id = $derived(page.params.id ?? '');
	const pack = $derived(packs.get(id));
	const canEdit = $derived(session.can('game.manage'));
	const canControl = $derived(session.can('server.control'));

	let tab = $state('mods');
	let selectedMod = $state<string | null>(null);
	let versionOpen = $state(false);
	let versionName = $state<string | null>(null);
	let addOpen = $state(false);
	let previewOpen = $state(false);
	let restoredFrom = $state<number | null>(null);
	let metaOpen = $state(false);
	let metaName = $state('');
	let metaDescription = $state('');
	let metaBusy = $state(false);
	let shareOpen = $state(false);
	let deleteOpen = $state(false);
	let duplicateOpen = $state(false);
	let restartOpen = $state(false);
	let handled = '';

	/* Onglet et préparation demandés par l'URL (?tab=export, ?prepare=1,2). */
	$effect(() => {
		const url = page.url;
		const current = pack;
		untrack(() => {
			const wanted = url.searchParams.get('tab');
			if (wanted && ['mods', 'revisions', 'export'].includes(wanted)) tab = wanted;
			const prepare = url.searchParams.get('prepare');
			const key = `${id}|${prepare}`;
			if (!current || !prepare || handled === key) return;
			handled = key;
			const ids = prepare.split(',').map(Number).filter(Number.isFinite);
			const count = packs.prepareFromProposals(current.id, ids);
			void goto(`/modpacks/${current.id}`, { replaceState: true });
			if (count) {
				tab = 'mods';
				restoredFrom = null;
				previewOpen = true;
				toast.info(tm('detail.prepared', { count }));
			} else {
				toast.warn(tm('detail.prepareNone'));
			}
		});
	});

	const rows = $derived(pack ? packs.rows(pack.id) : []);
	const saves = $derived(pack ? packs.savesOf(pack.id) : []);
	const revisions = $derived(pack ? packs.revisionsOf(pack.id) : []);
	const proposals = $derived(pack ? packs.openProposals(pack.id) : []);
	const published = $derived(pack ? packs.publishedRevision(pack.id) : null);
	const live = $derived(pack ? packs.isLive(pack.id) : false);
	const selectedRow = $derived(rows.find((r) => r.name === selectedMod));
	const versionCurrent = $derived(versionName && pack ? (packs.draftOf(pack.id).find((m) => m.name === versionName) ?? null) : null);
	const dirty = $derived(pack ? packs.isDirty(pack.id) : false);

	const enabledRows = $derived(rows.filter((r) => r.change !== 'removed' && r.entry.enabled));
	const unresolved = $derived(rows.filter((r) => r.source === 'missing' && r.change !== 'removed'));
	const toAck = $derived(rows.filter((r) => r.restrictive && !r.licenseAck && r.entry.enabled && r.change !== 'removed'));
	const vanished = $derived(rows.filter((r) => (r.portalStatus === 'mod_deleted' || r.portalStatus === 'version_deleted') && r.entry.enabled));
	const size = $derived(
		pack ? pack.mods.reduce((n, m) => n + (m.sha1 ? (fileFor(m.name, m.version, m.sha1, packs.extraFiles)?.size ?? 0) : 0), 0) : 0
	);
	const scheduled = $derived(pack && packs.scheduledRestart?.packId === pack.id ? packs.scheduledRestart : null);

	const tabs = $derived<TabItem[]>([
		{ id: 'mods', label: tm('detail.tabs.mods'), icon: Package, badge: dirty ? `${enabledRows.length} •` : enabledRows.length },
		{ id: 'revisions', label: tm('detail.tabs.revisions'), icon: History, badge: revisions.length },
		{ id: 'export', label: tm('detail.tabs.export'), icon: FileDown }
	]);

	const infoItems = $derived.by((): KeyValueItem[] => {
		if (!pack) return [];
		return [
			{ label: tm('list.kind'), snippet: kindValue, hint: tm(`kindHint.${pack.kind}`) },
			{ label: t('common.fields.branch'), value: pack.branch, mono: true },
			{ label: tm('list.revision'), value: tm('list.revisionValue', { revision: pack.revision }) },
			{ label: tm('detail.info.published'), snippet: publishedValue },
			{ label: tm('list.mods'), value: tm('detail.info.modsValue', { enabled: pack.mods.filter((m) => m.enabled).length, total: pack.mods.length }) },
			{ label: t('common.fields.size'), value: formatBytes(size) },
			{ label: t('common.fields.createdAt'), value: formatDate(pack.createdAt, 'date') },
			{ label: t('common.fields.updatedAt'), value: formatRelative(pack.updatedAt, clock.now) }
		];
	});

	const moreItems = $derived<MenuItem[]>(
		pack
			? [
					{ label: tm('actions.duplicate'), icon: Copy, disabled: !canEdit, onclick: () => (duplicateOpen = true) },
					{
						label: saves.length ? tm('actions.deleteUsed') : t('common.actions.delete'),
						icon: Trash,
						danger: true,
						separator: true,
						disabled: !canEdit || saves.length > 0,
						onclick: () => (deleteOpen = true)
					}
				]
			: []
	);

	function openVersion(name: string) {
		versionName = name;
		versionOpen = true;
	}

	function pickVersion(option: VersionOption) {
		if (!pack) return;
		const exists = packs.draftOf(pack.id).some((m) => m.name === option.name);
		packs.editDraft(pack.id, (mods) =>
			exists
				? mods.map((m) => (m.name === option.name ? { ...m, version: option.version, sha1: option.sha1 } : m))
				: [...mods, { name: option.name, version: option.version, sha1: option.sha1, enabled: true, pinned: false }]
		);
		selectedMod = option.name;
		toast.info(exists ? tm('detail.draftChanged', { name: option.name, version: option.version }) : tm('detail.draftAdded', { name: option.name, version: option.version }));
	}

	function openPreview() {
		restoredFrom = null;
		previewOpen = true;
	}

	function restore(revision: number) {
		if (!pack) return;
		const snapshot = snapshotAt(pack.mods, packs.revisionsOf(pack.id), pack.revision, revision);
		if (!snapshot) {
			toast.error(tm('revisions.snapshotMissing', { revision }));
			return;
		}
		if (dirty) toast.warn(tm('revisions.draftReplaced'));
		packs.setDraft(pack.id, snapshot);
		restoredFrom = revision;
		previewOpen = true;
	}

	function prepareAll() {
		if (!pack) return;
		const count = packs.prepareFromProposals(pack.id, proposals.map((p) => p.id));
		tab = 'mods';
		toast.info(tm('detail.prepared', { count }));
		openPreview();
	}

	function openMeta() {
		if (!pack) return;
		metaName = pack.name;
		metaDescription = pack.description;
		metaOpen = true;
	}

	const metaError = $derived.by(() => {
		const n = metaName.trim();
		if (!n) return t('common.ui.required');
		if (packs.packs.some((p) => p.id !== id && p.name.toLowerCase() === n.toLowerCase())) return tm('create.nameTaken');
		return null;
	});

	async function saveMeta(event: SubmitEvent) {
		event.preventDefault();
		if (!pack || metaError) return;
		metaBusy = true;
		await packs.updateMeta(pack.id, { name: metaName, description: metaDescription });
		metaBusy = false;
		metaOpen = false;
		toast.success(tm('detail.metaSaved'));
	}

	async function confirmShare() {
		if (!pack) return;
		await packs.share(pack.id);
		toast.success(tm('share.done', { name: pack.name }));
	}

	async function confirmDelete() {
		if (!pack) return;
		const name = pack.name;
		if (await packs.remove(pack.id)) {
			toast.success(tm('delete.done', { name }));
			await goto('/modpacks');
		} else {
			toast.error(tm('delete.refused'));
		}
	}

	function cancelScheduled() {
		packs.scheduledRestart = null;
		toast.info(tm('detail.scheduledCancelled'));
	}
</script>

{#snippet kindValue()}
	{#if pack}
		<Badge status={pack.kind === 'shared' ? 'info' : 'neutral'} icon={pack.kind === 'shared' ? Share2 : Snowflake}>{t(`common.packKind.${pack.kind}`)}</Badge>
	{/if}
{/snippet}

{#snippet publishedValue()}
	{#if published === null}
		<span class="dim">{live ? tm('detail.info.notDistributedStopped') : tm('detail.info.notDistributed')}</span>
	{:else}
		<span class="inline">
			{tm('list.revisionValue', { revision: published })}
			{#if pack && published !== pack.revision}<Badge status="warn" dot>{tm('list.pending')}</Badge>{:else}<Badge status="ok" dot>{tm('detail.info.upToDate')}</Badge>{/if}
		</span>
	{/if}
{/snippet}

<svelte:head><title>{pack?.name ?? tm('detail.notFoundTitle')} · {t('common.app.name')}</title></svelte:head>

{#if !pack}
	<div class="stack">
		<PageHeader title={tm('detail.notFoundTitle')} icon={Boxes} back={{ href: '/modpacks', label: tm('list.title') }} />
		<Panel>
			<EmptyState icon={Boxes} title={tm('detail.notFoundTitle')} description={tm('detail.notFoundText', { id })}>
				<Button icon={ArrowLeft} href="/modpacks">{tm('detail.backToList')}</Button>
			</EmptyState>
		</Panel>
	</div>
{:else}
	<div class="stack">
		<PageHeader title={pack.name} description={pack.description || tm('detail.noDescription')} icon={Boxes} back={{ href: '/modpacks', label: tm('list.title') }}>
			{#snippet meta()}
				<Badge status={pack.kind === 'shared' ? 'info' : 'neutral'} icon={pack.kind === 'shared' ? Share2 : Snowflake}>{t(`common.packKind.${pack.kind}`)}</Badge>
				<Badge status="neutral">{tm('detail.branchBadge', { branch: pack.branch })}</Badge>
				<Badge status="neutral">{tm('list.revisionValue', { revision: pack.revision })}</Badge>
				{#if live}
					<Tooltip text={server.distributed ? tm('detail.liveHint') : tm('detail.liveStoppedHint')}>
						<Badge status={server.distributed ? 'ok' : 'neutral'} icon={Gamepad2}>{server.distributed ? tm('detail.liveDistributed') : tm('detail.liveStopped')}</Badge>
					</Tooltip>
				{/if}
			{/snippet}
			{#snippet actions()}
				{#if canEdit}
					<Button icon={Pencil} onclick={openMeta}>{t('common.actions.rename')}</Button>
					{#if pack.kind === 'frozen'}<Button icon={Share2} onclick={() => (shareOpen = true)}>{tm('actions.share')}</Button>{/if}
				{/if}
				<Button icon={FileDown} onclick={() => (tab = 'export')}>{tm('actions.export')}</Button>
				<Menu ariaLabel={t('common.actions.more')} items={moreItems} />
			{/snippet}
		</PageHeader>

		{#if !canEdit}
			<Alert kind="info" compact>{tm('readOnly')}</Alert>
		{/if}

		{#if published !== null && published !== pack.revision}
			<Alert kind="warn" icon={RefreshCw} title={tm('detail.pendingTitle', { revision: pack.revision, published })}>
				{#if scheduled}
					{tm(`detail.scheduled.${scheduled.choice}`, { time: scheduled.at ?? '' })}
				{:else}
					{tm('detail.pendingText')}
				{/if}
				{#snippet actions()}
					{#if scheduled && canEdit}<Button size="sm" icon={X} onclick={cancelScheduled}>{tm('detail.cancelScheduled')}</Button>{/if}
					{#if canControl}
						<Button size="sm" variant="primary" icon={RotateCw} disabled={!!server.busyJob} onclick={() => (restartOpen = true)}>{t('common.actions.restart')}</Button>
					{/if}
				{/snippet}
			</Alert>
		{/if}

		{#if unresolved.length}
			<Alert kind="error" title={tm('detail.unresolvedTitle', { count: unresolved.length })}>
				{tm('detail.unresolvedText', { mods: unresolved.map((r) => r.name).join(', ') })}
				{#snippet actions()}
					{#each saves.filter((s) => s.status === 'needs_mods' || s.status === 'analyzing') as s (s.id)}
						<Button size="sm" href="/saves/{s.id}">{tm('detail.issue.openAssistant', { save: s.name })}</Button>
					{/each}
				{/snippet}
			</Alert>
		{/if}

		{#if vanished.length}
			<Alert kind="warn" title={tm('detail.vanishedTitle', { count: vanished.length })}>
				{tm('detail.vanishedText', { mods: vanished.map((r) => `${r.name} ${r.entry.version}`).join(', ') })}
			</Alert>
		{/if}

		{#if toAck.length}
			<Alert kind="warn" title={tm('detail.licenceTitle', { count: toAck.length })}>
				{tm('detail.licenceText', { mods: toAck.map((r) => r.name).join(', ') })}
			</Alert>
		{/if}

		{#if proposals.length && canEdit}
			<Alert kind="info" icon={CalendarClock} title={tm('detail.proposalsTitle', { count: proposals.length })}>
				{proposals.map((p) => `${p.name} ${p.fromVersion} → ${p.toVersion}`).join(' · ')}
				{#snippet actions()}
					<Button size="sm" href="/updates">{tm('detail.seeUpdates')}</Button>
					<Button size="sm" variant="primary" onclick={prepareAll}>{tm('detail.prepareAll')}</Button>
				{/snippet}
			</Alert>
		{/if}

		<div class="top">
			<Panel title={tm('detail.info.title')} icon={Boxes}>
				<KeyValue items={infoItems} columns={2} />
			</Panel>
			<Panel title={tm('detail.saves.title')} subtitle={tm('detail.saves.subtitle')} icon={Gamepad2}>
				{#if saves.length}
					<ul role="list" class="saves">
						{#each saves as s (s.id)}
							<li>
								{#if s.id === server.activeSaveId}
									<StatusDot status={server.isRunning ? 'ok' : 'neutral'} pulse={server.isRunning} label={tm('list.activeSave')} />
								{:else}
									<StatusDot status="neutral" label={tm('detail.saves.inactive')} />
								{/if}
								<a href="/saves/{s.id}" class="strong">{s.name}</a>
								<Badge status={s.status === 'ready' ? 'ok' : s.status === 'error' ? 'error' : 'warn'}>{t(`common.status.${s.status}`)}</Badge>
								{#if s.id === server.activeSaveId && server.distributed}<Badge status="ok" icon={Gamepad2}>{tm('detail.liveDistributed')}</Badge>{/if}
								<span class="spacer"></span>
								<span class="dlc">
									{#each Object.entries(s.builtins).filter(([, on]) => on) as [dlc] (dlc)}
										<Badge status="neutral">{t(`common.dlc.${dlc}`)}</Badge>
									{:else}
										<span class="dim small">{tm('preview.noDlc')}</span>
									{/each}
								</span>
							</li>
						{/each}
					</ul>
					{#if saves.length > 1}<p class="dim small">{tm('detail.saves.sharedNote', { count: saves.length })}</p>{/if}
				{:else}
					<EmptyState compact icon={Gamepad2} title={tm('detail.saves.none')} description={tm('detail.saves.noneText')} />
				{/if}
			</Panel>
		</div>

		<Tabs {tabs} bind:active={tab} label={tm('detail.tabs.label')} />

		{#if tab === 'mods'}
			<ModsPanel {pack} {canEdit} bind:selected={selectedMod} onversion={openVersion} onadd={() => (addOpen = true)} onpreview={openPreview} />
			{#if selectedRow}
				<ModDetail {pack} row={selectedRow} {canEdit} onversion={openVersion} onclose={() => (selectedMod = null)} />
			{/if}
		{:else if tab === 'revisions'}
			<RevisionsPanel {pack} {canEdit} onrestore={restore} />
		{:else}
			<ExportPanel {pack} />
		{/if}
	</div>

	<VersionDialog bind:open={versionOpen} name={versionName} current={versionCurrent} branch={pack.branch} onpick={pickVersion} />
	<AddModDialog bind:open={addOpen} packId={pack.id} branch={pack.branch} onpick={pickVersion} />
	<PreviewDialog bind:open={previewOpen} {pack} {restoredFrom} onapplied={() => (selectedMod = null)} />
	<CreatePackDialog bind:open={duplicateOpen} copyFrom={pack.id} oncreated={(p) => goto(`/modpacks/${p.id}`)} />
	<ServerControlDialog bind:open={restartOpen} mode="restart" />

	<Modal bind:open={metaOpen} title={tm('detail.metaTitle')} icon={Pencil} size="md" locked={metaBusy}>
		<form id="pack-meta" class="stack" onsubmit={saveMeta}>
			<TextInput label={t('common.fields.name')} bind:value={metaName} required maxlength={80} error={metaError} />
			<Textarea label={t('common.fields.description')} bind:value={metaDescription} rows={3} optional maxlength={300} />
		</form>
		{#snippet footer()}
			<Button onclick={() => (metaOpen = false)} disabled={metaBusy}>{t('common.actions.cancel')}</Button>
			<Button variant="primary" type="submit" form="pack-meta" loading={metaBusy} disabled={!!metaError}>{t('common.actions.save')}</Button>
		{/snippet}
	</Modal>

	<ConfirmDialog
		bind:open={shareOpen}
		title={tm('share.title')}
		message={tm('share.text', { name: pack.name })}
		confirmLabel={tm('actions.share')}
		onconfirm={confirmShare}
	/>

	<ConfirmDialog
		bind:open={deleteOpen}
		title={tm('delete.title')}
		message={tm('delete.text', { name: pack.name })}
		confirmLabel={t('common.actions.delete')}
		variant="danger"
		requireText={pack.name}
		irreversible
		onconfirm={confirmDelete}
	/>
{/if}

<style>
	.top {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--sp-4);
		align-items: stretch;
	}

	@media (max-width: 1100px) {
		.top {
			grid-template-columns: 1fr;
		}
	}

	.saves {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.saves li {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.dlc {
		display: inline-flex;
		gap: var(--sp-1);
		flex-wrap: wrap;
	}

	.inline {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
	}

	.strong {
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
	}
</style>
