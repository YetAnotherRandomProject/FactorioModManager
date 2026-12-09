/**
 * Brouillon de l'assistant Nouvelle partie (écran 6, PLAN.md §3.5). Une instance par visite de
 * l'écran, partagée par les quatre étapes. La création elle-même est simulée (tâche `new_game`)
 * et ajoute la save (et le pack figé éventuel) au store des saves ; une version du jeu non
 * installée est téléchargée et ajoutée aux installations du headless.
 */
import { SERVER, modFile } from '#lib/mock/core.ts';
import { audit } from '#lib/mock/audit.svelte.ts';
import { jobs } from '#lib/mock/jobs.svelte.ts';
import {
	DEFAULT_AUTOPLACE,
	GAME_RELEASES,
	PACK_MAP_PROFILES,
	defaultChoice,
	dlcIssue,
	gameRelease,
	hasBuiltinDlc,
	mapContributions,
	portalMod,
	requiredDeps,
	satisfies,
	versionChoices,
	type GameRelease,
	type MapContributions,
	type MapContext,
	type ModResourceDef,
	type NgMod,
	type PackMapProfile,
	type StartupSettingDef,
	type StartupValue,
	type VersionChoice
} from '#lib/mock/new-game.ts';
import {
	GLOBAL_SERVER_SETTINGS,
	MAP_PRESETS,
	SERVER_SETTING_KEYS,
	applyPreset,
	branchOf,
	checkMods,
	compareVersions,
	defaultMapGen,
	defaultMapSettings,
	mapGenJson,
	mapSettingsJson,
	parseExchangeString,
	uniqueSlug,
	validateMapJson,
	type Autoplace,
	type JsonCheck,
	type MapGenForm,
	type MapPreset,
	type MapSettingsForm,
	type ModCheck,
	type ModCheckKind,
	type ServerSettingKey,
	type ServerSettingValue
} from '#lib/mock/partie-headless-copies.ts';
import { saves } from '#lib/mock/saves.svelte.ts';
import { BUILTIN_MODS, builtinsFor, toggleBuiltin, type BuiltinMod, type HeadlessInstall, type Pack, type Save } from '#lib/mock/types.ts';
import { fakeCrc, fakeHash, latency, ulid } from '#lib/mock/util.ts';
import { headless } from '../headless/headless.svelte.ts';
import { mode } from '#lib/api/mode.ts';
import { createGame } from '#lib/api/live.svelte.ts';
import { decodeExchange, inspectGame, type Inspection, type SettingValue } from '#lib/api/modsettings.ts';
import { contributionsOf, deepMerge, genForm, settingsForm } from './liveMap.ts';
import { untrack } from 'svelte';

export type PackMode = 'new' | 'shared';
export type MapSource = 'preset' | 'exchange';

export interface Override {
	on: boolean;
	value: ServerSettingValue;
}

export const NAME_MAX = 64;

/* ------------------------------------------------------------------ Versions du jeu */

/** Situation d'une version vis-à-vis des installations du headless. */
export type VersionStatus = 'current' | 'pending' | 'installed' | 'downloading' | 'download' | 'no_hash';

/** Installation utilisable d'une version exacte (hors installations retirées). */
export function installOf(version: string): HeadlessInstall | undefined {
	return headless.installs.find((i) => i.version === version && i.state !== 'retired');
}

export function versionStatus(version: string): VersionStatus {
	const inst = installOf(version);
	if (inst) {
		if (inst.state === 'downloading') return 'downloading';
		const role = headless.role(inst);
		return role === 'current' ? 'current' : role === 'pending' ? 'pending' : 'installed';
	}
	const rel = gameRelease(version);
	return rel && rel.sha256Known ? 'download' : 'no_hash';
}

/** Versions installées et prêtes, de la plus récente à la plus ancienne. */
export function installedVersions(): HeadlessInstall[] {
	return headless.installs.filter((i) => i.state === 'ready').sort((a, b) => compareVersions(b.version, a.version));
}

/** Par défaut : la version courante stable la plus récente. */
function defaultVersion(): string {
	const current = installedVersions().filter((i) => i.channel === 'stable' && headless.role(i) === 'current');
	return current[0]?.version ?? GAME_RELEASES.find((r) => r.channel === 'stable' && r.sha256Known)?.version ?? '2.1.25';
}

/* ------------------------------------------------------------------ Contrôles des mods */

export type NgCheckKind = ModCheckKind | 'portal_download' | 'portal_offline' | 'incompatible';

