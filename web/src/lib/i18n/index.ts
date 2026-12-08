/**
 * i18n maison, volontairement minimale (paraglide-js la remplacera, PLAN.md §6.1).
 * Voir `translate.ts` pour `t()` et `format.ts` pour les formats (octets, durées, dates).
 */
export { t, hasKey } from './translate.ts';
export { i18n, setLocale, intlLocale } from './state.svelte.ts';
export { LOCALES, type Locale, type MessageModule, type Messages, type TParams } from './types.ts';
export { missingKeys } from './registry.ts';
export * from './format.ts';
