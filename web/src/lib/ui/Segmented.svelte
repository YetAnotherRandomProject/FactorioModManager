<!-- Groupe de boutons exclusifs (filtres : tout / chat / connexions / erreurs…). -->
<script lang="ts" generics="V extends string">
	import type { IconComponent } from './types.ts';

	interface Option {
		value: V;
		label: string;
		icon?: IconComponent;
		count?: number;
	}

	interface Props {
		options: Option[];
		value?: V;
		label?: string;
		size?: 'sm' | 'md';
		onchange?: (value: V) => void;
	}

	let { options, value = $bindable(), label, size = 'md', onchange }: Props = $props();

	function pick(v: V) {
		value = v;
		onchange?.(v);
	}
</script>

<div class="segmented {size}" role="radiogroup" aria-label={label}>
	{#each options as option (option.value)}
		{@const Icon = option.icon}
		<button
			type="button"
			role="radio"
			aria-checked={value === option.value}
			class:active={value === option.value}
			onclick={() => pick(option.value)}
		>
			{#if Icon}<Icon size={14} aria-hidden="true" />{/if}
			{option.label}
			{#if option.count !== undefined}<span class="count num">{option.count}</span>{/if}
		</button>
	{/each}
</div>

<style>
	.segmented {
		display: inline-flex;
		padding: 2px;
		gap: 2px;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	button {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		height: calc(var(--control-h) - 4px);
		padding: 0 var(--sp-3);
		font-weight: 600;
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
		border-radius: var(--radius);
	}

	.sm button {
		height: calc(var(--control-h-sm) - 4px);
		padding: 0 var(--sp-2);
		font-size: var(--fs-xs);
	}

	button:hover:not(.active) {
		color: var(--c-text);
		background: rgba(255, 255, 255, 0.05);
	}

	button.active {
		color: var(--c-text-inverse);
		background: linear-gradient(180deg, var(--c-orange-hi), var(--c-orange));
		box-shadow: var(--sh-btn);
	}

	.count {
		font-size: var(--fs-xs);
		opacity: 0.8;
	}
</style>
