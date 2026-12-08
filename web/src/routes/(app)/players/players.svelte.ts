/**
 * État simulé de l'écran 12 (Joueurs) : listes admin / whitelist / bannis (`player_lists`),
 * activation de la whitelist, historique des connexions. Copie `core.ts` ; rien n'appelle le réseau.
 *
 * Partie en cours : les changements passent par des commandes RCON simulées (journal de la
 * console) et le jeu réécrit ses fichiers. Partie arrêtée : ils seront écrits dans
 * `server-*.json` au prochain démarrage (PLAN.md §5.7).
 */
import { audit } from '#lib/mock/audit.svelte.ts';
import { KNOWN_PLAYERS, PLAYER_LISTS, PLAYER_SESSIONS, SERVER } from '#lib/mock/core.ts';
import { server } from '#lib/mock/instance.svelte.ts';
import {
	PLAYER_LIST_COMMANDS,
	PLAYER_LIST_FILES,
	PLAYER_NAME_PATTERN,
	PLAYER_REASON_MAX
} from '#lib/mock/mods-joueurs.ts';
import { session } from '#lib/mock/session.svelte.ts';
import type { AuditAction, KnownPlayer, PlayerListEntry, PlayerListKind, PlayerSession } from '#lib/mock/types.ts';
import { latency } from '#lib/mock/util.ts';

/** Code d'erreur de validation (clé `mods-joueurs.players.errors.<code>`). */
export type PlayerError = 'name_empty' | 'name_invalid' | 'already_listed' | 'reason_too_long' | 'forbidden';

/** Comment le changement a été appliqué. */
export type Applied = 'rcon' | 'next_start';

const ADD_ACTION: Record<PlayerListKind, AuditAction> = {
	admin: 'player.promote',
	whitelist: 'player.whitelist_add',
	ban: 'player.ban'
};

const REMOVE_ACTION: Record<PlayerListKind, AuditAction> = {
	admin: 'player.demote',
	whitelist: 'player.whitelist_remove',
	ban: 'player.unban'
};

/** Nom assaini : espaces retirés, caractères de contrôle supprimés (PLAN.md §5.10). */
export function sanitizeName(raw: string): string {
	return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
}

export function sanitizeReason(raw: string): string {
	return raw.replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ').trim();
}

function same(a: string, b: string): boolean {
	return a.toLowerCase() === b.toLowerCase();
}

class PlayersStore {
	entries = $state<PlayerListEntry[]>(structuredClone(PLAYER_LISTS) as PlayerListEntry[]);
	/** Réglage `use_server_whitelist` (pris en compte au prochain démarrage). */
	whitelistEnabled = $state(SERVER.whitelistEnabled);
	/** Valeur avec laquelle la partie lancée à `#startRef` tourne. */
	#atStart = $state(SERVER.whitelistEnabled);
	#startRef = $state<number | null>(server.startedAt);
	sessions = $state<PlayerSession[]>(structuredClone(PLAYER_SESSIONS) as PlayerSession[]);
	known = $state<KnownPlayer[]>(structuredClone(KNOWN_PLAYERS) as KnownPlayer[]);

	list(kind: PlayerListKind): PlayerListEntry[] {
		return this.entries.filter((e) => e.kind === kind);
	}

	has(kind: PlayerListKind, username: string): boolean {
		return this.entries.some((e) => e.kind === kind && same(e.username, username));
	}

	isAdmin(username: string): boolean {
		return this.has('admin', username);
	}

	/** Réglage effectif dans la partie en cours (un redémarrage applique le réglage courant). */
	get whitelistRunning(): boolean {
		return server.startedAt !== this.#startRef ? this.whitelistEnabled : this.#atStart;
	}

	/** Le réglage diffère de celui de la partie en cours : effectif au prochain démarrage. */
	get whitelistPending(): boolean {
		return server.isRunning && this.whitelistRunning !== this.whitelistEnabled;
	}

	/** Joueurs connectés qui seraient refusés au prochain démarrage (whitelist active). */
	get onlineNotWhitelisted(): string[] {
		return server.online.map((p) => p.username).filter((u) => !this.has('whitelist', u));
	}

	knownPlayer(username: string): KnownPlayer | undefined {
		return this.known.find((p) => same(p.username, username));
	}

	isOnline(username: string): boolean {
		return server.online.some((p) => same(p.username, username));
	}

	canManage(kind: PlayerListKind): boolean {
		return kind === 'admin' ? session.can('players.admins') : session.can('players.manage');
	}

	validate(kind: PlayerListKind, rawName: string, rawReason = ''): PlayerError | null {
		if (!this.canManage(kind)) return 'forbidden';
		const name = sanitizeName(rawName);
		if (!name) return 'name_empty';
		if (!PLAYER_NAME_PATTERN.test(name)) return 'name_invalid';
		if (this.has(kind, name)) return 'already_listed';
		if (sanitizeReason(rawReason).length > PLAYER_REASON_MAX) return 'reason_too_long';
		return null;
	}

	/** Commande RCON équivalente (affichée dans l'aperçu et le journal de la console). */
	command(kind: PlayerListKind, op: 'add' | 'remove', username: string, reason = ''): string {
		const base = `${PLAYER_LIST_COMMANDS[kind][op]} ${username}`;
		return kind === 'ban' && op === 'add' && reason ? `${base} ${reason}` : base;
	}

