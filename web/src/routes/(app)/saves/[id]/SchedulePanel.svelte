<!--
	Détail d'une save, onglet Sauvegardes : planification de sauvegardes supplémentaires, en plus
	des autosaves natives du jeu. Par défaut la save suit les réglages de Paramètres › Sauvegardes ;
	sinon intervalle (toutes les N heures) ou heures fixes, rétention, « seulement si la partie
	tourne ». Formulaire sur une grille à deux colonnes (libellé, contrôle).
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { CalendarClock, Play, Save as SaveIcon, Settings } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { mode } from '#lib/api/mode.ts';
	import { formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { SCHEDULE_EVERY_OPTIONS, nextScheduledRun, type SaveSchedule, type ScheduleRules } from '#lib/mock/saves.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { Save } from '#lib/mock/types.ts';
	import { latency } from '#lib/mock/util.ts';
	import { Alert, Button, NumberInput, Panel, Segmented, Select, Toggle, toast } from '#lib/ui/index.ts';

	interface Props {
		save: Save;
	}

	let { save }: Props = $props();

	const canManage = $derived(session.can('game.manage'));
	const stored = $derived(saves.scheduleOf(save.id));

	/** Brouillon du formulaire, recopié depuis le store à chaque changement de save. */
	let draft = $state<SaveSchedule>(untrack(() => $state.snapshot(saves.scheduleOf(save.id))));
	let saving = $state(false);
	let running = $state(false);

	// Le store recrée l'objet à chaque rafraîchissement : ne recopier que si le contenu change,
	// sinon les modifications en cours seraient effacées.
	const storedKey = $derived(JSON.stringify($state.snapshot(stored)));
	$effect(() => {
		void storedKey;
		draft = untrack(() => structuredClone($state.snapshot(saves.scheduleOf(save.id))));
	});

	const defaults = $derived(saves.scheduleDefaults);
	/** Règles que le brouillon appliquerait. */
	const rules = $derived<ScheduleRules>(
		draft.useDefaults
			? defaults
			: { enabled: draft.enabled, mode: draft.mode, everyH: draft.everyH, hours: draft.hours, keep: draft.keep, onlyWhenRunning: draft.onlyWhenRunning }
	);
	const dirty = $derived(JSON.stringify($state.snapshot(draft)) !== JSON.stringify($state.snapshot(stored)));
	const hoursMissing = $derived(!draft.useDefaults && draft.enabled && draft.mode === 'hours' && draft.hours.length === 0);
	const prunable = $derived(rules.enabled ? saves.prunableCount(save.id, rules.keep) : 0);
	const isRunning = $derived(saves.isActive(save) && server.isRunning);
	const last = $derived(saves.lastScheduledAt(save.id));
	const next = $derived(nextScheduledRun(rules, last, clock.now));
	const editable = $derived(canManage && !draft.useDefaults);

	function hourLabel(h: number): string {
		return `${String(h).padStart(2, '0')}:00`;
	}

	function summary(r: ScheduleRules): string {
		if (!r.enabled) return t('saves.files.schedule.summary.off');
		if (r.mode === 'interval') return t('saves.files.schedule.summary.interval', { count: r.everyH, keep: r.keep });
		return t('saves.files.schedule.summary.hours', { hours: r.hours.map(hourLabel).join(', ') || '—', keep: r.keep });
	}

	function toggleHour(h: number) {
		draft.hours = draft.hours.includes(h) ? draft.hours.filter((x) => x !== h) : [...draft.hours, h].sort((a, b) => a - b);
	}

	function setUseDefaults(on: boolean) {
		draft.useDefaults = on;
		// En quittant les défauts, on part des valeurs par défaut pour les modifier.
		if (!on && stored.useDefaults) Object.assign(draft, structuredClone($state.snapshot(defaults)));
	}

	async function submit() {
		if (hoursMissing) return;
		saving = true;
		await latency(300, 600);
		const removed = await saves.setSchedule(save.id, $state.snapshot(draft));
		saving = false;
		if (removed < 0) return;
		toast.success(t('saves.files.schedule.saved', { save: save.name }), removed ? { title: t('saves.files.schedule.pruned', { count: removed }) } : undefined);
	}

	async function runNow() {
		running = true;
		toast.info(t('saves.files.now.started', { save: save.name }));
		const file = await saves.runScheduled(save.id, session.account?.username ?? null);
		running = false;
		if (file) toast.success(t('saves.files.schedule.ran', { file: file.file }));
		else toast.error(t('saves.files.now.failed'));
	}
</script>

<Panel title={t('saves.files.schedule.title')} subtitle={t('saves.files.schedule.subtitle')} icon={CalendarClock}>
	{#snippet actions()}
		{#if canManage}
			<Button size="sm" icon={Play} loading={running} disabled={save.status !== 'ready'} onclick={runNow}>{t('saves.files.schedule.runNow')}</Button>
		{/if}
	{/snippet}

	<div class="stack">
		<div class="status">
			<div>
				<span class="k">{t('saves.files.schedule.last')}</span>
				<span class="v">{last ? formatRelative(last, clock.now) : t('saves.files.schedule.never')}</span>
			</div>
			<div>
				<span class="k">{t('saves.files.schedule.next')}</span>
				<span class="v">
					{#if !rules.enabled}
						{t('saves.files.schedule.none')}
					{:else if rules.onlyWhenRunning && !isRunning}
						{t('saves.files.schedule.nextWhenRunning')}
					{:else if next}
						{t('saves.files.schedule.nextValue', { date: formatDate(next), relative: formatRelative(next, clock.now) })}
					{/if}
				</span>
			</div>
		</div>

		{#if !mode.live}
		<Toggle
			checked={draft.useDefaults}
			disabled={!canManage}
			label={t('saves.files.schedule.useDefaults')}
			description={t('saves.files.schedule.useDefaultsHint', { rules: summary(defaults) })}
			onchange={setUseDefaults}
		/>
		{/if}

		<div class="form" class:muted-form={draft.useDefaults}>
			<span class="label">{t('saves.files.schedule.enabled')}</span>
			<div class="control">
				<Toggle
					checked={rules.enabled}
					disabled={!editable}
					ariaLabel={t('saves.files.schedule.enabled')}
					description={t('saves.files.schedule.enabledHint')}
					onchange={(v) => (draft.enabled = v)}
				/>
			</div>

			<span class="label">{t('saves.files.schedule.mode')}</span>
			<div class="control">
				{#if editable && rules.enabled}
					<Segmented
						size="sm"
						bind:value={draft.mode}
						label={t('saves.files.schedule.mode')}
						options={[
							{ value: 'interval', label: t('saves.files.schedule.modes.interval') },
							{ value: 'hours', label: t('saves.files.schedule.modes.hours') }
						]}
					/>
				{:else}
					<span class="readonly">{t(`saves.files.schedule.modes.${rules.mode}`)}</span>
				{/if}
			</div>

			{#if rules.mode === 'interval'}
				<label class="label" for="sched-every">{t('saves.files.schedule.every')}</label>
				<div class="control narrow">
					<Select
						id="sched-every"
						size="sm"
						value={rules.everyH}
						disabled={!editable || !rules.enabled}
						options={SCHEDULE_EVERY_OPTIONS.map((h) => ({ value: h, label: t('saves.files.schedule.everyValue', { count: h }) }))}
						onchange={(v) => (draft.everyH = Number(v))}
					/>
				</div>
			{:else}
				<span class="label">{t('saves.files.schedule.hours')}</span>
				<div class="control">
					<div class="hours" role="group" aria-label={t('saves.files.schedule.hours')}>
						{#each Array.from({ length: 24 }, (_, h) => h) as h (h)}
							<button
								type="button"
								class="hour num"
								class:on={rules.hours.includes(h)}
								aria-pressed={rules.hours.includes(h)}
								disabled={!editable || !rules.enabled}
								onclick={() => toggleHour(h)}
							>
								{String(h).padStart(2, '0')}
							</button>
						{/each}
					</div>
					{#if hoursMissing}
						<p class="error">{t('saves.files.schedule.hoursRequired')}</p>
					{:else}
						<p class="hint">{t('saves.files.schedule.hoursHint', { tz: mode.live ? Intl.DateTimeFormat().resolvedOptions().timeZone : SERVER.timezone })}</p>
					{/if}
				</div>
			{/if}

			<label class="label" for="sched-keep">{t('saves.files.schedule.keep')}</label>
			<div class="control narrow">
				<NumberInput
					id="sched-keep"
					value={rules.keep}
					min={1}
					max={100}
					unit={t('saves.files.schedule.keepUnit')}
					width="100%"
					disabled={!editable || !rules.enabled}
					onchange={(v) => (draft.keep = v)}
				/>
			</div>
			<span></span>
			<p class="hint">{t('saves.files.schedule.keepHint')}</p>

			{#if !mode.live}
			<span class="label">{t('saves.files.schedule.onlyWhenRunning')}</span>
			<div class="control">
				<Toggle
					checked={rules.onlyWhenRunning}
					disabled={!editable || !rules.enabled}
					ariaLabel={t('saves.files.schedule.onlyWhenRunning')}
					description={t('saves.files.schedule.onlyWhenRunningHint')}
					onchange={(v) => (draft.onlyWhenRunning = v)}
				/>
			</div>
			{/if}
		</div>

		{#if prunable && dirty}
			<Alert kind="warn" compact>{t('saves.files.schedule.pruneWarn', { count: prunable })}</Alert>
		{/if}
		{#if !canManage}
			<p class="dim hint">{t('saves.files.schedule.readOnly')}</p>
		{/if}
	</div>

	{#snippet footer()}
		{#if !mode.live}
			<Button variant="ghost" size="sm" icon={Settings} href="/settings?tab=saving">{t('saves.files.schedule.editDefaults')}</Button>
		{/if}
		<span class="spacer"></span>
		{#if canManage}
			<Button variant="ghost" size="sm" disabled={!dirty || saving} onclick={() => (draft = structuredClone($state.snapshot(stored)))}>
				{t('common.actions.cancel')}
			</Button>
			<Button variant="primary" size="sm" icon={SaveIcon} loading={saving} disabled={!dirty || hoursMissing} onclick={submit}>
				{t('common.actions.save')}
			</Button>
		{/if}
	{/snippet}
</Panel>

<style>
	.status {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.status > div {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.k {
		font-size: var(--fs-xs);
		color: var(--c-text-muted);
	}

	.v {
		font-weight: 600;
		color: var(--c-heading);
	}

	/* Grille régulière : libellés alignés à gauche sur une colonne fixe, contrôles sur la seconde. */
	.form {
		display: grid;
		grid-template-columns: 12rem minmax(0, 1fr);
		column-gap: var(--sp-4);
		row-gap: var(--sp-3);
		align-items: center;
	}

	.muted-form {
		opacity: 0.6;
	}

	.label {
		font-size: var(--fs-sm);
		font-weight: 700;
		color: var(--c-text);
		align-self: center;
	}

	.control {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		min-width: 0;
	}

	.control.narrow {
		max-width: 16rem;
	}

	.readonly {
		color: var(--c-text-muted);
	}

	.hours {
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
		gap: 2px;
		padding: 2px;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.hour {
		height: calc(var(--control-h) - 6px);
		border: 0;
		border-radius: calc(var(--radius) - 1px);
		background: transparent;
		color: var(--c-text-muted);
		font-size: var(--fs-xs);
		cursor: pointer;
	}

	.hour:hover:not(:disabled) {
		background: var(--c-shallow);
		color: var(--c-text);
	}

	.hour.on {
		background: var(--c-orange);
		color: var(--c-text-inverse);
		font-weight: 700;
	}

	.hour:disabled {
		cursor: default;
	}

	.hour:focus-visible {
		outline: 2px solid var(--c-orange-hi);
		outline-offset: -2px;
	}

	.hint {
		margin: 0;
		font-size: var(--fs-xs);
		color: var(--c-text-muted);
	}

	.error {
		margin: 0;
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--c-error);
	}

	@media (max-width: 700px) {
		.form {
			grid-template-columns: 1fr;
			row-gap: var(--sp-1);
		}
	}
</style>
