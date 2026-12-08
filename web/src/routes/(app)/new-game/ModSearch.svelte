<!--
	Recherche unique de mods pour le nouveau pack : dépôt du serveur (immédiat) et portail
	(simulé, si les identifiants sont configurés) fusionnés, un résultat par mod avec ses badges
	de source. Choix de la version (par défaut la dernière du portail compatible avec la version
	du jeu) ; les dépendances obligatoires sont ajoutées automatiquement.
-->
<script lang="ts">
	import { Check, Globe, HardDrive, Plus, Search, Settings } from '@lucide/svelte';
	import { formatNumber, t } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { mode } from '#lib/api/mode.ts';
	import { SEARCH_EXAMPLES, defaultChoice, mergeHits, modApiOf, searchPortal, searchRepo, type SearchHit, type VersionChoice } from '#lib/mock/new-game.ts';
	import { latency } from '#lib/mock/util.ts';
	import { Alert, Badge, Button, EmptyState, Panel, Segmented, Select, Spinner, TextInput, Toggle, Tooltip, toast } from '#lib/ui/index.ts';
	import type { Draft } from './draft.svelte.ts';
	import { versionOptions } from './labels.ts';

	interface Props {
		draft: Draft;
	}

	let { draft }: Props = $props();

	type SourceFilter = 'all' | 'repo' | 'portal';

	let query = $state('');
	let filter = $state<SourceFilter>('all');
	let submitted = $state('');
	const portalHits = $derived<SearchHit[]>(submitted ? searchPortal(submitted, draft.branch) : []);
	let loading = $state(false);
	let picks = $state<Record<string, string>>({});
	let seq = 0;

	$effect(() => {
		const q = query.trim();
		const s = ++seq;
		if (!q) {
			submitted = '';
			loading = false;
			return;
		}
		loading = true;
		const timer = setTimeout(async () => {
			await latency(250, 650);
			if (s !== seq) return;
			submitted = q;
			loading = false;
		}, 180);
		return () => clearTimeout(timer);
	});

	const repoHits = $derived(searchRepo(query));
	const merged = $derived(mergeHits(repoHits, portalHits, query));
	const hits = $derived(merged.filter((h) => filter === 'all' || (filter === 'repo' ? h.inRepo : h.onPortal)));
	const present = $derived(new Set(draft.mods.map((m) => m.name)));

	function usable(c: VersionChoice): boolean {
		return c.compatible && (c.inRepo || draft.portalConnected);
	}

	function rowState(h: SearchHit) {
		const choices = draft.modChoices(h.name);
		const def = defaultChoice(choices, draft.portalConnected);
		const selected = picks[h.name] ?? def?.version ?? '';
		return {
			choices,
			options: versionOptions(choices, draft.portalConnected),
			selected,
			addable: choices.some(usable),
			anyCompatible: choices.some((c) => c.compatible),
			locked: !h.inRepo && !draft.portalConnected
		};
	}

	function add(h: SearchHit, version: string) {
		const r = draft.addMod(h.name, version || undefined);
		if (r.status === 'exists') toast.warn(t('partie-headless-copies.newGame.pack.exists', { mod: h.name }));
		else if (r.status === 'none') toast.error(t('new-game.search.noVersion', { mod: h.name, api: modApiOf(draft.version) }));
		else if (r.deps.length) toast.success(t('new-game.search.addedWithDeps', { mod: h.name, count: r.deps.length, deps: r.deps.join(', ') }));
		else toast.success(t('partie-headless-copies.newGame.pack.added', { mod: h.name }));
	}

	function setPortal(on: boolean) {
		draft.portalConnected = on;
		toast.info(t(on ? 'new-game.search.demo.on' : 'new-game.search.demo.off'));
	}
</script>

