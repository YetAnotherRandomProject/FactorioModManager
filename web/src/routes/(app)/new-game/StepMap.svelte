<!--
	Nouvelle partie, étape 3 : génération de carte. Preset (du jeu ou fourni par un mod du pack),
	seed ou chaîne d'échange ; formulaire sur une grille régulière (libellé à gauche, champ à
	droite) qui s'adapte au modpack : ressources ajoutées par les mods, presets des mods, réglages
	startup du pack qui influent sur la carte, surfaces ajoutées. Ou JSON brut validé.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { Braces, Check, Dices, FileJson, Map as MapIcon, Mountain, Puzzle, RotateCcw, Settings2, Shuffle, Undo2 } from '@lucide/svelte';
	import { formatBytes, formatPercent, t } from '#lib/i18n/index.ts';
	import type { ModResourceDef, StartupSettingDef, StartupValue } from '#lib/mock/new-game.ts';
	import { MAP_PRESETS, MAX_JSON_BYTES, MULTIPLIERS, RESOURCES, SAMPLE_EXCHANGE_STRING, type JsonCheck } from '#lib/mock/partie-headless-copies.ts';
	import { Alert, Badge, Button, IconButton, NumberInput, Panel, Segmented, Select, Spinner, Tabs, TextInput, Textarea, Toggle, toast } from '#lib/ui/index.ts';
	import type { Draft, MapSource } from './draft.svelte.ts';
	import { modTitle, presetLabel } from './labels.ts';
	import { mode } from '#lib/api/mode.ts';
	import { loc } from '#lib/api/modsettings.ts';
	import SettingsForm from '#lib/modsettings/SettingsForm.svelte';
	import { RefreshCw, SlidersHorizontal } from '@lucide/svelte';

	interface Props {
		draft: Draft;
	}

	let { draft }: Props = $props();

	let tab = $state('form');
	let validating = $state<'gen' | 'settings' | null>(null);
	let genText = $state('');
	let settingsText = $state('');

	const loading = $derived(draft.defaultsLoadedFor !== draft.mapKey);
	let settingsScope = $state('startup');
	const liveDefs = $derived(draft.liveInsp?.settings ?? []);
	const contrib = $derived(draft.contributions);
	const fromPack = $derived(contrib.resources.length + contrib.presets.length + contrib.startup.length + contrib.surfaces.length > 0);
	const packName = $derived(draft.packMode === 'shared' ? (draft.sharedPack?.name ?? '') : draft.packName.trim() || t('new-game.map.thisPack'));

	onMount(() => {
		draft.prepareMap();
	});

	$effect(() => {
		void draft.loadDefaults();
	});

	const multiplierOptions = $derived(
		MULTIPLIERS.map((v) => ({ value: v, label: v === 0 ? t('partie-headless-copies.newGame.map.none') : formatPercent(v) }))
	);

	const livePresetLabel = (id: string) => loc(draft.liveInsp?.presets.find((p) => p.name === id)?.label, id);
	const presetOptions = $derived(
		mode.live
			? (draft.liveInsp?.presets ?? []).map((p) => ({ value: p.name, label: livePresetLabel(p.name) }))
			: [
					...MAP_PRESETS.map((p) => ({ value: p as string, label: presetLabel(p) })),
					...contrib.presets.map((p) => ({ value: p.id, label: t('new-game.map.modPresetOption', { preset: presetLabel(p.id) }) }))
				]
	);
	const presetDescription = $derived(mode.live ? loc(draft.liveInsp?.presets.find((p) => p.name === draft.preset)?.description, '') : '');
	const presetMod = $derived(contrib.presets.find((p) => p.id === draft.preset)?.mod);

	function choosePreset(id: string) {
		draft.choosePreset(id);
		toast.info(t('partie-headless-copies.newGame.map.presetApplied', { preset: mode.live ? livePresetLabel(id) : presetLabel(id) }));
	}

	function undoAuto() {
		draft.choosePreset('default');
		toast.info(t('new-game.map.autoUndone'));
	}

	function onTab(id: string) {
		if (id === 'json') {
			genText = draft.genJson;
			settingsText = draft.settingsJson;
		}
	}

	function editGen(v: string) {
		draft.rawGen = v;
		draft.rawGenCheck = null;
	}

	function editSettings(v: string) {
		draft.rawSettings = v;
		draft.rawSettingsCheck = null;
	}

	async function validate(kind: 'gen' | 'settings') {
		validating = kind;
		const r: JsonCheck = await draft.validateRaw(kind);
		validating = null;
		if (r.ok) toast.success(t('partie-headless-copies.newGame.map.json.valid', { size: formatBytes(r.bytes) }));
		else toast.error(t(`partie-headless-copies.newGame.map.json.errors.${r.code}`, { detail: r.detail ?? '' }));
	}

	function discardRaw() {
		draft.rawGen = null;
		draft.rawSettings = null;
		draft.rawGenCheck = null;
		draft.rawSettingsCheck = null;
		genText = draft.genJson;
		settingsText = draft.settingsJson;
		toast.info(t('partie-headless-copies.newGame.map.json.discarded'));
	}

	async function readExchange() {
		const ok = mode.live ? await draft.readExchangeLive() : draft.readExchange();
		if (ok) {
			toast.success(t('partie-headless-copies.newGame.map.exchange.read', { seed: draft.seed }));
			if (mode.live) {
				// Les réglages décodés deviennent le JSON de la carte : on les montre tels quels.
				genText = draft.genJson;
				settingsText = draft.settingsJson;
				tab = 'json';
			}
		} else toast.error(draft.exchangeError ?? t('partie-headless-copies.newGame.map.exchange.invalid'));
	}

	function checkError(c: JsonCheck | null): string | null {
		return c && !c.ok ? t(`partie-headless-copies.newGame.map.json.errors.${c.code}`, { detail: c.detail ?? '' }) : null;
	}

	function setStartup(def: StartupSettingDef, v: StartupValue) {
		draft.setStartup(def.name, v);
		const freed = contrib.resources.filter((r) => r.enabledBy === def.name);
		if (freed.length) {
			toast.info(
				t(v === true ? 'new-game.startup.resourceOn' : 'new-game.startup.resourceOff', {
					resource: freed.map((r) => t(`new-game.resources.${r.key}`)).join(', ')
				})
			);
		}
	}

	function resetStartup(def: StartupSettingDef) {
		draft.resetStartup(def.name);
		toast.info(t('new-game.startup.reset', { setting: def.name }));
	}

	function startupDisplay(def: StartupSettingDef, v: StartupValue): string {
		if (typeof v === 'boolean') return t(v ? 'common.actions.yes' : 'common.actions.no');
		if (def.type === 'string') return t(`new-game.startup.values.${v}`);
		return def.unit ? `${v} ${t(`new-game.units.${def.unit}`)}` : String(v);
	}

	const RES_FIELDS = ['frequency', 'size', 'richness'] as const;
	const originStatus = { custom: 'warn', pack: 'info', default: 'neutral' } as const;
