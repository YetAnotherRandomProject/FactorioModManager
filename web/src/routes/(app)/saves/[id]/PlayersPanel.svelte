<!--
	Détail d'une save : connexion des joueurs (PLAN.md §4.4). La save elle-même n'est jamais
	distribuée (le jeu transmet la carte à la connexion) ; seuls les mods de la partie en cours
	sont proposés au mod manager de bureau : état, version du jeu requise, licences des fichiers
	servis par le serveur, lien `fmm://join` et page `/join`.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { Scale, Users } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { SERVER, modFile } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { installFor, joinLink, joinShortLink, serveReason } from '#lib/mock/saves.ts';
	import type { ModFile, Save } from '#lib/mock/types.ts';
	import { Alert, Badge, CodeBlock, Panel, Tooltip } from '#lib/ui/index.ts';

	interface Props {
		save: Save;
	}

	let { save }: Props = $props();

	const pack = $derived(saves.pack(save.packId));
	const active = $derived(saves.isActive(save));
	const current = $derived(active && server.isRunning);
	const install = $derived(installFor(save.branch, save.gameVersion));

	/** Fichiers que le serveur servira lui-même (hors portail). */
	const served = $derived(
		(pack?.mods ?? [])
			.filter((m) => m.enabled)
			.map((m) => modFile(m.name, m.version))
			.filter((f): f is ModFile => !!f && serveReason(f) !== null)
	);
	/** Licences restrictives sur des fichiers du pack (servis ou non). */
	const restricted = $derived(
		(pack?.mods ?? [])
			.filter((m) => m.enabled)
			.map((m) => modFile(m.name, m.version))
			.filter((f): f is ModFile => !!f && !f.redistributable)
	);
</script>

<Panel title={t('saves.players.title')} icon={Users}>
	<div class="stack">
		<div class="state">
			{#if current}
				<Badge status="ok" solid>{t('saves.players.current')}</Badge>
				<span class="small">{t('saves.players.currentText')}</span>
			{:else}
				<Badge status="neutral">{t('saves.players.notCurrent')}</Badge>
				<span class="dim small">{active ? t('saves.players.activeStopped') : t('saves.players.notActive')}</span>
			{/if}
		</div>

		<p class="dim small">{t('saves.players.mapNote')}</p>

		<p class="small">
			{t('saves.players.version', { version: install?.version ?? save.gameVersion })}
		</p>

		{#if served.length}
			<div class="stack-sm">
				<span class="label">{t('saves.players.served', { count: served.length })}</span>
				<div class="mods">
					{#each served as file (file.sha1)}
						<Tooltip text={t(`saves.mods.source.reason.${serveReason(file) ?? 'patched'}`)}>
							<Badge status={file.servePublic ? 'info' : 'error'}>{file.name} {file.version}</Badge>
						</Tooltip>
					{/each}
				</div>
			</div>
		{/if}

		{#each restricted as file (file.sha1)}
			<Alert kind={file.servePublic && !file.licenseAck ? 'warn' : 'info'} icon={Scale} compact>
				{#if !file.servePublic}
					{t('saves.players.licenseNotServed', { mod: file.name, license: file.licenseTitle })}
				{:else if file.licenseAck}
					{t('saves.players.licenseAcked', { mod: file.name, license: file.licenseTitle, by: file.licenseAck.by })}
				{:else}
					{t('saves.players.licenseNotAcked', { mod: file.name, license: file.licenseTitle })}
				{/if}
			</Alert>
		{/each}

		<CodeBlock code={joinLink()} title={t('saves.players.joinLink')} />
		<p class="dim small">
			{#if !mode.live}
				{t('saves.players.shortLink', { link: joinShortLink() })}
				<br />
			{/if}
			{t('saves.players.joinPage', { url: mode.live ? `${SERVER.publicUrl}/api/public/modpack` : `${SERVER.publicUrl}/join` })}
		</p>
		{#if !mode.live && SERVER.publicUrl.startsWith('http:')}
			<Alert kind="warn" compact>{t('saves.players.http')}</Alert>
		{/if}
		{#if !current}
			<p class="dim small">{t('saves.players.linkTargetsCurrent', { save: server.activeSave?.name ?? '—' })}</p>
		{/if}
	</div>
</Panel>

<style>
	.state {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.stack-sm {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}

	.mods {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-1);
	}

	.label {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--c-text-muted);
	}

	.small {
		font-size: var(--fs-xs);
		margin: 0;
	}
</style>
