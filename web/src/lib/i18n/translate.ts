/**
 * i18n maison, volontairement minimale (paraglide-js la remplacera, PLAN.md §6.1).
 *
 * - `t('module.chemin.cle', { param: 1 })` : traduit dans la langue courante (réactif dans
 *   les templates et les `$derived`, car `i18n.locale` est un `$state`).
 * - Interpolation : `{param}` dans le texte.
 * - Pluriel : si `params.count` est un nombre et que la clé est un objet
 *   `{ one: '...', other: '...' }` (ou `zero`, `few`…), la forme est choisie par Intl.PluralRules.
 * - Repli : langue courante → français → la clé elle-même (avertissement en dev).
 */
import { dictionaries } from './registry.ts';
import { i18n, intlLocale } from './state.svelte.ts';
import type { Locale, TParams } from './types.ts';


const pluralRules: Record<Locale, Intl.PluralRules> = {
	fr: new Intl.PluralRules('fr-FR'),
	en: new Intl.PluralRules('en-GB')
};

const warned = new Set<string>();

function lookup(locale: Locale, key: string, params?: TParams): string | undefined {
	const dict = dictionaries[locale];
	const count = params?.count;
	if (typeof count === 'number') {
		if (count === 0 && dict.has(`${key}.zero`)) return dict.get(`${key}.zero`);
		const form = pluralRules[locale].select(count);
		const plural = dict.get(`${key}.${form}`) ?? dict.get(`${key}.other`);
		if (plural !== undefined) return plural;
	}
	return dict.get(key) ?? (dict.has(`${key}.other`) ? dict.get(`${key}.other`) : undefined);
}

function interpolate(text: string, params?: TParams): string {
	if (!params) return text;
	return text.replace(/\{(\w+)\}/g, (match, name: string) => {
		const value = params[name];
		if (value === undefined) return match;
		return typeof value === 'number' ? value.toLocaleString(intlLocale()) : value;
	});
}

export function t(key: string, params?: TParams): string {
	const locale = i18n.locale;
	const text = lookup(locale, key, params) ?? lookup('fr', key, params);
	if (text === undefined) {
		if (import.meta.env.DEV && !warned.has(key)) {
			warned.add(key);
			console.warn(`[i18n] clé inconnue : ${key}`);
		}
		return key;
	}
	return interpolate(text, params);
}

/** Vrai si la clé existe (utile pour les codes d'erreur ou d'audit facultatifs). */
export function hasKey(key: string): boolean {
	return dictionaries[i18n.locale].has(key) || dictionaries[i18n.locale].has(`${key}.other`);
}
