<!--
	Formulaire des réglages de mods (une portée : startup, runtime-global ou runtime-per-user),
	construit depuis les prototypes lus par le jeu (`--dump-data`). Regroupé par mod, avec
	recherche ; chaque réglage modifié peut revenir à sa valeur enregistrée ou au défaut du mod.
-->
<script lang="ts">
	import { Puzzle, RotateCcw, Search, Undo2 } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { loc, sameValue, type Color, type SettingDef, type SettingValue } from '#lib/api/modsettings.ts';
	import { Badge, EmptyState, IconButton, NumberInput, Select, TextInput, Toggle } from '#lib/ui/index.ts';

	interface Props {
		defs: SettingDef[];
		/** Valeurs enregistrées (absentes : défaut du mod). */
		values: Record<string, SettingValue>;
		/** Modifications en cours (null : retour au défaut). */
		edits: Record<string, SettingValue | null>;
		/** Remarque affichée sous un réglage (valeur en jeu, en attente…). */
		notes?: Record<string, string>;
		/** Libellé d'un mod (titre du portail…). */
		modLabel?: (name: string) => string;
		disabled?: boolean;
	}

	let { defs, values, edits = $bindable(), notes = {}, modLabel = (n) => n, disabled = false }: Props = $props();

	let query = $state('');

	const visible = $derived(defs.filter((d) => !d.hidden));
	const filtered = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q) return visible;
		return visible.filter((d) =>
			`${d.name} ${loc(d.label, '')} ${loc(d.description, '')} ${d.mod_name ?? ''}`.toLowerCase().includes(q)
		);
	});
	const groups = $derived.by(() => {
		const map = new Map<string, SettingDef[]>();
		for (const d of filtered) {
			const k = d.mod_name ?? '';
			map.set(k, [...(map.get(k) ?? []), d]);
		}
		return [...map.entries()];
	});

	function stored(d: SettingDef): SettingValue {
		return values[d.name] ?? d.default;
	}

	function current(d: SettingDef): SettingValue {
		if (d.name in edits) return edits[d.name] ?? d.default;
		return stored(d);
	}

	function set(d: SettingDef, v: SettingValue) {
		const next = { ...edits };
		if (sameValue(v, stored(d)) && !(d.name in values && sameValue(v, d.default) && edits[d.name] === null)) delete next[d.name];
		else next[d.name] = v;
		edits = next;
	}

	function undo(d: SettingDef) {
		const next = { ...edits };
		delete next[d.name];
		edits = next;
	}

	function toDefault(d: SettingDef) {
		const next = { ...edits };
		if (d.name in values) next[d.name] = null;
		else delete next[d.name];
		edits = next;
	}

	/* Couleurs : composantes 0..1 (ou 0..255 pour certains mods). */
	function scale(c: Color): number {
		return Math.max(c.r, c.g, c.b) > 1 ? 255 : 1;
	}
	function hex(c: Color): string {
		const k = scale(c);
		const h = (x: number) => Math.round(Math.min(1, Math.max(0, x / k)) * 255).toString(16).padStart(2, '0');
		return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
	}
	function fromHex(d: SettingDef, value: string) {
		const prev = current(d) as Color;
		const k = scale(prev);
		const p = (i: number) => Math.round((parseInt(value.slice(i, i + 2), 16) / 255) * k * 1000) / 1000;
		set(d, { r: p(1), g: p(3), b: p(5), a: prev.a ?? (k === 255 ? 255 : 1) });
	}

	function display(d: SettingDef, v: SettingValue): string {
		if (typeof v === 'boolean') return t(v ? 'common.actions.yes' : 'common.actions.no');
		if (typeof v === 'object') return hex(v);
		if (d.kind === 'string') return loc(d.values?.[v], String(v)) || '""';
		return String(v);
	}
</script>

