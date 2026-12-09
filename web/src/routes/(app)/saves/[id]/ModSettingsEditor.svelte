<!--
	Détail d'une save : édition des réglages des mods (serveur réel). Les prototypes viennent de
	`--dump-data` (tâche « inspect », mise en cache) ; l'enregistrement réécrit le
	mod-settings.dat de la save et applique les réglages de carte par RCON.
-->
<script lang="ts">
	import { SlidersHorizontal } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { inspectSave, putSaveValues, saveForm, type Edits, type SaveForm, type SettingScope, type SettingValue } from '#lib/api/modsettings.ts';
	import SettingsForm from '#lib/modsettings/SettingsForm.svelte';
	import { Alert, Button, Modal, ProgressBar, Spinner, Tabs, toast } from '#lib/ui/index.ts';

	interface Props {
		open: boolean;
		saveId: string;
		canEdit: boolean;
		modLabel?: (name: string) => string;
	}

	let { open = $bindable(), saveId, canEdit, modLabel }: Props = $props();

	const SCOPES: SettingScope[] = ['startup', 'runtime-global', 'runtime-per-user'];

	let form = $state<SaveForm | null>(null);
	let loading = $state(false);
	let analyzing = $state(false);
	let progress = $state<{ message: string; value: number | null }>({ message: '', value: null });
	let error = $state<string | null>(null);
	let saving = $state(false);
	let scope = $state<string>('startup');
	let edits = $state<Record<SettingScope, Record<string, SettingValue | null>>>({ startup: {}, 'runtime-global': {}, 'runtime-per-user': {} });

	const defs = $derived(form?.inspection?.settings ?? []);
	const count = $derived(SCOPES.reduce((n, s) => n + Object.keys(edits[s]).length, 0));

	function show(v: SettingValue): string {
		return typeof v === 'object' ? JSON.stringify(v) : String(v);
	}

	const notes = $derived.by(() => {
		const out: Record<string, string> = {};
		for (const [k, v] of Object.entries(form?.live ?? {})) out[k] = t('mod-settings.editor.liveValue', { value: show(v) });
		for (const [k, v] of Object.entries(form?.pending_runtime ?? {})) out[k] = t('mod-settings.editor.pendingValue', { value: show(v) });
		return out;
	});

	/** Valeurs affichées : runtime-global en jeu si la partie tourne (la save garde les siennes). */
	function valuesOf(s: SettingScope): Record<string, SettingValue> {
		const v = { ...(form?.values[s] ?? {}) };
		if (s === 'runtime-global') Object.assign(v, form?.live ?? {}, form?.pending_runtime ?? {});
		return v;
	}

	async function load() {
		loading = true;
		error = null;
		try {
			form = await saveForm(saveId);
			if (!form.inspection && form.job !== null) await analyze();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			loading = false;
		}
	}

	async function analyze() {
		analyzing = true;
		error = null;
		try {
			await inspectSave(saveId, (message, value) => (progress = { message, value }));
			form = await saveForm(saveId);
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			analyzing = false;
		}
	}

	async function save() {
		saving = true;
		try {
			const body: Edits = {};
			for (const s of SCOPES) if (Object.keys(edits[s]).length) body[s] = edits[s];
			const r = await putSaveValues(saveId, body);
			form = r;
			edits = { startup: {}, 'runtime-global': {}, 'runtime-per-user': {} };
			toast.success(t('mod-settings.editor.saved', { count: r.changed?.length ?? 0 }));
			if (body['runtime-global']) toast.info(t(r.applied_live ? 'mod-settings.editor.savedLive' : 'mod-settings.editor.queued'));
			if (r.live_errors?.length) toast.error(t('mod-settings.editor.liveErrors', { errors: r.live_errors.join(' · ') }));
			if (r.restart_needed) toast.warn(t('mod-settings.editor.restart'));
		} catch (e) {
			toast.error(e instanceof Error ? e.message : String(e));
		} finally {
			saving = false;
		}
	}

	$effect(() => {
		if (open && !form && !loading) void load();
	});

	function close() {
		form = null;
		edits = { startup: {}, 'runtime-global': {}, 'runtime-per-user': {} };
	}
</script>

<Modal bind:open title={t('mod-settings.editor.title')} icon={SlidersHorizontal} size="xl" locked={saving} onclose={close}>
	<div class="stack">
		{#if loading && !analyzing}
			<Spinner />
		{:else if analyzing}
			<ProgressBar value={progress.value === null ? null : progress.value * 100} label={progress.message || t('mod-settings.editor.analyzing')} />
		{:else if error}
			<Alert kind="error">{t('mod-settings.editor.failed', { error })}</Alert>
			<div class="row"><Button onclick={form ? analyze : load}>{t('mod-settings.editor.retry')}</Button></div>
		{:else if form && !form.inspection}
			<p>{t('mod-settings.editor.analyzeIntro')}</p>
			<div class="row"><Button variant="primary" onclick={analyze} disabled={!canEdit}>{t('mod-settings.editor.analyze')}</Button></div>
		{:else if form}
			<p class="dim small">
				{t(form.source === 'upload' ? 'mod-settings.editor.sourceUpload' : form.source === 'save' ? 'mod-settings.editor.sourceSave' : 'mod-settings.editor.sourceNone')}
			</p>
			<Tabs
				bind:active={scope}
				tabs={SCOPES.map((s) => ({
					id: s,
					label: `${t(`mod-settings.scopes.${s}`)} (${defs.filter((d) => d.scope === s && !d.hidden).length})`
				}))}
			>
				{#snippet children(active)}
					{@const s = active as SettingScope}
					<div class="stack">
						<p class="dim small">{t(`mod-settings.scopeHints.${s}`)}</p>
						<SettingsForm
							defs={defs.filter((d) => d.scope === s)}
							values={valuesOf(s)}
							bind:edits={edits[s]}
							notes={s === 'runtime-global' ? notes : {}}
							{modLabel}
							disabled={!canEdit}
						/>
					</div>
				{/snippet}
			</Tabs>
		{/if}
	</div>
	{#snippet footer()}
		{#if count}<span class="dim">{t('mod-settings.editor.pending', { count })}</span>{/if}
		<span class="spacer"></span>
		<Button variant="ghost" onclick={() => (open = false)} disabled={saving}>{t('common.actions.cancel')}</Button>
		{#if canEdit && form?.inspection}
			<Button variant="confirm" loading={saving} disabled={!count} onclick={save}>{t('mod-settings.editor.save')}</Button>
		{/if}
	{/snippet}
</Modal>

<style>
	.small {
		font-size: var(--fs-xs);
		margin: 0;
	}
</style>
