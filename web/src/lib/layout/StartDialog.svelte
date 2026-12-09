<!--
	Démarrage du serveur : choix de la save à lancer, la dernière lancée proposée par défaut.
	Partagée par la barre supérieure, le tableau de bord et la console (via `startPicker`).
-->
<script lang="ts">
	import { Play } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { formatDate, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import type { Save } from '#lib/mock/types.ts';
	import { Alert, Button, EmptyState, Modal, Select, toast } from '#lib/ui/index.ts';
	import type { SelectOption } from '#lib/ui/types.ts';
	import { startPicker } from './startPicker.svelte.ts';

	let saveId = $state('');
	let starting = $state(false);

	/** Saves de la plus récemment lancée à la plus ancienne (jamais lancées en dernier). */
	const list = $derived([...saves.list].sort((a, b) => (b.lastStarted ?? 0) - (a.lastStarted ?? 0) || a.name.localeCompare(b.name)));
	const selected = $derived(list.find((s) => s.id === saveId));

	// À chaque ouverture : la save active si le serveur en connaît une, sinon la dernière lancée.
	$effect(() => {
		if (!startPicker.open) return;
		untrack(() => {
			const active = list.find((s) => s.id === server.activeSaveId);
			saveId = (active ?? list[0])?.id ?? '';
		});
	});

	function label(s: Save): string {
		const last = s.lastStarted ? t('nav.start.lastStarted', { date: formatDate(s.lastStarted, 'datetime') }) : t('nav.start.neverStarted');
		const state = s.status === 'ready' ? '' : ` · ${t('nav.start.notReady')}`;
		return `${s.name} · ${s.gameVersion} · ${last}${state}`;
	}

	const options = $derived<SelectOption[]>(list.map((s) => ({ value: s.id, label: label(s) })));

	async function start() {
		const target = selected;
		if (!target || target.status !== 'ready') return;
		starting = true;
		toast.info(t('saves.activate.launched', { save: target.name }));
		const ok = await server.activate(target.id);
		starting = false;
		if (!ok) return;
		startPicker.open = false;
		saves.markStarted(target.id);
		toast.success(t('dashboard.control.started'), { title: target.name });
	}
</script>

<Modal bind:open={startPicker.open} title={t('nav.start.title')} icon={Play} size="sm">
	{#if list.length === 0}
		<EmptyState compact icon={Play} title={t('nav.start.noSave')} description={t('nav.start.noSaveText')} />
	{:else}
		<div class="stack">
			<Select label={t('nav.start.save')} bind:value={saveId} {options} />
			{#if selected && selected.status !== 'ready'}
				<Alert kind="warn" compact>{t('nav.start.notReadyText')}</Alert>
			{/if}
		</div>
	{/if}
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (startPicker.open = false)}>{t('common.actions.cancel')}</Button>
		{#if list.length === 0}
			<Button href="/saves" onclick={() => (startPicker.open = false)}>{t('nav.start.goSaves')}</Button>
		{:else}
			<Button variant="confirm" icon={Play} loading={starting} disabled={!selected || selected.status !== 'ready'} onclick={start}>
				{t('common.actions.start')}
			</Button>
		{/if}
	{/snippet}
</Modal>
