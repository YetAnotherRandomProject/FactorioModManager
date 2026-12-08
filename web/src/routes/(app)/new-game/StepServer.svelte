<!-- Nouvelle partie, étape 4 : surcharge de server-settings pour cette save, puis récapitulatif. -->
<script lang="ts">
	import { ClipboardList, SlidersHorizontal, Undo2 } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import {
		GLOBAL_SERVER_SETTINGS,
		SERVER_SETTING_KEYS,
		type ServerSettingKey,
		type ServerSettingValue
	} from '#lib/mock/partie-headless-copies.ts';
	import { BUILTIN_MODS } from '#lib/mock/types.ts';
	import { Badge, Button, CodeBlock, KeyValue, NumberInput, Panel, Select, Toggle } from '#lib/ui/index.ts';
	import type { KeyValueItem } from '#lib/ui/types.ts';
	import type { Draft } from './draft.svelte.ts';
	import { presetLabel } from './labels.ts';

	interface Props {
		draft: Draft;
	}

	let { draft }: Props = $props();

	const NUMBER_LIMITS: Partial<Record<ServerSettingKey, { min: number; max: number; unit?: string }>> = {
		max_players: { min: 0, max: 255 },
		autosave_interval: { min: 1, max: 120, unit: 'min' },
		autosave_slots: { min: 1, max: 50 },
		afk_autokick_interval: { min: 0, max: 600, unit: 'min' }
	};

	function display(key: ServerSettingKey, v: ServerSettingValue): string {
		if (typeof v === 'boolean') return t(v ? 'common.actions.yes' : 'common.actions.no');
		if (key === 'allow_commands') return t(`partie-headless-copies.newGame.server.allowCommands.${v}`);
		if (key === 'max_players' && v === 0) return t('partie-headless-copies.newGame.server.unlimited');
		if (key === 'afk_autokick_interval' && v === 0) return t('partie-headless-copies.newGame.server.never');
		const unit = NUMBER_LIMITS[key]?.unit;
		return unit ? `${v} ${t(`partie-headless-copies.units.${unit}`)}` : String(v);
	}

	function reset(key: ServerSettingKey) {
		draft.overrides[key] = { on: false, value: GLOBAL_SERVER_SETTINGS[key] };
	}

	const pack = $derived(draft.packMode === 'shared' ? draft.sharedPack?.name : draft.packName);
	const enabled = $derived(draft.effectiveMods.filter((m) => m.enabled).length);
	const warnings = $derived(draft.checks.filter((c) => c.kind !== 'ok').length);

	const summary = $derived<KeyValueItem[]>([
		{ label: t('common.fields.name'), value: draft.name },
		{ label: t('partie-headless-copies.newGame.game.slug'), value: draft.slug.slug, mono: true },
		{
			label: t('new-game.summary.version'),
			value: draft.version,
			mono: true,
			hint: draft.status === 'download' ? t('new-game.summary.versionDownload') : undefined
		},
		{
			label: t('common.fields.modpack'),
			value: `${pack ?? '—'} (${t(`common.packKind.${draft.packMode === 'shared' ? 'shared' : 'frozen'}`)}) · ${t('common.units.mods', { count: enabled })}`,
			hint: warnings ? t('partie-headless-copies.newGame.summary.warnings', { count: warnings }) : undefined
		},
		{
			label: t('new-game.summary.downloads'),
			value: draft.portalDownloads.length ? t('new-game.summary.downloadCount', { count: draft.portalDownloads.length }) : t('new-game.summary.noDownload')
		},
		{
			label: t('partie-headless-copies.newGame.summary.dlc'),
			value: BUILTIN_MODS.filter((d) => draft.builtins[d]).map((d) => t(`common.dlc.${d}`)).join(', ') || t('common.dlc.base')
		},
		{
			label: t('partie-headless-copies.newGame.summary.map'),
			value:
				draft.mapSource === 'exchange'
					? t('partie-headless-copies.newGame.summary.exchange')
					: draft.rawGen !== null || draft.rawSettings !== null
						? t('partie-headless-copies.newGame.summary.rawJson')
						: presetLabel(draft.preset)
		},
		{
			label: t('new-game.summary.startup'),
			value: draft.contributions.startup.length
				? t('new-game.summary.startupCount', { count: draft.startupChanged.length, total: draft.contributions.startup.length })
				: t('new-game.summary.startupNone')
		},
		{ label: t('partie-headless-copies.newGame.map.seed'), value: draft.seedValue !== null ? String(draft.seedValue) : t('partie-headless-copies.newGame.map.seedRandom'), mono: true },
		{
			label: t('partie-headless-copies.newGame.summary.overrides'),
			value: draft.overrideCount ? t('partie-headless-copies.newGame.summary.overrideCount', { count: draft.overrideCount }) : t('partie-headless-copies.newGame.summary.inherit')
		}
	]);
