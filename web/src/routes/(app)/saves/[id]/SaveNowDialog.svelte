<!--
	Sauvegarde manuelle d'une save : `/server-save <nom>` par RCON si la partie tourne (sans
	interrompre les joueurs), sinon copie du fichier. Nom de fichier proposé, note, conservation.
-->
<script lang="ts">
	import { Save as SaveIcon } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { SAVE_NAME_RE, saveFileName } from '#lib/mock/saves.ts';
	import { Alert, Button, Checkbox, Modal, TextInput, Textarea, toast } from '#lib/ui/index.ts';

	interface Props {
		open?: boolean;
		saveId: string;
	}

	let { open = $bindable(false), saveId }: Props = $props();

	let name = $state('');
	let note = $state('');
	let keep = $state(false);
	let busy = $state(false);

	const save = $derived(saves.get(saveId));
	const hot = $derived(!!save && saves.isActive(save) && server.isRunning);
	const clean = $derived(name.trim().replace(/\.zip$/i, ''));
	const taken = $derived(!!save && saves.filesFor(save.id).some((f) => f.file === `${clean}.zip`));
	const error = $derived(
		clean === '' ? null : !SAVE_NAME_RE.test(clean) ? t('saves.files.now.nameInvalid') : taken ? t('saves.files.now.nameTaken') : null
	);

	$effect(() => {
		if (open) {
			name = saveFileName(save?.slug ?? 'save', Date.now()).replace(/\.zip$/, '');
			note = '';
			keep = false;
		}
	});

	async function confirm() {
		if (!save || error || !clean) return;
		busy = true;
		open = false;
		toast.info(t('saves.files.now.started', { save: save.name }));
		const file = await saves.saveNow(save.id, clean, note, keep);
		busy = false;
		if (file) toast.success(t('saves.files.now.done', { file: file.file }));
		else toast.error(t('saves.files.now.failed'));
	}
</script>

{#if save}
	<Modal bind:open title={t('saves.files.now.title', { save: save.name })} icon={SaveIcon} size="md">
		<div class="stack">
			<Alert kind="info" compact>{hot ? t('saves.files.now.hot') : t('saves.files.now.cold')}</Alert>
			<TextInput bind:value={name} label={t('saves.files.now.name')} hint={t('saves.files.now.nameHint')} {error} mono required />
			<Textarea bind:value={note} label={t('saves.files.now.note')} placeholder={t('saves.files.now.notePlaceholder')} rows={2} maxlength={200} />
			<Checkbox bind:checked={keep} label={t('saves.files.now.keep')} />
		</div>
		{#snippet footer()}
			<Button variant="ghost" onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
			<Button variant="primary" icon={SaveIcon} loading={busy} disabled={!clean || !!error || !!(hot && server.busyJob)} onclick={confirm}>
				{t('saves.files.now.confirm')}
			</Button>
		{/snippet}
	</Modal>
{/if}
