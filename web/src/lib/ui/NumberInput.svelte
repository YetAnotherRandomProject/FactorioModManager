<!-- Champ numérique avec boutons − / + et unité facultative. Borne la valeur à [min, max]. -->
<script lang="ts">
	import { Minus, Plus } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import Field from './Field.svelte';

	interface Props {
		value?: number;
		label?: string;
		min?: number;
		max?: number;
		step?: number;
		/** Unité affichée à droite (ex. « min », « Gio »). */
		unit?: string;
		hint?: string;
		error?: string | null;
		disabled?: boolean;
		required?: boolean;
		id?: string;
		inline?: boolean;
		/** Largeur du champ (CSS). */
		width?: string;
		onchange?: (value: number) => void;
		class?: string;
	}

	let {
		value = $bindable(0),
		label,
		min,
		max,
		step = 1,
		unit,
		hint,
		error,
		disabled = false,
		required = false,
		id,
		inline = false,
		width = '150px',
		onchange,
		class: className = ''
	}: Props = $props();

	function clamp(n: number): number {
		let v = n;
		if (min !== undefined) v = Math.max(min, v);
		if (max !== undefined) v = Math.min(max, v);
		return v;
	}

	function set(n: number) {
		const decimals = (String(step).split('.')[1] ?? '').length;
		const next = clamp(Number(n.toFixed(decimals)));
		value = next;
		onchange?.(next);
	}

	function onInput(event: Event) {
		const raw = (event.currentTarget as HTMLInputElement).valueAsNumber;
		if (!Number.isNaN(raw)) set(raw);
	}
</script>

<Field {label} {hint} {error} {required} {id} {inline} class={className}>
	{#snippet children(fieldId)}
		<div class="box" class:invalid={!!error} class:disabled style:width>
			<button
				type="button"
				class="step"
				onclick={() => set(value - step)}
				disabled={disabled || (min !== undefined && value <= min)}
				aria-label={t('common.ui.number.decrement')}
			>
				<Minus size={13} />
			</button>
			<input
				id={fieldId}
				type="number"
				{min}
				{max}
				{step}
				{disabled}
				{required}
				value={value}
				onchange={onInput}
				class="num"
				aria-invalid={error ? true : undefined}
			/>
			{#if unit}<span class="unit">{unit}</span>{/if}
			<button
				type="button"
				class="step"
				onclick={() => set(value + step)}
				disabled={disabled || (max !== undefined && value >= max)}
				aria-label={t('common.ui.number.increment')}
			>
				<Plus size={13} />
			</button>
		</div>
	{/snippet}
</Field>

<style>
	.box {
		display: flex;
		align-items: center;
		height: var(--control-h);
		max-width: 100%;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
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

	input {
		flex: 1;
		min-width: 0;
		height: 100%;
		text-align: right;
		background: transparent;
		border: 0;
		outline: none;
		appearance: textfield;
		-moz-appearance: textfield;
	}

	input::-webkit-outer-spin-button,
	input::-webkit-inner-spin-button {
		appearance: none;
		margin: 0;
	}

	.unit {
		padding: 0 var(--sp-2) 0 var(--sp-1);
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}

	.step {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: calc(var(--control-h) - 6px);
		height: calc(var(--control-h) - 6px);
		margin: 0 3px;
		color: var(--c-text-inverse);
		background: linear-gradient(180deg, var(--c-grey-hi), var(--c-grey));
		box-shadow: var(--sh-btn);
		border-radius: var(--radius);
	}

	.step:hover:not(:disabled) {
		filter: brightness(1.12);
	}

	.step:disabled {
		opacity: 0.4;
	}
</style>
