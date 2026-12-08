<!--
	Fenêtre modale (élément <dialog> natif : focus piégé, Échap pour fermer).
	`footer` reçoit les boutons d'action, alignés à droite.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { X } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import type { IconComponent } from './types.ts';

	interface Props {
		open?: boolean;
		title: string;
		icon?: IconComponent;
		size?: 'sm' | 'md' | 'lg' | 'xl';
		children: Snippet;
		footer?: Snippet;
		/** Appelé à chaque fermeture (Échap, croix, clic sur le fond). */
		onclose?: () => void;
		closeOnBackdrop?: boolean;
		/** Empêche la fermeture (ex. pendant une opération). */
		locked?: boolean;
		/** Bandeau de couleur sous le titre : `danger` pour les actions risquées. */
		tone?: 'default' | 'danger' | 'warn';
	}

	let {
		open = $bindable(false),
		title,
		icon: Icon,
		size = 'md',
		children,
		footer,
		onclose,
		closeOnBackdrop = true,
		locked = false,
		tone = 'default'
	}: Props = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	const titleId = `modal-${Math.random().toString(36).slice(2, 8)}`;

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});

	function close() {
		if (locked) return;
		open = false;
		onclose?.();
	}

	function onCancel(event: Event) {
		event.preventDefault();
		close();
	}

	function onBackdrop(event: MouseEvent) {
		if (closeOnBackdrop && event.target === dialog) close();
	}
</script>

<dialog
	bind:this={dialog}
	class="modal {size} tone-{tone}"
	aria-labelledby={titleId}
	oncancel={onCancel}
	onclick={onBackdrop}
>
	{#if open}
		<div class="frame">
			<header class="head">
				{#if Icon}<Icon size={18} aria-hidden="true" class="icon" />{/if}
				<h2 id={titleId}>{title}</h2>
				<button class="close" onclick={close} disabled={locked} aria-label={t('common.ui.modal.close')}>
					<X size={16} />
				</button>
			</header>
			<div class="body">
				{@render children()}
			</div>
			{#if footer}
				<footer class="foot">{@render footer()}</footer>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	.modal {
		width: min(calc(100vw - 32px), var(--w));
		max-height: calc(100vh - 48px);
		background: transparent;
		overflow: visible;
	}

	.sm {
		--w: 420px;
	}

	.md {
		--w: 600px;
	}

	.lg {
		--w: 860px;
	}

	.xl {
		--w: 1140px;
	}

	.modal::backdrop {
		background: rgba(8, 8, 8, 0.72);
	}

	.frame {
		display: flex;
		flex-direction: column;
		max-height: calc(100vh - 48px);
		padding: var(--sp-2) var(--sp-3) var(--sp-3);
		background: var(--c-frame);
		box-shadow: var(--sh-window);
		border-radius: var(--radius);
	}

	.tone-danger .frame {
		box-shadow:
			var(--sh-window),
			inset 0 3px 0 var(--c-red);
	}

	.tone-warn .frame {
		box-shadow:
			var(--sh-window),
			inset 0 3px 0 var(--c-warn);
	}

	.head {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-1) var(--sp-3);
	}

	.head :global(.icon) {
		color: var(--c-ocre);
	}

	h2 {
		flex: 1;
		font-size: var(--fs-lg);
	}

	.close {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		color: var(--c-text-inverse);
		background: linear-gradient(180deg, var(--c-grey-hi), var(--c-grey));
		box-shadow: var(--sh-btn);
		border-radius: var(--radius);
	}

	.close:hover:not(:disabled) {
		background: linear-gradient(180deg, var(--c-red-hi), var(--c-red));
		color: #fff;
	}

	.body {
		overflow: auto;
		padding: var(--sp-4);
		background: var(--c-shallow);
		box-shadow: var(--sh-raised);
	}

	.foot {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: var(--sp-3);
		padding-top: var(--sp-3);
		flex-wrap: wrap;
	}
</style>
