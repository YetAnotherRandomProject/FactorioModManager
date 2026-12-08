<!-- Petite courbe SVG sans axe (tendance dans une tuile ou une ligne de tableau). -->
<script lang="ts">
	interface Props {
		values: number[];
		/** Couleur CSS (ex. `var(--c-chart-2)`). */
		color?: string;
		height?: number;
		min?: number;
		max?: number;
		fill?: boolean;
		label?: string;
	}

	let {
		values,
		color = 'var(--c-chart-1)',
		height = 28,
		min,
		max,
		fill = true,
		label
	}: Props = $props();

	let width = $state(0);

	const path = $derived.by(() => {
		if (values.length < 2 || width === 0) return { line: '', area: '' };
		const lo = min ?? Math.min(...values);
		const hi = max ?? Math.max(...values);
		const span = hi - lo || 1;
		const pad = 2;
		const step = width / (values.length - 1);
		const pts = values.map((v, i) => {
			const y = pad + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / span) * (height - pad * 2);
			return `${(i * step).toFixed(1)},${y.toFixed(1)}`;
		});
		const line = `M${pts.join(' L')}`;
		return { line, area: `${line} L${width},${height} L0,${height} Z` };
	});
</script>

<div class="spark" bind:clientWidth={width} style:height="{height}px" role="img" aria-label={label}>
	{#if width > 0}
		<svg {width} {height} viewBox="0 0 {width} {height}" aria-hidden="true">
			{#if fill}<path d={path.area} fill={color} opacity="0.16" />{/if}
			<path d={path.line} fill="none" stroke={color} stroke-width="1.5" stroke-linejoin="round" />
		</svg>
	{/if}
</div>

<style>
	.spark {
		width: 100%;
		min-width: 40px;
	}
</style>
