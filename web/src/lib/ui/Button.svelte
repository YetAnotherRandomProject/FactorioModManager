<!--
	Bouton façon Factorio.
	Variantes : default (gris), primary (orange, action principale), confirm (vert, valider/démarrer),
	danger (rouge), ghost (transparent). Avec `href`, rend un lien stylé comme un bouton.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import { LoaderCircle } from '@lucide/svelte';
	import type { ButtonVariant, IconComponent, Size } from './types.ts';

	interface Props extends Omit<HTMLButtonAttributes, 'children' | 'type' | 'disabled' | 'class'> {
		variant?: ButtonVariant;
		size?: Size;
		icon?: IconComponent;
		iconRight?: IconComponent;
		disabled?: boolean;
		/** Affiche un indicateur et désactive le bouton. */
		loading?: boolean;
		type?: 'button' | 'submit' | 'reset';
		href?: string;
		/** Occupe toute la largeur disponible. */
		full?: boolean;
		/** Bouton enfoncé (bascule). */
		pressed?: boolean;
		children?: Snippet;
		class?: string;
	}

	let {
		variant = 'default',
		size = 'md',
		icon: Icon,
		iconRight: IconRight,
		disabled = false,
		loading = false,
		type = 'button',
		href,
		full = false,
		pressed,
		children,
		class: className = '',
		...rest
	}: Props = $props();

	const iconSize = $derived(size === 'sm' ? 14 : size === 'lg' ? 18 : 16);
	const inactive = $derived(disabled || loading);
</script>

{#snippet content()}
	{#if loading}
		<LoaderCircle size={iconSize} class="spin" aria-hidden="true" />
	{:else if Icon}
		<Icon size={iconSize} aria-hidden="true" />
	{/if}
	{#if children}<span class="label">{@render children()}</span>{/if}
	{#if IconRight && !loading}<IconRight size={iconSize} aria-hidden="true" />{/if}
{/snippet}

{#if href && !inactive}
	<a
		{href}
		class="btn {variant} {size} {className}"
		class:full
		class:icon-only={!children}
		title={rest.title}
		aria-label={rest['aria-label']}
	>
		{@render content()}
	</a>
{:else}
	<button
		{...rest}
		{type}
		class="btn {variant} {size} {className}"
		class:full
		class:icon-only={!children}
		class:is-pressed={pressed}
		disabled={inactive}
		aria-busy={loading || undefined}
		aria-pressed={pressed}
	>
		{@render content()}
	</button>
{/if}

<style>
	.btn {
		--btn-bg: var(--c-grey);
		--btn-hi: var(--c-grey-hi);
		--btn-lo: var(--c-grey-lo);
		--btn-fg: var(--c-text-inverse);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--sp-2);
		height: var(--control-h);
		padding: 0 var(--sp-4);
		font-weight: 700;
		font-size: var(--fs-md);
		line-height: 1;
		white-space: nowrap;
		color: var(--btn-fg);
		background: linear-gradient(180deg, var(--btn-hi) 0%, var(--btn-bg) 55%, var(--btn-lo) 100%);
		box-shadow: var(--sh-btn);
		border-radius: var(--radius);
		text-decoration: none;
		user-select: none;
		transition:
			filter var(--t-fast),
			transform var(--t-fast);
	}

	.btn:hover:not(:disabled) {
		filter: brightness(1.12);
		text-decoration: none;
	}

	.btn:active:not(:disabled),
	.btn.is-pressed {
		box-shadow: var(--sh-btn-pressed);
		transform: translateY(1px);
		filter: brightness(0.95);
	}

	.btn:disabled {
		filter: grayscale(0.7) brightness(0.65);
		opacity: 0.75;
	}

	.primary {
		--btn-bg: var(--c-orange);
		--btn-hi: var(--c-orange-hi);
		--btn-lo: var(--c-orange-lo);
	}

	.confirm {
		--btn-bg: var(--c-green);
		--btn-hi: var(--c-green-hi);
		--btn-lo: var(--c-green-lo);
	}

	.danger {
		--btn-bg: var(--c-red);
		--btn-hi: var(--c-red-hi);
		--btn-lo: var(--c-red-lo);
		--btn-fg: #fff;
	}

	.ghost {
		background: transparent;
		box-shadow: none;
		color: var(--c-text);
		font-weight: 600;
	}

	.ghost:hover:not(:disabled) {
		background: rgba(255, 255, 255, 0.07);
		filter: none;
	}

	.ghost:active:not(:disabled),
	.ghost.is-pressed {
		background: rgba(255, 159, 27, 0.18);
		box-shadow: none;
		color: var(--c-orange);
	}

	.sm {
		height: var(--control-h-sm);
		padding: 0 var(--sp-3);
		font-size: var(--fs-sm);
	}

	.lg {
		height: var(--control-h-lg);
		padding: 0 var(--sp-5);
		font-size: var(--fs-lg);
	}

	.icon-only {
		padding: 0;
		width: var(--control-h);
	}

	.icon-only.sm {
		width: var(--control-h-sm);
	}

	.icon-only.lg {
		width: var(--control-h-lg);
	}

	.full {
		width: 100%;
	}

	.label {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.btn :global(.spin) {
		animation: fmm-spin 0.9s linear infinite;
	}
</style>
