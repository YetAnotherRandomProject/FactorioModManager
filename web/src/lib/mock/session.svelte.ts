/**
 * Session simulée : compte connecté, rôle (modifiable pour la démo), setup initial.
 * Persistée dans localStorage pour survivre aux rechargements de la maquette.
 */
import { ACCOUNTS, SETUP_TOKEN } from './core.ts';
import type { Account, Role } from './types.ts';
import { latency } from './util.ts';

const STORAGE_KEY = 'fmm.mock.session';

export type Permission =
	/** Démarrer, arrêter, redémarrer. */
	| 'server.control'
	/** Console en liste d'autorisations (chat, /players, /kick, /ban…). */
	| 'console.basic'
	/** Toutes les commandes de console. */
	| 'console.all'
	/** Commandes Lua (désactivent les succès). */
	| 'console.lua'
	/** Whitelist, bannissements, expulsions. */
	| 'players.manage'
	/** Liste des admins en jeu, /promote, /demote. */
	| 'players.admins'
	/** Saves, modpacks, mods, headless, mises à jour. */
	| 'game.manage'
	/** Paramètres hors secrets. */
	| 'settings.manage'
	/** Identifiants, URL Discord, mot de passe de jeu. */
	| 'secrets'
	/** Gestion des comptes d'administration. */
	| 'accounts';

const BASE: Permission[] = ['server.control', 'console.basic', 'players.manage'];
const ADMIN: Permission[] = [...BASE, 'console.all', 'console.lua', 'players.admins', 'game.manage', 'settings.manage'];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
	moderator: BASE,
	admin: ADMIN,
	owner: [...ADMIN, 'secrets', 'accounts']
};

export const ROLES: readonly Role[] = ['owner', 'admin', 'moderator'];

interface Persisted {
	account: Account | null;
	setupDone: boolean;
}

function load(): Persisted {
	if (typeof localStorage === 'undefined') return { account: null, setupDone: true };
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (raw) return JSON.parse(raw) as Persisted;
	} catch {
		// données corrompues : on repart de zéro
	}
	return { account: null, setupDone: true };
}

export type LoginError = 'auth.invalid_credentials' | 'auth.account_disabled';

class SessionStore {
	#initial = load();
	/** Compte connecté, ou null. */
	account = $state<Account | null>(this.#initial.account);
	/** Faux tant que le setup initial (premier compte owner) n'est pas fait. */
	setupDone = $state(this.#initial.setupDone);

	get role(): Role | null {
		return this.account?.role ?? null;
	}

	can(permission: Permission): boolean {
		return this.account ? ROLE_PERMISSIONS[this.account.role].includes(permission) : false;
	}

	#persist() {
		if (typeof localStorage === 'undefined') return;
		localStorage.setItem(STORAGE_KEY, JSON.stringify({ account: this.account, setupDone: this.setupDone }));
	}

	/** Maquette : tout mot de passe non vide est accepté pour un compte existant et actif. */
	async login(username: string, password: string): Promise<{ ok: true } | { ok: false; error: LoginError }> {
		await latency(400, 900);
		const account = ACCOUNTS.find((a) => a.username.toLowerCase() === username.trim().toLowerCase());
		if (!account || password.length === 0) return { ok: false, error: 'auth.invalid_credentials' };
		if (account.disabled) return { ok: false, error: 'auth.account_disabled' };
		this.account = { ...account, lastLoginAt: Date.now() };
		this.#persist();
		return { ok: true };
	}

	logout(): void {
		this.account = null;
		this.#persist();
	}

	/** Setup initial : vérifie le jeton (comparaison simulée) et crée le compte owner. */
	async setup(token: string, username: string, _password: string): Promise<{ ok: true } | { ok: false; error: 'setup.invalid_token' }> {
		await latency(600, 1200);
		if (token.trim().toUpperCase() !== SETUP_TOKEN) return { ok: false, error: 'setup.invalid_token' };
		const now = Date.now();
		this.account = {
			id: 100,
			username: username.trim(),
			role: 'owner',
			locale: 'fr',
			disabled: false,
			createdAt: now,
			lastLoginAt: now,
			passwordChangedAt: now
		};
		this.setupDone = true;
		this.#persist();
		return { ok: true };
	}

	/** Démo : simule un serveur neuf (aucun compte), pour rejouer le setup. */
	resetSetup(): void {
		this.account = null;
		this.setupDone = false;
		this.#persist();
	}

	/** Démo : change le rôle du compte connecté pour voir l'interface de chaque rôle. */
	setRole(role: Role): void {
		if (!this.account) return;
		this.account = { ...this.account, role };
		this.#persist();
	}
}

export const session = new SessionStore();

/** Règles de mot de passe (PLAN.md §4.1 : 12 caractères au minimum). */
export const PASSWORD_MIN_LENGTH = 12;