<Panel title={t('new-game.search.title')} subtitle={t('new-game.search.subtitle')} icon={Search}>
	{#snippet actions()}
		{#if draft.portalConnected}
			<Badge status="ok" icon={Globe}>{t('new-game.search.portalOn', { user: SERVER.credentials.portal.username ?? '' })}</Badge>
		{:else}
			<Badge status="warn" icon={Globe}>{t('new-game.search.portalOff')}</Badge>
		{/if}
	{/snippet}

	<div class="stack">
		<div class="bar">
			<TextInput type="search" icon={Search} bind:value={query} placeholder={t('new-game.search.placeholder')} class="grow" />
			<Segmented
				size="sm"
				label={t('new-game.search.filter')}
				bind:value={filter}
				options={[
					{ value: 'all' as SourceFilter, label: t('new-game.search.filters.all'), count: merged.length },
					{ value: 'repo' as SourceFilter, label: t('new-game.search.filters.repo'), icon: HardDrive, count: merged.filter((h) => h.inRepo).length },
					{ value: 'portal' as SourceFilter, label: t('new-game.search.filters.portal'), icon: Globe, count: merged.filter((h) => h.onPortal).length }
				]}
			/>
		</div>

		{#if !draft.portalConnected}
			<Alert kind="warn" compact title={t('new-game.search.offlineTitle')}>
				{t('new-game.search.offlineText')}
				<a href="/settings?tab=credentials">{t('new-game.search.offlineLink')}</a>
			</Alert>
		{/if}

		{#if !query.trim()}
			<div class="examples">
				<span class="dim small">{t('new-game.search.examples')}</span>
				{#each SEARCH_EXAMPLES as ex (ex)}
					<Button size="sm" variant="ghost" onclick={() => (query = ex)}>{ex}</Button>
				{/each}
			</div>
		{:else}
			<div class="results" aria-busy={loading}>
				{#if loading}
					<div class="loading"><Spinner size={14} /><span class="dim small">{t('new-game.search.searchingPortal')}</span></div>
				{/if}
				{#if hits.length === 0 && !loading}
					<EmptyState compact icon={Search} title={t('new-game.search.none', { query: query.trim() })} description={t('new-game.search.noneText')} />
				{:else}
					<ul>
						{#each hits as h (h.name)}
							{@const s = rowState(h)}
							<li class:locked={s.locked}>
								<div class="main">
									<div class="line">
										<span class="title">{h.title}</span>
										<span class="mono dim">{h.name}</span>
										{#if h.inRepo}<Badge status="ok" icon={HardDrive}>{t('new-game.search.source.repo')}</Badge>{/if}
										{#if h.onPortal}<Badge status={draft.portalConnected ? 'info' : 'neutral'} icon={Globe}>{t('new-game.search.source.portal')}</Badge>{/if}
									</div>
									<div class="line small dim">
										<span>{h.summary}</span>
										<span>· {h.author}</span>
										{#if h.downloads !== null}<span>· {t('new-game.search.downloads', { count: formatNumber(h.downloads) })}</span>{/if}
									</div>
									{#if s.locked}
										<span class="small warn">{t('new-game.search.lockedHint')}</span>
									{:else if !s.anyCompatible}
										<span class="small warn">{t('new-game.search.noCompatible', { api: modApiOf(draft.version) })}</span>
									{/if}
								</div>
								<div class="acts">
									{#if present.has(h.name)}
										<Badge status="ok" icon={Check}>{t('new-game.search.inPack')}</Badge>
									{:else}
										<Select
											size="sm"
											value={s.selected}
											options={s.options}
											disabled={!s.addable}
											placeholder={s.selected ? false : t('new-game.search.noVersionShort')}
											onchange={(v) => (picks = { ...picks, [h.name]: v })}
										/>
										{#if s.locked}
											<Tooltip text={t('new-game.search.lockedHint')}>
												<Button size="sm" icon={Plus} disabled>{t('common.actions.add')}</Button>
											</Tooltip>
										{:else}
											<Button size="sm" variant="confirm" icon={Plus} disabled={!s.addable} onclick={() => add(h, s.selected)}>{t('common.actions.add')}</Button>
										{/if}
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}
	</div>

	{#snippet footer()}
		<span class="dim small">{t('new-game.search.footer', { api: modApiOf(draft.version), version: draft.version })}</span>
		<span class="spacer"></span>
		{#if !mode.live}<Toggle size="sm" checked={!draft.portalConnected} label={t('new-game.search.demo.label')} onchange={(v) => setPortal(!v)} />{/if}
		<Button size="sm" variant="ghost" icon={Settings} href="/settings?tab=credentials">{t('new-game.search.credentials')}</Button>
	{/snippet}
</Panel>

<style>
	.bar {
		display: flex;
		align-items: flex-start;
		gap: var(--sp-3);
		flex-wrap: wrap;
	}

	.bar :global(.grow) {
		flex: 1 1 260px;
	}

	.examples {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.small {
		font-size: var(--fs-xs);
	}

	.warn {
		color: var(--c-warn);
	}

	.results {
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		max-height: 380px;
		overflow: auto;
	}

	.loading {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	li {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
		min-height: var(--row-h);
	}

	li:nth-child(even) {
		background: var(--c-row-alt);
	}

	li.locked .main {
		opacity: 0.55;
	}

	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}

	.line {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.title {
		font-weight: 700;
	}

	.acts {
		display: grid;
		grid-template-columns: 230px auto;
		gap: var(--sp-2);
		align-items: center;
		flex-shrink: 0;
	}
</style>
