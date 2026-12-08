/**
 * Notifications éphémères. Le composant <Toasts /> est déjà monté par le layout racine :
 * il suffit d'appeler `toast.success(t('...'))` depuis n'importe quel écran.
 */
import type { Status } from './types.ts';

export type ToastKind = Exclude<Status, 'neutral'>;

export interface ToastAction {
	label: string;
	onclick: () => void;
}

export interface Toast {
	id: number;
	kind: ToastKind;
	message: string;
	title?: string;
	/** Durée en ms ; 0 = reste affiché jusqu'à fermeture. */
	timeout: number;
	action?: ToastAction;
}

export interface ToastOptions {
	title?: string;
	timeout?: number;
	action?: ToastAction;
}

class ToastStore {
	items = $state<Toast[]>([]);
	#next = 1;
	#timers = new Map<number, ReturnType<typeof setTimeout>>();

	show(kind: ToastKind, message: string, options: ToastOptions = {}): number {
		const id = this.#next++;
		const timeout = options.timeout ?? (kind === 'error' ? 8000 : 4500);
		this.items = [...this.items, { id, kind, message, title: options.title, timeout, action: options.action }].slice(-6);
		if (timeout > 0) this.#timers.set(id, setTimeout(() => this.dismiss(id), timeout));
		return id;
	}

	success(message: string, options?: ToastOptions): number {
		return this.show('ok', message, options);
	}

	info(message: string, options?: ToastOptions): number {
		return this.show('info', message, options);
	}

	warn(message: string, options?: ToastOptions): number {
		return this.show('warn', message, options);
	}

	error(message: string, options?: ToastOptions): number {
		return this.show('error', message, options);
	}

	dismiss(id: number): void {
		clearTimeout(this.#timers.get(id));
		this.#timers.delete(id);
		this.items = this.items.filter((item) => item.id !== id);
	}

	clear(): void {
		for (const timer of this.#timers.values()) clearTimeout(timer);
		this.#timers.clear();
		this.items = [];
	}
}

export const toast = new ToastStore();
