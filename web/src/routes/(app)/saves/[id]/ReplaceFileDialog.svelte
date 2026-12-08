<!--
	Remplacement du fichier d'une save (PLAN.md §3.10) : partie arrêtée exigée si c'est la save
	active, copie `pre_replace`, nouvelle analyse, diff avec le pack actuel, puis mise à jour du
	pack figé ou conservation du pack.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { untrack } from 'svelte';
	import { FileArchive, FileUp } from '@lucide/svelte';
	import { formatBytes, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { MAX_SAVE_BYTES, replaceDiff } from '#lib/mock/saves.ts';
	import { latency } from '#lib/mock/util.ts';
	import { Alert, Button, Diff, FileDrop, Modal, Spinner, toast } from '#lib/ui/index.ts';
	import type { DiffItem } from '#lib/ui/types.ts';

	interface Props {
		open?: boolean;
		saveId: string;
	}

	let { open = $bindable(false), saveId }: Props = $props();

	let step = $state<'pick' | 'analyzing' | 'diff'>('pick');
	let file = $state<File | null>(null);
	let applying = $state(false);

	const save = $derived(saves.get(saveId));
	const pack = $derived(saves.pack(save?.packId));
	const running = $derived(!!save && saves.isActive(save) && server.isRunning);
	const diff = $derived<DiffItem[]>(
		(mode.live ? (saves.replacePreview ?? []) : replaceDiff(pack)).map((d) => ({
			kind: d.from === null ? 'added' : d.to === null ? 'removed' : 'changed',
			label: d.name,
			from: d.from,
			to: d.to
		}))
	);

	$effect(() => {
		if (!open) return;
		untrack(() => {
			if (step !== 'analyzing') {
				step = 'pick';
				file = null;
			}
		});
	});

	async function send() {
		if (!file || running) return;
		step = 'analyzing';
		const ok = await saves.replaceFile(saveId, file);
		if (!ok) {
			step = 'pick';
			toast.error(t('saves.replace.failed'));
			return;
		}
		step = 'diff';
		toast.info(t('saves.replace.analyzed'), mode.live ? undefined : { title: t('saves.replace.preReplaceMade') });
	}

	async function finish(update: boolean) {
		applying = true;
		await latency(300, 600);
		saves.applyReplaceDiff(saveId, update);
		applying = false;
		open = false;
		if (mode.live) {
			if (update) toast.success(t('saves.replace.applied', { save: save?.name ?? '' }));
			return;
		}
		toast.success(update ? t('saves.replace.packUpdated', { pack: pack?.name ?? '' }) : t('saves.replace.packKept'));
	}
</script>

<Modal bind:open title={t('saves.replace.title', { save: save?.name ?? '' })} icon={FileUp} size="lg" locked={step === 'analyzing'}>
	{#if save}
		<div class="stack">
			{#if step === 'pick'}
				<p>{t('saves.replace.intro')}</p>
				{#if running}
					<Alert kind="error" title={t('saves.replace.runningTitle')}>{t('saves.replace.runningText')}</Alert>
				{/if}
				{#if file}
					<Alert kind="info" icon={FileArchive} compact>{t('saves.replace.chosen', { file: file.name, size: formatBytes(file.size) })}</Alert>
				{/if}
				<FileDrop accept=".zip" maxSize={MAX_SAVE_BYTES} compact icon={FileArchive} disabled={running} title={t('saves.upload.dropTitle')} onfiles={(f) => (file = f[0] ?? null)} />
				<p class="dim small">{t('saves.replace.slugKept', { slug: save.slug })}</p>
			{:else if step === 'analyzing'}
				<div class="center"><Spinner label={t('saves.replace.analyzing')} /></div>
			{:else}
				<p>{mode.live ? t('saves.replace.diffIntroLive') : t('saves.replace.diffIntro', { pack: pack?.name ?? '' })}</p>
				{#if diff.length}
					<Diff items={diff} />
				{:else}
					<Alert kind="ok" compact>{t('saves.replace.noDiff')}</Alert>
				{/if}
				{#if mode.live}
					<Alert kind="info" compact>{t('saves.replace.liveBackup')}</Alert>
				{/if}
				{#if pack?.kind === 'shared'}
					<Alert kind="warn" compact>{t('saves.replace.sharedPack')}</Alert>
				{/if}
			{/if}
		</div>
	{/if}
	{#snippet footer()}
		{#if step === 'diff' && mode.live}
			<Button variant="ghost" loading={applying} onclick={() => finish(false)}>{t('common.actions.cancel')}</Button>
			<Button variant="confirm" loading={applying} onclick={() => finish(true)}>{t('saves.replace.apply')}</Button>
		{:else if step === 'diff'}
			<Button variant="ghost" loading={applying} onclick={() => finish(false)}>{t('saves.replace.keepPack')}</Button>
			<Button variant="confirm" loading={applying} disabled={pack?.kind !== 'frozen'} onclick={() => finish(true)}>{t('saves.replace.updatePack')}</Button>
		{:else}
			<Button variant="ghost" disabled={step === 'analyzing'} onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
			<Button variant="primary" icon={FileUp} disabled={!file || running || step === 'analyzing'} onclick={send}>{t('saves.replace.send')}</Button>
		{/if}
	{/snippet}
</Modal>

<style>
	.center {
		display: flex;
		justify-content: center;
		padding: var(--sp-6);
	}

	.small {
		font-size: var(--fs-xs);
		margin: 0;
	}
</style>
