/**
 * État de l'écran Console qui survit à la navigation : historique des commandes (persisté
 * dans le navigateur, comme un shell), lignes de réponse aux commandes et vidage de l'affichage.
 */
import { mode } from '#lib/api/mode.ts';
import { SEED_HISTORY, type HistoryEntry } from '#lib/mock/console-taches-journal.ts';

// Serveur réel : historique distinct, sans les commandes de démonstration.
const STORAGE_KEY = mode.live ? 'fmm.live.console.history' : 'fmm.console.history';
const SEED: readonly HistoryEntry[] = mode.live ? [] : SEED_HISTORY;
const MAX_HISTORY = 100;

function load(): HistoryEntry[] {
	if (typeof localStorage === 'undefined') return structuredClone(SEED as HistoryEntry[]);
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (raw) return JSON.parse(raw) as HistoryEntry[];
	} catch {
		// historique illisible : on repart de l'historique de démo
	}
	return structuredClone(SEED as HistoryEntry[]);
}

class ConsoleState {
	/** Commandes envoyées, de la plus ancienne à la plus récente. */
	history = $state<HistoryEntry[]>(load());
	/** Identifiants des lignes de journal qui répondent à une commande (filtre « Commandes »). */
	responseIds = $state<number[]>([]);
	/** Les lignes d'identifiant inférieur ou égal sont masquées (« Vider l'affichage »). */
	clearedAfter = $state<number | null>(null);

	/** Commandes distinctes consécutives, pour la navigation ↑ ↓. */
	get commands(): string[] {
		const out: string[] = [];
		for (const entry of this.history) if (out[out.length - 1] !== entry.command) out.push(entry.command);
		return out;
	}

	add(entry: Omit<HistoryEntry, 'id'>): void {
		const id = (this.history[this.history.length - 1]?.id ?? 0) + 1;
		this.history = [...this.history, { ...entry, id }].slice(-MAX_HISTORY);
		this.#persist();
	}

	clear(): void {
		this.history = [];
		this.#persist();
	}

	markResponses(ids: number[]): void {
		if (ids.length) this.responseIds = [...this.responseIds, ...ids].slice(-500);
	}

	#persist(): void {
		if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(this.history));
	}
}

export const consoleState = new ConsoleState();
