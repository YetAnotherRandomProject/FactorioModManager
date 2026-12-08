<!--
	Dépôt de mods : mods demandés par l'assistant d'analyse des saves (`save_resolutions`) et pas
	encore résolus : introuvable, version voisine, hash ou CRC différent, téléchargement en cours.
-->
<script lang="ts">
	import { CircleCheck, ClipboardList, Download, ExternalLink, FileQuestion, GitCompare, TriangleAlert, Upload } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { saveById } from '#lib/mock/core.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { SaveResolution } from '#lib/mock/types.ts';
	import { Badge, Button, EmptyState, Panel, ProgressBar } from '#lib/ui/index.ts';
	import type { Status } from '#lib/ui/types.ts';
	import { repository } from './repository.svelte.ts';

	interface Props {
		onprovide: (name: string, version: string) => void;
		onselect: (sha1: string) => void;
	}

	let { onprovide, onselect }: Props = $props();

	const canManage = $derived(session.can('game.manage'));

	const rows = $derived(
		repository.requests.map((r) => {
			const save = saveById(r.saveId);
			const job = r.status === 'downloading' ? jobs.items.find((j) => j.kind === 'download_mods' && j.target === save?.name) : undefined;
			return { r, save, job };
		})
	);
	const openCount = $derived(rows.filter(({ r, job }) => r.status !== 'provided' && job?.status !== 'done').length);

	function statusOf(r: SaveResolution): Status {
		switch (r.status) {
			case 'mod_deleted':
			case 'version_deleted':
				return 'error';
			case 'downloading':
				return 'info';
			case 'provided':
				return 'ok';
			default:
				return 'warn';
		}
	}

	function iconOf(r: SaveResolution) {
		switch (r.status) {
			case 'mod_deleted':
			case 'version_deleted':
				return FileQuestion;
			case 'downloading':
				return Download;
			case 'provided':
				return CircleCheck;
			case 'crc_mismatch':
			case 'hash_mismatch':
				return GitCompare;
			default:
				return TriangleAlert;
		}
	}
</script>

<Panel title={t('mods-joueurs.mods.requests.title')} subtitle={t('mods-joueurs.mods.requests.subtitle')} icon={ClipboardList} inset>
	{#snippet actions()}
		<Badge status={openCount ? 'warn' : 'ok'}>{t('mods-joueurs.mods.requests.open', { count: openCount })}</Badge>
	{/snippet}
	{#if rows.length === 0}
		<EmptyState compact icon={CircleCheck} title={t('mods-joueurs.mods.requests.empty')} />
	{:else}
		<ul class="list" role="list">
			{#each rows as { r, save, job } (r.saveId + r.name)}
				{@const Icon = iconOf(r)}
				{@const done = r.status === 'provided' || job?.status === 'done'}
				<li class="item">
					<span class="icon {done ? 'ok' : statusOf(r)}"><Icon size={15} aria-hidden="true" /></span>
					<span class="what">
						<strong>{r.name}</strong>
						<span class="mono">{r.wantedVersion}</span>
						<span class="muted">
							{t('mods-joueurs.mods.requests.forSave', { save: save?.name ?? r.saveId })}
						</span>
					</span>
					<span class="status">
						{#if done}
							<Badge status="ok">{t(r.status === 'provided' ? 'mods-joueurs.mods.requests.status.provided' : 'mods-joueurs.mods.requests.status.downloaded')}</Badge>
						{:else if r.status === 'downloading' && job && job.status === 'running'}
							<span class="progress"><ProgressBar value={job.progress ?? undefined} size="sm" label={t('mods-joueurs.mods.requests.status.downloading')} /></span>
						{:else}
							<Badge status={statusOf(r)}>
								{t(`mods-joueurs.mods.requests.status.${r.status}`, {
									version: r.proposedVersion ?? '',
									source: r.proposedSource ? t(`mods-joueurs.mods.requests.proposedSource.${r.proposedSource}`) : ''
								})}
							</Badge>
						{/if}
					</span>
					<span class="actions">
						{#if !done && (r.status === 'version_deleted' || r.status === 'mod_deleted') && canManage}
							<Button size="sm" variant="primary" icon={Upload} onclick={() => onprovide(r.name, r.wantedVersion)}>
								{t('mods-joueurs.mods.requests.provide')}
							</Button>
						{/if}
						{#if r.sha1 && repository.get(r.sha1)}
							<Button size="sm" variant="ghost" onclick={() => r.sha1 && onselect(r.sha1)}>{t('mods-joueurs.mods.requests.showFile')}</Button>
						{/if}
						{#if save}
							<Button size="sm" variant="ghost" iconRight={ExternalLink} href="/saves/{save.slug}">{t('mods-joueurs.mods.requests.openAnalysis')}</Button>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</Panel>

<style>
	.list {
		margin: 0;
		padding: 0;
	}

	.item {
		display: grid;
		grid-template-columns: auto minmax(0, 1.2fr) minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--sp-3);
		min-height: var(--row-h);
		padding: var(--sp-1) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
	}

	.item:nth-child(odd) {
		background: var(--c-row-alt);
	}

	.icon {
		display: inline-flex;
	}

	.icon.ok {
		color: var(--c-ok);
	}

	.icon.warn {
		color: var(--c-warn);
	}

	.icon.error {
		color: var(--c-error);
	}

	.icon.info {
		color: var(--c-info);
	}

	.what {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--sp-2);
		min-width: 0;
	}

	.muted {
		font-size: var(--fs-sm);
	}

	.progress {
		display: block;
		max-width: 260px;
	}

	.actions {
		display: flex;
		gap: var(--sp-1);
		justify-content: flex-end;
		flex-wrap: wrap;
	}

	@media (max-width: 900px) {
		.item {
			grid-template-columns: auto 1fr;
		}

		.status,
		.actions {
			grid-column: 2;
			justify-content: flex-start;
		}
	}
</style>
