<!-- Champ texte en creux. `revealable` ajoute un bouton afficher/masquer pour les mots de passe. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { FullAutoFill } from 'svelte/elements';
	import { Eye, EyeOff } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import Field from './Field.svelte';
	import type { IconComponent } from './types.ts';

	interface Props {
		value?: string;
		label?: string;
		type?: 'text' | 'password' | 'email' | 'search' | 'url';
		placeholder?: string;
		hint?: string;
		error?: string | null;
		icon?: IconComponent;
		disabled?: boolean;
		readonly?: boolean;
		required?: boolean;
		optional?: boolean;
		autocomplete?: FullAutoFill | null;
		id?: string;
		name?: string;
		mono?: boolean;
		maxlength?: number;
		revealable?: boolean;
		size?: 'sm' | 'md';
		/** Libellé à gauche. */
		inline?: boolean;
		/** Contenu à droite dans le champ (unité, bouton). */
		trailing?: Snippet;
		/** Référence à l'élément <input> (liable, pour le focus). */
		inputEl?: HTMLInputElement;
		oninput?: (value: string) => void;
		onkeydown?: (event: KeyboardEvent) => void;
		onblur?: () => void;
		class?: string;
	}

	let {
		value = $bindable(''),
		label,
		type = 'text',
		placeholder,
		hint,
		error,
		icon: Icon,
		disabled = false,
		readonly = false,
		required = false,
		optional = false,
		autocomplete,
		id,
		name,
		mono = false,
		maxlength,
		revealable = false,
		size = 'md',
		inline = false,
		trailing,
		inputEl = $bindable(),
		oninput,
		onkeydown,
		onblur,
		class: className = ''
	}: Props = $props();

	let revealed = $state(false);
	const actualType = $derived(type === 'password' && revealed ? 'text' : type);
</script>

<Field {label} {hint} {error} {required} {optional} {id} {inline} class={className}>
	{#snippet children(fieldId)}
		<div class="box {size}" class:disabled class:invalid={!!error}>
			{#if Icon}<Icon size={15} class="lead" aria-hidden="true" />{/if}
			<input
				bind:this={inputEl}
				bind:value
				id={fieldId}
				{name}
				type={actualType}
				{placeholder}
				{disabled}
				{readonly}
				{required}
				{autocomplete}
				{maxlength}
				class:mono
				aria-invalid={error ? true : undefined}
				aria-describedby={error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined}
				oninput={() => oninput?.(value)}
				{onkeydown}
				{onblur}
			/>
			{#if revealable && type === 'password'}
				<button
					type="button"
					class="reveal"
					onclick={() => (revealed = !revealed)}
					aria-label={revealed ? t('common.ui.password.hide') : t('common.ui.password.show')}
				>
					{#if revealed}<EyeOff size={15} />{:else}<Eye size={15} />{/if}
				</button>
			{/if}
			{#if trailing}<span class="trailing">{@render trailing()}</span>{/if}
		</div>
	{/snippet}
</Field>

<style>
	.box {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		height: var(--control-h);
		padding: 0 var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.box.sm {
		height: var(--control-h-sm);
		padding: 0 var(--sp-2);
	}

	.box:focus-within {
		box-shadow:
			var(--sh-inset),
			0 0 0 1px var(--c-orange);
	}

	.box.invalid {
		box-shadow:
			var(--sh-inset),
			0 0 0 1px var(--c-error);
	}

	.box.disabled {
		opacity: 0.55;
	}

	.box :global(.lead) {
		color: var(--c-text-dim);
	}

	input {
		flex: 1;
		min-width: 0;
		height: 100%;
		background: transparent;
		border: 0;
		outline: none;
		color: var(--c-text);
	}

	input::placeholder {
		color: var(--c-text-dim);
	}

	input.mono {
		font-family: var(--font-mono);
		font-size: var(--fs-sm);
	}

	.reveal {
		display: inline-flex;
		color: var(--c-text-muted);
	}

	.reveal:hover {
		color: var(--c-orange);
	}

	.trailing {
		display: inline-flex;
		align-items: center;
		color: var(--c-text-muted);
		font-size: var(--fs-sm);
	}
</style>
