<!--
	Détail d'une save : `mod-settings.dat` (PLAN.md §3.1 étape 10). Téléverser, télécharger,
	supprimer ; proposition tirée de l'en-tête et vérifiée par `--sync-mods`, affichée en diff
	et appliquée seulement après validation, avec une copie `pre_mods`.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { Download, FileCog, SlidersHorizontal, Trash2, Wand } from '@lucide/svelte';
	import ModSettingsEditor from './ModSettingsEditor.svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatRelative, shortHash, t } from '#lib/i18n/index.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { MAX_SETTINGS_BYTES, currentSettingValue, startupSettings } from '#lib/mock/saves.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { Save } from '#lib/mock/types.ts';
	import { latency } from '#lib/mock/util.ts';
	import { Alert, Button, ConfirmDialog, Diff, FileDrop, KeyValue, Modal, Panel, toast } from '#lib/ui/index.ts';
	import type { DiffItem, KeyValueItem } from '#lib/ui/types.ts';

	interface Props {
		save: Save;
	}

	let { save }: Props = $props();

	let deleteOpen = $state(false);
	let proposing = $state(false);
	let proposalOpen = $state(false);
	let applying = $state(false);
	let editorOpen = $state(false);

	const meta = $derived(saves.settingsMeta[save.id]);
	const canManage = $derived(session.can('game.manage'));
	const running = $derived(saves.isActive(save) && server.isRunning);
	const pack = $derived(saves.pack(save.packId));
	const names = $derived(pack?.mods.filter((m) => m.enabled).map((m) => m.name) ?? []);
	const settings = $derived(startupSettings(names));

	const proposal = $derived<DiffItem[]>(
		settings.map((s) => {
			const current = currentSettingValue(save, s);
			const from = current ?? s.def;
			return {
				kind: from === s.header ? 'same' : 'changed',
				label: `${s.mod} · ${s.key}`,
				from: current === null ? `${s.def} (${t('saves.settings.default')})` : current,
				to: s.header
			};
		})
	);
	const proposalChanges = $derived(proposal.filter((p) => p.kind !== 'same').length);

	const items = $derived<KeyValueItem[]>(
		meta && save.settingsSha1
			? [
					{ label: t('common.fields.sha1'), value: shortHash(save.settingsSha1, 12), mono: true },
					{ label: t('common.fields.size'), value: formatBytes(meta.size) },
					{ label: t('saves.settings.source'), value: t(`saves.settings.sourceKind.${meta.source}`) },
					{ label: t('common.fields.updatedAt'), value: `${formatRelative(meta.at, clock.now)}${meta.by ? ` · ${meta.by}` : ''}` }
				]
			: []
	);

	function upload(files: File[]) {
		const file = files[0];
		if (!file) return;
		const had = !!save.settingsSha1;
		saves.uploadModSettings(save.id, file, 'upload');
		toast.success(t('saves.settings.uploaded', { file: file.name }), { title: had && !mode.live ? t('saves.settings.backupMade') : undefined });
	}

	async function download() {
		if (mode.live) {
			window.location.href = `/api/saves/${save.id}/mod-settings`;
			return;
		}
		await latency(200, 400);
		toast.info(t('saves.settings.downloadStarted', { file: `${save.slug}-mod-settings.dat` }));
	}

	async function remove() {
		await latency(300, 600);
		saves.deleteModSettings(save.id);
		toast.success(t('saves.settings.deleted'), mode.live ? undefined : { title: t('saves.settings.backupMade') });
	}

	async function propose() {
		proposing = true;
		const job = jobs.simulate('analyze_save', {
			target: save.name,
			durationMs: 3000,
			steps: [{ key: 'saves.steps.readingTree' }, { key: 'saves.steps.checkInstance' }, { key: 'saves.steps.syncMods' }]
		});
		await job.done;
		proposing = false;
		proposalOpen = true;
	}

	async function applyProposal() {
		applying = true;
		await latency(400, 800);
		if (!save.settingsSha1) saves.addSafety(save.id, 'pre_mods');
		saves.uploadModSettings(save.id, { name: 'mod-settings.dat', size: 3.2 * 1024 }, 'sync');
		applying = false;
		proposalOpen = false;
		toast.success(t('saves.settings.proposalApplied', { count: proposalChanges }), { title: t('saves.settings.backupMade') });
	}
