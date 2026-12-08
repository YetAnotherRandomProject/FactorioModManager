import { LOCALES, type Locale, type MessageModule, type Messages } from './types.ts';

/**
 * Tous les modules de `./messages/*.ts` sont chargés automatiquement.
 * Pour ajouter des textes : créer `messages/<module>.ts`, rien d'autre à enregistrer.
 */
const modules = import.meta.glob<{ default: MessageModule }>('./messages/*.ts', { eager: true });

export type FlatDictionary = Map<string, string>;

function flatten(prefix: string, tree: Messages, out: FlatDictionary): void {
	for (const [key, value] of Object.entries(tree)) {
		const path = `${prefix}.${key}`;
		if (typeof value === 'string') out.set(path, value);
		else flatten(path, value, out);
	}
}

function build(): Record<Locale, FlatDictionary> {
	const dicts = { fr: new Map(), en: new Map() } as Record<Locale, FlatDictionary>;
	for (const [file, mod] of Object.entries(modules)) {
		const name = file.replace(/^.*\/([^/]+)\.ts$/, '$1');
		if (!mod.default) {
			console.warn(`[i18n] ${file} : export par défaut manquant`);
			continue;
		}
		for (const locale of LOCALES) flatten(name, mod.default[locale] ?? {}, dicts[locale]);
	}
	return dicts;
}

export const dictionaries = build();

/** Liste les clés présentes dans une langue et absentes de l'autre (utilisé en dev). */
export function missingKeys(): Record<Locale, string[]> {
	const result = { fr: [] as string[], en: [] as string[] };
	for (const key of dictionaries.fr.keys()) if (!dictionaries.en.has(key)) result.en.push(key);
	for (const key of dictionaries.en.keys()) if (!dictionaries.fr.has(key)) result.fr.push(key);
	return result;
}

if (import.meta.env.DEV) {
	const missing = missingKeys();
	if (missing.en.length) console.warn('[i18n] clés absentes en EN :', missing.en);
	if (missing.fr.length) console.warn('[i18n] clés absentes en FR :', missing.fr);
}
