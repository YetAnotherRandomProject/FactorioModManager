<!-- Tuile de chiffre clé : libellé, valeur, unité, tendance facultative. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Sparkline from './Sparkline.svelte';
	import type { IconComponent, Status } from './types.ts';

	interface Props {
		label: string;
		value: string;
		unit?: string;
		icon?: IconComponent;
		/** Colore la valeur selon le statut. */
		status?: Status;
		/** Texte secondaire sous la valeur. */
		hint?: string;
		/** Série pour une mini-courbe de tendance. */
		trend?: number[];
		trendColor?: string;
		trendMin?: number;
		trendMax?: number;
		href?: string;
		children?: Snippet;
	}

	let {
		label,
		value,
		unit,
		icon: Icon,
		status,
		hint,
		trend,
		trendColor,
		trendMin,
		trendMax,
		href,
		children
	}: Props = $props();
</script>

<svelte:element this={href ? 'a' : 'div'} {href} class="tile" class:link={!!href}>
	<div class="top">
		{#if Icon}<Icon size={15} class="icon" aria-hidden="true" />{/if}
		<span class="label">{label}</span>
	</div>
	<div class="value status-{status ?? 'none'}">
		<span class="num">{value}</span>
		{#if unit}<span class="unit">{unit}</span>{/if}
	</div>
	{#if hint}<div class="hint">{hint}</div>{/if}
	{#if trend && trend.length > 1}
		<Sparkline values={trend} color={trendColor} min={trendMin} max={trendMax} height={26} />
	{/if}
	{#if children}{@render children()}{/if}
</svelte:element>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		min-width: 0;
		padding: var(--sp-3) var(--sp-4);
		color: inherit;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.link:hover {
		text-decoration: none;
		background: #2c2a26;
	}

	.top {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		color: var(--c-text-muted);
	}

	.top :global(.icon) {
		color: var(--c-ocre);
	}

	.label {
		font-size: var(--fs-sm);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.value {
		display: flex;
		align-items: baseline;
		gap: var(--sp-2);
		font-size: var(--fs-xl);
		font-weight: 700;
		line-height: 1.15;
		color: var(--c-text);
	}

	.unit {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--c-text-muted);
	}

	.status-ok {
		color: var(--c-ok);
	}

	.status-warn {
		color: var(--c-warn);
	}

	.status-error {
		color: var(--c-error);
	}

	.status-info {
		color: var(--c-info);
	}

	.hint {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}
</style>