</script>

<Panel title={t('saves.settings.title')} icon={FileCog} subtitle="mod-settings.dat">
	<div class="stack">
		{#if save.settingsSha1 && meta}
			<KeyValue {items} columns={1} labelWidth="35%" />
		{:else if save.settingsSha1}
			<p class="mono">{shortHash(save.settingsSha1, 12)}</p>
		{:else if !mode.live}
			<Alert kind="warn" title={t('saves.settings.noneTitle')}>{t('saves.settings.noneText')}</Alert>
		{/if}

		{#if running}
			<Alert kind="info" compact>{t('saves.settings.nextStart')}</Alert>
		{/if}

		{#if mode.live}
			<div class="row">
				<Button size="sm" variant="primary" icon={SlidersHorizontal} onclick={() => (editorOpen = true)}>{t('mod-settings.editor.open')}</Button>
			</div>
		{/if}

		{#if canManage}
			<FileDrop accept=".dat" maxSize={MAX_SETTINGS_BYTES} compact icon={FileCog} title={save.settingsSha1 ? t('saves.settings.replace') : t('saves.settings.drop')} onfiles={upload} />
			<div class="row">
				{#if !mode.live}
					<Button size="sm" icon={Wand} loading={proposing} disabled={settings.length === 0} onclick={propose}>{t('saves.settings.propose')}</Button>
				{/if}
				{#if save.settingsSha1}
					<Button size="sm" icon={Download} onclick={download}>{t('common.actions.download')}</Button>
					<span class="spacer"></span>
					{#if !mode.live || meta?.source === 'upload'}
						<Button size="sm" variant="danger" icon={Trash2} onclick={() => (deleteOpen = true)}>{t('common.actions.delete')}</Button>
					{/if}
				{/if}
			</div>
		{:else if save.settingsSha1}
			<div class="row"><Button size="sm" icon={Download} onclick={download}>{t('common.actions.download')}</Button></div>
		{/if}
		{#if mode.live}
			<p class="dim small">{t('saves.settings.liveHint')}</p>
		{:else if settings.length === 0}
			<p class="dim small">{t('saves.settings.noStartup')}</p>
		{/if}
	</div>
</Panel>

{#if mode.live}
	<ModSettingsEditor bind:open={editorOpen} saveId={save.id} canEdit={canManage} />
{/if}

<ConfirmDialog bind:open={deleteOpen} title={t('saves.settings.deleteTitle')} variant="danger" confirmLabel={t('common.actions.delete')} onconfirm={remove}>
	{#if mode.live}
		<p>{t('saves.settings.liveDeleteText')}</p>
	{:else}
		<p>{t('saves.settings.deleteText')}</p>
		<Alert kind="warn" compact>{t('saves.settings.noneText')}</Alert>
	{/if}
</ConfirmDialog>

<Modal bind:open={proposalOpen} title={t('saves.settings.proposalTitle')} icon={Wand} size="lg">
	<div class="stack">
		<p>{t('saves.settings.proposalText')}</p>
		<Diff items={proposal} maxHeight="320px" />
		{#if proposalChanges === 0}
			<Alert kind="ok" compact>{t('saves.settings.proposalSame')}</Alert>
		{/if}
		<Alert kind="info" compact>{t('saves.settings.proposalRuntime')}</Alert>
		<p class="dim small">{t('saves.settings.proposalBackup')}</p>
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (proposalOpen = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="confirm" loading={applying} disabled={proposalChanges === 0 && !!save.settingsSha1} onclick={applyProposal}>
			{t('saves.settings.applyProposal')}
		</Button>
	{/snippet}
</Modal>

<style>
	.small {
		font-size: var(--fs-xs);
		margin: 0;
	}
</style>
