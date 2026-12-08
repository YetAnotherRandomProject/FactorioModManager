export const LOCALES = ['fr', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/** Arbre de messages : des chaînes, éventuellement imbriquées. */
export interface Messages {
	[key: string]: string | Messages;
}

/**
 * Forme d'un fichier `src/lib/i18n/messages/<module>.ts` :
 * `export default { fr: {...}, en: {...} } satisfies MessageModule;`
 * Les clés deviennent `<module>.<chemin>` (ex. `common.actions.save`).
 */
export interface MessageModule {
	fr: Messages;
	en: Messages;
}

export type TParams = Record<string, string | number>;
