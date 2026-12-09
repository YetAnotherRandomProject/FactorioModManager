/**
 * Étape Carte branchée sur un vrai serveur : valeurs par défaut, presets, contrôles d'autoplace
 * et planètes lus par Factorio (`--dump-data`) avec les mods du pack, convertis vers les
 * formulaires de l'assistant et inversement.
 */
import { loc, type Inspection } from '#lib/api/modsettings.ts';
import type { MapContributions } from '#lib/mock/new-game.ts';
import { MULTIPLIERS, RESOURCES, defaultMapGen, defaultMapSettings, type Autoplace, type MapGenForm, type MapSettingsForm } from '#lib/mock/partie-headless-copies.ts';

type Obj = Record<string, unknown>;

/** Contrôles gérés par des champs dédiés du formulaire (ennemis, eau). */
const DEDICATED = new Set(['enemy-base', 'water']);
const BUILTIN_MODS = new Set(['core', 'base', 'space-age', 'quality', 'elevated-rails', 'recycler']);

function isObj(v: unknown): v is Obj {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Fusion récursive : `over` l'emporte (les null sont ignorés). */
export function deepMerge(base: unknown, over: unknown): unknown {
	if (!isObj(base) || !isObj(over)) return over === null || over === undefined ? base : over;
	const out: Obj = { ...base };
	for (const [k, v] of Object.entries(over)) {
		if (v === null || v === undefined) continue;
		out[k] = k in out ? deepMerge(out[k], v) : v;
	}
	return out;
}

function num(v: unknown, d: number): number {
	return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

/** Valeur la plus proche parmi les multiplicateurs proposés (échelle logarithmique). */
export function snap(v: number): number {
	if (v <= 0) return 0;
	let best: number = MULTIPLIERS[1];
	for (const m of MULTIPLIERS) if (m > 0 && Math.abs(Math.log(m / v)) < Math.abs(Math.log(best / v))) best = m;
	return best;
}

function autoplace(v: unknown): Autoplace {
	const o = isObj(v) ? v : {};
	return { frequency: snap(num(o.frequency, 1)), size: snap(num(o.size, 1)), richness: snap(num(o.richness, 1)) };
}

/** map-gen-settings → formulaire (et réglages des contrôles hors formulaire de base). */
export function genForm(json: unknown): { gen: MapGenForm; others: Record<string, Autoplace> } {
	const j = isObj(json) ? json : {};
	const gen = defaultMapGen();
	const controls = isObj(j.autoplace_controls) ? j.autoplace_controls : {};
	gen.width = num(j.width, 0);
	gen.height = num(j.height, 0);
	gen.startingArea = snap(num(j.starting_area, 1));
	gen.peaceful = j.peaceful_mode === true;
	gen.noEnemies = j.no_enemies_mode === true;
	const enemy = autoplace(controls['enemy-base']);
	gen.enemyFrequency = enemy.frequency;
	gen.enemySize = enemy.size;
	gen.water = autoplace(controls.water).size;
	gen.cliffs = snap(num(isObj(j.cliff_settings) ? j.cliff_settings.richness : 1, 1));
	const others: Record<string, Autoplace> = {};
	for (const [k, v] of Object.entries(controls)) {
		if ((RESOURCES as readonly string[]).includes(k)) gen.resources[k as (typeof RESOURCES)[number]] = autoplace(v);
		else if (!DEDICATED.has(k)) others[k] = autoplace(v);
	}
	return { gen, others };
}

/** map-settings → formulaire. */
export function settingsForm(json: unknown): MapSettingsForm {
	const j = isObj(json) ? json : {};
	const s = defaultMapSettings();
	const get = (o: unknown, k: string): unknown => (isObj(o) ? o[k] : undefined);
	const evo = j.enemy_evolution;
	const exp = j.enemy_expansion;
	if (get(j.pollution, 'enabled') !== undefined) s.pollution = get(j.pollution, 'enabled') === true;
	if (get(evo, 'enabled') !== undefined) s.evolution = get(evo, 'enabled') === true;
	s.evolutionTime = Math.round(num(get(evo, 'time_factor'), s.evolutionTime / 1e7) * 1e7 * 100) / 100;
	s.evolutionDestroy = Math.round(num(get(evo, 'destroy_factor'), s.evolutionDestroy / 1e5) * 1e5 * 100) / 100;
	s.evolutionPollution = Math.round(num(get(evo, 'pollution_factor'), s.evolutionPollution / 1e7) * 1e7 * 100) / 100;
	if (get(exp, 'enabled') !== undefined) s.expansion = get(exp, 'enabled') === true;
	s.expansionMinCooldownMin = Math.round(num(get(exp, 'min_expansion_cooldown'), s.expansionMinCooldownMin * 3600) / 3600);
	s.expansionMaxCooldownMin = Math.round(num(get(exp, 'max_expansion_cooldown'), s.expansionMaxCooldownMin * 3600) / 3600);
	s.techPriceMultiplier = num(get(j.difficulty_settings, 'technology_price_multiplier'), 1);
	return s;
}

/** Ce que le jeu a lu, présenté comme les apports des mods de la maquette. */
export function contributionsOf(insp: Inspection): MapContributions {
	const planetLabel = new Map(insp.planets.map((p) => [p.name, loc(p.label, p.name)]));
	return {
		resources: insp.autoplace
			.filter((a) => !DEDICATED.has(a.name) && !(RESOURCES as readonly string[]).includes(a.name) && a.category !== 'enemy')
			.map((a) => {
				const mod = a.mod_name ?? 'base';
				const onNauvis = !a.planets.length || a.planets.includes('nauvis');
				const planet = onNauvis ? undefined : a.planets.map((p) => planetLabel.get(p) ?? p).join(', ');
				return { key: a.name, mod, mods: [mod], label: loc(a.label, a.name), richness: a.richness, offworld: !onNauvis, planet };
			}),
		presets: insp.presets
			.filter((p) => p.mod_name && !BUILTIN_MODS.has(p.mod_name))
			.map((p) => ({ id: p.name, mod: p.mod_name ?? '', apply: () => undefined })),
		startup: [],
		surfaces: insp.planets.filter((p) => p.name !== 'nauvis').map((p) => ({ key: p.name, mod: p.mod_name ?? 'base', label: loc(p.label, p.name) })),
		recommended: null
	};
}
