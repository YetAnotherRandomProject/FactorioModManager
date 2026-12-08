<!--
	Onglet « Arrêt et planification » (PLAN.md §5.3) : délai d'arrêt propre, délai accordé par
	l'hôte (lu, avec correctif proposé), valeurs par défaut des arrêts, redémarrage automatique
	après un plantage, heure de la vérification nocturne.
-->
<script lang="ts">
	import { CalendarClock, Hourglass, RotateCw, Timer, Wrench } from '@lucide/svelte';
	import { formatDuration, t } from '#lib/i18n/index.ts';
	import { mode } from '#lib/api/mode.ts';
	import { audit } from '#lib/mock/audit.svelte.ts';
	import { defaultStopMessage } from '#lib/mock/instance.svelte.ts';
	import { apiErrorText, recommendedHostGrace, settingsApi, type ShutdownSettings } from '#lib/mock/parametres-comptes.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Badge, Button, CodeBlock, NumberInput, Panel, Select, Textarea, TextInput, Toggle } from '#lib/ui/index.ts';
	import SaveBar from './SaveBar.svelte';
	import { draftOf, notifySaved, same, settings } from './settings.svelte.ts';

	interface Props {
		/** Ouvre un autre onglet (sauvegardes planifiées). */
		ongoto: (tab: string) => void;
	}

	let { ongoto }: Props = $props();

	const P = 'parametres-comptes.settings.shutdown';
	const canManage = $derived(session.can('settings.manage'));

	let draft = $state<ShutdownSettings>(draftOf(settings.data.shutdown));
	let saving = $state(false);
	let serverError = $state<string | null>(null);

	const saved = $derived(settings.data.shutdown);
	const dirty = $derived(!same(draft, saved));

	const errors = $derived({
		time: /^([01]\d|2[0-3]):[0-5]\d$/.test(draft.nightlyCheckAt) ? null : t('parametres-comptes.errors.shutdown.time_invalid')
	});
	const valid = $derived(!errors.time);

	/** Temps nécessaire côté manager : arrêt propre + marge. */
	const needed = $derived(draft.stopTimeoutS + draft.hostMarginS);
	const hostTooShort = $derived(!mode.live && draft.hostGraceS < needed);
	const recommended = $derived(recommendedHostGrace(draft));
	const fitTimeout = $derived(Math.max(10, draft.hostGraceS - draft.hostMarginS));

	/** Échelle de la frise : le plus grand des deux délais. */
	const scale = $derived(Math.max(needed, draft.hostGraceS, 1));

	const hostFix = $derived(
		draft.hostGraceSource === 'stop_grace_period'
			? `services:\n  fmm-server:\n    stop_grace_period: ${recommended}s`
			: `[Service]\nTimeoutStopSec=${recommended}`
	);

	const timezones = $derived(
		['Europe/Paris', 'Europe/Brussels', 'Europe/Zurich', 'America/Montreal', 'UTC'].map((tz) => ({ value: tz, label: tz }))
	);

	const autoMessage = $derived(defaultStopMessage('stop', draft.defaultDelayS));

	function reset() {
		draft = draftOf(saved);
		serverError = null;
	}

	async function save() {
		if (!valid || saving) return;
		saving = true;
		serverError = null;
		try {
			const result = await settingsApi.putShutdown($state.snapshot(draft) as ShutdownSettings);
			const changed = Object.keys(result).filter((k) => !same(result[k as keyof ShutdownSettings], saved[k as keyof ShutdownSettings]));
			settings.data.shutdown = result;
			draft = draftOf(result);
			audit.record('settings.update', { kind: 'settings', id: 'shutdown' }, { keys: changed.join(', ') });
			notifySaved(t(`${P}.saved`), false);
		} catch (e) {
			serverError = apiErrorText(e);
		} finally {
			saving = false;
		}
	}
</script>

