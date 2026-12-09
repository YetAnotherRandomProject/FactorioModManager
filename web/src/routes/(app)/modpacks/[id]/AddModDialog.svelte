<!--
	Ajout d'un mod au pack : UNE seule barre de recherche, qui interroge à la fois le dépôt du
	serveur et le portail (si les identifiants du portail sont configurés), puis choix de la
	version parmi celles compatibles avec la branche du pack. Par défaut : la dernière version
	publiée sur le portail (sinon la plus récente du dépôt). Cas « mod introuvable » représenté.
-->
<script lang="ts">
	import { Download, Globe, HardDrive, PackagePlus, Search, Settings, ShieldAlert } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatRelative, shortHash, t } from '#lib/i18n/index.ts';
	import {
		availableVersions,
		changelogBetween,
		defaultVersion,
		isCompatible,
		modInfo,
		searchMods,
		versionsOf,
		type ModSearchResult,
		type VersionOption
	} from '#lib/mock/modpacks-majs.ts';
	import { mode } from '#lib/api/mode.ts';
	import { latency } from '#lib/mock/util.ts';
	import { Alert, Badge, Button, EmptyState, KeyValue, Modal, Select, Spinner, TextInput } from '#lib/ui/index.ts';
	import type { KeyValueItem, SelectOption } from '#lib/ui/types.ts';
	import Changelog from '../Changelog.svelte';
	import { PORTAL_STATUS, tm } from '../labels.ts';
	import { packs } from '../packs.svelte.ts';

	interface Props {
		open?: boolean;
		packId: string;
		branch: string;
		onpick: (option: VersionOption) => void;
	}

	let { open = $bindable(false), packId, branch, onpick }: Props = $props();

	let query = $state('');
	let searching = $state(false);
	let portal = $state<{ configured: boolean; username: string | null } | null>(null);
	let picked = $state<string | null>(null);
	let versionKey = $state<string | undefined>(undefined);

	// En production, la recherche sur le portail est publique : les identifiants ne servent
	// qu'au téléchargement. Dans la démo, elle suit les identifiants.
	const portalOn = $derived(mode.live || !!portal?.configured);

	// Recalculé quand les résultats du portail arrivent (searchMods suit leur arrivée).
	const results = $derived.by((): ModSearchResult[] => {
		if (!open || portal === null || searching) return [];
		const exclude = new Set(packs.draftOf(packId).map((m) => m.name));
		return searchMods(query, { branch, portal: portalOn, exclude, extraFiles: packs.extraFiles });
	});

	$effect(() => {
		if (picked && !results.some((r) => r.name === picked)) untrack(() => select(null));
	});

	$effect(() => {
		if (!open) return;
		untrack(() => {
			query = '';
			portal = null;
			select(null);
			searching = true;
			void packs.portalAccess().then(async (p) => {
				portal = p;
				if (!mode.live) await latency(150, 450);
				searching = false;
			});
		});
	});

	function search(value: string) {
		query = value;
	}

	const versions = $derived(picked ? availableVersions(picked, branch, portalOn, packs.extraFiles) : []);
	/** Versions publiées pour une autre version de Factorio (masquées). */
	const hidden = $derived(picked ? versionsOf(picked, packs.extraFiles).filter((v) => !isCompatible(v.factorioVersion, branch)).length : 0);
	const fallback = $derived(defaultVersion(versions));
	const choice = $derived(versions.find((v) => v.key === versionKey));
	const result = $derived(results.find((r) => r.name === picked));
	const info = $derived(picked ? modInfo(picked) : undefined);
	const entries = $derived(choice ? changelogBetween(choice.name, null, choice.version) : []);
	const obtainable = $derived(!!choice && (choice.inRepository || choice.portalStatus === 'available'));

	function select(name: string | null) {
		picked = name;
		const list = name ? availableVersions(name, branch, portalOn, packs.extraFiles) : [];
		versionKey = defaultVersion(list)?.key;
	}

	function where(v: VersionOption): string {
		if (v.origin === 'patched') return tm('version.offPortal');
		if (v.inRepository) return tm('version.inRepository');
		if (v.portalStatus === 'available') return tm('version.toDownload');
		return tm('version.unobtainable');
	}

	const versionOptions = $derived<SelectOption<string>[]>(
		versions.map((v) => ({
			value: v.key,
			label: `${v.version} · ${where(v)}${v.key === fallback?.key ? ` · ${portalOn ? tm('add.defaultTag') : tm('add.defaultTagRepo')}` : ''}${v.hashMismatch ? ` · ${tm('detail.mods.hashMismatch')}` : ''}`,
			disabled: !v.inRepository && v.portalStatus !== 'available'
		}))
	);

	const facts = $derived.by((): KeyValueItem[] => {
		if (!choice) return [];
		return [
			{ label: tm('detail.modInfo.factorio'), value: choice.factorioVersion, mono: true },
			{ label: tm('version.released'), value: formatRelative(choice.releasedAt, clock.now) },
			{ label: tm('version.where'), snippet: whereValue },
			{ label: tm('detail.mods.portal'), snippet: portalValue },
			{ label: t('common.fields.sha1'), value: shortHash(choice.sha1), mono: true },
			{ label: t('common.fields.size'), value: formatBytes(choice.size) },
			{ label: t('common.fields.license'), value: info?.licenseTitle ?? '—' }
		];
	});

	function add() {
		if (!choice || !obtainable) return;
		open = false;
		onpick(choice);
	}
