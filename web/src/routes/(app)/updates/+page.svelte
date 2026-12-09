<!--
	Écran 10 : mises à jour proposées par la vérification nocturne (PLAN.md §3.7, §6.2).
	Propositions groupées par pack, changelog dépliable, « préparer le changement » (ouvre la
	boîte d'aperçu du pack). Rien n'est jamais appliqué automatiquement.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import {
		BellRing,
		Boxes,
		CalendarClock,
		ChevronDown,
		ChevronRight,
		CircleCheck,
		EyeOff,
		Globe,
		PackageCheck,
		Pin,
		RefreshCw,
		RotateCcw,
		Sparkles,
		TriangleAlert,
		Undo2,
		Wrench
	} from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import { SERVER, modFile } from '#lib/mock/core.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { PORTAL_STATUS_CHANGES } from '#lib/mock/modpacks-majs.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { UpdateProposal } from '#lib/mock/types.ts';
	import { Alert, Badge, Button, Checkbox, EmptyState, IconButton, PageHeader, Panel, ProgressBar, Segmented, Tooltip, toast } from '#lib/ui/index.ts';
	import Changelog from '../modpacks/Changelog.svelte';
	import { fetchChangelog } from '#lib/api/live.svelte.ts';
	import type { ChangelogEntry } from '#lib/mock/modpacks-majs.ts';
	import { PORTAL_STATUS, tm } from '../modpacks/labels.ts';
	import { packs } from '../modpacks/packs.svelte.ts';

	type View = 'open' | 'dismissed' | 'history';

	let view = $state<View>('open');
	let expanded = $state<Record<number, boolean>>({});
	/** Mode réel : changelogs chargés à la demande depuis le portail (null : indisponible). */
	let logs = $state<Record<string, ChangelogEntry[] | null | undefined>>({});
	const logKey = (p: UpdateProposal): string => `${p.name}|${p.fromVersion}|${p.toVersion}`;

	function toggle(p: UpdateProposal): void {
		const open = !expanded[p.id];
		expanded[p.id] = open;
		const k = logKey(p);
		if (open && mode.live && logs[k] === undefined) {
			logs[k] = undefined;
			fetchChangelog(p.name, p.fromVersion, p.toVersion).then(
				(e) => (logs[k] = e),
				() => (logs[k] = null)
			);
		}
	}
	let selection = $state<Record<number, boolean>>({});
	let checking = $state(false);

	const canEdit = $derived(session.can('game.manage'));
	const checkJob = $derived(checking ? jobs.items.find((j) => j.kind === 'update_check' && j.status === 'running') : undefined);

	function inView(p: UpdateProposal): boolean {
		if (view === 'open') return p.status === 'open';
		if (view === 'dismissed') return p.status === 'dismissed';
		return p.status === 'applied' || p.status === 'obsolete';
	}

	const counts = $derived({
		open: packs.proposals.filter((p) => p.status === 'open').length,
		dismissed: packs.proposals.filter((p) => p.status === 'dismissed').length,
		history: packs.proposals.filter((p) => p.status === 'applied' || p.status === 'obsolete').length
	});

	const viewOptions = $derived([
		{ value: 'open' as View, label: tm('updates.view.open'), count: counts.open },
		{ value: 'dismissed' as View, label: tm('updates.view.dismissed'), count: counts.dismissed },
		{ value: 'history' as View, label: tm('updates.view.history'), count: counts.history }
	]);

	const groups = $derived(
		packs.packs
			.map((pack) => ({ pack, items: packs.proposals.filter((p) => p.packId === pack.id && inView(p)) }))
			.filter((g) => g.items.length > 0)
	);

	const importantCount = $derived(packs.proposals.filter((p) => p.status === 'open' && p.important).length);

	function pinned(p: UpdateProposal): boolean {
		return !!packs.get(p.packId)?.mods.find((m) => m.name === p.name)?.pinned;
	}

	function title(name: string): string {
		return modFile(name)?.title ?? name;
	}

	function selectedIn(packId: string): number[] {
		return packs.proposals.filter((p) => p.packId === packId && p.status === 'open' && selection[p.id]).map((p) => p.id);
	}

	function toggleAll(packId: string, on: boolean) {
		for (const p of packs.proposals.filter((x) => x.packId === packId && x.status === 'open')) selection[p.id] = on;
	}

	function prepare(packId: string, ids: number[]) {
		void goto(`/modpacks/${packId}?prepare=${ids.join(',')}`);
	}

	function dismiss(p: UpdateProposal) {
		packs.dismiss(p.id);
		selection[p.id] = false;
		toast.info(tm('updates.dismissed', { name: p.name, version: p.toVersion }), {
			action: { label: t('common.actions.cancel'), onclick: () => packs.reopen(p.id) }
		});
	}

	function reopen(p: UpdateProposal) {
		packs.reopen(p.id);
		toast.info(tm('updates.reopened', { name: p.name, version: p.toVersion }));
	}

	async function checkNow() {
		checking = true;
		const count = await packs.checkNow();
		checking = false;
		if (count) toast.success(tm('updates.checkFound', { count }), { title: tm('updates.checkDone') });
		else toast.info(tm('updates.checkNothing'), { title: tm('updates.checkDone') });
	}
</script>

<svelte:head><title>{tm('updates.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={tm('updates.title')} description={tm('updates.description')} icon={BellRing}>
		{#snippet meta()}
			<Badge status="neutral" icon={CalendarClock}>{tm('updates.lastCheck', { when: formatRelative(packs.lastCheckAt, clock.now) })}</Badge>
			{#if !mode.live}<Badge status="neutral">{tm('updates.nextCheck', { time: SERVER.nightlyCheckAt, tz: SERVER.timezone })}</Badge>{/if}
		{/snippet}
		{#snippet actions()}
			{#if canEdit}
				<Button icon={RefreshCw} loading={checking} onclick={checkNow}>{tm('updates.checkNow')}</Button>
			{/if}
		{/snippet}
	</PageHeader>

	{#if checking}
		<ProgressBar value={checkJob?.progress ?? undefined} label={checkJob?.step ? t(checkJob.step.key, checkJob.step.params) : t('common.jobKind.update_check')} status="info" />
	{/if}

	<Alert kind="info" compact>{tm('updates.neverAuto')}</Alert>
	{#if !canEdit}
		<Alert kind="info" compact>{tm('readOnly')}</Alert>
	{/if}
	{#if importantCount && view === 'open'}
		<Alert kind="warn" compact icon={Sparkles}>{tm('updates.importantAlert', { count: importantCount })}</Alert>
	{/if}

	<div class="layout">
		<div class="stack">
			<div class="toolbar">
				<Segmented options={viewOptions} bind:value={view} size="sm" label={tm('updates.view.label')} />
			</div>

			{#each groups as g (g.pack.id)}
				{@const openIds = g.items.filter((p) => p.status === 'open').map((p) => p.id)}
				{@const chosen = selectedIn(g.pack.id)}
				{@const saves = packs.savesOf(g.pack.id)}
				<Panel title={g.pack.name} subtitle={tm('updates.groupSubtitle', { branch: g.pack.branch, revision: g.pack.revision, saves: saves.map((s) => s.name).join(', ') || '—' })} icon={Boxes}>
					{#snippet actions()}
						{#if view === 'open' && canEdit}
							<Button size="sm" href="/modpacks/{g.pack.id}" variant="ghost">{tm('updates.openPack')}</Button>
							<Button size="sm" variant="primary" icon={Wrench} onclick={() => prepare(g.pack.id, chosen.length ? chosen : openIds)}>
								{chosen.length ? tm('updates.prepareSelected', { count: chosen.length }) : tm('updates.prepareAll', { count: openIds.length })}
							</Button>
						{:else}
							<Button size="sm" href="/modpacks/{g.pack.id}" variant="ghost">{tm('updates.openPack')}</Button>
						{/if}
					{/snippet}
					{#if view === 'open' && canEdit && openIds.length > 1}
						<div class="select-all">
							<Checkbox
								checked={chosen.length === openIds.length}
								indeterminate={chosen.length > 0 && chosen.length < openIds.length}
								label={tm('updates.selectAll')}
								onchange={(v) => toggleAll(g.pack.id, v)}
							/>
						</div>
					{/if}
					<ul role="list" class="proposals">
						{#each g.items as p (p.id)}
							{@const isOpen = !!expanded[p.id]}
							<li class="proposal" class:important={p.important && p.status === 'open'}>
								<div class="line">
									{#if view === 'open' && canEdit}
										<Checkbox bind:checked={() => !!selection[p.id], (v) => (selection[p.id] = v)} ariaLabel={tm('updates.select', { name: p.name })} />
									{/if}
									<IconButton icon={isOpen ? ChevronDown : ChevronRight} label={isOpen ? tm('updates.hideChangelog') : tm('updates.showChangelog')} size="sm" onclick={() => toggle(p)} />
									<span class="name">
										<span class="strong">{title(p.name)}</span>
										<span class="mono dim small">{p.name}</span>
									</span>
									<span class="mono versions">{p.fromVersion} <span class="dim">→</span> <span class="to">{p.toVersion}</span></span>
									<span class="badges">
										{#if p.important}<Badge status="warn" icon={TriangleAlert}>{tm('preview.importantBadge')}</Badge>{/if}
										{#if p.replacesPatch}<Tooltip text={tm('updates.replacesPatchHint', { from: p.fromVersion })}><Badge status="info" icon={Wrench}>{tm('updates.replacesPatch')}</Badge></Tooltip>{/if}
										{#if p.newDeps.length}<Tooltip text={p.newDeps.join(', ')}><Badge status="info">{tm('updates.newDeps', { count: p.newDeps.length })}</Badge></Tooltip>{/if}
										{#if pinned(p) && p.status === 'open'}<Tooltip text={tm('updates.pinnedHint')}><Badge status="warn" icon={Pin}>{tm('detail.mods.pinned')}</Badge></Tooltip>{/if}
										{#if p.status === 'applied'}<Badge status="ok" icon={CircleCheck}>{tm('updates.status.applied')}</Badge>{/if}
										{#if p.status === 'obsolete'}<Tooltip text={tm('updates.obsoleteHint')}><Badge status="neutral">{tm('updates.status.obsolete')}</Badge></Tooltip>{/if}
										{#if p.status === 'dismissed'}<Badge status="neutral" icon={EyeOff}>{tm('updates.status.dismissed')}</Badge>{/if}
									</span>
									<span class="spacer"></span>
									<Tooltip text={formatDate(p.createdAt, 'long')}><span class="dim small nowrap">{formatRelative(p.createdAt, clock.now)}</span></Tooltip>
									{#if canEdit}
										{#if p.status === 'open'}
											<Button size="sm" variant="ghost" icon={Wrench} onclick={() => prepare(g.pack.id, [p.id])}>{tm('updates.prepare')}</Button>
											<Button size="sm" variant="ghost" icon={EyeOff} onclick={() => dismiss(p)}>{t('common.actions.dismiss')}</Button>
										{:else if p.status === 'dismissed'}
											<Button size="sm" variant="ghost" icon={Undo2} onclick={() => reopen(p)}>{tm('updates.reopen')}</Button>
										{/if}
									{/if}
								</div>
								{#if isOpen}
									<div class="details">
										{#if p.replacesPatch}<Alert kind="info" compact>{tm('updates.replacesPatchText', { from: p.fromVersion, to: p.toVersion })}</Alert>{/if}
										{#if p.newDeps.length}<Alert kind="info" compact>{tm('updates.newDepsText', { deps: p.newDeps.join(', ') })}</Alert>{/if}
										{#if !mode.live}
											<Changelog entries={p.changelog} maxHeight="220px" />
										{:else if logs[logKey(p)] === undefined}
											<p class="dim small">{tm('updates.changelogLoading')}</p>
										{:else if logs[logKey(p)] === null}
											<Alert kind="warn" compact>{tm('updates.changelogError')}</Alert>
										{:else}
											<Changelog entries={logs[logKey(p)] ?? []} maxHeight="220px" />
										{/if}
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				</Panel>
			{:else}
				<Panel>
					{#if view === 'open'}
						<EmptyState icon={PackageCheck} title={tm('updates.emptyTitle')} description={tm('updates.emptyText', { when: formatRelative(packs.lastCheckAt, clock.now) })}>
							{#if canEdit}<Button icon={RefreshCw} loading={checking} onclick={checkNow}>{tm('updates.checkNow')}</Button>{/if}
						</EmptyState>
					{:else}
						<EmptyState compact icon={RotateCcw} title={tm(`updates.empty.${view}`)} />
					{/if}
				</Panel>
			{/each}
		</div>

		<div class="stack">
			<Panel title={tm('updates.portal.title')} subtitle={tm('updates.portal.subtitle')} icon={Globe}>
				{#if PORTAL_STATUS_CHANGES.length}
					<ul role="list" class="portal">
						{#each PORTAL_STATUS_CHANGES as c (c.name + c.version)}
							{@const file = modFile(c.name, c.version)}
							{@const users = packs.packs.filter((p) => p.mods.some((m) => m.name === c.name && m.version === c.version))}
							<li>
								<div class="line">
									<span class="mono strong">{c.name} {c.version}</span>
									<span class="spacer"></span>
									<span class="dim small">{formatRelative(c.at, clock.now)}</span>
								</div>
								<div class="line">
									<Badge status={PORTAL_STATUS[c.from]}>{t(`common.portalStatus.${c.from}`)}</Badge>
									<span class="dim">→</span>
									<Badge status={PORTAL_STATUS[c.to]} dot>{t(`common.portalStatus.${c.to}`)}</Badge>
								</div>
								<p class="small" class:ok={file?.servePublic} class:error={!file?.servePublic}>
									{file?.servePublic ? tm('updates.portal.served') : tm('updates.portal.notServed')}
								</p>
								{#if users.length}
									<p class="dim small">
										{tm('updates.portal.usedBy')}
										{#each users as u, i (u.id)}{i ? ', ' : ' '}<a href="/modpacks/{u.id}">{u.name}</a>{/each}
									</p>
								{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<EmptyState compact icon={Globe} title={tm('updates.portal.none')} />
				{/if}
			</Panel>
			<Panel title={tm('updates.howto.title')} icon={CalendarClock}>
				<ol class="howto">
					<li>{tm('updates.howto.step1')}</li>
					<li>{tm('updates.howto.step2')}</li>
					<li>{tm('updates.howto.step3')}</li>
					<li>{tm('updates.howto.step4')}</li>
				</ol>
				<p class="dim small">{tm('updates.howto.settings')} <a href="/settings">{tm('updates.howto.settingsLink')}</a></p>
			</Panel>
		</div>
	</div>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 2.2fr) minmax(280px, 1fr);
		gap: var(--sp-4);
		align-items: start;
	}

	@media (max-width: 1200px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}

	.toolbar {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}

	.select-all {
		margin-bottom: var(--sp-2);
	}

	.proposals {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}

	.proposal {
		padding: var(--sp-1) var(--sp-2);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		border-left: 3px solid transparent;
	}

	.proposal.important {
		border-left-color: var(--c-warn);
	}

	.line {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
		min-height: var(--row-h);
	}

	.name {
		display: inline-flex;
		align-items: baseline;
		gap: var(--sp-2);
	}

	.versions .to {
		color: var(--c-heading);
		font-weight: 700;
	}

	.badges {
		display: inline-flex;
		gap: var(--sp-1);
		flex-wrap: wrap;
	}

	.details {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		padding: var(--sp-2) 0 var(--sp-2) calc(var(--control-h-sm) + var(--sp-2));
	}

	.portal {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}

	.portal li {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}

	.howto {
		list-style: decimal;
		padding-left: 1.4em;
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		font-size: var(--fs-sm);
		margin-bottom: var(--sp-2);
	}

	.strong {
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
	}

	.ok {
		color: var(--c-ok);
	}

	.error {
		color: var(--c-error);
	}
</style>
