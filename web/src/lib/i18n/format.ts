/**
 * Formats dépendants de la langue. Tous lisent `i18n.locale` : réactifs dans les templates.
 * Les unités viennent du module `common` (common.units.*, common.duration.*, common.relative.*).
 */
import { intlLocale } from './state.svelte.ts';
import { t } from './translate.ts';

export type DateInput = Date | number | string;

function toDate(value: DateInput): Date {
	return value instanceof Date ? value : new Date(value);
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
	return new Intl.NumberFormat(intlLocale(), options).format(value);
}

/** 0.423 → « 42 % » ; `fraction=false` si la valeur est déjà en pourcentage. */
export function formatPercent(value: number, fraction = true, digits = 0): string {
	return new Intl.NumberFormat(intlLocale(), {
		style: 'percent',
		maximumFractionDigits: digits
	}).format(fraction ? value : value / 100);
}

const BYTE_UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB'] as const;

/** Taille binaire : « 1,2 Gio » en français, « 1.2 GiB » en anglais. */
export function formatBytes(bytes: number, digits = 1): string {
	let value = bytes;
	let unit = 0;
	while (Math.abs(value) >= 1024 && unit < BYTE_UNITS.length - 1) {
		value /= 1024;
		unit++;
	}
	const shown = formatNumber(value, { maximumFractionDigits: unit === 0 ? 0 : digits });
	return `${shown} ${t(`common.units.${BYTE_UNITS[unit]}`)}`;
}

/**
 * Durée lisible à partir de secondes : « 3 j 4 h », « 12 min 5 s ».
 * `parts` limite le nombre d'unités affichées.
 */
export function formatDuration(totalSeconds: number, parts = 2): string {
	let rest = Math.max(0, Math.floor(totalSeconds));
	const units: [string, number][] = [
		['d', 86400],
		['h', 3600],
		['min', 60],
		['s', 1]
	];
	const out: string[] = [];
	for (const [unit, size] of units) {
		const n = Math.floor(rest / size);
		rest -= n * size;
		if (n > 0 || (out.length === 0 && unit === 's')) {
			out.push(t(`common.duration.${unit}`, { n: String(n) }));
		}
		if (out.length >= parts) break;
	}
	return out.join(' ');
}

/** Durée d'horloge « 01:02:03 » (uptime précis, comptes à rebours). */
export function formatClock(totalSeconds: number): string {
	const s = Math.max(0, Math.floor(totalSeconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = s % 60;
	const pad = (n: number) => String(n).padStart(2, '0');
	return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export type DateStyle = 'datetime' | 'date' | 'time' | 'long' | 'timeSeconds';

export function formatDate(value: DateInput, style: DateStyle = 'datetime'): string {
	// 0 : date inconnue (pas le 1er janvier 1970).
	if (value === 0) return '—';
	const options: Record<DateStyle, Intl.DateTimeFormatOptions> = {
		datetime: { dateStyle: 'short', timeStyle: 'short' },
		date: { dateStyle: 'medium' },
		time: { timeStyle: 'short' },
		timeSeconds: { hour: '2-digit', minute: '2-digit', second: '2-digit' },
		long: { dateStyle: 'full', timeStyle: 'short' }
	};
	return new Intl.DateTimeFormat(intlLocale(), options[style]).format(toDate(value));
}

/**
 * Date relative : « à l'instant », « il y a 5 min », « dans 2 h », « hier »…
 * `now` est paramétrable pour les rendus réactifs (passer `clock.now`).
 */
export function formatRelative(value: DateInput, now: number = Date.now()): string {
	if (value === 0) return '—';
	const diff = toDate(value).getTime() - now;
	const abs = Math.abs(diff);
	const future = diff > 0;
	const sec = Math.round(abs / 1000);
	if (sec < 45) return t('common.relative.now');
	const min = Math.round(sec / 60);
	if (min < 60) return t(future ? 'common.relative.inMinutes' : 'common.relative.minutesAgo', { count: min });
	const h = Math.round(min / 60);
	if (h < 24) return t(future ? 'common.relative.inHours' : 'common.relative.hoursAgo', { count: h });
	const d = Math.round(h / 24);
	if (d === 1) return t(future ? 'common.relative.tomorrow' : 'common.relative.yesterday');
	if (d < 30) return t(future ? 'common.relative.inDays' : 'common.relative.daysAgo', { count: d });
	return formatDate(value, 'date');
}

/** Empreinte courte (SHA1, SHA256) pour l'affichage. */
export function shortHash(hash: string | null | undefined, length = 8): string {
	return hash ? hash.slice(0, length) : '—';
}
