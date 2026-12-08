<!-- Création d'un modpack partagé, vide ou copié d'un autre (aussi utilisé pour « Dupliquer »). -->
<script lang="ts">
	import { Boxes } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { BRANCHES } from '#lib/mock/core.ts';
	import type { Pack } from '#lib/mock/types.ts';
	import { Alert, Button, Modal, Select, TextInput, Textarea, toast } from '#lib/ui/index.ts';
	import { tm } from './labels.ts';
	import { packs } from './packs.svelte.ts';

	interface Props {
		open?: boolean;
		/** Pack à copier (duplication). */
		copyFrom?: string | null;
		oncreated?: (pack: Pack) => void;
	}

	let { open = $bindable(false), copyFrom = null, oncreated }: Props = $props();

	let name = $state('');
	let description = $state('');
	let branch = $state('2.1');
	let source = $state('');
	let busy = $state(false);
	let touched = $state(false);

	$effect(() => {
		if (!open) return;
		const from = packs.get(copyFrom ?? undefined);
		name = from ? tm('create.copyName', { name: from.name }) : '';
		description = from?.description ?? '';
		branch = from?.branch ?? BRANCHES[0].branch;
		source = from?.id ?? '';
		touched = false;
		busy = false;
	});

	const sourcePack = $derived(packs.get(source || undefined));
	const branchOptions = $derived(BRANCHES.map((b) => ({ value: b.branch, label: tm('create.branchOption', { branch: b.branch }) })));
	const sourceOptions = $derived([
		{ value: '', label: tm('create.empty') },
		...packs.packs.map((p) => ({ value: p.id, label: tm('create.copyOption', { name: p.name, branch: p.branch, count: p.mods.length }) }))
	]);

	const nameError = $derived.by(() => {
		const n = name.trim();
		if (!n) return touched ? t('common.ui.required') : null;
		if (packs.packs.some((p) => p.name.toLowerCase() === n.toLowerCase())) return tm('create.nameTaken');
		return null;
	});

	$effect(() => {
		if (sourcePack) branch = sourcePack.branch;
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		touched = true;
		if (!name.trim() || nameError) return;
		busy = true;
		const pack = await packs.create({ name, description, branch, copyFrom: source || null });
		busy = false;
		open = false;
		toast.success(tm('create.done', { name: pack.name }));
		oncreated?.(pack);
	}
</script>

<Modal bind:open title={copyFrom ? tm('create.duplicateTitle') : tm('create.title')} icon={Boxes} size="md" locked={busy}>
	<form id="create-pack" class="stack" onsubmit={submit}>
		<TextInput label={t('common.fields.name')} bind:value={name} required maxlength={80} error={nameError} onblur={() => (touched = true)} />
		<Textarea label={t('common.fields.description')} bind:value={description} rows={2} optional maxlength={300} />
		<Select label={tm('create.source')} options={sourceOptions} bind:value={source} hint={tm('create.sourceHint')} />
		<Select label={t('common.fields.branch')} options={branchOptions} bind:value={branch} disabled={!!sourcePack} hint={sourcePack ? tm('create.branchLocked') : tm('create.branchHint')} />
		<Alert kind="info" compact>{tm('create.sharedNote')}</Alert>
	</form>
	{#snippet footer()}
		<Button onclick={() => (open = false)} disabled={busy}>{t('common.actions.cancel')}</Button>
		<Button variant="primary" type="submit" form="create-pack" loading={busy}>{t('common.actions.create')}</Button>
	{/snippet}
</Modal>