</script>

{#snippet multiplier(id: string, value: number, set: (v: number) => void, disabled = false)}
	<Select size="sm" {id} {value} options={multiplierOptions} onchange={set} {disabled} />
{/snippet}

{#snippet modTag(mod: string)}
	<span class="mod-tag" title={mod}><Puzzle size={11} aria-hidden="true" />{modTitle(mod)}</span>
{/snippet}

{#snippet resourceRow(key: string, name: string, mods: string[], r: ModResourceDef | null)}
	{@const active = r ? draft.resourceActive(r) : true}
	{@const v = r ? draft.resourceValue(key) : draft.gen.resources[key as (typeof RESOURCES)[number]]}
	<tr class:pack={!!r} class:inactive={!active}>
		<th scope="row">
			<span class="res-name">{r?.label ?? name}</span>
			{#if r?.planet}<span class="dim small">{r.planet}</span>{:else if r?.offworld}<span class="dim small">{t('new-game.map.offworld')}</span>{/if}
			{#if r && !active && r.enabledBy}<span class="dim small">{t('new-game.map.disabledBy', { setting: r.enabledBy })}</span>{/if}
		</th>
		<td class="src">
			{#if r}
				{#each mods as m (m)}{@render modTag(m)}{/each}
			{:else}
				<span class="dim small">{t('new-game.map.baseGame')}</span>
			{/if}
		</td>
		{#each RES_FIELDS as f (f)}
			<td>
				{#if f === 'richness' && r?.richness === false}
					<span class="dim">—</span>
				{:else}
					<Select
						size="sm"
						value={v[f]}
						options={multiplierOptions}
						disabled={!active}
						onchange={(n) => {
							if (r) draft.setResource(key, f, n);
							else draft.gen.resources[key as (typeof RESOURCES)[number]][f] = n;
						}}
					/>
				{/if}
			</td>
		{/each}
	</tr>
{/snippet}

{#if loading && mode.live && draft.liveError}
	<Panel>
		<div class="stack">
			<Alert kind="error">{t('mod-settings.newGame.failed', { error: draft.liveError })}</Alert>
			<div class="row"><Button icon={RefreshCw} onclick={() => draft.loadDefaults(true)}>{t('mod-settings.newGame.retry')}</Button></div>
		</div>
	</Panel>
{:else if loading}
	<Panel>
		<div class="loading">
			<Spinner
				label={mode.live
					? draft.liveProgress || t('mod-settings.newGame.inspecting')
					: t('partie-headless-copies.newGame.map.loadingDefaults', { version: draft.version })}
			/>
		</div>
	</Panel>
{:else}
	<div class="stack">
		<Panel title={t('partie-headless-copies.newGame.map.sourceTitle')} icon={MapIcon}>
			<div class="stack">
				<Segmented
					label={t('partie-headless-copies.newGame.map.sourceTitle')}
					options={[
						{ value: 'preset' as MapSource, label: t('partie-headless-copies.newGame.map.source.preset'), icon: Settings2 },
						{ value: 'exchange' as MapSource, label: t('partie-headless-copies.newGame.map.source.exchange'), icon: Shuffle }
					]}
					bind:value={draft.mapSource}
				/>
				{#if draft.mapSource === 'preset'}
					<div class="fgrid">
						<div class="pair" class:pack={!!presetMod}>
							<label class="lbl" for="ng-preset">{t('partie-headless-copies.newGame.map.preset')}</label>
							<div class="ctl">
								<Select id="ng-preset" value={draft.preset} options={presetOptions} onchange={choosePreset} />
							</div>
						</div>
						<div class="pair">
							<label class="lbl" for="ng-seed">{t('partie-headless-copies.newGame.map.seed')}</label>
							<div class="ctl">
								<TextInput
									id="ng-seed"
									bind:value={draft.seed}
									mono
									placeholder={t('partie-headless-copies.newGame.map.seedRandom')}
									error={draft.seedError ? t('partie-headless-copies.newGame.map.seedError') : null}
								>
									{#snippet trailing()}
										<Button size="sm" variant="ghost" icon={Dices} onclick={() => draft.randomSeed()}>{t('partie-headless-copies.newGame.map.seedDice')}</Button>
									{/snippet}
								</TextInput>
							</div>
						</div>
					</div>
					<p class="dim small">
						{t('partie-headless-copies.newGame.map.presetHint')}
						{t('partie-headless-copies.newGame.map.seedHint')}
					</p>
					{#if presetDescription}
						<p class="dim small">{presetDescription}</p>
					{:else if draft.autoPreset}
						<Alert kind="info" compact icon={Puzzle}>
							{t(`new-game.map.auto.${draft.autoPreset.kind}`, { preset: presetLabel(draft.autoPreset.id), by: draft.autoPreset.by })}
							{#snippet actions()}
								<Button size="sm" variant="ghost" icon={Undo2} onclick={undoAuto}>{t('new-game.map.autoUndo')}</Button>
							{/snippet}
						</Alert>
					{:else if presetMod}
						<Alert kind="info" compact icon={Puzzle}>{t('new-game.map.modPresetHint', { mod: modTitle(presetMod) })}</Alert>
					{/if}
				{:else}
					<Textarea
						label={t('partie-headless-copies.newGame.map.exchange.label')}
						bind:value={draft.exchange}
						rows={4}
						mono
						placeholder=">>>eNp…<<<"
						hint={t('partie-headless-copies.newGame.map.exchange.hint')}
						error={draft.exchangeOk === false
							? (draft.exchangeError ?? t('partie-headless-copies.newGame.map.exchange.invalid'))
							: null}
						oninput={() => ((draft.exchangeOk = null), (draft.exchangeError = null))}
					/>
					<div class="row">
						<Button
							variant="primary"
							icon={Check}
							loading={draft.exchangeReading}
							disabled={!draft.exchange.trim() || draft.exchangeReading}
							onclick={readExchange}
						>
							{t('partie-headless-copies.newGame.map.exchange.readButton')}
						</Button>
						{#if !mode.live}
							<Button variant="ghost" onclick={() => ((draft.exchange = SAMPLE_EXCHANGE_STRING), (draft.exchangeOk = null))}>
								{t('partie-headless-copies.newGame.map.exchange.sample')}
							</Button>
						{/if}
						{#if draft.exchangeReading}
							<span class="dim small">{draft.exchangeProgress || t('mod-settings.exchange.reading')}</span>
						{:else if draft.exchangeOk}
							<Badge status="ok" icon={Check}>{t('partie-headless-copies.newGame.map.exchange.ok', { seed: draft.seed })}</Badge>
						{/if}
					</div>
					{#if mode.live}
						<p class="dim small">{t('mod-settings.exchange.hint')}</p>
						{#if draft.exchangeOk && draft.exchangeUnknown.length}
							<Alert kind="warn" compact>{t('mod-settings.exchange.unknown', { controls: draft.exchangeUnknown.join(', ') })}</Alert>
						{/if}
					{/if}
				{/if}
			</div>
		</Panel>

		<Panel title={t('partie-headless-copies.newGame.map.settingsTitle')} subtitle={t('partie-headless-copies.newGame.map.defaultsFrom', { version: draft.version })} icon={Mountain}>
			{#snippet actions()}
				{#if draft.rawGen !== null || draft.rawSettings !== null}
					<Badge status="warn" icon={Braces}>{t('partie-headless-copies.newGame.map.json.inUse')}</Badge>
					<Button size="sm" variant="ghost" icon={Undo2} onclick={discardRaw}>{t('partie-headless-copies.newGame.map.json.discard')}</Button>
				{/if}
			{/snippet}
			<Tabs
				bind:active={tab}
				onchange={onTab}
				tabs={[
					{ id: 'form', label: t('partie-headless-copies.newGame.map.tabs.form'), icon: Settings2, disabled: draft.rawGen !== null || draft.rawSettings !== null },
					{ id: 'json', label: t('partie-headless-copies.newGame.map.tabs.json'), icon: FileJson }
				]}
			>
				{#snippet children(active)}
					{#if active === 'form'}
						<div class="form">
							<div class="legend" class:empty={!fromPack}>
								{#if fromPack}
									<span class="legend-mark"><Puzzle size={12} aria-hidden="true" />{t('new-game.map.legendMark')}</span>
									<span>{t('new-game.map.legend', { pack: packName })}</span>
									<span class="spacer"></span>
									{#if contrib.resources.length}<Badge status="info">{t('new-game.map.counts.resources', { count: contrib.resources.length })}</Badge>{/if}
									{#if contrib.presets.length}<Badge status="info">{t('new-game.map.counts.presets', { count: contrib.presets.length })}</Badge>{/if}
									{#if contrib.startup.length}<Badge status="info">{t('new-game.map.counts.startup', { count: contrib.startup.length })}</Badge>{/if}
								{:else}
									<span class="dim">{t('new-game.map.noContrib')}</span>
								{/if}
							</div>

							<section>
								<h3 class="sub">{t('partie-headless-copies.newGame.map.gen.title')}</h3>
								<div class="fgrid">
									<div class="pair">
										<label class="lbl" for="ng-width">{t('partie-headless-copies.newGame.map.gen.width')}</label>
										<div class="ctl"><NumberInput id="ng-width" width="100%" bind:value={draft.gen.width} min={0} max={2000000} step={64} unit={t('new-game.units.tiles')} /></div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-height">{t('partie-headless-copies.newGame.map.gen.height')}</label>
										<div class="ctl"><NumberInput id="ng-height" width="100%" bind:value={draft.gen.height} min={0} max={2000000} step={64} unit={t('new-game.units.tiles')} /></div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-start">{t('partie-headless-copies.newGame.map.gen.startingArea')}</label>
										<div class="ctl">{@render multiplier('ng-start', draft.gen.startingArea, (v) => (draft.gen.startingArea = v))}</div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-water">{t('partie-headless-copies.newGame.map.gen.water')}</label>
										<div class="ctl">{@render multiplier('ng-water', draft.gen.water, (v) => (draft.gen.water = v))}</div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-cliffs">{t('partie-headless-copies.newGame.map.gen.cliffs')}</label>
										<div class="ctl">{@render multiplier('ng-cliffs', draft.gen.cliffs, (v) => (draft.gen.cliffs = v))}</div>
									</div>
								</div>
								<p class="dim small">{t('new-game.map.sizeHint')}</p>
							</section>

							<section>
								<h3 class="sub">{t('partie-headless-copies.newGame.map.enemies.title')}</h3>
								<div class="fgrid">
									<div class="pair">
										<label class="lbl" for="ng-peaceful">{t('partie-headless-copies.newGame.map.enemies.peaceful')}</label>
										<div class="ctl"><Toggle id="ng-peaceful" bind:checked={draft.gen.peaceful} /></div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-noenemies">{t('partie-headless-copies.newGame.map.enemies.none')}</label>
										<div class="ctl"><Toggle id="ng-noenemies" bind:checked={draft.gen.noEnemies} /></div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-efreq">{t('partie-headless-copies.newGame.map.enemies.frequency')}</label>
										<div class="ctl">{@render multiplier('ng-efreq', draft.gen.enemyFrequency, (v) => (draft.gen.enemyFrequency = v), draft.gen.noEnemies)}</div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-esize">{t('partie-headless-copies.newGame.map.enemies.size')}</label>
										<div class="ctl">{@render multiplier('ng-esize', draft.gen.enemySize, (v) => (draft.gen.enemySize = v), draft.gen.noEnemies)}</div>
									</div>
								</div>
								<p class="dim small">
									{t('partie-headless-copies.newGame.map.enemies.peacefulHint')}
									{t('partie-headless-copies.newGame.map.enemies.noneHint')}
								</p>
							</section>

							<section>
								<h3 class="sub">{t('partie-headless-copies.newGame.map.resources.title')}</h3>
								<div class="table-wrap">
									<table class="res">
										<colgroup>
											<col class="c-name" />
											<col class="c-src" />
											<col class="c-val" />
											<col class="c-val" />
											<col class="c-val" />
										</colgroup>
										<thead>
											<tr>
												<th scope="col">{t('new-game.map.resource')}</th>
												<th scope="col">{t('new-game.map.source')}</th>
												<th scope="col">{t('partie-headless-copies.newGame.map.resources.frequency')}</th>
												<th scope="col">{t('partie-headless-copies.newGame.map.resources.size')}</th>
												<th scope="col">{t('partie-headless-copies.newGame.map.resources.richness')}</th>
											</tr>
										</thead>
										<tbody>
											{#each RESOURCES as r (r)}
												{@render resourceRow(r, t(`partie-headless-copies.newGame.map.resources.names.${r}`), [], null)}
											{/each}
											{#each contrib.resources as r (r.key)}
												{@render resourceRow(r.key, t(`new-game.resources.${r.key}`), r.mods, r)}
											{/each}
										</tbody>
									</table>
								</div>
							</section>

							{#if contrib.startup.length}
								<section>
									<h3 class="sub">
										{t('new-game.startup.title')}
										<span class="sub-hint">{t('new-game.startup.subtitle')}</span>
									</h3>
									<div class="table-wrap">
										<table class="startup">
											<colgroup>
												<col class="c-setting" />
												<col class="c-src" />
												<col class="c-ctl" />
												<col class="c-origin" />
												<col class="c-reset" />
											</colgroup>
											<thead>
												<tr>
													<th scope="col">{t('new-game.startup.setting')}</th>
													<th scope="col">{t('new-game.map.source')}</th>
													<th scope="col">{t('new-game.startup.value')}</th>
													<th scope="col">{t('new-game.startup.origin')}</th>
													<th scope="col"><span class="sr-only">{t('common.actions.reset')}</span></th>
												</tr>
											</thead>
											<tbody>
												{#each contrib.startup as def (def.name)}
													{@const v = draft.startupValue(def)}
													{@const origin = draft.startupOrigin(def)}
													<tr class="pack">
														<th scope="row">
															<span class="res-name">{t(`new-game.startup.settings.${def.name}.label`)}</span>
															<span class="mono dim small">{def.name}</span>
															<span class="dim small">{t(`new-game.startup.settings.${def.name}.effect`)}</span>
														</th>
														<td class="src">{@render modTag(def.mod)}</td>
														<td>
															{#if def.type === 'bool'}
																<Toggle size="sm" checked={v === true} ariaLabel={def.name} onchange={(c) => setStartup(def, c)} />
															{:else if def.type === 'string' && def.allowed}
																<Select
																	size="sm"
																	value={String(v)}
																	options={def.allowed.map((a) => ({ value: a, label: t(`new-game.startup.values.${a}`) }))}
																	onchange={(a) => setStartup(def, a)}
																/>
															{:else}
																<NumberInput
																	width="100%"
																	value={Number(v)}
																	min={def.min}
																	max={def.max}
																	step={def.step ?? 1}
																	unit={def.unit ? t(`new-game.units.${def.unit}`) : undefined}
																	onchange={(n) => setStartup(def, n)}
																/>
															{/if}
														</td>
														<td>
															<Badge status={originStatus[origin]}>{t(`new-game.startup.origins.${origin}`, { pack: draft.profilePack?.name ?? '' })}</Badge>
															{#if origin !== 'default'}
																<span class="dim small">{t('new-game.startup.defaultWas', { value: startupDisplay(def, def.default) })}</span>
															{/if}
														</td>
														<td class="reset">
															{#if origin === 'custom'}
																<IconButton size="sm" icon={RotateCcw} label={t('new-game.startup.resetLabel', { setting: def.name })} onclick={() => resetStartup(def)} />
															{/if}
														</td>
													</tr>
												{/each}
											</tbody>
										</table>
									</div>
									<p class="dim small">{t('new-game.startup.note')}</p>
								</section>
							{/if}

							{#if contrib.surfaces.length}
								<section>
									<h3 class="sub">{t('new-game.map.surfacesTitle')}</h3>
									<div class="surfaces">
										{#each contrib.surfaces as s (s.key)}
											<span class="surface pack"><strong>{s.label ?? t(`new-game.surfaces.${s.key}`)}</strong>{@render modTag(s.mod)}</span>
										{/each}
									</div>
									<p class="dim small">{t('new-game.map.surfacesHint')}</p>
								</section>
							{/if}

							<section>
								<h3 class="sub">{t('partie-headless-copies.newGame.map.rules.title')}</h3>
								<div class="fgrid">
									<div class="pair">
										<label class="lbl" for="ng-pollution">{t('partie-headless-copies.newGame.map.rules.pollution')}</label>
										<div class="ctl"><Toggle id="ng-pollution" bind:checked={draft.settings.pollution} /></div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-tech">{t('partie-headless-copies.newGame.map.rules.techPrice')}</label>
										<div class="ctl"><NumberInput id="ng-tech" width="100%" bind:value={draft.settings.techPriceMultiplier} min={0.1} max={1000} step={0.5} unit="×" /></div>
									</div>
								</div>
								<div class="fgrid">
									<div class="pair">
										<label class="lbl" for="ng-evo">{t('partie-headless-copies.newGame.map.rules.evolution')}</label>
										<div class="ctl"><Toggle id="ng-evo" bind:checked={draft.settings.evolution} /></div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-evo-time">{t('partie-headless-copies.newGame.map.rules.evoTime')}</label>
										<div class="ctl"><NumberInput id="ng-evo-time" width="100%" bind:value={draft.settings.evolutionTime} min={0} max={10000} unit="×10⁻⁷" disabled={!draft.settings.evolution} /></div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-evo-destroy">{t('partie-headless-copies.newGame.map.rules.evoDestroy')}</label>
										<div class="ctl"><NumberInput id="ng-evo-destroy" width="100%" bind:value={draft.settings.evolutionDestroy} min={0} max={10000} unit="×10⁻⁵" disabled={!draft.settings.evolution} /></div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-evo-pollution">{t('partie-headless-copies.newGame.map.rules.evoPollution')}</label>
										<div class="ctl"><NumberInput id="ng-evo-pollution" width="100%" bind:value={draft.settings.evolutionPollution} min={0} max={10000} unit="×10⁻⁷" disabled={!draft.settings.evolution} /></div>
									</div>
								</div>
								<div class="fgrid">
									<div class="pair">
										<label class="lbl" for="ng-exp">{t('partie-headless-copies.newGame.map.rules.expansion')}</label>
										<div class="ctl"><Toggle id="ng-exp" bind:checked={draft.settings.expansion} /></div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-exp-min">{t('partie-headless-copies.newGame.map.rules.cooldownMin')}</label>
										<div class="ctl">
											<NumberInput id="ng-exp-min" width="100%" bind:value={draft.settings.expansionMinCooldownMin} min={1} max={draft.settings.expansionMaxCooldownMin} unit={t('partie-headless-copies.units.min')} disabled={!draft.settings.expansion} />
										</div>
									</div>
									<div class="pair">
										<label class="lbl" for="ng-exp-max">{t('partie-headless-copies.newGame.map.rules.cooldownMax')}</label>
										<div class="ctl">
											<NumberInput id="ng-exp-max" width="100%" bind:value={draft.settings.expansionMaxCooldownMin} min={draft.settings.expansionMinCooldownMin} max={600} unit={t('partie-headless-copies.units.min')} disabled={!draft.settings.expansion} />
										</div>
									</div>
								</div>
							</section>
						</div>
					{:else}
						<div class="form">
							<Alert kind="info" compact>{t('partie-headless-copies.newGame.map.json.intro', { max: formatBytes(MAX_JSON_BYTES) })}</Alert>
							<div class="grid-2">
								<div class="stack">
									<Textarea label="map-gen-settings.json" bind:value={genText} rows={16} mono error={checkError(draft.rawGenCheck)} oninput={editGen} />
									<div class="row">
										<Button size="sm" icon={Check} loading={validating === 'gen'} onclick={() => validate('gen')}>{t('partie-headless-copies.newGame.map.json.validate')}</Button>
										{#if draft.rawGenCheck?.ok}<Badge status="ok">{t('partie-headless-copies.newGame.map.json.validBadge')}</Badge>{/if}
										{#if draft.rawGen !== null && !draft.rawGenCheck}<Badge status="warn">{t('partie-headless-copies.newGame.map.json.toValidate')}</Badge>{/if}
									</div>
								</div>
								<div class="stack">
									<Textarea label="map-settings.json" bind:value={settingsText} rows={16} mono error={checkError(draft.rawSettingsCheck)} oninput={editSettings} />
									<div class="row">
										<Button size="sm" icon={Check} loading={validating === 'settings'} onclick={() => validate('settings')}>{t('partie-headless-copies.newGame.map.json.validate')}</Button>
										{#if draft.rawSettingsCheck?.ok}<Badge status="ok">{t('partie-headless-copies.newGame.map.json.validBadge')}</Badge>{/if}
										{#if draft.rawSettings !== null && !draft.rawSettingsCheck}<Badge status="warn">{t('partie-headless-copies.newGame.map.json.toValidate')}</Badge>{/if}
									</div>
								</div>
							</div>
							{#if contrib.startup.length}
								<p class="dim small">{t('new-game.startup.jsonNote')}</p>
							{/if}
						</div>
					{/if}
				{/snippet}
			</Tabs>
		</Panel>

		{#if mode.live && draft.liveInsp}
			<Panel title={t('mod-settings.newGame.title')} subtitle={t('mod-settings.newGame.subtitle')} icon={SlidersHorizontal}>
				{#snippet actions()}
					{#if draft.liveStale}
						<Button size="sm" variant="primary" icon={RefreshCw} onclick={() => draft.loadDefaults(true)}>{t('mod-settings.newGame.reinspect')}</Button>
					{/if}
				{/snippet}
				<div class="stack">
					<p class="dim small">{t('mod-settings.newGame.hint')}</p>
					{#if draft.liveStale}<Alert kind="info" compact>{t('mod-settings.newGame.reinspectHint')}</Alert>{/if}
					<Tabs
						bind:active={settingsScope}
						tabs={(['startup', 'runtime-global'] as const).map((s) => ({
							id: s,
							label: `${t(`mod-settings.scopes.${s}`)} (${liveDefs.filter((d) => d.scope === s && !d.hidden).length})`
						}))}
					>
						{#snippet children(active)}
							{@const sc = active as 'startup' | 'runtime-global'}
							<div class="stack">
								<p class="dim small">{t(`mod-settings.scopeHints.${sc}`)}</p>
								<SettingsForm defs={liveDefs.filter((d) => d.scope === sc)} values={{}} bind:edits={draft.liveSettings[sc]} modLabel={modTitle} />
							</div>
						{/snippet}
					</Tabs>
				</div>
			</Panel>
		{/if}
	</div>
{/if}

<style>
	.loading {
		display: flex;
		justify-content: center;
		padding: var(--sp-6);
	}

	.form {
		--lbl-w: 170px;
		--ctl-w: 210px;
		display: flex;
		flex-direction: column;
		gap: var(--sp-5);
		padding-top: var(--sp-3);
	}

	section {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}

	.sub {
		display: flex;
		align-items: baseline;
		gap: var(--sp-3);
		margin: 0;
		font-size: var(--fs-sm);
		color: var(--c-heading);
		border-bottom: 1px solid var(--c-divider);
		padding-bottom: var(--sp-1);
	}

	.sub-hint {
		font-size: var(--fs-xs);
		font-weight: 400;
		color: var(--c-text-muted);
	}

	.small {
		font-size: var(--fs-xs);
	}

	/* Grille régulière : colonnes de largeur égale, chaque cellule = libellé fixe + champ fixe. */
	.fgrid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(calc(var(--lbl-w, 170px) + var(--ctl-w, 210px) + var(--sp-3)), 1fr));
		gap: var(--sp-3) var(--sp-6);
		align-items: center;
	}

	/* Groupes successifs d'une même section (règles : pollution, évolution, expansion). */
	.fgrid + .fgrid {
		padding-top: var(--sp-3);
		border-top: 1px dashed var(--c-divider-light);
	}

	.pair {
		display: grid;
		grid-template-columns: var(--lbl-w, 170px) minmax(0, var(--ctl-w, 210px));
		align-items: center;
		gap: var(--sp-3);
		min-height: var(--control-h);
	}

	.pair.pack {
		box-shadow: -2px 0 0 var(--c-ocre);
	}

	.lbl {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--c-text);
	}

	.ctl {
		min-width: 0;
		display: flex;
		align-items: center;
	}

	.ctl > :global(*) {
		flex: 1;
	}

	.legend {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		flex-wrap: wrap;
		padding: var(--sp-2) var(--sp-3);
		font-size: var(--fs-sm);
		background: var(--c-deep);
		box-shadow: var(--sh-inset), inset 2px 0 0 var(--c-ocre);
		border-radius: var(--radius);
	}

	.legend.empty {
		box-shadow: var(--sh-inset);
	}

	.legend-mark,
	.mod-tag {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 0 6px;
		height: 18px;
		font-size: var(--fs-xs);
		font-weight: 700;
		color: var(--c-ocre);
		border: 1px solid color-mix(in srgb, var(--c-ocre) 55%, transparent);
		border-radius: var(--radius);
		white-space: nowrap;
	}

	.table-wrap {
		overflow-x: auto;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}

	.res {
		min-width: 720px;
	}

	.startup {
		min-width: 820px;
	}

	col.c-name {
		width: 26%;
	}

	col.c-src {
		width: 18%;
	}

	col.c-val {
		width: 18.66%;
	}

	col.c-setting {
		width: 34%;
	}

	col.c-ctl {
		width: 20%;
	}

	col.c-origin {
		width: 22%;
	}

	col.c-reset {
		width: 6%;
	}

	thead th {
		text-align: left;
		font-size: var(--fs-xs);
		font-weight: 700;
		color: var(--c-text-muted);
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
	}

	tbody th,
	tbody td {
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
		vertical-align: middle;
		text-align: left;
		font-weight: 400;
	}

	tbody tr:nth-child(even) {
		background: var(--c-row-alt);
	}

	tbody tr.pack th {
		box-shadow: inset 2px 0 0 var(--c-ocre);
	}

	tbody tr.inactive th,
	tbody tr.inactive td.src {
		opacity: 0.55;
	}

	tbody th {
		display: table-cell;
	}

	tbody th > span {
		display: block;
	}

	.res-name {
		font-size: var(--fs-sm);
		font-weight: 600;
	}

	td.src {
		white-space: normal;
	}

	td.src :global(.mod-tag) {
		margin: 1px 4px 1px 0;
	}

	td.reset {
		text-align: right;
	}

	.surfaces {
		display: flex;
		gap: var(--sp-3);
		flex-wrap: wrap;
	}

	.surface {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset), inset 2px 0 0 var(--c-ocre);
		border-radius: var(--radius);
		font-size: var(--fs-sm);
	}
</style>