	async add(kind: PlayerListKind, rawName: string, rawReason = ''): Promise<{ ok: true; applied: Applied } | { ok: false; error: PlayerError }> {
		const error = this.validate(kind, rawName, rawReason);
		if (error) return { ok: false, error };
		const username = sanitizeName(rawName);
		const reason = sanitizeReason(rawReason);
		await latency(250, 600);
		const applied: Applied = server.isRunning ? 'rcon' : 'next_start';
		this.entries = [
			...this.entries,
			{ kind, username, reason: kind === 'ban' ? reason || undefined : undefined, addedAt: Date.now(), addedBy: session.account?.username ?? '?' }
		];
		if (kind === 'ban' && this.isOnline(username)) {
			// Expulse le joueur, écrit la ligne [BAN] et l'entrée d'audit.
			server.ban(username, reason);
			return { ok: true, applied };
		}
		if (applied === 'rcon') server.log('command', `> ${this.command(kind, 'add', username, reason)}`, session.account?.username);
		audit.record(ADD_ACTION[kind], { kind: 'player', id: username }, reason ? { reason } : undefined);
		return { ok: true, applied };
	}

	async remove(kind: PlayerListKind, usernames: string[]): Promise<{ count: number; applied: Applied }> {
		await latency(250, 600);
		const applied: Applied = server.isRunning ? 'rcon' : 'next_start';
		const gone = this.entries.filter((e) => e.kind === kind && usernames.some((u) => same(u, e.username)));
		this.entries = this.entries.filter((e) => !gone.includes(e));
		for (const entry of gone) {
			if (applied === 'rcon') server.log('command', `> ${this.command(kind, 'remove', entry.username)}`, session.account?.username);
			audit.record(REMOVE_ACTION[kind], { kind: 'player', id: entry.username });
		}
		return { count: gone.length, applied };
	}

	async setWhitelistEnabled(value: boolean): Promise<void> {
		await latency(200, 450);
		this.#atStart = this.whitelistRunning;
		this.#startRef = server.startedAt;
		this.whitelistEnabled = value;
		audit.record('settings.update', { kind: 'settings', id: 'use_server_whitelist' }, { value: String(value) });
	}

	/** Contenu de `server-<kind>.json` tel qu'il serait écrit au démarrage. */
	fileContent(kind: PlayerListKind): string {
		const list = this.list(kind).sort((a, b) => a.username.localeCompare(b.username));
		const data = kind === 'ban' ? list.map((e) => ({ username: e.username, reason: e.reason ?? '' })) : list.map((e) => e.username);
		return JSON.stringify(data, null, 2);
	}

	fileName(kind: PlayerListKind): string {
		return PLAYER_LIST_FILES[kind];
	}

	/**
	 * Lit un fichier de liste Factorio (tableau de noms, ou d'objets `{username, reason}` pour
	 * les bannis). Renvoie les noms valides et non encore présents, et les rejets.
	 */
	parseImport(kind: PlayerListKind, text: string): { add: { username: string; reason: string }[]; skipped: string[]; invalid: string[] } | null {
		let data: unknown;
		try {
			data = JSON.parse(text);
		} catch {
			return null;
		}
		if (!Array.isArray(data)) return null;
		const add: { username: string; reason: string }[] = [];
		const skipped: string[] = [];
		const invalid: string[] = [];
		for (const item of data) {
			const raw =
				typeof item === 'string'
					? { username: item, reason: '' }
					: item && typeof item === 'object' && typeof (item as { username?: unknown }).username === 'string'
						? { username: (item as { username: string }).username, reason: String((item as { reason?: unknown }).reason ?? '') }
						: null;
			if (!raw) {
				invalid.push(String(item));
				continue;
			}
			const username = sanitizeName(raw.username);
			if (!PLAYER_NAME_PATTERN.test(username)) invalid.push(raw.username);
			else if (this.has(kind, username) || add.some((a) => same(a.username, username))) skipped.push(username);
			else add.push({ username, reason: sanitizeReason(raw.reason).slice(0, PLAYER_REASON_MAX) });
		}
		return { add, skipped, invalid };
	}

	async importMany(kind: PlayerListKind, items: { username: string; reason: string }[]): Promise<Applied> {
		await latency(500, 1000);
		const applied: Applied = server.isRunning ? 'rcon' : 'next_start';
		const account = session.account?.username ?? '?';
		const fresh = items.filter((i) => !this.has(kind, i.username));
		this.entries = [
			...this.entries,
			...fresh.map((i) => ({ kind, username: i.username, reason: kind === 'ban' ? i.reason || undefined : undefined, addedAt: Date.now(), addedBy: account }))
		];
		for (const item of fresh) {
			if (kind === 'ban' && this.isOnline(item.username)) {
				server.ban(item.username, item.reason);
				continue;
			}
			if (applied === 'rcon') server.log('command', `> ${this.command(kind, 'add', item.username, item.reason)}`, account);
			audit.record(ADD_ACTION[kind], { kind: 'player', id: item.username }, { source: 'import' });
		}
		return applied;
	}
}

export const players = new PlayersStore();
