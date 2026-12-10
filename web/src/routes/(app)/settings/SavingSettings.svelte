<!--
	Onglet « Sauvegardes » : autosaves natives de Factorio (server-settings.json : intervalle,
	emplacements, autosave_only_on_server, non_blocking_saving) et réglages par défaut des
	sauvegardes planifiées, reprises par le menu de chaque save. Il n'y a pas de copies à part :
	tout reste dans le dossier de la save concernée.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { CalendarClock, FileJson, FolderOpen, HardDriveDownload, Save as SaveIcon } from '@lucide/svelte';
	import { formatBytes, formatDuration, t } from '#lib/i18n/index.ts';
	import { audit } from '#lib/mock/audit.svelte.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import {
		apiErrorText,
		HOST_OS,
		SCHEDULED_INTERVALS_H,
		scheduledSlots,
		settingsApi,
		TIME_RE,
		type SavingSettings
	} from '#lib/mock/parametres-comptes.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Badge, Button, CodeBlock, NumberInput, Panel, Select, TextInput, Toggle } from '#lib/ui/index.ts';
	import SaveBar from './SaveBar.svelte';
	import { draftOf, notifySaved, same, settings } from './settings.svelte.ts';

	const P = 'parametres-comptes.settings.saving';
	const canManage = $derived(session.can('settings.manage'));
	const isLinux = HOST_OS === 'linux';

	let draft = $state<SavingSettings>(draftOf(settings.data.saving));
	let saving = $state(false);
	let serverError = $state<string | null>(null);

	const saved = $derived(settings.data.saving);
	const dirty = $derived(!same(draft, saved));

	const errors = $derived({
		from: TIME_RE.test(draft.scheduled.from) ? null : t('parametres-comptes.errors.saving.time_invalid'),
		to: TIME_RE.test(draft.scheduled.to) ? null : t('parametres-comptes.errors.saving.time_invalid')
	});
	const valid = $derived(!errors.from && !errors.to);

	const intervalOptions = $derived(
		SCHEDULED_INTERVALS_H.map((h) => ({ value: h as number, label: t(`${P}.scheduled.intervalOption`, { count: h }) }))
	);

	/** Historique couvert par la rotation des autosaves. */
	const autosaveSpan = $derived(formatDuration(draft.autosaveIntervalMin * draft.autosaveSlots * 60));

	const slots = $derived(scheduledSlots(draft.scheduled));
	const allDay = $derived(draft.scheduled.from === draft.scheduled.to);
	const coverage = $derived(slots.length ? formatDuration(Math.round((draft.scheduled.retention / slots.length) * 86400), 2) : '—');

	const ramNow = $derived(formatBytes(server.latestMetrics?.ram ?? 0));
	const ramTotal = formatBytes(SERVER.host.ramTotal);

	/** Clés de server-settings.json touchées par cet onglet (brouillon). */
	const preview = $derived(
		JSON.stringify(
			{
				autosave_interval: draft.autosaveIntervalMin,
				autosave_slots: draft.autosaveSlots,
				autosave_only_on_server: draft.autosaveOnlyOnServer,
				non_blocking_saving: isLinux && draft.nonBlockingSaving
			},
			null,
			2
		)
	);

	function reset() {
		draft = draftOf(saved);
		serverError = null;
	}

	async function save() {
		if (!valid || saving) return;
		saving = true;
		serverError = null;
		try {
			const result = await settingsApi.putSaving($state.snapshot(draft) as SavingSettings);
			const changed = Object.keys(result).filter((k) => !same(result[k as keyof SavingSettings], saved[k as keyof SavingSettings]));
			settings.data.saving = result;
			draft = draftOf(result);
			audit.record('settings.update', { kind: 'settings', id: 'saving' }, { keys: changed.join(', ') });
			// Les défauts planifiés s'appliquent tout de suite ; les clés de server-settings.json au prochain démarrage.
			// En production, le manager les applique à chaud (RCON) ou redémarre dès que le serveur est vide.
			const nextStart = !mode.live && changed.some((k) => k !== 'scheduled');
			notifySaved(t(`${P}.saved`), nextStart);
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

	<div class="grid-2">
		<Panel title={t(`${P}.autosave.title`)} icon={SaveIcon} subtitle={t(`${P}.autosave.subtitle`)}>
			<div class="stack">
				<div class="fields">
					<NumberInput
						label={t(`${P}.autosave.interval`)}
						bind:value={draft.autosaveIntervalMin}
						min={1}
						max={120}
						unit={t('parametres-comptes.settings.units.min')}
						hint={t(`${P}.autosave.intervalHint`)}
						width="100%"
						disabled={!canManage}
					/>
					<NumberInput
						label={t(`${P}.autosave.slots`)}
						bind:value={draft.autosaveSlots}
						min={1}
						max={50}
						hint={t(`${P}.autosave.slotsHint`)}
						width="100%"
						disabled={!canManage}
					/>
				</div>
				{#if draft.autosaveIntervalMin > 10}
					<Alert kind="warn" compact>{t(`${P}.autosave.intervalWarn`, { minutes: draft.autosaveIntervalMin })}</Alert>
				{/if}
				<p class="note">{t(`${P}.autosave.rotation`, { slots: draft.autosaveSlots, span: autosaveSpan })}</p>
				<p class="dim small">{t(`${P}.autosave.overrides`)}</p>
			</div>
		</Panel>

		<Panel title={t(`${P}.writing.title`)} icon={HardDriveDownload} subtitle={t(`${P}.writing.subtitle`)}>
			<div class="stack">
				<div class="option">
					<Toggle
						bind:checked={draft.autosaveOnlyOnServer}
						label={t(`${P}.writing.onlyServer`)}
						description={t(`${P}.writing.onlyServerDesc`)}
						disabled={!canManage}
					/>
					<code class="key">autosave_only_on_server</code>
				</div>
				{#if !draft.autosaveOnlyOnServer}
					<Alert kind="info" compact>{t(`${P}.writing.onlyServerOff`)}</Alert>
				{/if}

				<div class="option">
					<Toggle
						bind:checked={draft.nonBlockingSaving}
						label={t(`${P}.writing.nonBlocking`)}
						description={t(`${P}.writing.nonBlockingDesc`)}
						disabled={!canManage || !isLinux}
					/>
					<span class="badges">
						<Badge status="warn">{t(`${P}.writing.experimental`)}</Badge>
						<Badge status="neutral">{t(`${P}.writing.linuxOnly`)}</Badge>
						<code class="key">non_blocking_saving</code>
					</span>
				</div>
				{#if !isLinux}
					<p class="dim small">{t(`${P}.writing.notLinux`)}</p>
				{:else}
					<p class="dim small">{t(`${P}.writing.host`, { deploy: SERVER.deploy === 'docker' ? 'Docker' : 'systemd' })}</p>
				{/if}
				{#if isLinux && draft.nonBlockingSaving}
					<Alert kind="warn" compact>{t(`${P}.writing.nonBlockingWarn`, { ram: ramNow, total: ramTotal })}</Alert>
				{/if}
			</div>
		</Panel>
	</div>

	<Panel title={t(`${P}.scheduled.title`)} icon={CalendarClock} subtitle={t(`${P}.scheduled.subtitle`)}>
		<div class="stack">
			<Toggle
				bind:checked={draft.scheduled.enabledForNewSaves}
				label={t(`${P}.scheduled.enabled`)}
				description={t(`${P}.scheduled.enabledDesc`)}
				disabled={!canManage}
			/>
			{#if !draft.scheduled.enabledForNewSaves}
				<Alert kind="warn" compact>{t(`${P}.scheduled.disabledNote`)}</Alert>
			{/if}

			<div class="fields four">
				<Select
					label={t(`${P}.scheduled.interval`)}
					bind:value={draft.scheduled.intervalH}
					options={intervalOptions}
					disabled={!canManage}
				/>
				<NumberInput
					label={t(`${P}.scheduled.retention`)}
					bind:value={draft.scheduled.retention}
					min={1}
					max={100}
					unit={t(`${P}.scheduled.retentionUnit`)}
					hint={t(`${P}.scheduled.retentionHint`)}
					width="100%"
					disabled={!canManage}
				/>
				{#if !mode.live}
				<TextInput
					label={t(`${P}.scheduled.from`)}
					mono
					maxlength={5}
					placeholder="00:00"
					bind:value={draft.scheduled.from}
					error={errors.from}
					hint={t(`${P}.scheduled.hoursHint`, { tz: settings.data.shutdown.timezone })}
					disabled={!canManage}
				/>
				<TextInput
					label={t(`${P}.scheduled.to`)}
					mono
					maxlength={5}
					placeholder="00:00"
					bind:value={draft.scheduled.to}
					error={errors.to}
					hint={allDay ? t(`${P}.scheduled.allDayHint`) : undefined}
					disabled={!canManage}
				/>
				{/if}
			</div>
			{#if !mode.live}

			<Toggle
				bind:checked={draft.scheduled.onlyIfActivity}
				label={t(`${P}.scheduled.onlyIfActivity`)}
				description={t(`${P}.scheduled.onlyIfActivityDesc`)}
				disabled={!canManage}
			/>

			<div class="schedule">
				<div class="schedule-head">
					<span class="caption">{t(`${P}.scheduled.slots`)}</span>
					{#if slots.length}
						<Badge status="info">{t(`${P}.scheduled.perDay`, { count: slots.length })}</Badge>
						<span class="dim small">{t(`${P}.scheduled.coverage`, { duration: coverage })}</span>
					{/if}
				</div>
				{#if slots.length}
					<ul class="slots" role="list">
						{#each slots as slot (slot)}<li class="mono">{slot}</li>{/each}
					</ul>
				{:else}
					<p class="dim small">{t(`${P}.scheduled.slotsNone`)}</p>
				{/if}
			</div>
			{/if}

			<p class="dim small">{t(`${P}.scheduled.where`)}</p>
			<div class="per-save">
				<span class="small">{t(`${P}.scheduled.perSave`)}</span>
				<Button size="sm" icon={FolderOpen} href="/saves">{t(`${P}.scheduled.savesLink`)}</Button>
			</div>
		</div>
	</Panel>

	<Panel title={t(`${P}.preview.title`)} icon={FileJson} subtitle={t(`${P}.preview.subtitle`)}>
		<CodeBlock code={preview} title="server-settings.json" />
	</Panel>

	{#if canManage}
		<SaveBar {dirty} {saving} blocked={!valid} note={dirty && !valid ? t('parametres-comptes.settings.saveBar.invalid') : undefined} onsave={save} onreset={reset} />
	{/if}
</div>

<style>
	/* Grille régulière : libellés et champs alignés, largeurs identiques. */
	.fields {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--sp-4);
		align-items: start;
	}

	.fields.four {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	@media (max-width: 900px) {
		.fields.four {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media (max-width: 520px) {
		.fields,
		.fields.four {
			grid-template-columns: 1fr;
		}
	}

	.small {
		font-size: var(--fs-sm);
	}

	.note {
		margin: 0;
		padding: var(--sp-2) var(--sp-3);
		font-size: var(--fs-sm);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.option {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.badges {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}

	.key {
		align-self: flex-start;
		font-family: var(--font-mono);
		font-size: var(--fs-xs);
		padding: 0 var(--sp-2);
		background: var(--c-deep);
		color: var(--c-ocre);
		border-radius: var(--radius);
	}

	.schedule {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		padding: var(--sp-3) var(--sp-4);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.schedule-head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-3);
	}

	.caption {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.slots {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.slots li {
		padding: 2px var(--sp-2);
		font-size: var(--fs-sm);
		color: var(--c-heading);
		background: var(--c-frame);
		box-shadow: var(--sh-raised);
		border-radius: var(--radius);
	}

	.per-save {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-3);
		padding-top: var(--sp-3);
		border-top: 1px solid var(--c-divider);
	}
</style>