<div class="stack">
	{#if serverError}
		<Alert kind="error" dismissible ondismiss={() => (serverError = null)}>{serverError}</Alert>
	{/if}

	<Panel title={t(`${P}.stop.title`)} icon={Hourglass} subtitle={t(`${P}.stop.subtitle`)}>
		{#snippet actions()}
			{#if mode.live}{''}{:else if hostTooShort}
				<Badge status="error" dot>{t(`${P}.host.tooShortBadge`)}</Badge>
			{:else}
				<Badge status="ok" dot>{t(`${P}.host.okBadge`)}</Badge>
			{/if}
		{/snippet}
		<div class="stack">
			<div class="numbers">
				<NumberInput
					label={t(`${P}.stop.timeout`)}
					bind:value={draft.stopTimeoutS}
					min={10}
					max={900}
					step={5}
					unit={t('parametres-comptes.settings.units.s')}
					hint={t(`${P}.stop.timeoutHint`)}
					disabled={!canManage}
				/>
				{#if !mode.live}
				<NumberInput
					label={t(`${P}.stop.margin`)}
					bind:value={draft.hostMarginS}
					min={5}
					max={120}
					unit={t('parametres-comptes.settings.units.s')}
					hint={t(`${P}.stop.marginHint`)}
					disabled={!canManage}
				/>
				<TextInput
					label={t(`${P}.host.label`)}
					value={t('parametres-comptes.settings.units.seconds', { n: String(draft.hostGraceS) })}
					readonly
					hint={t(`${P}.host.sources.${draft.hostGraceSource}`)}
				/>
				{/if}
			</div>
			{#if !mode.live}

			<div class="timeline" aria-hidden="true">
				<div class="track">
					<span class="seg timeout" style:width="{(draft.stopTimeoutS / scale) * 100}%">{t(`${P}.timeline.timeout`)}</span>
					<span class="seg margin" style:width="{(draft.hostMarginS / scale) * 100}%"></span>
				</div>
				<div class="track host-track">
					<span class="seg host" class:short={hostTooShort} style:width="{(draft.hostGraceS / scale) * 100}%">{t(`${P}.timeline.host`)}</span>
				</div>
			</div>
			<p class="dim small">
				{t(`${P}.timeline.legend`, {
					needed: formatDuration(needed),
					host: formatDuration(draft.hostGraceS)
				})}
			</p>

			{#if hostTooShort}
				<Alert kind="error" title={t(`${P}.host.tooShortTitle`)}>
					{t(`${P}.host.tooShortText`, { host: String(draft.hostGraceS), needed: String(needed) })}
					{#snippet actions()}
						{#if canManage}
							<Button size="sm" icon={Wrench} onclick={() => (draft.stopTimeoutS = fitTimeout)}>
								{t(`${P}.host.fitTimeout`, { seconds: String(fitTimeout) })}
							</Button>
						{/if}
					{/snippet}
				</Alert>
				<div class="fix">
					<p class="small">{t(`${P}.host.fixText.${draft.hostGraceSource}`, { seconds: String(recommended) })}</p>
					<CodeBlock code={hostFix} title={draft.hostGraceSource === 'stop_grace_period' ? 'docker-compose.yml' : 'fmm-server.service'} />
				</div>
			{:else}
				<p class="ok small">{t(`${P}.host.okText`, { host: String(draft.hostGraceS), needed: String(needed) })}</p>
			{/if}
			{/if}
		</div>
	</Panel>

	<div class="grid-2">
		<Panel title={t(`${P}.defaults.title`)} icon={Timer} subtitle={t(`${P}.defaults.subtitle`)}>
			<div class="stack">
				<NumberInput
					label={t(`${P}.defaults.delay`)}
					bind:value={draft.defaultDelayS}
					min={0}
					max={1800}
					step={15}
					unit={t('parametres-comptes.settings.units.s')}
					hint={t(`${P}.defaults.delayHint`)}
					disabled={!canManage}
				/>
				<Textarea
					label={t(`${P}.defaults.message`)}
					bind:value={draft.defaultMessage}
					rows={2}
					maxlength={200}
					counter
					placeholder={autoMessage}
					hint={t(`${P}.defaults.messageHint`)}
					disabled={!canManage}
				/>
				{#if draft.defaultMessage.trim().startsWith('/')}
					<Alert kind="warn" compact>{t(`${P}.defaults.slashWarn`)}</Alert>
				{/if}
			</div>
		</Panel>

		<Panel title={t(`${P}.crash.title`)} icon={RotateCw}>
			<div class="stack">
				<Toggle
					bind:checked={draft.autoRestart}
					label={t(`${P}.crash.autoRestart`)}
					description={t(`${P}.crash.autoRestartDesc`)}
					disabled={!canManage}
				/>
				<div class="numbers">
					<NumberInput
						label={t(`${P}.crash.max`)}
						bind:value={draft.autoRestartMax}
						min={1}
						max={10}
						disabled={!canManage || !draft.autoRestart}
					/>
					<NumberInput
						label={t(`${P}.crash.window`)}
						bind:value={draft.autoRestartWindowMin}
						min={1}
						max={120}
						unit={t('parametres-comptes.settings.units.min')}
						disabled={!canManage || !draft.autoRestart}
					/>
				</div>
				<p class="dim small">
					{draft.autoRestart
						? t(`${P}.crash.summary`, { max: draft.autoRestartMax, minutes: draft.autoRestartWindowMin })
						: t(`${P}.crash.off`)}
				</p>
			</div>
		</Panel>
	</div>

	{#if !mode.live}
	<Panel title={t(`${P}.schedule.title`)} icon={CalendarClock}>
		<div class="stack">
			<div class="numbers">
				<TextInput
					label={t(`${P}.schedule.nightly`)}
					mono
					maxlength={5}
					placeholder="04:00"
					bind:value={draft.nightlyCheckAt}
					error={errors.time}
					hint={t(`${P}.schedule.nightlyHint`)}
					disabled={!canManage}
				/>
				<Select label={t(`${P}.schedule.timezone`)} bind:value={draft.timezone} options={timezones} disabled={!canManage} />
			</div>
			<p class="dim small">
				{t(`${P}.schedule.note`)}
				<a href="/updates">{t(`${P}.schedule.updatesLink`)}</a> ·
				<button type="button" class="link" onclick={() => ongoto('saving')}>{t(`${P}.schedule.backupsLink`)}</button>
			</p>
		</div>
	</Panel>
	{/if}

	{#if canManage}
		<SaveBar {dirty} {saving} blocked={!valid} note={dirty && !valid ? t('parametres-comptes.settings.saveBar.invalid') : undefined} onsave={save} onreset={reset} />
	{/if}
</div>

<style>
	.numbers {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-4);
	}

	.small {
		font-size: var(--fs-sm);
	}

	.link {
		color: var(--c-link);
		font-weight: 600;
	}

	.link:hover {
		text-decoration: underline;
	}

	.ok {
		margin: 0;
		color: var(--c-ok);
	}

	.timeline {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		padding: var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.track {
		display: flex;
		height: calc(var(--row-h) * 0.8);
	}

	.seg {
		display: flex;
		align-items: center;
		padding: 0 var(--sp-2);
		overflow: hidden;
		white-space: nowrap;
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--c-text-inverse);
		box-shadow: var(--sh-raised);
	}

	.timeout {
		background: var(--c-orange);
	}

	.margin {
		background: repeating-linear-gradient(135deg, var(--c-orange-lo), var(--c-orange-lo) 4px, transparent 4px, transparent 8px);
	}

	.host {
		background: var(--c-green);
	}

	.host.short {
		background: var(--c-red);
		color: var(--c-text);
	}

	.fix {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.fix p {
		margin: 0;
	}
</style>