</script>

<div class="cols">
	<Panel title={t('partie-headless-copies.newGame.server.title')} subtitle={t('partie-headless-copies.newGame.server.subtitle')} icon={SlidersHorizontal} inset>
		<ul class="settings">
			{#each SERVER_SETTING_KEYS as key (key)}
				{@const o = draft.overrides[key]}
				{@const limits = NUMBER_LIMITS[key]}
				<li class:on={o.on}>
					<div class="label">
						<span class="mono">{key}</span>
						<span class="dim small">{t(`partie-headless-copies.newGame.server.keys.${key}`)}</span>
					</div>
					<div class="value">
						{#if !o.on}
							<span class="dim">{t('partie-headless-copies.newGame.server.inherited', { value: display(key, GLOBAL_SERVER_SETTINGS[key]) })}</span>
						{:else if typeof o.value === 'boolean'}
							<Toggle size="sm" checked={o.value} ariaLabel={key} onchange={(v) => (o.value = v)} />
						{:else if key === 'allow_commands'}
							<Select
								size="sm"
								value={String(o.value)}
								options={['admins-only', 'true', 'false'].map((v) => ({ value: v, label: t(`partie-headless-copies.newGame.server.allowCommands.${v}`) }))}
								onchange={(v) => (o.value = v)}
							/>
						{:else if typeof o.value === 'number' && limits}
							<NumberInput
								value={o.value}
								min={limits.min}
								max={limits.max}
								width="130px"
								unit={limits.unit ? t(`partie-headless-copies.units.${limits.unit}`) : undefined}
								onchange={(v) => (o.value = v)}
							/>
						{/if}
					</div>
					<div class="act">
						{#if o.on}
							<Button size="sm" variant="ghost" icon={Undo2} onclick={() => reset(key)}>{t('partie-headless-copies.newGame.server.inherit')}</Button>
						{:else}
							<Button size="sm" onclick={() => (o.on = true)}>{t('partie-headless-copies.newGame.server.override')}</Button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
		{#snippet footer()}
			<span class="dim small">{t('partie-headless-copies.newGame.server.footer')}</span>
			<span class="spacer"></span>
			<a class="small" href="/settings">{t('partie-headless-copies.newGame.server.globalLink')}</a>
		{/snippet}
	</Panel>

	<Panel title={t('partie-headless-copies.newGame.summary.title')} icon={ClipboardList}>
		{#snippet actions()}
			{#if draft.stepErrors.length}
				<Badge status="error">{t('partie-headless-copies.newGame.summary.incomplete', { count: draft.stepErrors.length })}</Badge>
			{:else}
				<Badge status="ok">{t('partie-headless-copies.newGame.summary.ready')}</Badge>
			{/if}
		{/snippet}
		<div class="stack">
			<KeyValue items={summary} labelWidth="38%" />
			<CodeBlock title={t('partie-headless-copies.newGame.summary.command')} code={draft.commandLine} maxHeight="200px" />
			<p class="dim small">{t('new-game.summary.after')}</p>
		</div>
	</Panel>
</div>

<style>
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(320px, 2fr);
		gap: var(--sp-4);
		align-items: start;
	}

	.settings {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.settings li {
		display: grid;
		grid-template-columns: minmax(180px, 1.2fr) minmax(0, 1fr) auto;
		gap: var(--sp-3);
		align-items: center;
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
		min-height: var(--row-h);
	}

	.settings li.on {
		background: var(--c-row-selected);
	}

	.label {
		display: flex;
		flex-direction: column;
	}

	.small {
		font-size: var(--fs-xs);
	}

	@media (max-width: 1200px) {
		.cols {
			grid-template-columns: 1fr;
		}
	}
</style>
