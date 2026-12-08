<!--
	Écran 6 : Nouvelle partie (PLAN.md §6.2 et §3.5). Assistant en 4 étapes : branche,
	pack et DLC, génération de carte, réglages serveur ; puis tâche `new_game` (construction
	de mods/, contrôle avant lancement, `--create`, lecture de l'en-tête, mesure des CRC).
-->
<script lang="ts">
	import { ArrowLeft, ArrowRight, CircleCheck, Play, Plus, SquarePlus, X } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { mode } from '#lib/api/mode.ts';
	import { liveData } from '#lib/api/live.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Button, EmptyState, PageHeader, Panel, ProgressBar, Stepper, toast } from '#lib/ui/index.ts';
	import type { StepItem } from '#lib/ui/types.ts';
	import StepGame from './StepGame.svelte';
	import StepMap from './StepMap.svelte';
	import StepPack from './StepPack.svelte';
	import StepServer from './StepServer.svelte';
	import { Draft } from './draft.svelte.ts';

	let draft = $state(new Draft());

	// Serveur réel : les identifiants du portail arrivent après la création du brouillon.
	$effect(() => {
		if (!mode.live) return;
		void liveData.tick;
		draft.portalConnected = SERVER.credentials.portal.configured;
	});
	let current = $state(0);
	let visited = $state(0);

	const canManage = $derived(session.can('game.manage'));
	const steps = $derived<StepItem[]>([
		{ id: 'game', label: t('new-game.steps.game'), description: t('new-game.steps.gameHint') },
		{ id: 'pack', label: t('partie-headless-copies.newGame.steps.pack'), description: t('partie-headless-copies.newGame.steps.packHint') },
		{ id: 'map', label: t('partie-headless-copies.newGame.steps.map'), description: t('partie-headless-copies.newGame.steps.mapHint') },
		{ id: 'server', label: t('partie-headless-copies.newGame.steps.server'), description: t('partie-headless-copies.newGame.steps.serverHint') }
	]);
	const errors = $derived(draft.stepErrors.filter((i) => i < visited || i < current));
	const stepBlocked = $derived(draft.stepErrors.includes(current));
	const job = $derived(draft.jobId ? jobs.get(draft.jobId) : undefined);
	const created = $derived(draft.createdId ? saves.get(draft.createdId) : undefined);

	function blockedText(i: number): string {
		return i === 0 ? t('new-game.blocked.game') : t(`partie-headless-copies.newGame.blocked.${steps[i].id}`);
	}

	function next() {
		if (stepBlocked) {
			toast.warn(blockedText(current));
			return;
		}
		current = Math.min(steps.length - 1, current + 1);
		visited = Math.max(visited, current);
	}

	async function create() {
		if (draft.stepErrors.length) {
			current = draft.stepErrors[0];
			toast.warn(blockedText(current));
			return;
		}
		toast.info(t('partie-headless-copies.newGame.create.started', { name: draft.name.trim() }));
		const id = await draft.create();
		if (id) toast.success(t('partie-headless-copies.newGame.create.done', { name: draft.name.trim() }));
		else if (draft.failed) toast.error(t('partie-headless-copies.newGame.create.failed'));
		else toast.warn(t('partie-headless-copies.newGame.create.cancelled'));
	}

	function restart() {
		draft = new Draft();
		current = 0;
		visited = 0;
	}
</script>

<svelte:head><title>{t('partie-headless-copies.newGame.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader
		title={t('partie-headless-copies.newGame.title')}
		description={t('new-game.description')}
		icon={SquarePlus}
		back={{ href: '/saves', label: t('partie-headless-copies.newGame.back') }}
	/>

	{#if !canManage}
		<Panel>
			<EmptyState icon={SquarePlus} title={t('partie-headless-copies.newGame.forbidden.title')} description={t('partie-headless-copies.newGame.forbidden.text')}>
				<Button href="/saves">{t('partie-headless-copies.newGame.back')}</Button>
			</EmptyState>
		</Panel>
	{:else if created}
		<Panel>
			<EmptyState icon={CircleCheck} title={t('partie-headless-copies.newGame.result.title', { name: created.name })} description={t('new-game.result.text', { version: created.gameVersion })}>
				<Button variant="confirm" icon={Play} href="/saves/{created.id}">{t('partie-headless-copies.newGame.result.activate')}</Button>
				<Button href="/saves/{created.id}">{t('partie-headless-copies.newGame.result.open')}</Button>
				<Button variant="ghost" icon={Plus} onclick={restart}>{t('partie-headless-copies.newGame.result.another')}</Button>
			</EmptyState>
		</Panel>
	{:else}
		<Panel padded>
			<Stepper {steps} bind:current {errors} clickable={!job} />
		</Panel>

		{#if job}
			<Panel title={t('partie-headless-copies.newGame.create.progressTitle', { name: draft.name.trim() })}>
				{#snippet actions()}
					{#if job.cancellable}
						<Button size="sm" variant="ghost" icon={X} onclick={() => jobs.cancel(job.id)}>{t('common.actions.cancelJob')}</Button>
					{/if}
				{/snippet}
				<ProgressBar
					value={job.progress ?? undefined}
					label={job.step ? t(job.step.key, job.step.params) : t('common.jobSteps.queued')}
					detail={t('partie-headless-copies.newGame.create.progressHint')}
				/>
			</Panel>
		{:else}
			{#if current === 0}
				<StepGame {draft} />
			{:else if current === 1}
				<StepPack {draft} />
			{:else if current === 2}
				<StepMap {draft} />
			{:else}
				<StepServer {draft} />
			{/if}

			{#if stepBlocked && current < visited}
				<Alert kind="warn" compact>{blockedText(current)}</Alert>
			{/if}

			<div class="nav">
				<Button variant="ghost" icon={ArrowLeft} disabled={current === 0} onclick={() => (current = Math.max(0, current - 1))}>
					{t('common.actions.previous')}
				</Button>
				<span class="dim">{t('common.ui.stepper.step', { n: current + 1, total: steps.length })}</span>
				<span class="spacer"></span>
				{#if current < steps.length - 1}
					<Button variant="primary" iconRight={ArrowRight} onclick={next}>{t('common.actions.next')}</Button>
				{:else}
					<Button variant="confirm" icon={Play} disabled={draft.stepErrors.length > 0} onclick={create}>
						{t('partie-headless-copies.newGame.create.submit')}
					</Button>
				{/if}
			</div>
		{/if}
	{/if}
</div>

<style>
	.nav {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-3) 0;
	}
</style>
