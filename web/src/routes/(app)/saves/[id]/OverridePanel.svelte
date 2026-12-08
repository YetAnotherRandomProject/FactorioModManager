<!--
	Détail d'une save : surcharge de `server-settings` propre à la save (PLAN.md §2.2,
	`server_settings_override`). Chaque clé reprend la valeur globale tant qu'elle n'est pas
	surchargée ; le JSON effectif est écrit à l'activation.
-->
<script lang="ts">
	import { SlidersHorizontal } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { SERVER_SETTING_KEYS, effectiveServerSettings, type OverrideValue } from '#lib/mock/saves.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { Save } from '#lib/mock/types.ts';
	import { latency } from '#lib/mock/util.ts';
	import { Alert, Button, Checkbox, CodeBlock, NumberInput, Panel, TextInput, Toggle, toast } from '#lib/ui/index.ts';

	interface Props {
		save: Save;
	}

	let { save }: Props = $props();

	let enabled = $state<Record<string, boolean>>(Object.fromEntries(SERVER_SETTING_KEYS.map((k) => [k.key, false])));
	let values = $state<Record<string, OverrideValue>>(Object.fromEntries(SERVER_SETTING_KEYS.map((k) => [k.key, k.global])));
	let saving = $state(false);
	let showJson = $state(false);

	function reset() {
		const override = save.serverSettingsOverride ?? {};
		enabled = Object.fromEntries(SERVER_SETTING_KEYS.map((k) => [k.key, k.key in override]));
		values = Object.fromEntries(SERVER_SETTING_KEYS.map((k) => [k.key, override[k.key] ?? k.global]));
	}

	$effect(() => {
		void save.serverSettingsOverride;
		reset();
	});

	const canManage = $derived(session.can('settings.manage'));
	const running = $derived(saves.isActive(save) && server.isRunning);
	const draft = $derived(Object.fromEntries(SERVER_SETTING_KEYS.filter((k) => enabled[k.key]).map((k) => [k.key, values[k.key]])));
	const changed = $derived(JSON.stringify(draft) !== JSON.stringify(save.serverSettingsOverride ?? {}));
	const json = $derived(JSON.stringify(effectiveServerSettings({ ...save, serverSettingsOverride: draft }), null, 2));

	function num(key: string): number {
		return Number(values[key]);
	}

	function display(value: OverrideValue): string {
		if (typeof value === 'boolean') return value ? t('common.actions.yes') : t('common.actions.no');
		return String(value);
	}

	async function apply() {
		saving = true;
		await latency(300, 600);
		saves.setOverride(save.id, draft);
		saving = false;
		toast.success(t('saves.override.saved', { count: Object.keys(draft).length }), { title: running ? t('saves.override.nextStart') : undefined });
	}
</script>

<Panel title={t('saves.override.title')} icon={SlidersHorizontal} subtitle="server-settings.json">
	<div class="stack">
		<p class="dim small">{t('saves.override.intro')}</p>
		<div class="keys">
			{#each SERVER_SETTING_KEYS as k (k.key)}
				<div class="key" class:on={enabled[k.key]}>
					<Checkbox bind:checked={enabled[k.key]} disabled={!canManage} ariaLabel={t('saves.override.toggle', { key: k.key })} />
					<div class="label">
						<span class="mono">{k.key}</span>
						<span class="dim small">{t(`saves.override.keys.${k.key}`)} · {t('saves.override.global', { value: display(k.global) })}</span>
					</div>
					<div class="input">
						{#if enabled[k.key]}
							{#if k.type === 'number'}
								<NumberInput value={num(k.key)} min={k.min} max={k.max} width="110px" disabled={!canManage} onchange={(v) => (values[k.key] = v)} />
							{:else if k.type === 'boolean'}
								<Toggle checked={values[k.key] === true} size="sm" disabled={!canManage} ariaLabel={k.key} onchange={(v) => (values[k.key] = v)} />
							{:else}
								<TextInput value={String(values[k.key])} size="sm" disabled={!canManage} maxlength={200} oninput={(v) => (values[k.key] = v)} />
							{/if}
						{:else}
							<span class="dim">{display(k.global)}</span>
						{/if}
					</div>
				</div>
			{/each}
		</div>

		{#if changed}
			<Alert kind="info" compact>{running ? t('saves.override.changedRunning') : t('saves.override.changed')}</Alert>
		{/if}

		<div class="row">
			<Button size="sm" variant="ghost" onclick={() => (showJson = !showJson)}>{showJson ? t('saves.override.hideJson') : t('saves.override.showJson')}</Button>
			<span class="spacer"></span>
			{#if canManage && changed}
				<Button size="sm" variant="ghost" onclick={reset}>{t('common.actions.cancel')}</Button>
				<Button size="sm" variant="confirm" loading={saving} onclick={apply}>{t('common.actions.save')}</Button>
			{/if}
		</div>
		{#if showJson}
			<CodeBlock code={json} title={t('saves.override.effective')} maxHeight="280px" />
		{/if}
	</div>
</Panel>

<style>
	.keys {
		display: flex;
		flex-direction: column;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.key {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) minmax(110px, 40%);
		gap: var(--sp-3);
		align-items: center;
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
	}

	.key:last-child {
		border-bottom: none;
	}

	.key.on .mono {
		color: var(--c-orange-hi);
	}

	.label {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.input {
		display: flex;
		justify-content: flex-end;
	}

	.small {
		font-size: var(--fs-xs);
		margin: 0;
	}
</style>
