<!--
	Choix d'une version d'un mod (changement ou ajout) : versions du dépôt et du portail,
	statut sur le portail, zip au hash différent, mod patché, changelog depuis la version actuelle.
	Seules les versions compatibles avec la branche du pack sont listées ; sans identifiants du
	portail, seules celles du dépôt.
-->
<script lang="ts">
	import { Download, FileWarning, HardDrive, Replace, Settings } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatRelative, shortHash, t } from '#lib/i18n/index.ts';
	import { availableVersions, changelogBetween, compareVersions, defaultVersion, isCompatible, modInfo, versionsOf, type VersionOption } from '#lib/mock/modpacks-majs.ts';
	import type { PackMod } from '#lib/mock/types.ts';
	import { Alert, Badge, Button, EmptyState, Modal, Table, Tooltip } from '#lib/ui/index.ts';
	import type { Column } from '#lib/ui/types.ts';
	import Changelog from '../Changelog.svelte';
	import { PORTAL_STATUS, tm } from '../labels.ts';
	import { packs } from '../packs.svelte.ts';

	interface Props {
		open?: boolean;
		/** Mod concerné. */
		name: string | null;
		/** Entrée actuelle du brouillon (null pour un ajout). */
		current: PackMod | null;
		branch: string;
		onpick: (option: VersionOption) => void;
	}

	let { open = $bindable(false), name, current, branch, onpick }: Props = $props();

	let selected = $state<string | null>(null);
	let portal = $state<boolean | null>(null);

	/** Versions utilisables (la version actuelle reste toujours visible). */
	function usable(mod: string, portalOn: boolean): VersionOption[] {
		const ok = new Set(availableVersions(mod, branch, portalOn, packs.extraFiles).map((v) => v.key));
		return versionsOf(mod, packs.extraFiles).filter((v) => ok.has(v.key) || (!!current && v.sha1 === current.sha1));
	}

	const options = $derived(name ? usable(name, portal ?? true) : []);
	const hidden = $derived(name ? versionsOf(name, packs.extraFiles).filter((v) => !isCompatible(v.factorioVersion, branch)).length : 0);
	const info = $derived(name ? modInfo(name) : undefined);
	const choice = $derived(options.find((o) => o.key === selected));

	$effect(() => {
		if (!open) return;
		const mod = name;
		const now = untrack(() => current);
		void packs.portalAccess().then((access) => {
			portal = access.configured;
			const list = mod ? usable(mod, access.configured) : [];
			const mine = now ? list.find((o) => o.sha1 === now.sha1) : undefined;
			selected = (mine ?? defaultVersion(list))?.key ?? null;
		});
	});

	const isCurrent = $derived(!!choice && !!current && choice.sha1 === current.sha1);
	/** Version de référence : un mod patché est comparé à sa version d'origine. */
	const baseVersion = $derived(current ? (options.find((o) => o.sha1 === current.sha1)?.file?.patchedFrom ?? current.version) : null);
	const downgrade = $derived(!!choice && baseVersion !== null && compareVersions(choice.version, baseVersion) < 0);
	const entries = $derived(choice ? changelogBetween(choice.name, baseVersion, choice.version) : []);

	function pick() {
		if (!choice) return;
		onpick(choice);
		open = false;
	}

	const columns = $derived<Column<VersionOption>[]>([
		{ key: 'version', label: t('common.fields.version'), cell: versionCell, width: '150px' },
		{ key: 'released', label: tm('version.released'), value: (o) => formatRelative(o.releasedAt, clock.now), width: '120px' },
		{ key: 'portal', label: tm('detail.mods.portal'), cell: portalCell },
		{ key: 'where', label: tm('version.where'), cell: whereCell, width: '150px' },
		{ key: 'sha1', label: t('common.fields.sha1'), value: (o) => shortHash(o.sha1), mono: true, width: '90px' },
		{ key: 'size', label: t('common.fields.size'), value: (o) => formatBytes(o.size), align: 'right', width: '80px' }
	]);
</script>

