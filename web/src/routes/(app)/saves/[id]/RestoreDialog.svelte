<!--
	Restauration d'une autosave ou d'une sauvegarde de la save : aperçu des différences avec l'état
	actuel (fichier, date de la carte, version du jeu, révision du pack), partie arrêtée exigée
	pour la save active. Le fichier actuel est d'abord gardé en sauvegarde de sécurité.
-->
<script lang="ts">
	import { ArchiveRestore } from '@lucide/svelte';
	import { formatBytes, formatDate, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { Alert, Button, Diff, Modal, toast } from '#lib/ui/index.ts';
	import type { DiffItem } from '#lib/ui/types.ts';

	interface Props {
		open?: boolean;
		fileId: string;
	}

	let { open = $bindable(false), fileId }: Props = $props();

	let restoring = $state(false);

	const file = $derived(saves.file(fileId));
	const save = $derived(saves.get(file?.saveId));
	const pack = $derived(saves.pack(save?.packId));
	const running = $derived(!!save && saves.isActive(save) && server.isRunning);
	const newestAutosave = $derived(save ? saves.filesFor(save.id, 'autosave')[0] : undefined);
	const currentAt = $derived(save ? Math.max(save.lastStarted ?? save.createdAt, newestAutosave?.createdAt ?? 0) : 0);

	const items = $derived<DiffItem[]>(
		file && save
			? [
					{ kind: 'changed', label: t('saves.restore.file'), from: `${save.slug}.zip`, to: file.file },
					{ kind: 'changed', label: t('saves.restore.date'), from: formatDate(currentAt), to: formatDate(file.createdAt) },
					{ kind: save.gameVersion === file.gameVersion ? 'same' : 'changed', label: t('saves.restore.gameVersion'), from: save.gameVersion, to: file.gameVersion },
					{
						kind: (pack?.revision ?? 0) === file.packRevision ? 'same' : 'changed',
						label: t('saves.restore.packRevision'),
						from: `rev ${pack?.revision ?? '—'}`,
						to: `rev ${file.packRevision}`
					}
				]
			: []
	);

	async function restore() {
		if (!file || !save || running) return;
		const name = save.name;
		const fileName = file.file;
		restoring = true;
		open = false;
		toast.info(t('saves.restore.started', { file: fileName }));
		const ok = await saves.restoreFile(file.id);
		restoring = false;
		if (ok) toast.success(t('saves.restore.done', { save: name, file: fileName }), { title: t('saves.restore.preRestoreMade') });
		else toast.error(t('saves.restore.failed'));
	}
</script>

<Modal bind:open title={t('saves.restore.title', { file: file?.file ?? '' })} icon={ArchiveRestore} size="lg" tone="warn">
	{#if file && save}
		<div class="stack">
			<p>
				{t('saves.restore.intro', {
					date: formatDate(file.createdAt),
					kind: file.reason ? t(`saves.files.reason.${file.reason}`) : t(`saves.files.kind.${file.kind}`),
					size: formatBytes(file.size)
				})}
			</p>
			{#if running}
				<Alert kind="error" title={t('saves.restore.runningTitle')}>{t('saves.restore.runningText')}</Alert>
			{/if}
			<Diff {items} showSame />
			{#if pack && pack.revision !== file.packRevision}
				<Alert kind="warn" compact>{t('saves.restore.packNote', { current: pack.revision, revision: file.packRevision })}</Alert>
			{/if}
			{#if file.kind === 'autosave'}
				<p class="dim small">{t('saves.restore.autosaveNote')}</p>
			{/if}
			<Alert kind="info" compact>{t('saves.restore.preRestore')}</Alert>
		</div>
	{/if}
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="primary" icon={ArchiveRestore} loading={restoring} disabled={running || !file || file.status !== 'ok'} onclick={restore}>
			{t('common.actions.restore')}
		</Button>
	{/snippet}
</Modal>

<style>
	.small {
		font-size: var(--fs-xs);
		margin: 0;
	}
</style>
