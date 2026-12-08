<!--
	Fiche d'un mod du pack : identité, fichier exact (SHA1, CRC), source pour les joueurs,
	statut sur le portail, licence, dépendances, et explication de chaque problème.
-->
<script lang="ts">
	import { Info, Package, Replace, ShieldCheck, X } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import { saveById } from '#lib/mock/core.ts';
	import { parseDependency, type PackRow } from '#lib/mock/modpacks-majs.ts';
	import type { Pack } from '#lib/mock/types.ts';
	import { Alert, Badge, Button, IconButton, KeyValue, Panel } from '#lib/ui/index.ts';
	import type { KeyValueItem } from '#lib/ui/types.ts';
	import { PORTAL_STATUS, SOURCE_STATUS, formatCrc, sourceLabel, tm } from '../labels.ts';
	import { packs } from '../packs.svelte.ts';

	interface Props {
		pack: Pack;
		row: PackRow;
		canEdit: boolean;
		onversion: (name: string) => void;
		onclose: () => void;
	}

	let { pack, row, canEdit, onversion, onclose }: Props = $props();

	let ackBusy = $state(false);

	const deps = $derived((row.file?.dependencies ?? []).map(parseDependency));
	const resolutionSave = $derived(row.resolution ? saveById(row.resolution.saveId) : undefined);
	const crcSave = $derived(row.crcMismatch ? saveById(row.crcMismatch.save) : undefined);

	const items = $derived.by((): KeyValueItem[] => {
		const list: KeyValueItem[] = [
			{ label: t('common.fields.name'), value: row.name, mono: true },
			{ label: t('common.fields.author'), value: row.author },
			{ label: t('common.fields.version'), snippet: versionValue },
			{ label: t('common.fields.source'), snippet: sourceValue, hint: tm(`source.hint.${row.source}`, { from: row.file?.patchedFrom ?? '' }) },
			{ label: tm('detail.mods.portal'), snippet: portalValue },
			{ label: t('common.fields.license'), snippet: licenceValue },
			{ label: t('common.fields.sha1'), value: row.entry.sha1 ?? tm('detail.mods.unresolved'), mono: true },
			{ label: t('common.fields.crc'), value: row.crc !== null ? formatCrc(row.crc) : tm('detail.mods.crcPending'), mono: row.crc !== null },
			{ label: t('common.fields.size'), value: row.size ? formatBytes(row.size) : '—' }
		];
		if (row.file?.factorioVersion) list.push({ label: tm('detail.modInfo.factorio'), value: row.file.factorioVersion, mono: true });
		if (row.file?.addedAt) list.push({ label: tm('detail.modInfo.added'), value: row.file.addedBy ? tm('detail.modInfo.addedBy', { date: formatDate(row.file.addedAt, 'date'), by: row.file.addedBy }) : formatDate(row.file.addedAt, 'date') });
		return list;
	});

	function acknowledge() {
		if (!row.entry.sha1) return;
		ackBusy = true;
		setTimeout(() => {
			if (row.entry.sha1) packs.acknowledge(row.entry.sha1, row.name, row.licenseTitle);
			ackBusy = false;
		}, 400);
	}
</script>