export interface NgCheck extends Omit<ModCheck, 'kind'> {
	kind: NgCheckKind;
	/** `factorio_version` de la version choisie (incompatible). */
	factorioVersion?: string;
	/** Version compatible proposée en remplacement. */
	compatibleVersion?: string;
	/** Taille à télécharger depuis le portail. */
	size?: number;
}

export const EXTRA_CHECK_KINDS: readonly NgCheckKind[] = ['portal_download', 'portal_offline', 'incompatible'];

export interface AddResult {
	status: 'added' | 'exists' | 'none';
	deps: string[];
}

export class Draft {
	/* ---------------------------------------------------------- étape 1 */
	name = $state('');
	version = $state(defaultVersion());
	showExperimental = $state(false);

	/* ---------------------------------------------------------- étape 2 */
	packMode = $state<PackMode>('new');
	/** Pack copié au départ d'un nouveau pack figé ('' = vide). */
	sourcePackId = $state('');
	sharedPackId = $state('');
	packName = $state('');
	packNameEdited = $state(false);
	mods = $state<NgMod[]>([]);
	builtins = $state<Record<BuiltinMod, boolean>>({ 'space-age': true, quality: true, 'elevated-rails': true, recycler: true });
	licenseConfirmed = $state(false);
	/** Identifiants du portail configurés (Paramètres) ; basculable pour la démonstration. */
	portalConnected = $state(SERVER.credentials.portal.configured);

	/* ---------------------------------------------------------- étape 3 */
	mapSource = $state<MapSource>('preset');
	/** Preset du jeu (`MapPreset`) ou preset fourni par un mod. */
	preset = $state<string>('default');
	/** L'admin a choisi un preset lui-même (plus d'application automatique). */
	presetTouched = $state(false);
	/** Preset appliqué d'office à la demande du pack ou d'un mod. */
	autoPreset = $state<{ id: string; by: string; kind: 'pack' | 'mod' } | null>(null);
	seed = $state('');
	exchange = $state('');
	exchangeOk = $state<boolean | null>(null);
	/** Serveur réel : lecture de la chaîne en cours, erreur du jeu, contrôles inconnus du pack. */
	exchangeReading = $state(false);
	exchangeProgress = $state('');
	exchangeError = $state<string | null>(null);
	exchangeUnknown = $state<string[]>([]);
	gen = $state<MapGenForm>(defaultMapGen());
	settings = $state<MapSettingsForm>(defaultMapSettings());
	/** Réglages des ressources ajoutées par les mods (clé d'autoplace → valeurs). */
	modResources = $state<Record<string, Autoplace>>({});
	/** Réglages startup modifiés pour cette partie (sinon valeur du pack, sinon défaut du mod). */
	startup = $state<Record<string, StartupValue>>({});
	/** JSON brut saisi (remplace le formulaire), sinon null. */
	rawGen = $state<string | null>(null);
	rawSettings = $state<string | null>(null);
	rawGenCheck = $state<JsonCheck | null>(null);
	rawSettingsCheck = $state<JsonCheck | null>(null);
	defaultsLoadedFor = $state<string | null>(null);
	/** Serveur réel : ce que Factorio a lu des mods du pack (`--dump-data`). */
	liveInsp = $state<Inspection | null>(null);
	liveError = $state<string | null>(null);
	#liveErrorFor = '';
	liveProgress = $state('');
	/** Réglages des mods de la nouvelle partie (serveur réel). */
	liveSettings = $state<Record<'startup' | 'runtime-global', Record<string, SettingValue | null>>>({ startup: {}, 'runtime-global': {} });
	/** Valeurs startup avec lesquelles la carte a été lue. */
	liveInspectedStartup = $state('{}');
	/** Morceaux de JSON du preset choisi (serveur réel), sous le formulaire. */
	presetGen = $state<Record<string, unknown> | null>(null);
	presetSettings = $state<Record<string, unknown> | null>(null);

	/* ---------------------------------------------------------- étape 4 */
	overrides = $state<Record<ServerSettingKey, Override>>(
		Object.fromEntries(SERVER_SETTING_KEYS.map((k) => [k, { on: false, value: GLOBAL_SERVER_SETTINGS[k] }])) as Record<
			ServerSettingKey,
			Override
		>
	);

	/* ---------------------------------------------------------- création */
	jobId = $state<string | null>(null);
	createdId = $state<string | null>(null);
	failed = $state(false);

	/* ---------------------------------------------------------- dérivés : version */

	get slug(): { slug: string; adjusted: boolean } {
		return uniqueSlug(this.name, saves.list.map((s) => s.slug));
	}

	get branch(): string {
		return branchOf(this.version);
	}

	get release(): GameRelease | undefined {
		return gameRelease(this.version);
	}

	get install(): HeadlessInstall | undefined {
		return installOf(this.version);
	}

