/** Outils de simulation partagés par les mocks. Aucun appel réseau. */

/** Attente simulée (faux délai réseau ou serveur). */
export function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Délai aléatoire entre `min` et `max` ms, pour simuler une latence d'API. */
export function latency(min = 250, max = 700): Promise<void> {
	return sleep(min + Math.random() * (max - min));
}

/** Instant de référence de la maquette : toutes les dates fictives en dépendent. */
export const MOCK_NOW = Date.now();

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Horodatage passé relatif à l'ouverture de la maquette. */
export function ago(parts: { d?: number; h?: number; m?: number; s?: number }): number {
	return (
		MOCK_NOW -
		(parts.d ?? 0) * DAY -
		(parts.h ?? 0) * HOUR -
		(parts.m ?? 0) * MINUTE -
		(parts.s ?? 0) * 1000
	);
}

/** Générateur pseudo-aléatoire déterministe (mulberry32) pour des données stables. */
export function seeded(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function hashString(input: string): number {
	let h = 2166136261;
	for (let i = 0; i < input.length; i++) {
		h ^= input.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

/** Empreinte hexadécimale fictive mais stable (SHA1 = 40, SHA256 = 64 caractères). */
export function fakeHash(seed: string, length = 40): string {
	const rand = seeded(hashString(seed));
	let out = '';
	while (out.length < length) out += Math.floor(rand() * 16).toString(16);
	return out;
}

/** CRC fictif stable (entier 32 bits non signé). */
export function fakeCrc(seed: string): number {
	return hashString(`crc:${seed}`);
}

let counter = 0;
/** Identifiant de type ULID (26 caractères Crockford), suffisant pour la maquette. */
export function ulid(): string {
	const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
	let time = Date.now();
	let head = '';
	for (let i = 0; i < 10; i++) {
		head = alphabet[time % 32] + head;
		time = Math.floor(time / 32);
	}
	let tail = '';
	const rand = seeded(Date.now() + ++counter);
	for (let i = 0; i < 16; i++) tail += alphabet[Math.floor(rand() * 32)];
	return head + tail;
}

/** Valeur aléatoire bornée autour d'une cible (marche aléatoire pour les métriques). */
export function drift(value: number, target: number, spread: number, min: number, max: number): number {
	const next = value + (target - value) * 0.25 + (Math.random() - 0.5) * spread;
	return Math.min(max, Math.max(min, next));
}

export function pick<T>(items: readonly T[]): T {
	return items[Math.floor(Math.random() * items.length)];
}
