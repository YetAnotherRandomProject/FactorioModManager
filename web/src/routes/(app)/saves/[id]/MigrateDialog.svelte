<!--
	Migration vers la dernière branche (PLAN.md §3.3) : aperçu par mod (ok, aucune release
	compatible → retiré avec perte d'entités, patché → à re-patcher), nouvelles dépendances,
	copie `pre_migration`, nouveau pack figé (le pack partagé d'origine reste intact).
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { CircleArrowUp } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { MIGRATION_NEW_DEPS, installFor, latestBranch, type MigrationLine } from '#lib/mock/saves.ts';
	import { Alert, Badge, Button, Checkbox, Modal, Spinner, Table, Toggle, toast } from '#lib/ui/index.ts';
	import type { Column, Status } from '#lib/ui/types.ts';

	interface Props {
		open?: boolean;
		saveId: string;
	}

	let { open = $bindable(false), saveId }: Props = $props();

	let ack = $state(false);
	let keepRunning = $state(false);
	let running = $state(false);

	const save = $derived(saves.get(saveId));
	const pack = $derived(saves.pack(save?.packId));
	const target = $derived(latestBranch());
	const install = $derived(installFor(target, '0'));
	let plan = $state<MigrationLine[]>([]);
	let planLoading = $state(false);
	let planError = $state<string | null>(null);
	const lost = $derived(plan.filter((l) => l.result === 'none'));
	const patched = $derived(plan.filter((l) => l.result === 'patched'));
	const busy = $derived(!!server.busyJob);
	const isRunning = $derived(!!save && saves.isActive(save) && server.isRunning);

	$effect(() => {
		if (open) {
			ack = false;
			keepRunning = false;
			void loadPlan();
		}
	});

	async function loadPlan() {
		planLoading = true;
		planError = null;
		try {
			plan = await saves.migrationPlanFor(saveId, target);
		} catch (e) {
			plan = [];
			planError = e instanceof Error ? e.message : String(e);
		}
		planLoading = false;
	}

	const look: Record<MigrationLine['result'], Status> = { ok: 'ok', none: 'error', patched: 'warn' };

	const columns = $derived<Column<MigrationLine>[]>([
		{ key: 'name', label: t('saves.mods.col.mod'), value: (l) => l.name },
		{ key: 'from', label: t('saves.migrate.from'), value: (l) => l.from, mono: true },
		{ key: 'to', label: t('saves.migrate.to', { branch: target }), value: (l) => l.to ?? '—', mono: true },
		{ key: 'result', label: t('saves.migrate.result'), cell: resultCell }
	]);

	async function migrate() {
		if (!save) return;
		running = true;
		open = false;
		toast.info(t('saves.migrate.started', { save: save.name, branch: target }));
		const ok = await saves.migrate(save.id, target, keepRunning);
		running = false;
		if (ok) toast.success(t('saves.migrate.done', { save: save.name, branch: target }));
		else toast.error(t('saves.errors.save.migration_failed'), { title: t('saves.migrate.failedTitle') });
	}
</script>

{#snippet resultCell(l: MigrationLine)}
	<Badge status={look[l.result]}>{t(`saves.migrate.results.${l.result}`)}</Badge>
{/snippet}

<Modal bind:open title={t('saves.migrate.title', { save: save?.name ?? '', branch: target })} icon={CircleArrowUp} size="lg">
	{#if save}
		<div class="stack">
			<p>{t('saves.migrate.intro', { from: save.branch, to: target, version: install?.version ?? target })}</p>
			{#if isRunning}
				<Alert kind="error">{t('saves.migrate.running')}</Alert>
			{/if}
			{#if planLoading}
				<div class="center"><Spinner label={t('saves.migrate.loadingPlan')} /></div>
			{:else if planError}
				<Alert kind="error">{planError}</Alert>
			{:else}
				<Table {columns} rows={plan} rowKey={(l) => l.name} maxHeight="280px" rowClass={(l) => (l.result === 'none' ? 'error' : l.result === 'patched' ? 'warn' : '')} />
			{/if}
			{#if !mode.live && MIGRATION_NEW_DEPS.length}
				<Alert kind="info" compact title={t('saves.migrate.newDeps')}>
					{MIGRATION_NEW_DEPS.map((d) => t('saves.migrate.dep', { mod: d.mod, requires: d.requires })).join(' · ')}
				</Alert>
			{/if}
			{#if patched.length}
				<Alert kind="warn" compact>{t('saves.migrate.patched', { mods: patched.map((l) => l.name).join(', ') })}</Alert>
			{/if}
			{#if lost.length}
				<Alert kind="error" title={t('saves.migrate.lostTitle', { count: lost.length })}>
					{t('saves.migrate.lostText', { mods: lost.map((l) => l.name).join(', ') })}
				</Alert>
				<Checkbox bind:checked={ack} label={t('saves.migrate.ack')} />
			{/if}
			<Alert kind="info" compact>{t('saves.migrate.backup')}</Alert>
			{#if !mode.live}
				<Toggle bind:checked={keepRunning} label={t('saves.migrate.keepRunning')} description={t('saves.migrate.keepRunningHint')} />
			{/if}
		</div>
	{/if}
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="primary" icon={CircleArrowUp} loading={running} disabled={busy || isRunning || planLoading || !!planError || (lost.length > 0 && !ack)} onclick={migrate}>
			{t('saves.migrate.confirm', { branch: target })}
		</Button>
	{/snippet}
</Modal>

<style>
	.center {
		display: flex;
		justify-content: center;
		padding: var(--sp-6);
	}
</style>
