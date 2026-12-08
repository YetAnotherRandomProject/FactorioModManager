<!--
	Suppression d'une save (PLAN.md §3.10) : refusée pour la save active ; le dossier de la save est
	supprimé avec ses autosaves et ses sauvegardes (manuelles, planifiées, de sécurité).
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { formatBytes, t } from '#lib/i18n/index.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { latency } from '#lib/mock/util.ts';
	import { Alert, ConfirmDialog, toast } from '#lib/ui/index.ts';

	interface Props {
		open?: boolean;
		saveId: string;
		/** Page vers laquelle revenir après la suppression (depuis le détail). */
		redirect?: string;
	}

	let { open = $bindable(false), saveId, redirect }: Props = $props();

	const save = $derived(saves.get(saveId));
	/** Sauvegardes hors autosaves (celles-ci sont annoncées par le texte principal). */
	const files = $derived(save ? saves.filesFor(save.id).filter((f) => f.kind !== 'autosave') : []);
	const kept = $derived(files.filter((f) => f.kept).length);
	const total = $derived(files.reduce((sum, f) => sum + f.size, 0));

	async function confirm() {
		if (!save) return;
		const name = save.name;
		await latency(400, 800);
		saves.delete(save.id);
		toast.success(t('saves.delete.done', { save: name }));
		if (redirect) await goto(redirect);
	}
</script>

{#if save}
	<ConfirmDialog
		bind:open
		title={t('saves.delete.title', { save: save.name })}
		variant="danger"
		confirmLabel={t('saves.delete.confirm')}
		requireText={save.slug}
		irreversible
		onconfirm={confirm}
	>
		<p>{t('saves.delete.text')}</p>
		<p class="dim">{t('saves.delete.files', { count: files.length, size: formatBytes(total) })}</p>
		{#if kept}
			<Alert kind="warn" compact>{t('saves.delete.kept', { count: kept })} {t('saves.delete.downloadFirst')}</Alert>
		{/if}
	</ConfirmDialog>
{/if}
