/**
 * État client de l'écran Paramètres : dernière version enregistrée côté serveur (simulé),
 * partagée entre les onglets (l'aperçu de server-settings.json lit aussi l'onglet Accès).
 * Chaque onglet garde son propre brouillon et remplace ici sa section après enregistrement.
 */
import { t } from '#lib/i18n/index.ts';
import { server } from '#lib/mock/instance.svelte.ts';
import { settingsApi, type SettingsBundle } from '#lib/mock/parametres-comptes.ts';
import { session } from '#lib/mock/session.svelte.ts';
import { toast } from '#lib/ui/index.ts';

class SettingsState {
	bundle = $state<SettingsBundle | null>(null);
	loading = $state(false);
	error = $state<string | null>(null);
	/** Fenêtre de redémarrage du serveur (ouverte depuis le toast « effet au prochain démarrage »). */
	restartOpen = $state(false);

	async load(force = false): Promise<void> {
		if (this.bundle && !force) return;
		this.loading = true;
		this.error = null;
		try {
			this.bundle = await settingsApi.load();
		} catch (e) {
			this.error = e instanceof Error ? e.message : 'unknown';
		} finally {
			this.loading = false;
		}
	}

	/** Bundle chargé (les onglets ne sont rendus qu'après le chargement). */
	get data(): SettingsBundle {
		if (!this.bundle) throw new Error('settings not loaded');
		return this.bundle;
	}
}

export const settings = new SettingsState();

/** Comparaison profonde simple pour détecter les modifications non enregistrées. */
export function same<T>(a: T, b: T): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

/** Copie modifiable d'une valeur réactive. */
export function draftOf<T>(value: T): T {
	return structuredClone($state.snapshot(value)) as T;
}

/**
 * Confirmation d'enregistrement. Si la partie tourne, précise que l'effet viendra au prochain
 * démarrage et propose de redémarrer tout de suite (selon le rôle).
 */
export function notifySaved(message: string, nextStart = true): void {
	if (nextStart && server.isRunning) {
		const canRestart = session.can('server.control') && !server.busyJob;
		toast.success(t('parametres-comptes.settings.saveBar.nextStart'), {
			title: message,
			timeout: 8000,
			action: canRestart ? { label: t('common.actions.restart'), onclick: () => (settings.restartOpen = true) } : undefined
		});
	} else {
		toast.success(message);
	}
}
