/** Textes calculés partagés par les écrans Saves. */
import { hasKey, t } from '#lib/i18n/index.ts';
import type { Save } from '#lib/mock/types.ts';

/** Message d'erreur d'une save : `common.errors.<code>` s'il existe, sinon `saves.errors.<code>`. */
export function saveErrorText(save: Save): string {
	const code = save.errorCode ?? 'unknown';
	const params = { version: save.gameVersion };
	return hasKey(`common.errors.${code}`) ? t(`common.errors.${code}`, params) : t(`saves.errors.${code}`, params);
}

/** CRC affiché en hexadécimal sur 8 caractères (lisible et comparable d'un coup d'œil). */
export function crcHex(crc: number | null | undefined): string {
	return crc === null || crc === undefined ? '—' : crc.toString(16).toUpperCase().padStart(8, '0');
}
