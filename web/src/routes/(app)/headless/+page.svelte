<!--
	Écran 11 : Headless (PLAN.md §6.2 et §5.9). Mises à jour en attente et bascule, version
	courante de chaque branche (épinglage, canal), versions installées sur le disque, politique
	de bascule, et catalogue de toutes les versions publiées (0.13 à 2.2) pour en installer une
	quelconque : une vieille save 1.1 ou 0.17 se lance sur le headless de sa branche.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { ArrowRightLeft, ArrowUpCircle, Clock, Download, GitBranch, HardDrive, Library, Pin, RefreshCw, Server, ShieldCheck, Trash2, Zap } from '@lucide/svelte';
	import { tick } from 'svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { RELEASES, compareVersions, releaseOf, versionKey, type SwitchPolicy } from '#lib/mock/partie-headless-copies.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { HeadlessInstall } from '#lib/mock/types.ts';
	import {
		Alert,
		Badge,
		Button,
		ConfirmDialog,
		EmptyState,
		KeyValue,
		Menu,
		PageHeader,
		Panel,
		Segmented,
		Table,
		toast
	} from '#lib/ui/index.ts';
	import type { Column, KeyValueItem, MenuItem, Status } from '#lib/ui/types.ts';
	import BranchTable from './BranchTable.svelte';
	import InstallDialog from './InstallDialog.svelte';
	import PinDialog from './PinDialog.svelte';
	import SwitchDialog from './SwitchDialog.svelte';
	import VersionCatalog from './VersionCatalog.svelte';
	import { headless, type CheckResult, type InstallRole } from './headless.svelte.ts';

	const canManage = $derived(session.can('game.manage'));

	let installOpen = $state(false);
	let installTarget = $state<string | null>(null);
	let switchOpen = $state(false);
	let switchBranch = $state<string | null>(null);
	let pinOpen = $state(false);
	let pinBranch = $state<string | null>(null);
	let pinPreset = $state<string | null>(null);
	let deleteTarget = $state<HeadlessInstall | null>(null);
	let deleteOpen = $state(false);
	let results = $state<CheckResult[] | null>(null);
	let catalogBranch = $state('all');
	let searchEl = $state<HTMLInputElement>();

	function openInstall(version: string) {
		installTarget = version;
		installOpen = true;
	}

	function openSwitch(branch: string) {
		switchBranch = branch;
		switchOpen = true;
	}

	function openPin(branch: string, version?: string) {
		pinBranch = branch;
		pinPreset = version ?? null;
		pinOpen = true;
	}

	/** Amène le catalogue à l'écran (sur une branche si précisée) et donne le focus à la recherche. */
	async function browse(branch?: string) {
		if (branch) catalogBranch = branch;
		await tick();
		document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		if (!branch) searchEl?.focus({ preventScroll: true });
	}

	async function check() {
		results = null;
		const r = await headless.check();
		results = r;
		const downloaded = r.filter((x) => x.result === 'downloaded').length;
		if (downloaded) toast.info(t('partie-headless-copies.headless.check.downloading', { count: downloaded }));
		else toast.success(t('partie-headless-copies.headless.check.upToDate'));
	}

	function changePolicy(policy: SwitchPolicy) {
		headless.setPolicy(policy);
		toast.success(t(`partie-headless-copies.headless.policy.saved.${policy}`));
	}

	function cancelScheduled(branch: string) {
		headless.cancelScheduled(branch);
		toast.info(t('partie-headless-copies.headless.pending.cancelled', { branch }));
	}

	function makePending(i: HeadlessInstall) {
		if (headless.makePending(i.id)) toast.success(t('partie-headless-copies.headless.installs.madePending', { version: i.version, branch: i.branch }));
	}

	function askDelete(i: HeadlessInstall) {
		deleteTarget = i;
		deleteOpen = true;
	}

	function confirmDelete() {
		if (!deleteTarget) return;
		const v = deleteTarget.version;
		if (headless.remove(deleteTarget.id)) toast.success(t('partie-headless-copies.headless.installs.deleted', { version: v }));
		else toast.error(t('partie-headless-copies.headless.installs.deleteRefused', { version: v }));
	}

	const roleStatus: Record<InstallRole, Status> = {
		current: 'ok',
		pending: 'info',
		unused: 'neutral',
		retired: 'neutral',
		downloading: 'info'
	};

	/** Branches dont une nouvelle version est prête à basculer. */
	const pendingBranches = $derived(headless.sortedBranches.filter((b) => headless.pending(b.branch)?.state === 'ready'));

	/** Saves qu'aucune installation ne peut charger, avec la version à installer pour elles. */
	const orphans = $derived(headless.orphanSaves.map((s) => ({ save: s, release: releaseOf(s.gameVersion) })));

	const installs = $derived(
		[...headless.installs].sort((a, b) => (a.branch === b.branch ? compareVersions(b.version, a.version) : compareVersions(b.branch, a.branch)))
	);
	const totalSize = $derived(headless.installs.reduce((s, i) => s + i.size, 0));
	const publishedBranches = $derived(new Set(RELEASES.map((r) => r.branch)).size);

	function installMenu(i: HeadlessInstall): MenuItem[] {
		const role = headless.role(i);
		const b = headless.branch(i.branch);
		const cur = headless.current(i.branch);
		const items: MenuItem[] = [];
		if (role === 'pending') {
			items.push({ label: t('partie-headless-copies.headless.pending.switch', { version: i.version }), icon: ArrowRightLeft, onclick: () => openSwitch(i.branch) });
		}
		if (role === 'unused' && b && !b.pinnedVersion && cur && compareVersions(i.version, cur.version) > 0) {
			items.push({ label: t('partie-headless-copies.headless.installs.makePending'), icon: ArrowUpCircle, onclick: () => makePending(i) });
		}
		if (role !== 'downloading' && b?.pinnedVersion !== i.version) {
			items.push({ label: t('partie-headless-copies.headless.installs.pinHere', { branch: i.branch }), icon: Pin, onclick: () => openPin(i.branch, i.version) });
		}
		items.push({ label: t('partie-headless-copies.headless.installs.showInCatalog'), icon: Library, onclick: () => browse(i.branch) });
		if (role === 'retired' || role === 'unused') {
			const deletable = headless.canDelete(i);
			items.push({
				label: deletable ? t('partie-headless-copies.headless.installs.delete', { version: i.version }) : t('partie-headless-copies.headless.installs.cannotDelete'),
				icon: Trash2,
				danger: deletable,
				disabled: !deletable,
				separator: true,
				onclick: () => askDelete(i)
			});
		}
		return items;
	}

	const columns = $derived<Column<HeadlessInstall>[]>([
		{ key: 'version', label: t('common.fields.version'), cell: versionCell, sortable: true, sortValue: (i) => versionKey(i.version), width: '150px' },
		{ key: 'branch', label: t('common.fields.branch'), sortable: true, width: '90px', mono: true },
		{ key: 'role', label: t('common.fields.status'), cell: roleCell },
		{ key: 'size', label: t('common.fields.size'), cell: sizeCell, sortValue: (i) => i.size, align: 'right', sortable: true, hideOnNarrow: true },
		{ key: 'installedAt', label: t('partie-headless-copies.headless.installs.installedAt'), cell: dateCell, sortValue: (i) => i.installedAt, sortable: true, hideOnNarrow: true },
		{ key: 'usage', label: t('partie-headless-copies.headless.installs.usage'), cell: usageCell },
		{ key: 'actions', label: '', cell: actionsCell, align: 'right', width: '56px' }
	]);

	const hostItems = $derived<KeyValueItem[]>([
		{ label: t('partie-headless-copies.headless.host.arch'), value: `linux-${SERVER.arch === 'x64' ? 'x64 (linux64)' : 'arm64'}`, mono: true },
		{ label: t('partie-headless-copies.headless.host.dir'), value: '/data/headless/', mono: true },
		{ label: t('partie-headless-copies.headless.host.used'), value: formatBytes(totalSize) },
		{ label: t('partie-headless-copies.headless.host.free'), value: formatBytes(SERVER.disks.data.total - SERVER.disks.data.used) },
		{ label: t('partie-headless-copies.headless.host.catalog'), value: t('partie-headless-copies.headless.host.catalogValue', { count: RELEASES.length, branches: publishedBranches }) },
		{
			label: t('partie-headless-copies.headless.host.lastCheck'),
			value: mode.live
				? formatRelative(headless.checkedAt, clock.now)
				: `${formatRelative(headless.checkedAt, clock.now)} · ${t('partie-headless-copies.headless.host.nightly', { time: SERVER.nightlyCheckAt })}`
		}
	]);
