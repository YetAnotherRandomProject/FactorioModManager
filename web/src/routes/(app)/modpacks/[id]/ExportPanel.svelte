<!--
	Export `.fmpack` d'un pack (GET /packs/{id}/export.fmpack) : manifeste au format 1, qui
	n'embarque jamais de zip hors portail (PLAN.md §7, S32). Le téléchargement est généré
	localement dans le navigateur (aucun appel réseau).
-->
<script lang="ts">
	import { Download, FileDown, Info } from '@lucide/svelte';
	import { formatBytes, t } from '#lib/i18n/index.ts';
	import { buildRows, exportFileName, exportManifest } from '#lib/mock/modpacks-majs.ts';
	import type { Pack } from '#lib/mock/types.ts';
	import { Alert, Badge, Button, CodeBlock, KeyValue, Panel, Toggle, toast } from '#lib/ui/index.ts';
	import { SOURCE_STATUS, sourceLabel, tm } from '../labels.ts';
	import { packs } from '../packs.svelte.ts';

	interface Props {
		pack: Pack;
	}

	let { pack }: Props = $props();

	let includeDisabled = $state(false);
	let busy = $state(false);

	const manifest = $derived(exportManifest(pack, { includeDisabled, includeZips: false }, packs.extraFiles));
	const fileName = $derived(exportFileName(pack));
	const rows = $derived(buildRows(pack, pack.mods, packs.savesOf(pack.id), packs.extraFiles));
	const exported = $derived(rows.filter((r) => includeDisabled || r.entry.enabled));
	const offPortal = $derived(exported.filter((r) => r.source !== 'portal'));
	const dirty = $derived(packs.isDirty(pack.id));

	async function download() {
		busy = true;
		await new Promise((r) => setTimeout(r, 400));
		const blob = new Blob([manifest], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = fileName;
		a.click();
		URL.revokeObjectURL(url);
		busy = false;
		toast.success(tm('export.done', { file: fileName }));
	}
</script>

<div class="grid">
	<Panel title={tm('export.title')} subtitle={tm('export.subtitle')} icon={FileDown}>
		<div class="stack">
			{#if dirty}
				<Alert kind="warn" compact>{tm('export.draftIgnored', { revision: pack.revision })}</Alert>
			{/if}
			<KeyValue
				items={[
					{ label: tm('export.file'), value: fileName, mono: true },
					{ label: tm('list.revision'), value: tm('list.revisionValue', { revision: pack.revision }) },
					{ label: tm('export.modsCount'), value: t('common.units.mods', { count: exported.length }) },
					{ label: tm('export.weight'), value: formatBytes(new Blob([manifest]).size) },
					{ label: tm('export.endpoint'), value: `GET /api/v1/packs/${pack.id}/export.fmpack`, mono: true }
				]}
			/>
			<Toggle bind:checked={includeDisabled} label={tm('export.includeDisabled')} description={tm('export.includeDisabledHint')} />
			<Alert kind="info" compact icon={Info} title={tm('export.zipsTitle')}>{tm('export.zipsText')}</Alert>
			{#if offPortal.length}
				<div>
					<h4>{tm('export.offPortal', { count: offPortal.length })}</h4>
					<ul role="list" class="list">
						{#each offPortal as r (r.name)}
							<li>
								<span class="mono">{r.name} {r.entry.version}</span>
								<Badge status={SOURCE_STATUS[r.source]}>{sourceLabel(r.source)}</Badge>
								<span class="dim small">{tm(`export.offPortalHint.${r.source}`)}</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
			<div>
				<Button variant="primary" icon={Download} loading={busy} onclick={download}>{tm('export.download')}</Button>
			</div>
		</div>
	</Panel>
	<Panel title={tm('export.manifest')} icon={FileDown}>
		<CodeBlock code={manifest} title={fileName} maxHeight="520px" />
	</Panel>
</div>

<style>
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		gap: var(--sp-4);
		align-items: start;
	}

	@media (max-width: 1100px) {
		.grid {
			grid-template-columns: 1fr;
		}
	}

	h4 {
		font-size: var(--fs-sm);
		color: var(--c-heading);
		margin-bottom: var(--sp-1);
	}

	.list {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		font-size: var(--fs-sm);
	}

	.list li {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.small {
		font-size: var(--fs-xs);
	}
</style>
