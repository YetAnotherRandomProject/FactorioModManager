<!-- Renommer une save (nom affiché ; le fichier et l'identifiant ne changent pas). -->
<script lang="ts">
	import { Pencil } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { Button, Modal, TextInput, toast } from '#lib/ui/index.ts';

	interface Props {
		open?: boolean;
		saveId: string;
	}

	let { open = $bindable(false), saveId }: Props = $props();

	let name = $state('');
	const save = $derived(saves.get(saveId));
	const clean = $derived(name.trim());
	const error = $derived(clean.length > 80 ? t('saves.rename.tooLong') : null);

	$effect(() => {
		if (open) name = save?.name ?? '';
	});

	function confirm() {
		if (!save || !clean || error || clean === save.name) return;
		saves.rename(save.id, clean);
		open = false;
		toast.success(t('saves.rename.done', { save: clean }));
	}
</script>

{#if save}
	<Modal bind:open title={t('saves.rename.title', { save: save.name })} icon={Pencil} size="sm">
		<form
			onsubmit={(e) => {
				e.preventDefault();
				confirm();
			}}
		>
			<TextInput bind:value={name} label={t('saves.rename.name')} hint={t('saves.rename.hint')} {error} required />
		</form>
		{#snippet footer()}
			<Button variant="ghost" onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
			<Button variant="primary" icon={Pencil} disabled={!clean || !!error || clean === save.name} onclick={confirm}>
				{t('saves.rename.confirm')}
			</Button>
		{/snippet}
	</Modal>
{/if}