</script>

{#snippet versionCell(i: HeadlessInstall)}
	<span class="cell">
		<span class="mono strong">{i.version}</span>
		{#if i.channel === 'experimental'}<Badge status="warn">{t('common.channel.experimental')}</Badge>{/if}
	</span>
{/snippet}

{#snippet sizeCell(i: HeadlessInstall)}
	<span class="nowrap">{formatBytes(i.size)}</span>
{/snippet}

{#snippet dateCell(i: HeadlessInstall)}
	<span class="nowrap">{formatDate(i.installedAt, 'date')}</span>
{/snippet}

{#snippet roleCell(i: HeadlessInstall)}
	{@const role = headless.role(i)}
	<span class="cell">
		<Badge status={roleStatus[role]} dot={role === 'current'}>{t(`partie-headless-copies.headless.role.${role}`)}</Badge>
		{#if headless.branch(i.branch)?.pinnedVersion === i.version}
			<Badge status="warn" icon={Pin}>{t('partie-headless-copies.headless.role.pinned')}</Badge>
		{/if}
	</span>
{/snippet}

{#snippet usageCell(i: HeadlessInstall)}
	{@const blockers = headless.blockers(i)}
	{@const role = headless.role(i)}
	{#if role === 'current' || role === 'pending' || role === 'downloading'}
		<span class="dim">{t(`partie-headless-copies.headless.usage.${role}`)}</span>
	{:else if blockers.length}
		<span class="warn-text">{t('partie-headless-copies.headless.usage.keptSaves', { count: blockers.length })}</span>
	{:else}
		<span class="dim">{t('partie-headless-copies.headless.usage.free')}</span>
	{/if}
{/snippet}

{#snippet actionsCell(i: HeadlessInstall)}
	{#if canManage && i.state !== 'downloading'}
		<Menu ariaLabel={t('partie-headless-copies.headless.installs.actions', { version: i.version })} size="sm" items={installMenu(i)} />
	{/if}
{/snippet}

<svelte:head><title>{t('partie-headless-copies.headless.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={t('partie-headless-copies.headless.title')} description={t('partie-headless-copies.headless.description')} icon={Server}>
		{#snippet actions()}
			<Button icon={RefreshCw} loading={headless.checking} onclick={check}>{t('partie-headless-copies.headless.check.button')}</Button>
			{#if canManage}
				<Button variant="primary" icon={Download} onclick={() => browse()}>{t('partie-headless-copies.headless.install.open')}</Button>
			{/if}
		{/snippet}
	</PageHeader>

	{#if !canManage}
		<Alert kind="info" compact>{t('partie-headless-copies.headless.readOnly')}</Alert>
	{/if}

	{#if results}
		<Alert kind="info" title={t('partie-headless-copies.headless.check.title')} dismissible ondismiss={() => (results = null)}>
			<ul class="results">
				{#each results as r (r.branch)}
					<li>
						<strong class="mono">{r.branch}</strong> :
						{t(`partie-headless-copies.headless.check.result.${r.result}`, { version: r.version ?? '—' })}
						{#if r.noHash}
							<span class="dim">· {t('partie-headless-copies.headless.check.noHash', { version: r.noHash })}</span>
						{/if}
					</li>
				{/each}
			</ul>
		</Alert>
	{/if}

	{#each pendingBranches as b (b.branch)}
		{@const pending = headless.pending(b.branch)}
		{@const scheduled = headless.scheduled.includes(b.branch)}
		{#if pending}
			<Alert kind="info" title={t('partie-headless-copies.headless.pending.title', { branch: b.branch, version: pending.version, current: headless.current(b.branch)?.version ?? '—' })}>
				{scheduled
					? t('partie-headless-copies.headless.pending.scheduled')
					: headless.policy === 'when_empty'
						? t('partie-headless-copies.headless.pending.whenEmpty')
						: t('partie-headless-copies.headless.pending.adminStart')}
				{#snippet actions()}
					{#if canManage}
						{#if scheduled}
							<Button size="sm" variant="ghost" onclick={() => cancelScheduled(b.branch)}>{t('partie-headless-copies.headless.pending.cancel')}</Button>
						{/if}
						<Button
							size="sm"
							variant="primary"
							icon={ArrowRightLeft}
							disabled={server.activeSave?.branch === b.branch && !!server.busyJob}
							onclick={() => openSwitch(b.branch)}
						>
							{t('partie-headless-copies.headless.pending.switch', { version: pending.version })}
						</Button>
					{/if}
				{/snippet}
			</Alert>
		{/if}
	{/each}

	{#if orphans.length}
		<Alert kind="warn" title={t('partie-headless-copies.headless.orphans.title', { count: orphans.length })}>
			<ul class="orphans">
				{#each orphans as o (o.save.id)}
					<li>
						<span>
							{t('partie-headless-copies.headless.orphans.item', { save: o.save.name, version: o.save.gameVersion, branch: o.save.branch })}
						</span>
						{#if !o.release}
							<span class="dim">{t('partie-headless-copies.headless.orphans.unknown', { version: o.save.gameVersion })}</span>
						{:else if canManage && !headless.installs.some((i) => i.version === o.save.gameVersion)}
							<Button size="sm" icon={Download} onclick={() => openInstall(o.save.gameVersion)}>
								{t('partie-headless-copies.headless.orphans.install', { version: o.save.gameVersion })}
							</Button>
						{:else if headless.installs.some((i) => i.version === o.save.gameVersion && i.state === 'downloading')}
							<Badge status="info">{t('common.status.downloading')}</Badge>
						{/if}
					</li>
				{/each}
			</ul>
		</Alert>
	{/if}

	<Panel title={t('partie-headless-copies.headless.branches.title')} subtitle={t('partie-headless-copies.headless.branches.subtitle')} icon={GitBranch} inset>
		{#if headless.sortedBranches.length}
			<BranchTable onswitch={openSwitch} onpin={openPin} onbrowse={browse} />
		{:else}
			<EmptyState title={t('partie-headless-copies.headless.empty.title')} description={t('partie-headless-copies.headless.empty.text')} icon={Server}>
				{#if canManage}
					<Button variant="primary" icon={Download} onclick={() => browse()}>{t('partie-headless-copies.headless.install.open')}</Button>
				{/if}
			</EmptyState>
		{/if}
	</Panel>

	<div class="cols">
		<Panel title={t('partie-headless-copies.headless.installs.title')} subtitle={t('partie-headless-copies.headless.installs.subtitle')} icon={HardDrive} inset>
			<Table {columns} rows={installs} rowKey={(i) => i.id} rowClass={(i) => (i.state === 'retired' ? 'muted' : '')} emptyText={t('partie-headless-copies.headless.installs.empty')} />
		</Panel>

		<div class="stack">
			<Panel title={t('partie-headless-copies.headless.policy.title')} icon={Clock}>
				<div class="stack">
					<p class="muted">{t('partie-headless-copies.headless.policy.intro')}</p>
					{#if canManage}
						<Segmented
							label={t('partie-headless-copies.headless.policy.title')}
							options={[
								{ value: 'admin_start' as SwitchPolicy, label: t('partie-headless-copies.headless.policy.admin_start'), icon: Zap },
								{ value: 'when_empty' as SwitchPolicy, label: t('partie-headless-copies.headless.policy.when_empty'), icon: Clock }
							]}
							value={headless.policy}
							onchange={changePolicy}
						/>
					{:else}
						<Badge status="neutral">{t(`partie-headless-copies.headless.policy.${headless.policy}`)}</Badge>
					{/if}
					<p class="dim small">{t(`partie-headless-copies.headless.policy.hint.${headless.policy}`)}</p>
				</div>
			</Panel>

			<Panel title={t('partie-headless-copies.headless.host.title')} icon={ShieldCheck}>
				<div class="stack">
					<KeyValue items={hostItems} labelWidth="45%" />
					<p class="dim small">{t('partie-headless-copies.headless.host.security')}</p>
				</div>
			</Panel>
		</div>
	</div>

	<Panel id="catalog" title={t('partie-headless-copies.headless.catalog.title')} subtitle={t('partie-headless-copies.headless.catalog.subtitle')} icon={Library}>
		<VersionCatalog bind:branch={catalogBranch} bind:searchEl oninstall={openInstall} onpin={openPin} />
	</Panel>
</div>

<InstallDialog bind:open={installOpen} version={installTarget} />
<SwitchDialog bind:open={switchOpen} branch={switchBranch} />
<PinDialog bind:open={pinOpen} branch={pinBranch} preset={pinPreset} />
<ConfirmDialog
	bind:open={deleteOpen}
	title={t('partie-headless-copies.headless.installs.deleteTitle', { version: deleteTarget?.version ?? '' })}
	message={t('partie-headless-copies.headless.installs.deleteText', { size: formatBytes(deleteTarget?.size ?? 0) })}
	variant="danger"
	irreversible
	confirmLabel={t('common.actions.delete')}
	onconfirm={confirmDelete}
/>

<style>
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(300px, 2fr);
		gap: var(--sp-4);
		align-items: start;
	}

	.cell {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}

	.strong {
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
	}

	.warn-text {
		color: var(--c-warn);
	}

	.results {
		margin: var(--sp-2) 0 0;
		padding-left: var(--sp-5);
	}

	.orphans {
		margin: var(--sp-2) 0 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.orphans li {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-3);
	}

	@media (max-width: 1200px) {
		.cols {
			grid-template-columns: 1fr;
		}
	}
</style>