	get status(): VersionStatus {
		return versionStatus(this.version);
	}

	/** Mods intégrés disponibles dans la version visée. */
	get dlcAvailable(): BuiltinMod[] {
		return this.install?.builtins ?? builtinsFor(this.version);
	}

	/* ---------------------------------------------------------- dérivés : pack */

	get sharedPacks(): Pack[] {
		return saves.packs.filter((p) => p.kind === 'shared' && p.branch === this.branch);
	}

	get sourcePacks(): Pack[] {
		return saves.packs.filter((p) => p.branch === this.branch);
	}

	get sharedPack(): Pack | undefined {
		return this.packMode === 'shared' ? saves.pack(this.sharedPackId) : undefined;
	}

	/** Mods effectivement utilisés (pack partagé tel quel, ou brouillon du nouveau pack). */
	get effectiveMods(): NgMod[] {
		return this.packMode === 'shared' ? (this.sharedPack?.mods ?? []).map((m) => ({ ...m, source: 'repo' as const })) : this.mods;
	}

	get enabledModNames(): string[] {
		return this.effectiveMods.filter((m) => m.enabled).map((m) => m.name);
	}

	modChoices(name: string): VersionChoice[] {
		return versionChoices(name, this.version);
	}

	get checks(): NgCheck[] {
		const out: NgCheck[] = [];
		for (const m of this.effectiveMods.filter((x) => x.enabled)) {
			const choices = this.modChoices(m.name);
			const c = choices.find((x) => x.version === m.version);
			if (c && !c.compatible) {
				const alt = defaultChoice(choices, this.portalConnected);
				out.push({ name: m.name, version: m.version, kind: 'incompatible', blocking: true, factorioVersion: c.factorioVersion, compatibleVersion: alt?.version });
				continue;
			}
			if (c && !c.inRepo && c.onPortal) {
				const dlc = dlcIssue(c.dependencies, this.builtins);
				if (dlc) {
					out.push({ name: m.name, version: m.version, kind: dlc.conflict ? 'conflicts_dlc' : 'needs_dlc', blocking: true, dlc: dlc.dlc });
					continue;
				}
				out.push({
					name: m.name,
					version: m.version,
					kind: this.portalConnected ? 'portal_download' : 'portal_offline',
					blocking: !this.portalConnected,
					size: c.size
				});
				continue;
			}
			const r = checkMods([m], this.builtins, this.licenseConfirmed)[0];
			if (r) out.push(r);
		}
		return out;
	}

	get blocking(): NgCheck[] {
		return this.checks.filter((c) => c.blocking);
	}

	get needsLicense(): boolean {
		return this.checks.some((c) => c.kind === 'license_needed');
	}

	get portalDownloads(): NgMod[] {
		return this.effectiveMods.filter((m) => m.enabled && m.source === 'portal');
	}

	/* ---------------------------------------------------------- dérivés : carte */

	get contributions(): MapContributions {
		if (mode.live) return this.liveInsp ? contributionsOf(this.liveInsp) : { resources: [], presets: [], startup: [], surfaces: [], recommended: null };
		return mapContributions(this.enabledModNames);
	}

	/** Mods passés au jeu (DLC compris). */
	get gameMods(): { name: string; version: string; enabled: boolean }[] {
		const dlc = builtinsFor(this.version).map((b) => ({ name: b, version: this.version, enabled: this.builtins[b] }));
		return [...this.effectiveMods.map((m) => ({ name: m.name, version: m.version, enabled: m.enabled })), ...dlc];
	}

	/** Ce dont dépendent les valeurs par défaut de la carte. */
	get mapKey(): string {
		return mode.live ? `${this.version}|${JSON.stringify(this.gameMods)}` : this.version;
	}

	get liveStartup(): Record<string, SettingValue> {
		return Object.fromEntries(Object.entries(this.liveSettings.startup).filter((e): e is [string, SettingValue] => e[1] !== null));
	}

	/** Des réglages startup ont changé depuis la lecture de la carte. */
	get liveStale(): boolean {
		return JSON.stringify(this.liveStartup) !== this.liveInspectedStartup;
	}

	/** Pack dont viennent les réglages de carte (pack partagé, ou pack copié). */
	get profilePack(): Pack | undefined {
		return saves.pack(this.packMode === 'shared' ? this.sharedPackId : this.sourcePackId);
	}

	get packProfile(): PackMapProfile {
		return (this.profilePack && PACK_MAP_PROFILES[this.profilePack.id]) || {};
	}

	startupDef(name: string): StartupSettingDef | undefined {
		return this.contributions.startup.find((s) => s.name === name);
	}

