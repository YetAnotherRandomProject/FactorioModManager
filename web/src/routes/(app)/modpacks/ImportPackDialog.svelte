<!-- Import d'un fichier .fmpack : lecture du manifeste, téléchargement des mods manquants. -->
<script lang="ts">
	import { FileUp } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { t } from '#lib/i18n/index.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { Alert, Button, FileDrop, Modal, ProgressBar, toast } from '#lib/ui/index.ts';
	import { tm } from './labels.ts';
	import { packs } from './packs.svelte.ts';

	interface Props {
		open?: boolean;
	}

	let { open = $bindable(false) }: Props = $props();

	let fileName = $state<string | null>(null);
	let busy = $state(false);

	$effect(() => {
		if (open) {
			fileName = null;
			busy = false;
		}
	});

	const job = $derived(fileName ? jobs.items.find((j) => j.target === fileName && j.kind === 'download_mods') : undefined);

	async function onfiles(files: File[]) {
		const file = files[0];
		if (!file) return;
		fileName = file.name;
		busy = true;
		const pack = await packs.importPack(file.name);
		busy = false;
		open = false;
		toast.success(tm('import.done', { name: pack.name, count: 5 }));
		await goto(`/modpacks/${pack.id}`);
	}
</script>

<Modal bind:open title={tm('import.title')} icon={FileUp} size="md" locked={busy}>
	<div class="stack">
		<p class="muted">{tm('import.intro')}</p>
		{#if busy && job}
			<ProgressBar value={job.progress ?? undefined} label={job.step ? t(job.step.key, job.step.params) : tm('import.reading')} status="info" />
		{:else}
			<FileDrop accept=".fmpack,.zip" maxSize={256 * 1024 * 1024} title={tm('import.drop')} hint={tm('import.dropHint')} {onfiles} />
		{/if}
		<Alert kind="info" compact>{tm('import.licenceNote')}</Alert>
	</div>
	{#snippet footer()}
		<Button onclick={() => (open = false)} disabled={busy}>{t('common.actions.close')}</Button>
	{/snippet}
</Modal>