{#snippet versionValue()}
	<span class="inline">
		<span class="mono">{row.entry.version}</span>
		{#if row.entry.pinned}<Badge status="info">{tm('detail.mods.pinned')}</Badge>{/if}
		{#if !row.entry.enabled}<Badge status="neutral">{t('common.status.disabled')}</Badge>{/if}
		{#if row.latest}<Badge status="info">{tm('detail.mods.latestShort', { version: row.latest })}</Badge>{/if}
	</span>
{/snippet}

{#snippet sourceValue()}
	<span class="inline">
		<Badge status={SOURCE_STATUS[row.source]}>{sourceLabel(row.source)}</Badge>
		{#if row.file?.origin === 'patched'}<span class="dim">{tm('detail.modInfo.patchedFrom', { version: row.file.patchedFrom ?? '' })}</span>{/if}
	</span>
{/snippet}

{#snippet portalValue()}
	{#if row.portalStatus}
		<span class="inline">
			<Badge status={PORTAL_STATUS[row.portalStatus]} dot>{t(`common.portalStatus.${row.portalStatus}`)}</Badge>
			{#if row.file}<span class="dim">{tm('detail.modInfo.checked', { when: formatRelative(row.file.portalCheckedAt, clock.now) })}</span>{/if}
		</span>
	{:else}
		<span class="dim">—</span>
	{/if}
{/snippet}

{#snippet licenceValue()}
	<span class="inline">
		{row.licenseTitle}
		{#if row.restrictive}
			<Badge status={row.licenseAck ? 'neutral' : 'warn'}>{tm('detail.mods.restrictive')}</Badge>
			{#if row.licenseAck}<span class="dim">{tm('detail.modInfo.ackBy', { by: row.licenseAck.by, date: formatDate(row.licenseAck.at, 'date') })}</span>{/if}
		{/if}
	</span>
{/snippet}

<Panel title={row.title} subtitle={tm('detail.modInfo.subtitle')} icon={Info}>
	{#snippet actions()}
		{#if canEdit && row.change !== 'removed'}
			<Button size="sm" icon={Replace} onclick={() => onversion(row.name)}>{tm('detail.mods.changeVersion')}</Button>
		{/if}
		<Button size="sm" variant="ghost" icon={Package} href="/mods?q={encodeURIComponent(row.name)}">{tm('detail.mods.inRepository')}</Button>
		<IconButton icon={X} label={t('common.actions.close')} size="sm" onclick={onclose} />
	{/snippet}
	<div class="layout">
		<div class="stack">
			{#if row.file?.summary}<p class="muted">{row.file.summary}</p>{/if}
			<KeyValue {items} columns={2} />
			{#if row.file?.patchNote}
				<Alert kind="info" compact title={tm('detail.modInfo.patchNote')}>{row.file.patchNote}</Alert>
			{/if}
		</div>
		<div class="stack">
			{#if row.source === 'missing'}
				<Alert kind="error" title={tm('detail.issue.missingTitle')}>
					{#if row.resolution}
						{tm(`detail.issue.resolution.${row.resolution.status}`, { version: row.resolution.wantedVersion, proposed: row.resolution.proposedVersion ?? '' })}
					{:else}
						{tm('detail.issue.missingText')}
					{/if}
					{#snippet actions()}
						{#if resolutionSave}<Button size="sm" href="/saves/{resolutionSave.id}">{tm('detail.issue.openAssistant', { save: resolutionSave.name })}</Button>{/if}
					{/snippet}
				</Alert>
			{/if}
			{#if row.portalStatus === 'mod_deleted' || row.portalStatus === 'version_deleted'}
				<Alert kind={row.servable ? 'warn' : 'error'} title={t(`common.portalStatus.${row.portalStatus}`)}>
					{row.servable ? tm('detail.issue.goneServed') : tm('detail.issue.goneNotServed')}
				</Alert>
			{/if}
			{#if row.hashMismatch}
				<Alert kind="warn" title={tm('detail.mods.hashMismatch')}>
					{tm('detail.issue.hashMismatch', { version: row.entry.version })}
					{#snippet actions()}
						<Button size="sm" href="/mods?q={encodeURIComponent(row.name)}">{tm('detail.issue.hashChoice')}</Button>
					{/snippet}
				</Alert>
			{/if}
			{#if row.crcMismatch}
				<Alert kind="error" title={tm('detail.mods.crcMismatch')}>
					{tm('detail.issue.crcMismatch', { save: crcSave?.name ?? '', header: formatCrc(row.crcMismatch.headerCrc), measured: formatCrc(row.crc) })}
				</Alert>
			{/if}
			{#if row.restrictive && !row.licenseAck}
				<Alert kind="warn" title={tm('detail.issue.licenceTitle', { licence: row.licenseTitle })}>
					{tm('detail.issue.licenceText')}
					{#snippet actions()}
						{#if canEdit && row.entry.sha1}
							<Button size="sm" variant="confirm" icon={ShieldCheck} loading={ackBusy} onclick={acknowledge}>{tm('detail.issue.licenceAck')}</Button>
						{/if}
					{/snippet}
				</Alert>
			{/if}
			{#if !row.servable && row.source !== 'missing' && (!row.restrictive || row.licenseAck)}
				<Alert kind="error" title={tm('detail.issue.notServableTitle')}>{tm('detail.issue.notServableText')}</Alert>
			{/if}
			<div class="deps">
				<h4>{tm('detail.modInfo.dependencies')}</h4>
				{#if deps.length}
					<ul role="list">
						{#each deps as dep (dep.name + dep.kind)}
							{@const inPack = packs.draftOf(pack.id).find((m) => m.name === dep.name)}
							<li>
								<Badge status={dep.kind === 'conflict' ? 'error' : dep.kind === 'required' || dep.kind === 'noOrder' ? 'info' : 'neutral'}>{tm(`dependency.${dep.kind}`)}</Badge>
								<span class="mono">{dep.name}{dep.op ? ` ${dep.op} ${dep.version}` : ''}</span>
								{#if inPack}<span class="dim">{tm('detail.modInfo.inPack', { version: inPack.version })}</span>{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<p class="dim">{tm('detail.modInfo.noDependencies')}</p>
				{/if}
			</div>
		</div>
	</div>
</Panel>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
		gap: var(--sp-4);
	}

	@media (max-width: 1100px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}

	.inline {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	h4 {
		font-size: var(--fs-sm);
		color: var(--c-heading);
		margin-bottom: var(--sp-1);
	}

	.deps ul {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		font-size: var(--fs-sm);
	}

	.deps li {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
</style>
