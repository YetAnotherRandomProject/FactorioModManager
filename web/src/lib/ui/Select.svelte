<!-- Liste déroulante native stylée (accessible au clavier, rendu système des options). -->
<script lang="ts" generics="V extends string | number">
	import { ChevronDown } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import Field from './Field.svelte';
	import type { SelectOption } from './types.ts';

	interface Props {
		value?: V;
		options: SelectOption<V>[];
		label?: string;
		/** Option vide affichée tant qu'aucune valeur n'est choisie. */
		placeholder?: string | boolean;
		hint?: string;
		error?: string | null;
		disabled?: boolean;
		required?: boolean;
		id?: string;
		size?: 'sm' | 'md';
		inline?: boolean;
		onchange?: (value: V) => void;
		class?: string;
	}

	let {
		value = $bindable(),
		options,
		label,
		placeholder = false,
		hint,
		error,
		disabled = false,
		required = false,
		id,
		size = 'md',
		inline = false,
		onchange,
		class: className = ''
	}: Props = $props();

	function handle(event: Event) {
		const raw = (event.currentTarget as HTMLSelectElement).value;
		const found = options.find((o) => String(o.value) === raw);
		if (!found) return;
		value = found.value;
		onchange?.(found.value);
	}
</script>

<Field {label} {hint} {error} {required} {id} {inline} class={className}>
	{#snippet children(fieldId)}
		<div class="box {size}" class:invalid={!!error} class:disabled>
			<select
				id={fieldId}
				{disabled}
				{required}
				value={value === undefined ? '' : String(value)}
				onchange={handle}
				aria-invalid={error ? true : undefined}
			>
				{#if placeholder}
					<option value="" disabled>{typeof placeholder === 'string' ? placeholder : t('common.ui.select.placeholder')}</option>
				{/if}
				{#each options as option (option.value)}
					<option value={String(option.value)} disabled={option.disabled}>{option.label}</option>
				{/each}
			</select>
			<ChevronDown size={15} class="chev" aria-hidden="true" />
		</div>
	{/snippet}
</Field>

<style>
	.box {
		position: relative;
		display: flex;
		align-items: center;
		height: var(--control-h);
		color: var(--c-text-inverse);
		background: linear-gradient(180deg, var(--c-grey-hi), var(--c-grey) 60%, var(--c-grey-lo));
		box-shadow: var(--sh-btn);
		border-radius: var(--radius);
	}

	.box.sm {
		height: var(--control-h-sm);
	}

	.box:hover:not(.disabled) {
		filter: brightness(1.08);
	}

	.box.invalid {
		box-shadow:
			var(--sh-btn),
			0 0 0 2px var(--c-error);
	}

	.box.disabled {
		opacity: 0.55;
	}

	select {
		appearance: none;
		width: 100%;
		height: 100%;
		padding: 0 28px 0 var(--sp-3);
		font-weight: 600;
		color: inherit;
		background: transparent;
		border: 0;
		outline: none;
		cursor: pointer;
	}

	select:focus-visible {
		outline: 2px solid var(--c-orange);
		outline-offset: 1px;
	}

	select option {
		color: var(--c-text);
		background: var(--c-frame);
	}

	.box :global(.chev) {
		position: absolute;
		right: 8px;
		pointer-events: none;
	}
</style>