{#snippet versionCell(o: VersionOption)}
	<span class="inline">
		<span class="mono strong">{o.version}</span>
		{#if current && o.sha1 === current.sha1}<Badge status="info">{tm('version.current')}</Badge>{/if}
		{#if o.origin === 'patched'}<Badge status="warn">{t('common.source.patched')}</Badge>{/if}
		{#if o.hashMismatch}
			<Tooltip text={tm('detail.mods.hashMismatchHint')}><span class="warn-icon"><FileWarning size={14} aria-label={tm('detail.mods.hashMismatch')} /></span></Tooltip>
		{/if}
	</span>
{/snippet}

{#snippet portalCell(o: VersionOption)}
	{#if o.origin === 'patched'}
		<span class="dim">{tm('version.offPortal')}</span>
	{:else if o.hashMismatch}
		<Badge status="warn" dot>{tm('detail.mods.hashMismatch')}</Badge>
	{:else}
		<Badge status={PORTAL_STATUS[o.portalStatus]} dot>{t(`common.portalStatus.${o.portalStatus}`)}</Badge>
	{/if}
{/snippet}

{#snippet whereCell(o: VersionOption)}
	<span class="inline">
		{#if o.inRepository}
			<HardDrive size={13} aria-hidden="true" />{tm('version.inRepository')}
		{:else if o.portalStatus === 'available'}
			<Download size={13} aria-hidden="true" />{tm('version.toDownload')}
		{:else}
			<span class="error">{tm('version.unobtainable')}</span>
		{/if}
	</span>
{/snippet}

<Modal bind:open title={current ? tm('version.titleChange', { name: info?.title ?? name ?? '' }) : tm('version.titleAdd', { name: info?.title ?? name ?? '' })} icon={Replace} size="lg">
	<div class="stack">
		<p class="muted">{tm('version.intro', { branch })}</p>
		{#if portal === false}
			<Alert kind="warn" compact title={tm('add.noPortalTitle')}>
				{tm('add.noPortalText')}
				{#snippet actions()}
					<Button size="sm" icon={Settings} href="/settings?tab=credentials">{tm('add.settingsLink')}</Button>
				{/snippet}
			</Alert>
		{/if}
		<Table {columns} rows={options} rowKey={(o) => o.key} selectable bind:selected maxHeight="260px" rowClass={(o) => (o.portalStatus !== 'available' && !o.inRepository ? 'muted' : o.hashMismatch ? 'warn' : '')}>
			{#snippet empty()}
				<EmptyState compact title={tm('version.none')} description={tm('version.noneText')} />
			{/snippet}
		</Table>
		{#if hidden}<p class="dim small">{tm('add.hiddenVersions', { count: hidden, branch })}</p>{/if}

		{#if choice}
			{#if choice.portalStatus !== 'available' && !choice.inRepository}
				<Alert kind="error" compact>{tm('version.warn.unobtainable', { version: choice.version })}</Alert>
			{:else if choice.portalStatus === 'version_deleted' || choice.portalStatus === 'mod_deleted'}
				<Alert kind="warn" compact>{tm('version.warn.gone', { version: choice.version })}</Alert>
			{/if}
			{#if choice.hashMismatch}
				<Alert kind="warn" compact>{tm('version.warn.hashMismatch', { version: choice.version })}</Alert>
			{/if}
			{#if choice.origin === 'patched'}
				<Alert kind="info" compact>{tm('version.warn.patched', { version: choice.version, from: choice.file?.patchedFrom ?? '' })}</Alert>
			{/if}
			{#if current?.pinned && !isCurrent}
				<Alert kind="warn" compact>{tm('version.warn.pinned', { version: current.version })}</Alert>
			{/if}
			{#if info && !info.redistributable}
				<Alert kind="warn" compact>{tm('version.warn.licence', { licence: info.licenseTitle })}</Alert>
			{/if}
			{#if !isCurrent}
				<div>
					<h4>{current ? tm('version.changelogFrom', { from: current.version, to: choice.version }) : tm('version.changelogOf', { version: choice.version })}</h4>
					<Changelog {entries} {downgrade} maxHeight="180px" />
				</div>
			{/if}
		{/if}
	</div>
	{#snippet footer()}
		<Button onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button
			variant="primary"
			icon={Replace}
			disabled={!choice || isCurrent || (choice.portalStatus !== 'available' && !choice.inRepository)}
			onclick={pick}
		>
			{current ? tm('version.use', { version: choice?.version ?? '' }) : tm('version.add', { version: choice?.version ?? '' })}
		</Button>
	{/snippet}
</Modal>

<style>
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

	.warn-icon {
		display: inline-flex;
		color: var(--c-warn);
	}

	.error {
		color: var(--c-error);
	}

	h4 {
		font-size: var(--fs-sm);
		color: var(--c-heading);
		margin-bottom: var(--sp-1);
	}
</style>