	startupValue(def: StartupSettingDef): StartupValue {
		return this.startup[def.name] ?? this.packProfile.startup?.[def.name] ?? def.default;
	}

	startupOrigin(def: StartupSettingDef): 'custom' | 'pack' | 'default' {
		if (def.name in this.startup) return 'custom';
		if (this.packProfile.startup && def.name in this.packProfile.startup) return 'pack';
		return 'default';
	}

	/** Réglages startup dont la valeur diffère du défaut du mod. */
	get startupChanged(): StartupSettingDef[] {
		return this.contributions.startup.filter((d) => this.startupValue(d) !== d.default);
	}

	resourceActive(r: ModResourceDef): boolean {
		if (!r.enabledBy) return true;
		const def = this.startupDef(r.enabledBy);
		return def ? this.startupValue(def) === true : true;
	}

	resourceValue(key: string): Autoplace {
		return this.modResources[key] ?? DEFAULT_AUTOPLACE;
	}

	get rawOk(): boolean {
		return (this.rawGen === null || !!this.rawGenCheck?.ok) && (this.rawSettings === null || !!this.rawSettingsCheck?.ok);
	}

	get seedValue(): number | null {
		const n = Number(this.seed.trim());
		return this.seed.trim() && Number.isInteger(n) && n >= 0 && n <= 4294967295 ? n : null;
	}

	get seedError(): boolean {
		return this.seed.trim() !== '' && this.seedValue === null;
	}

	get genJson(): string {
		if (this.rawGen !== null) return this.rawGen;
		const json = mapGenJson(this.gen, this.seedValue);
		const controls = json.autoplace_controls as Record<string, Autoplace>;
		for (const r of this.contributions.resources) if (this.resourceActive(r)) controls[r.key] = { ...this.resourceValue(r.key) };
		return JSON.stringify(mode.live && this.presetGen ? deepMerge(this.presetGen, json) : json, null, 2);
	}

	get settingsJson(): string {
		if (this.rawSettings !== null) return this.rawSettings;
		const json = mapSettingsJson(this.settings);
		return JSON.stringify(mode.live && this.presetSettings ? deepMerge(this.presetSettings, json) : json, null, 2);
	}

	/** Erreurs par étape (index du Stepper). */
	get stepErrors(): number[] {
		const out: number[] = [];
		if (!this.name.trim() || this.name.length > NAME_MAX || this.status === 'no_hash' || !this.release) out.push(0);
		if (this.blocking.length || (this.packMode === 'shared' && !this.sharedPack) || (this.packMode === 'new' && !this.packName.trim())) out.push(1);
		if (this.seedError || !this.rawOk || (this.mapSource === 'exchange' && this.exchangeOk !== true)) out.push(2);
		return out;
	}

	get overrideCount(): number {
		return SERVER_SETTING_KEYS.filter((k) => this.overrides[k].on).length;
	}

	/** Ligne de commande produite (affichée dans le récapitulatif). */
	get commandLine(): string {
		const parts = [
			`/data/headless/${this.version}-x64/bin/x64/factorio`,
			'--config config.ini',
			'--mod-directory saves/<id>/mods',
			'--create saves/<id>/saves/main.zip',
			'--map-gen-settings map-gen-settings.json',
			'--map-settings map-settings.json'
		];
		if (this.seedValue !== null) parts.push(`--map-gen-seed ${this.seedValue}`);
		if (this.mapSource === 'preset' && this.preset !== 'default' && this.rawGen === null) parts.push(`--preset ${this.preset}`);
		return parts.join(' \\\n  ');
	}

	/* ---------------------------------------------------------- actions : version */

	setVersion(version: string): void {
		const prevBranch = this.branch;
		const hadDlc = hasBuiltinDlc(this.version);
		this.version = version;
		if (!hasBuiltinDlc(version)) this.builtins = { 'space-age': false, quality: false, 'elevated-rails': false, recycler: false };
		else if (!hadDlc) this.builtins = { 'space-age': true, quality: true, 'elevated-rails': true, recycler: true };
		if (this.branch !== prevBranch) {
			if (this.sourcePackId && !this.sourcePacks.some((p) => p.id === this.sourcePackId)) this.sourcePackId = '';
			if (!this.sharedPacks.some((p) => p.id === this.sharedPackId)) this.sharedPackId = this.sharedPacks[0]?.id ?? '';
			if (!this.sharedPacks.length) this.packMode = 'new';
		}
	}

	setName(name: string): void {
		this.name = name;
		if (!this.packNameEdited) this.packName = name.trim();
	}

	/* ---------------------------------------------------------- actions : pack */

