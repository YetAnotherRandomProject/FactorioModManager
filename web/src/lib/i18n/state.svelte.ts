import { LOCALES, type Locale } from './types.ts';

const STORAGE_KEY = 'fmm.locale';

function initialLocale(): Locale {
	if (typeof localStorage === 'undefined') return 'fr';
	const saved = localStorage.getItem(STORAGE_KEY);
	return (LOCALES as readonly string[]).includes(saved ?? '') ? (saved as Locale) : 'fr';
}

class I18nState {
	/** Langue courante (réactive). FR par défaut, persistée dans localStorage. */
	locale = $state<Locale>(initialLocale());
}

export const i18n = new I18nState();

export function setLocale(locale: Locale): void {
	i18n.locale = locale;
	if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, locale);
	if (typeof document !== 'undefined') document.documentElement.lang = locale;
}

/** Code BCP 47 pour Intl.* */
export function intlLocale(): string {
	return i18n.locale === 'fr' ? 'fr-FR' : 'en-GB';
}
