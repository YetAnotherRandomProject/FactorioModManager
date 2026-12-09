<!--
	Détail d'une save : DLC de la save (`save_builtins`, PLAN.md §2.2). Deux saves qui partagent
	un pack peuvent avoir des DLC différents ; la closure (DLC requis ou incompatibles) est
	recalculée sur le couple (pack, DLC de la save).
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { setSaveDlc } from '#lib/api/live.svelte.ts';
	import { Puzzle } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { dlcIssues } from '#lib/mock/saves.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { builtinRequiredBy, builtinsFor, toggleBuiltin, type BuiltinMod, type Save } from '#lib/mock/types.ts';
	import { latency } from '#lib/mock/util.ts';
	import { Alert, Button, Panel, Toggle, toast } from '#lib/ui/index.ts';

	interface Props {
		save: Save;
	}

	let { save }: Props = $props();

	let draft = $state<Record<BuiltinMod, boolean>>({ 'space-age': false, quality: false, 'elevated-rails': false, recycler: false });
	let saving = $state(false);

	// Ne repart des valeurs de la save que si elles changent vraiment (le rafraîchissement
	// périodique recrée l'objet sans rien changer).
	const savedKey = $derived(JSON.stringify(save.builtins));
	$effect(() => {
		draft = JSON.parse(savedKey);
	});

	const pack = $derived(saves.pack(save.packId));
	const canManage = $derived(session.can('game.manage'));
	/** Mods intégrés de la version de la save (Recycler à partir de 2.1). */
	const available = $derived(builtinsFor(save.gameVersion));
	const changed = $derived(available.some((b) => draft[b] !== save.builtins[b]));
	const issues = $derived(dlcIssues(pack?.mods.filter((m) => m.enabled).map((m) => m.name) ?? [], draft));
	const running = $derived(saves.isActive(save) && server.isRunning);

	async function apply() {
		saving = true;
		if (mode.live) {
			const ok = await setSaveDlc(save.id, $state.snapshot(draft));
			saving = false;
			if (!ok) return;
		} else {
			await latency(300, 600);
			saves.setBuiltins(save.id, draft);
			saving = false;
		}
		toast.success(t('saves.dlc.saved'), { title: running ? t('saves.dlc.nextStart') : undefined });
	}
</script>

<Panel title={t('saves.dlc.title')} icon={Puzzle}>
	<div class="stack">
		<p class="dim small">{t('saves.dlc.intro')}</p>
		{#each available as dlc (dlc)}
			{@const requiredBy = dlc === 'recycler' ? builtinRequiredBy(draft, dlc) : undefined}
			<Toggle
				checked={draft[dlc]}
				onchange={(on: boolean) => (draft = toggleBuiltin(draft, dlc, on, available))}
				label={t(`common.dlc.${dlc}`)}
				description={requiredBy ? t('saves.dlc.requiredBy', { dlc: t(`common.dlc.${requiredBy}`) }) : t(`saves.dlc.hint.${dlc}`)}
				disabled={!canManage || save.status === 'error' || !!requiredBy}
			/>
		{/each}
		{#if draft['space-age']}
			<Alert kind="warn" compact>{t('saves.dlc.spaceAgeWarn')}</Alert>
		{/if}
		{#each issues as issue (issue.mod + issue.dlc)}
			<Alert kind="error" compact>{t(`saves.wizard.closure.${issue.kind}`, { mod: issue.mod, dlc: t(`common.dlc.${issue.dlc}`) })}</Alert>
		{/each}
		{#if changed}
			<Alert kind="info" compact>{running ? t('saves.dlc.changedRunning') : t('saves.dlc.changed')}</Alert>
			<div class="row end">
				<Button variant="ghost" onclick={() => (draft = { ...save.builtins })}>{t('common.actions.cancel')}</Button>
				<Button variant="confirm" loading={saving} disabled={issues.length > 0} onclick={apply}>{t('common.actions.save')}</Button>
			</div>
		{/if}
	</div>
</Panel>

<style>
	.small {
		font-size: var(--fs-xs);
		margin: 0;
	}

	.end {
		justify-content: flex-end;
	}
</style>
