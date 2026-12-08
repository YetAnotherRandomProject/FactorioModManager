<!-- Case à cocher façon Factorio (coche orange), avec état indéterminé facultatif. -->
<script lang="ts">
	import { Check, Minus } from '@lucide/svelte';

	interface Props {
		checked?: boolean;
		indeterminate?: boolean;
		label?: string;
		description?: string;
		disabled?: boolean;
		onchange?: (checked: boolean) => void;
		id?: string;
		/** Libellé accessible quand aucun libellé visible (ex. sélection de ligne). */
		ariaLabel?: string;
	}

	let {
		checked = $bindable(false),
		indeterminate = false,
		label,
		description,
		disabled = false,
		onchange,
		id,
		ariaLabel
	}: Props = $props();

	const uid = $derived(id ?? `cb-${Math.random().toString(36).slice(2, 9)}`);
</script>

<label class="checkbox" class:disabled for={uid}>
	<input
		id={uid}
		type="checkbox"
		bind:checked
		{indeterminate}
		{disabled}
		aria-label={ariaLabel}
		onchange={() => onchange?.(checked)}
	/>
	<span class="box" aria-hidden="true">
		{#if indeterminate}<Minus size={13} strokeWidth={3} />{:else if checked}<Check size={13} strokeWidth={3} />{/if}
	</span>
	{#if label || description}
		<span class="text">
			{#if label}<span class="label">{label}</span>{/if}
			{#if description}<span class="desc">{description}</span>{/if}
		</span>
	{/if}
</label>

<style>
	.checkbox {
		position: relative;
		display: inline-flex;
		align-items: flex-start;
		gap: var(--sp-3);
		cursor: pointer;
	}

	.disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}

	input {
		position: absolute;
		opacity: 0;
		width: 18px;
		height: 18px;
		margin: 0;
	}

	.box {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 18px;
		height: 18px;
		margin-top: 1px;
		color: var(--c-text-inverse);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	input:checked + .box,
	input:indeterminate + .box {
		background: linear-gradient(180deg, var(--c-orange-hi), var(--c-orange));
		box-shadow: var(--sh-btn);
	}

	input:focus-visible + .box {
		outline: 2px solid var(--c-orange);
		outline-offset: 1px;
	}

	.text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.label {
		font-weight: 600;
	}

	.desc {
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}
</style>