	/** Part d'un pack existant (copie de ses entrées) ou d'un pack vide. */
	setSource(packId: string): void {
		this.sourcePackId = packId;
		const pack = saves.pack(packId);
		this.mods = pack ? pack.mods.map((m) => ({ ...$state.snapshot(m), source: 'repo' as const })) : [];
		this.licenseConfirmed = false;
	}

	#entry(name: string, c: VersionChoice, requiredBy?: string): NgMod {
		const file = c.inRepo ? modFile(name, c.version) : undefined;
		return { name, version: c.version, sha1: file?.sha1 ?? null, enabled: true, pinned: false, source: c.inRepo ? 'repo' : 'portal', requiredBy };
	}

	/** Ajoute (récursivement) les dépendances obligatoires absentes d'une version. */
	#withDeps(name: string, c: VersionChoice, added: NgMod[], deps: string[]): void {
		for (const d of requiredDeps(c.dependencies)) {
			if (this.mods.some((m) => m.name === d.name) || added.some((m) => m.name === d.name)) continue;
			const usable = this.modChoices(d.name).filter((x) => x.compatible && (x.inRepo || this.portalConnected));
			const pick =
				usable.find((x) => satisfies(x.version, d) && (this.portalConnected ? x.onPortal : x.inRepo)) ??
				usable.find((x) => satisfies(x.version, d)) ??
				usable[0];
			deps.push(d.name);
			if (!pick) {
				added.push({ name: d.name, version: d.version ?? '0.0.0', sha1: null, enabled: true, pinned: false, source: 'repo', requiredBy: name });
				continue;
			}
			added.push(this.#entry(d.name, pick, name));
			this.#withDeps(d.name, pick, added, deps);
		}
	}

	/** Ajoute un mod (version demandée, sinon dernière version du portail) et ses dépendances. */
	addMod(name: string, version?: string): AddResult {
		if (this.mods.some((m) => m.name === name)) return { status: 'exists', deps: [] };
		const choices = this.modChoices(name);
		const choice = version ? choices.find((c) => c.version === version) : defaultChoice(choices, this.portalConnected);
		if (!choice) return { status: 'none', deps: [] };
		const added: NgMod[] = [this.#entry(name, choice)];
		const deps: string[] = [];
		this.#withDeps(name, choice, added, deps);
		this.mods = [...this.mods, ...added];
		return { status: 'added', deps };
	}

	/** Change la version d'un mod du pack ; renvoie les dépendances ajoutées. */
	setModVersion(name: string, version: string): string[] {
		const c = this.modChoices(name).find((x) => x.version === version);
		const i = this.mods.findIndex((m) => m.name === name);
		if (!c || i < 0) return [];
		const prev = this.mods[i];
		const next = this.#entry(name, c, prev.requiredBy);
		next.enabled = prev.enabled;
		next.pinned = prev.pinned;
		const added: NgMod[] = [];
		const deps: string[] = [];
		this.#withDeps(name, c, added, deps);
		this.mods = [...this.mods.slice(0, i), next, ...this.mods.slice(i + 1), ...added];
		return deps;
	}

	removeMod(name: string): void {
		this.mods = this.mods.filter((m) => m.name !== name);
	}

	/** Mods du pack qui dépendent (obligatoirement) de ce mod. */
	dependents(name: string): string[] {
		return this.mods
			.filter((m) => m.name !== name)
			.filter((m) => {
				const c = this.modChoices(m.name).find((x) => x.version === m.version);
				return requiredDeps(c?.dependencies ?? modFile(m.name, m.version)?.dependencies ?? []).some((d) => d.name === name);
			})
			.map((m) => m.name);
	}

	toggleMod(name: string): void {
		const m = this.mods.find((x) => x.name === name);
		if (m) m.enabled = !m.enabled;
	}

	acceptNearest(name: string): void {
		const m = this.mods.find((x) => x.name === name);
		const file = modFile(name);
		if (!m || !file) return;
		m.acceptedNearest = true;
		m.version = file.version;
		m.sha1 = file.sha1;
		m.source = 'repo';
	}

	/** Space Age requiert Quality, Elevated Rails et Recycler ; Quality requiert Recycler (comme dans le jeu). */
	setBuiltin(dlc: BuiltinMod, on: boolean): void {
		this.builtins = toggleBuiltin(this.builtins, dlc, on, this.dlcAvailable);
	}

	/* ---------------------------------------------------------- actions : carte */

	isModPreset(id: string): boolean {
		if (mode.live) return this.contributions.presets.some((p) => p.id === id);
		return !(MAP_PRESETS as readonly string[]).includes(id);
	}

	/** Serveur réel : défauts de l'installation, puis réglages du preset lus dans data.raw. */
	#applyLivePreset(id: string): void {
		const insp = this.liveInsp;
		if (!insp) return;
		const p = insp.presets.find((x) => x.name === id) ?? insp.presets.find((x) => x.default);
		const gen = genForm(deepMerge(insp.map_gen_defaults, p?.basic ?? {}));
		this.preset = p?.name ?? 'default';
		this.gen = gen.gen;
		this.modResources = gen.others;
		this.settings = settingsForm(deepMerge(insp.map_settings_defaults, p?.advanced ?? {}));
		this.presetGen = p?.basic ?? null;
		this.presetSettings = p?.advanced ?? null;
		this.rawGen = null;
		this.rawSettings = null;
	}

	/** Applique un preset du jeu ou d'un mod (le preset d'un mod part des valeurs par défaut). */
	applyPreset(id: string): void {
		if (mode.live) return this.#applyLivePreset(id);
		const base = (this.isModPreset(id) ? 'default' : id) as MapPreset;
		const r = applyPreset(base);
		const ctx: MapContext = { gen: r.gen, settings: r.settings, resources: {} };
		this.contributions.presets.find((p) => p.id === id)?.apply(ctx);
		this.preset = id;
		this.gen = ctx.gen;
		this.settings = ctx.settings;
		this.modResources = ctx.resources;
		this.rawGen = null;
		this.rawSettings = null;
	}

	/** Choix explicite de l'admin : plus d'application automatique. */
	choosePreset(id: string): void {
		this.applyPreset(id);
		this.presetTouched = true;
		this.autoPreset = null;
	}

	/**
	 * À l'ouverture de l'étape Carte : applique le preset demandé par le pack (ou recommandé par
	 * un mod) tant que l'admin n'en a pas choisi un ; retire un preset de mod qui n'est plus là.
	 */
	prepareMap(): void {
		if (mode.live) return;
		const c = this.contributions;
		if (this.isModPreset(this.preset) && !c.presets.some((p) => p.id === this.preset)) {
			this.applyPreset('default');
			this.autoPreset = null;
			this.presetTouched = false;
		}
		if (this.presetTouched) return;
		const packPreset = this.packProfile.preset;
		const want =
			packPreset && c.presets.some((p) => p.id === packPreset)
				? { id: packPreset, by: this.profilePack?.name ?? '', kind: 'pack' as const }
				: c.recommended
					? { id: c.recommended.preset, by: portalMod(c.recommended.mod)?.title ?? modFile(c.recommended.mod)?.title ?? c.recommended.mod, kind: 'mod' as const }
					: null;
		if (!want) {
			if (this.autoPreset) {
				this.applyPreset('default');
				this.autoPreset = null;
			}
			return;
		}
		if (this.preset !== want.id) this.applyPreset(want.id);
		this.autoPreset = want;
	}

	setResource(key: string, field: keyof Autoplace, value: number): void {
		this.modResources = { ...this.modResources, [key]: { ...this.resourceValue(key), [field]: value } };
	}

	setStartup(name: string, value: StartupValue): void {
		this.startup = { ...this.startup, [name]: value };
	}

	resetStartup(name: string): void {
		const next = { ...this.startup };
		delete next[name];
		this.startup = next;
	}

	randomSeed(): void {
		this.seed = String(Math.floor(Math.random() * 4294967295));
	}

	/**
	 * Serveur réel : la chaîne est décodée par Factorio lui-même avec les mods du pack
	 * (`helpers.parse_map_exchange_string`) ; le résultat devient le JSON brut de la carte,
	 * transmis tel quel à `--create`.
	 */
	async readExchangeLive(): Promise<boolean> {
		this.exchangeReading = true;
		this.exchangeError = null;
		this.exchangeProgress = '';
		try {
			const r = await decodeExchange(
				{ version: this.version, mods: this.gameMods, exchange: this.exchange },
				(m) => (this.exchangeProgress = m)
			);
			const gen = r.map_gen_settings;
			if (typeof gen.seed === 'number') this.seed = String(gen.seed);
			this.rawGen = JSON.stringify(gen, null, 2);
			this.rawSettings = JSON.stringify(r.map_settings, null, 2);
			this.rawGenCheck = { ok: true, bytes: this.rawGen.length };
			this.rawSettingsCheck = { ok: true, bytes: this.rawSettings.length };
			const known = new Set(this.liveInsp?.autoplace.map((a) => a.name) ?? []);
			const controls = gen.autoplace_controls;
			this.exchangeUnknown =
				known.size && controls && typeof controls === 'object' ? Object.keys(controls).filter((k) => !known.has(k)) : [];
			this.exchangeOk = true;
			return true;
		} catch (e) {
			this.exchangeError = e instanceof Error ? e.message : String(e);
			this.exchangeOk = false;
			return false;
		} finally {
			this.exchangeReading = false;
		}
	}

	readExchange(): boolean {
		const r = parseExchangeString(this.exchange);
		this.exchangeOk = r.ok;
		if (r.ok) {
			this.seed = String(r.seed);
			this.rawGen = null;
			this.rawSettings = null;
			this.gen = { ...defaultMapGen(), water: 2, startingArea: 2 };
			this.settings = { ...defaultMapSettings(), techPriceMultiplier: 2 };
		}
		return r.ok;
	}

	/** Valeurs par défaut lues dans la version visée (`GET /headless/{version}/defaults`). */
	async loadDefaults(force = false): Promise<void> {
		if (mode.live) return this.#loadLive(force);
		const key = this.version;
		if (this.defaultsLoadedFor === key) return;
		await latency(400, 900);
		this.defaultsLoadedFor = key;
	}

	/** Fait lire les mods du pack par le jeu (installe le jeu et télécharge les mods si besoin). */
	#loadLive(force: boolean): Promise<void> {
		// Seule la clé est suivie par l'effet appelant : le reste ne doit pas le relancer.
		const key = this.mapKey;
		return untrack(() => this.#inspectLive(key, force));
	}

	async #inspectLive(key: string, force: boolean): Promise<void> {
		if (!force && (this.defaultsLoadedFor === key || this.#liveErrorFor === key)) return;
		const mods = this.gameMods;
		const version = this.version;
		const startup = this.liveStartup;
		this.defaultsLoadedFor = null;
		this.liveError = null;
		this.liveProgress = '';
		try {
			const insp = await inspectGame({ version, mods, startup }, (m) => (this.liveProgress = m));
			if (this.mapKey !== key) return;
			const first = !this.liveInsp;
			this.liveInsp = insp;
			this.liveInspectedStartup = JSON.stringify(startup);
			// Réglages qui n'existent plus avec ce jeu de mods.
			const known = new Set(insp.settings.map((d) => d.name));
			for (const sc of ['startup', 'runtime-global'] as const) {
				this.liveSettings[sc] = Object.fromEntries(Object.entries(this.liveSettings[sc]).filter(([k]) => known.has(k)));
			}
			if (first || !insp.presets.some((p) => p.name === this.preset) || !this.presetTouched) this.#applyLivePreset(this.preset);
			this.defaultsLoadedFor = key;
		} catch (e) {
			if (this.mapKey === key) {
				this.liveError = e instanceof Error ? e.message : String(e);
				this.#liveErrorFor = key;
			}
		}
	}

	async validateRaw(kind: 'gen' | 'settings'): Promise<JsonCheck> {
		await latency(250, 600);
		const text = kind === 'gen' ? (this.rawGen ?? this.genJson) : (this.rawSettings ?? this.settingsJson);
		const r = validateMapJson(text, kind);
		if (kind === 'gen') this.rawGenCheck = r;
		else this.rawSettingsCheck = r;
		return r;
	}

	/* ---------------------------------------------------------- création */

	/** Ajoute l'installation téléchargée pendant la création (et sa branche si elle est nouvelle). */
	#registerInstall(rel: GameRelease): void {
		if (installOf(rel.version)) return;
		const id = Math.max(0, ...headless.installs.map((i) => i.id)) + 1;
		headless.installs = [
			...headless.installs,
			{
				id,
				branch: rel.branch,
				version: rel.version,
				channel: rel.channel,
				arch: SERVER.arch,
				state: 'ready',
				installedAt: Date.now(),
				size: Math.round(rel.archiveSize * 7.8),
				builtins: builtinsFor(rel.version)
			}
		];
		if (!headless.branch(rel.branch)) {
			headless.branches = [
				...headless.branches,
				{ branch: rel.branch, channel: rel.channel, currentInstallId: id, pendingInstallId: null, pinnedVersion: rel.version, latestAvailable: rel.version }
			];
		}
		audit.record('headless.install', { kind: 'headless', id: rel.version }, { reason: 'new_game' });
	}

	/** Création sur le vrai serveur (`POST /api/games/new`). */
	async #createLive(name: string, version: string, _count: number): Promise<string | null> {
		const parse = (text: string): unknown => {
			try {
				return JSON.parse(text);
			} catch {
				return undefined;
			}
		};
		const modSettings = Object.fromEntries(
			Object.entries(this.liveSettings).map(([sc, v]) => [sc, Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null))])
		);
		try {
			const r = await createGame({
				name,
				version,
				mods: this.gameMods,
				mod_settings: modSettings,
				map_gen_settings: parse(this.genJson),
				map_settings: parse(this.settingsJson),
				seed: this.seedValue
			});
			this.jobId = r.jobId;
			const ok = await r.done;
			this.jobId = null;
			if (!ok) {
				this.failed = true;
				return null;
			}
			this.createdId = r.saveId;
			return r.saveId;
		} catch {
			this.failed = true;
			this.jobId = null;
			return null;
		}
	}

	/** Lance la tâche de création ; résout avec l'id de la nouvelle save, ou null. */
	async create(): Promise<string | null> {
		const rel = this.release;
		if (!rel || this.stepErrors.length) return null;
		this.failed = false;
		const name = this.name.trim();
		const version = this.version;
		const needsInstall = this.status === 'download';
		const enabled = this.effectiveMods.filter((m) => m.enabled);
		const downloads = this.portalDownloads;
		const startupCount = this.startupChanged.length;
		if (mode.live) return this.#createLive(name, version, enabled.length);
		const job = jobs.simulate('new_game', {
			target: name,
			durationMs: 7500 + (needsInstall ? 3000 : 0) + downloads.length * 400,
			cancellable: true,
			steps: [
				...(needsInstall
					? [
							{ key: 'new-game.jobSteps.headlessDownload', params: { version } },
							{ key: 'new-game.jobSteps.headlessVerify', params: { version } }
						]
					: []),
				{ key: 'common.jobSteps.buildingMods' },
				...downloads.map((m) => ({ key: 'common.jobSteps.downloading', params: { name: m.name, version: m.version } })),
				...(startupCount ? [{ key: 'new-game.jobSteps.modSettings', params: { count: startupCount } }] : []),
				{ key: 'common.jobSteps.preflight' },
				{ key: 'partie-headless-copies.newGame.steps.creating', params: { version } },
				{ key: 'common.jobSteps.readingHeader' },
				{ key: 'common.jobSteps.measuringCrc' }
			]
		});
		this.jobId = job.id;
		const status = await job.done;
		if (status !== 'done') {
			this.failed = status === 'failed';
			this.jobId = null;
			return null;
		}

		if (needsInstall) this.#registerInstall(rel);
		const now = Date.now();
		const id = ulid();
		let packId = this.sharedPack?.id ?? '';
		if (this.packMode === 'new') {
			const pack: Pack = {
				id: ulid(),
				name: this.packName.trim(),
				description: '',
				kind: 'frozen',
				branch: this.branch,
				revision: 1,
				createdAt: now,
				updatedAt: now,
				mods: this.mods.map((m) => ({
					name: m.name,
					version: m.version,
					sha1: m.sha1 ?? (m.source === 'portal' ? fakeHash(`${m.name}@${m.version}:portal`) : null),
					enabled: m.enabled,
					pinned: m.pinned
				}))
			};
			saves.packs = [...saves.packs, pack];
			packId = pack.id;
			audit.record('pack.change', { kind: 'pack', id: pack.name }, { created: 'frozen', save: this.slug.slug });
		}
		const overrides = Object.fromEntries(
			SERVER_SETTING_KEYS.filter((k) => this.overrides[k].on).map((k) => [k, this.overrides[k].value])
		);
		const save: Save = {
			id,
			slug: this.slug.slug,
			name,
			branch: this.branch,
			gameVersion: version,
			packId,
			settingsSha1: startupCount ? fakeHash(`mod-settings:${id}`) : null,
			builtins: { ...this.builtins },
			status: 'ready',
			size: Math.round((6 + enabled.length * 0.4) * 1024 ** 2),
			fileSha256: fakeHash(`newgame:${id}`, 64),
			createdAt: now,
			lastStarted: null,
			playTimeS: 0,
			serverSettingsOverride: Object.keys(overrides).length ? overrides : null,
			headerMods: enabled.map((m) => ({ name: m.name, version: m.version, crc: fakeCrc(`${m.name}@${m.version}`) }))
		};
		saves.list = [...saves.list, save];
		if (this.licenseConfirmed) {
			for (const c of this.checks.filter((x) => x.kind === 'license_needed')) {
				audit.record('mod.license_ack', { kind: 'mod', id: c.name }, { license: c.file?.licenseTitle ?? '' });
			}
		}
		audit.record('save.upload', { kind: 'save', id: save.slug }, {
			name,
			mode: 'new_game',
			preset: this.mapSource === 'preset' ? this.preset : 'exchange',
			version
		});
		this.createdId = id;
		this.jobId = null;
		return id;
	}
}

export const DLC_LIST = BUILTIN_MODS;
