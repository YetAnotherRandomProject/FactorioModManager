<!--
	Détail d'une save : pack lié (figé ou partagé), révision, saves qui le partagent, lien vers
	l'impact d'un changement ; détacher un pack partagé (copie en pack figé) ou lier un autre
	pack de la même branche (PLAN.md §2.2).
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { Link, Package, Scissors } from '@lucide/svelte';
	import { formatRelative, t } from '#lib/i18n/index.ts';
	import { clock } from '#lib/clock.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { Save } from '#lib/mock/types.ts';
	import { latency } from '#lib/mock/util.ts';
	import { Alert, Badge, Button, ConfirmDialog, KeyValue, Modal, Panel, Select, TextInput, toast } from '#lib/ui/index.ts';
	import type { KeyValueItem } from '#lib/ui/types.ts';

	interface Props {
		save: Save;
		detachOpen?: boolean;
	}

	let { save, detachOpen = $bindable(false) }: Props = $props();

	let detachName = $state('');
	let linkOpen = $state(false);
	let linkTarget = $state('');
	let linking = $state(false);

	const pack = $derived(saves.pack(save.packId));
	const canManage = $derived(session.can('game.manage'));
	const others = $derived(pack ? saves.savesUsingPack(pack.id).filter((s) => s.id !== save.id) : []);
	const enabled = $derived(pack?.mods.filter((m) => m.enabled).length ?? 0);
	const missing = $derived(pack?.mods.filter((m) => m.enabled && !m.sha1).length ?? 0);
	const candidates = $derived(saves.packs.filter((p) => p.branch === save.branch && p.id !== save.packId && p.kind === 'shared'));

	$effect(() => {
		if (detachOpen) detachName = t('saves.pack.detachDefault', { save: save.name });
	});

	const items = $derived<KeyValueItem[]>(
		pack
			? [
					{ label: t('common.fields.name'), snippet: packName },
					{ label: t('saves.pack.kind'), snippet: kind },
					{ label: t('common.fields.branch'), value: pack.branch, mono: true },
					{ label: t('saves.pack.revision'), value: t('saves.pack.revisionValue', { revision: pack.revision, date: formatRelative(pack.updatedAt, clock.now) }) },
					{ label: t('saves.pack.mods'), value: t('saves.pack.modsValue', { enabled, total: pack.mods.length }) },
					{ label: t('saves.pack.sharedWith'), snippet: shared }
				]
			: []
	);

	async function detach() {
		const name = detachName.trim();
		await latency(300, 600);
		const copy = saves.detachPack(save.id, name);
		if (copy) toast.success(t('saves.pack.detached', { pack: copy.name }));
	}

	async function link() {
		const target = saves.pack(linkTarget);
		if (!target) return;
		linking = true;
		await latency(400, 700);
		saves.setPack(save.id, target.id);
		linking = false;
		linkOpen = false;
		toast.success(t('saves.pack.linked', { pack: target.name }), { title: t('saves.pack.linkedTitle') });
	}
</script>

{#snippet packName()}
	{#if pack}<a href="/modpacks/{pack.id}">{pack.name}</a>{/if}
{/snippet}

{#snippet kind()}
	{#if pack}
		<Badge status={pack.kind === 'shared' ? 'info' : 'neutral'}>{t(`common.packKind.${pack.kind}`)}</Badge>
		<span class="dim small">{t(`saves.pack.kindHint.${pack.kind}`)}</span>
	{/if}
{/snippet}

{#snippet shared()}
	{#if others.length}
		{#each others as other, i (other.id)}{i > 0 ? ', ' : ''}<a href="/saves/{other.id}">{other.name}</a>{/each}
	{:else}
		<span class="dim">{t('saves.pack.sharedNone')}</span>
	{/if}
{/snippet}

<Panel title={t('saves.pack.title')} icon={Package}>
	{#snippet actions()}
		{#if pack}
			<Button size="sm" href="/modpacks/{pack.id}#impact">{t('saves.pack.impact')}</Button>
		{/if}
	{/snippet}

	{#if pack}
		<div class="stack">
			<KeyValue {items} columns={1} labelWidth="38%" />
			{#if missing}
				<Alert kind="warn" compact>{t('saves.pack.missing', { count: missing })}</Alert>
			{/if}
			{#if pack.kind === 'shared' && others.length}
				<Alert kind="info" compact>{t('saves.pack.sharedWarn', { count: others.length })}</Alert>
			{/if}
			{#if canManage && !mode.live}
				<div class="row">
					{#if pack.kind === 'shared'}
						<Button size="sm" icon={Scissors} onclick={() => (detachOpen = true)}>{t('saves.actions.detach')}</Button>
					{/if}
					<Button size="sm" icon={Link} disabled={candidates.length === 0} onclick={() => ((linkTarget = candidates[0]?.id ?? ''), (linkOpen = true))}>
						{t('saves.pack.link')}
					</Button>
				</div>
			{/if}
		</div>
	{:else}
		<p class="dim">{t('saves.pack.none')}</p>
	{/if}
</Panel>

{#if pack}
	<ConfirmDialog
		bind:open={detachOpen}
		title={t('saves.pack.detachTitle')}
		confirmLabel={t('saves.actions.detach')}
		variant="primary"
		onconfirm={detach}
	>
		<p>{pack.kind === 'shared' ? t('saves.pack.detachText', { pack: pack.name, revision: pack.revision }) : t('saves.pack.detachFrozen')}</p>
		{#if pack.kind === 'shared'}
			<TextInput bind:value={detachName} label={t('saves.pack.detachName')} maxlength={80} required />
		{/if}
	</ConfirmDialog>

	<Modal bind:open={linkOpen} title={t('saves.pack.linkTitle')} icon={Link} size="sm">
		<div class="stack">
			<Select
				bind:value={linkTarget}
				label={t('saves.pack.linkLabel')}
				options={candidates.map((p) => ({ value: p.id, label: `${p.name} · rev ${p.revision}` }))}
				hint={t('saves.pack.linkHint', { branch: save.branch })}
			/>
			<Alert kind="warn" compact>{t('saves.pack.linkWarn')}</Alert>
		</div>
		{#snippet footer()}
			<Button variant="ghost" onclick={() => (linkOpen = false)}>{t('common.actions.cancel')}</Button>
			<Button variant="primary" icon={Link} loading={linking} disabled={!linkTarget} onclick={link}>{t('saves.pack.linkConfirm')}</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	.small {
		font-size: var(--fs-xs);
	}
</style>
