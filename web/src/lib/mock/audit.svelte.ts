/**
 * Journal des actions simulé. Chaque action d'admin d'un écran appelle `audit.record(...)`
 * pour apparaître dans l'écran Journal (l'auteur et l'IP sont remplis automatiquement).
 */
import { AUDIT_LOG } from './core.ts';
import { session } from './session.svelte.ts';
import type { AuditAction, AuditEntry } from './types.ts';

class AuditStore {
	items = $state<AuditEntry[]>(structuredClone(AUDIT_LOG as AuditEntry[]));
	#next = Math.max(...AUDIT_LOG.map((e) => e.id)) + 1;

	record(
		action: AuditAction,
		target?: { kind: NonNullable<AuditEntry['targetKind']>; id: string },
		details?: Record<string, string>
	): AuditEntry {
		const entry: AuditEntry = {
			id: this.#next++,
			at: Date.now(),
			account: session.account?.username ?? null,
			ip: '192.168.1.20',
			action,
			targetKind: target?.kind,
			targetId: target?.id,
			details
		};
		this.items = [entry, ...this.items];
		return entry;
	}
}

export const audit = new AuditStore();
