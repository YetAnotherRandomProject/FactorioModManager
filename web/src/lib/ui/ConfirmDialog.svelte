<!--
	Confirmation d'une action. Pendant que `onconfirm` (async) s'exécute, le bouton tourne
	et la fenêtre est verrouillée ; elle se ferme à la fin, sauf si la promesse est rejetée.
	Garde-fous facultatifs : saisie d'un texte (`requireText`) ou case à cocher (`checkboxLabel`).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { TriangleExclamationPoint } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import Button from './Button.svelte';
	import Checkbox from './Checkbox.svelte';
	import Modal from './Modal.svelte';
	import TextInput from './TextInput.svelte';
	import type { ButtonVariant } from './types.ts';

	interface Props {
		open?: boolean;
		title: string;
		/** Texte simple ; utiliser `children` pour un contenu riche. */
		message?: string;
		children?: Snippet;
		confirmLabel?: string;
		cancelLabel?: string;
		variant?: Extract<ButtonVariant, 'primary' | 'confirm' | 'danger'>;
		/** L'utilisateur doit taper ce texte pour confirmer. */
		requireText?: string;
		/** L'utilisateur doit cocher cette case pour confirmer. */
		checkboxLabel?: string;
		/** Rappelle que l'action est irréversible. */
		irreversible?: boolean;
		onconfirm: () => void | Promise<void>;
		oncancel?: () => void;
	}

	let {
		open = $bindable(false),
		title,
		message,
		children,
		confirmLabel,
		cancelLabel,
		variant = 'primary',
		requireText,
		checkboxLabel,
		irreversible = false,
		onconfirm,
		oncancel
	}: Props = $props();

	let busy = $state(false);
	let typed = $state('');
	let checked = $state(false);

	const allowed = $derived(
		(!requireText || typed.trim() === requireText) && (!checkboxLabel || checked)
	);

	$effect(() => {
		if (open) {
			typed = '';
			checked = false;
		}
	});

	async function confirm() {
		if (!allowed || busy) return;
		busy = true;
		try {
			await onconfirm();
			open = false;
		} catch {
			// L'appelant affiche l'erreur (toast) ; la fenêtre reste ouverte.
		} finally {
			busy = false;
		}
	}

	function cancel() {
		open = false;
		oncancel?.();
	}
</script>

<Modal
	bind:open
	{title}
	size="sm"
	locked={busy}
	tone={variant === 'danger' ? 'danger' : 'default'}
	icon={variant === 'danger' ? TriangleExclamationPoint : undefined}
	onclose={oncancel}
>
	<div class="content">
		{#if message}<p>{message}</p>{/if}
		{#if children}{@render children()}{/if}
		{#if irreversible}<p class="irreversible">{t('common.ui.confirm.irreversible')}</p>{/if}
		{#if checkboxLabel}
			<Checkbox bind:checked label={checkboxLabel} />
		{/if}
		{#if requireText}
			<TextInput
				bind:value={typed}
				label={t('common.ui.confirm.typeToConfirm', { text: requireText })}
				mono
				autocomplete="off"
			/>
		{/if}
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={cancel} disabled={busy}>{cancelLabel ?? t('common.actions.cancel')}</Button>
		<Button {variant} onclick={confirm} loading={busy} disabled={!allowed}>
			{confirmLabel ?? t('common.actions.confirm')}
		</Button>
	{/snippet}
</Modal>

<style>
	.content {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
	}

	.irreversible {
		color: var(--c-error);
		font-weight: 600;
	}
</style>