<div class="settings-form">
	{#if visible.length > 8}
		<TextInput size="sm" type="search" icon={Search} bind:value={query} placeholder={t('mod-settings.search')} />
	{/if}

	{#if !visible.length}
		<EmptyState title={t('mod-settings.none')} />
	{:else if !filtered.length}
		<p class="dim small">{t('mod-settings.noMatch')}</p>
	{/if}

	{#each groups as [mod, list] (mod)}
		<section>
			<h4 class="group">
				<Puzzle size={13} aria-hidden="true" />
				{mod ? modLabel(mod) : t('mod-settings.unknownMod')}
				{#if mod && modLabel(mod) !== mod}<span class="mono dim small">{mod}</span>{/if}
				<span class="dim small">· {t('mod-settings.count', { count: list.length })}</span>
			</h4>
			<div class="rows">
				{#each list as d (d.name)}
					{@const v = current(d)}
					{@const edited = d.name in edits}
					{@const custom = !sameValue(v, d.default)}
					<div class="row-setting" class:edited>
						<div class="info">
							<span class="label">{loc(d.label, d.name)}</span>
							<span class="mono dim small">{d.name}</span>
							{#if loc(d.description, '')}<span class="dim small desc">{loc(d.description, '')}</span>{/if}
							{#if notes[d.name]}<span class="small note">{notes[d.name]}</span>{/if}
						</div>
						<div class="ctl">
							{#if d.kind === 'bool'}
								<Toggle size="sm" checked={v === true} ariaLabel={d.name} {disabled} onchange={(c) => set(d, c)} />
							{:else if d.allowed && d.kind === 'string'}
								<Select
									size="sm"
									value={String(v)}
									{disabled}
									options={d.allowed.map((a) => ({ value: String(a), label: loc(d.values?.[String(a)], String(a)) }))}
									onchange={(a) => set(d, a)}
								/>
							{:else if d.allowed}
								<Select
									size="sm"
									value={Number(v)}
									{disabled}
									options={d.allowed.map((a) => ({ value: Number(a), label: String(a) }))}
									onchange={(a) => set(d, a)}
								/>
							{:else if d.kind === 'int' || d.kind === 'double'}
								<NumberInput
									width="100%"
									value={Number(v)}
									min={d.min}
									max={d.max}
									step={d.kind === 'int' ? 1 : 0.01}
									{disabled}
									onchange={(n) => set(d, d.kind === 'int' ? Math.round(n) : n)}
								/>
							{:else if d.kind === 'color'}
								<input
									class="color"
									type="color"
									aria-label={d.name}
									value={hex(v as Color)}
									{disabled}
									onchange={(e) => fromHex(d, (e.currentTarget as HTMLInputElement).value)}
								/>
							{:else}
								<TextInput size="sm" value={String(v)} {disabled} oninput={(s) => set(d, s)} />
							{/if}
						</div>
						<div class="state">
							{#if edited}
								<Badge status="warn">{t('mod-settings.edited')}</Badge>
								<IconButton size="sm" icon={Undo2} label={t('mod-settings.undo')} onclick={() => undo(d)} />
							{:else if custom}
								<Badge status="info">{t('mod-settings.custom')}</Badge>
							{/if}
							{#if custom}
								<IconButton
									size="sm"
									icon={RotateCcw}
									label={t('mod-settings.reset', { value: display(d, d.default) })}
									{disabled}
									onclick={() => toDefault(d)}
								/>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		</section>
	{/each}
</div>

<style>
	.settings-form {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}
	.group {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin: 0 0 var(--sp-2);
		font-size: var(--fs-sm);
	}
	.rows {
		display: flex;
		flex-direction: column;
		border: 1px solid var(--c-divider);
		border-radius: var(--radius);
	}
	.row-setting {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 14rem 7rem;
		gap: var(--sp-3);
		align-items: center;
		padding: var(--sp-2) var(--sp-3);
	}
	.row-setting + .row-setting {
		border-top: 1px solid var(--c-divider);
	}
	.row-setting.edited {
		background: var(--c-warn-bg);
	}
	.info {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.label {
		font-weight: 600;
	}
	.desc {
		white-space: pre-line;
	}
	.note {
		color: var(--c-info);
	}
	.state {
		display: flex;
		gap: var(--sp-1);
		align-items: center;
		justify-content: flex-end;
	}
	.small {
		font-size: var(--fs-xs);
		margin: 0;
	}
	.color {
		width: 3rem;
		height: var(--control-h);
		padding: 0;
		border: 1px solid var(--c-divider);
		background: none;
	}
	@media (max-width: 720px) {
		.row-setting {
			grid-template-columns: 1fr;
		}
		.state {
			justify-content: flex-start;
		}
	}
</style>