</script>

{#snippet whereValue()}
	{#if choice}
		<span class="inline">
			{#if choice.inRepository}<HardDrive size={13} aria-hidden="true" />{:else}<Download size={13} aria-hidden="true" />{/if}
			{where(choice)}
		</span>
	{/if}
{/snippet}

{#snippet portalValue()}
	{#if choice}
		{#if choice.origin === 'patched'}
			<span class="dim">{tm('version.offPortal')}</span>
		{:else}
			<Badge status={PORTAL_STATUS[choice.portalStatus]} dot>{t(`common.portalStatus.${choice.portalStatus}`)}</Badge>
		{/if}
	{/if}
{/snippet}

<Modal bind:open title={tm('add.title')} icon={PackagePlus} size="xl">
	<div class="stack">
		<TextInput
			type="search"
			icon={Search}
			label={tm('add.searchLabel')}
			placeholder={tm('add.search')}
			value={query}
			oninput={search}
			hint={portal === null ? tm('add.hintLoading') : portalOn ? tm('add.hint', { user: portal.username ?? '—', branch }) : tm('add.hintRepoOnly', { branch })}
		>
			{#snippet trailing()}
				{#if searching}<Spinner size={14} label={t('common.ui.loading')} />{/if}
			{/snippet}
		</TextInput>

		{#if portal && !portal.configured}
			<Alert kind="warn" compact title={tm('add.noPortalTitle')}>
				{mode.live ? tm('add.noPortalDownload') : tm('add.noPortalText')}
				{#snippet actions()}
					<Button size="sm" icon={Settings} href="/settings?tab=credentials">{tm('add.settingsLink')}</Button>
				{/snippet}
			</Alert>
		{/if}

		<div class="layout">
			<div class="col">
				<p class="dim small">{searching ? tm('add.searching') : tm('add.resultsCount', { count: results.length })}</p>
				<div class="results" aria-live="polite" role="listbox" aria-label={tm('add.resultsLabel')}>
					{#each results as r (r.name)}
						<button type="button" class="result" class:selected={picked === r.name} role="option" aria-selected={picked === r.name} onclick={() => select(r.name)}>
							<span class="head">
								<span class="strong ellipsis">{r.title}</span>
								<span class="spacer"></span>
								{#if r.restrictive}<Badge status="warn" icon={ShieldAlert}>{tm('detail.mods.restrictive')}</Badge>{/if}
								{#if r.inRepository}<Badge status="info" icon={HardDrive}>{tm('add.inRepository')}</Badge>{/if}
								{#if r.onPortal}<Badge status="neutral" icon={Globe}>{tm('add.onPortal')}</Badge>{/if}
							</span>
							<span class="mono dim small">{r.name}</span>
							<span class="dim small">
								{tm('add.byLine', { author: r.author })} ·
								{r.latestPortal ? tm('add.latest', { version: r.latestPortal }) : tm('add.repoOnly')} ·
								{tm('add.versionsCount', { count: r.versions })}
							</span>
						</button>
					{:else}
						{#if !searching}
							<EmptyState compact icon={Search} title={tm('add.notFoundTitle', { query: query.trim() })} description={tm('add.notFoundText')}>
								<Button size="sm" href="/mods">{tm('add.openRepository')}</Button>
							</EmptyState>
						{/if}
					{/each}
				</div>
			</div>

			<div class="col pane">
				{#if picked && result}
					<div class="pane-head">
						<span class="strong">{result.title}</span>
						<span class="mono dim small">{result.name} · {tm('add.byLine', { author: result.author })}</span>
						{#if result.summary}<span class="muted small">{result.summary}</span>{/if}
					</div>
					<Select
						label={tm('add.version')}
						options={versionOptions}
						bind:value={versionKey}
						hint={portalOn ? tm('add.versionHint', { branch }) : tm('add.versionHintRepo', { branch })}
					/>
					{#if hidden}<p class="dim small">{tm('add.hiddenVersions', { count: hidden, branch })}</p>{/if}
					{#if choice}
						<KeyValue items={facts} labelWidth="38%" />
						{#if !obtainable}
							<Alert kind="error" compact>{tm('version.warn.unobtainable', { version: choice.version })}</Alert>
						{:else if choice.portalStatus === 'version_deleted' || choice.portalStatus === 'mod_deleted'}
							<Alert kind="warn" compact>{tm('version.warn.gone', { version: choice.version })}</Alert>
						{/if}
						{#if choice.hashMismatch}<Alert kind="warn" compact>{tm('version.warn.hashMismatch', { version: choice.version })}</Alert>{/if}
						{#if choice.origin === 'patched'}<Alert kind="info" compact>{tm('version.warn.patched', { version: choice.version, from: choice.file?.patchedFrom ?? '' })}</Alert>{/if}
						{#if info && !info.redistributable}<Alert kind="warn" compact>{tm('version.warn.licence', { licence: info.licenseTitle })}</Alert>{/if}
						{#if !choice.inRepository && obtainable}<p class="dim small">{tm('add.downloadNote', { size: formatBytes(choice.size) })}</p>{/if}
						<div>
							<h4>{tm('version.changelogOf', { version: choice.version })}</h4>
							<Changelog {entries} maxHeight="140px" />
						</div>
					{/if}
				{:else}
					<EmptyState compact icon={PackagePlus} title={tm('add.pickTitle')} description={tm('add.pickText')} />
				{/if}
			</div>
		</div>
	</div>
	{#snippet footer()}
		<Button onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="primary" icon={PackagePlus} disabled={!choice || !obtainable} onclick={add}>
			{choice ? tm('version.add', { version: choice.version }) : tm('add.title')}
		</Button>
	{/snippet}
</Modal>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--sp-4);
		align-items: start;
	}

	@media (max-width: 900px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}

	.col {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		min-width: 0;
	}

	.pane {
		gap: var(--sp-3);
	}

	.pane-head {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.results {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		height: 420px;
		overflow-y: auto;
		padding: var(--sp-1);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.result {
		display: flex;
		flex-direction: column;
		gap: 2px;
		text-align: left;
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-frame);
		box-shadow: var(--sh-raised);
		border: 0;
		border-left: 3px solid transparent;
		border-radius: var(--radius);
		color: inherit;
		font: inherit;
		cursor: pointer;
	}

	.result:hover,
	.result:focus-visible {
		outline: 1px solid var(--c-orange);
	}

	.result.selected {
		border-left-color: var(--c-orange);
	}

	.head {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		min-width: 0;
	}

	.ellipsis {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.inline {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
	}

	.strong {
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
	}

	h4 {
		font-size: var(--fs-sm);
		color: var(--c-heading);
		margin-bottom: var(--sp-1);
	}
</style>
