<!--
	Graphique de série temporelle en SVG pur : une ou plusieurs courbes, grille, seuil
	facultatif et infobulle au survol (heure + valeurs). Pas de bibliothèque externe.
-->
<script lang="ts">
	import { formatDate, formatNumber, t } from '#lib/i18n/index.ts';
	import type { ChartSeries } from './types.ts';

	interface Props {
		series: ChartSeries[];
		/** Horodatages (ms) alignés sur les valeurs ; sinon simples indices. */
		times?: number[];
		height?: number;
		min?: number;
		max?: number;
		/** Format des valeurs (axe et infobulle). */
		format?: (value: number) => string;
		/** Ligne horizontale de référence (ex. 60 UPS, 90 % disque). */
		threshold?: { value: number; label?: string };
		/** Remplit la zone sous la première série. */
		area?: boolean;
		gridLines?: number;
		label?: string;
	}

	let {
		series,
		times,
		height = 120,
		min,
		max,
		format = (v: number) => formatNumber(v, { maximumFractionDigits: 1 }),
		threshold,
		area = true,
		gridLines = 3,
		label
	}: Props = $props();

	let width = $state(0);
	let hover = $state<number | null>(null);

	const AXIS = 40;
	const PAD_T = 6;
	const PAD_B = 16;

	const count = $derived(Math.max(0, ...series.map((s) => s.values.length)));
	const bounds = $derived.by(() => {
		const all = series.flatMap((s) => s.values);
		if (threshold) all.push(threshold.value);
		let lo = min ?? (all.length ? Math.min(...all) : 0);
		let hi = max ?? (all.length ? Math.max(...all) : 1);
		if (hi === lo) {
			hi += 1;
			lo -= min === undefined ? 1 : 0;
		}
		return { lo, hi };
	});

	const plotW = $derived(Math.max(0, width - AXIS));
	const plotH = $derived(height - PAD_T - PAD_B);

	function x(i: number): number {
		return AXIS + (count > 1 ? (i / (count - 1)) * plotW : plotW / 2);
	}

	function y(v: number): number {
		const { lo, hi } = bounds;
		const clamped = Math.min(hi, Math.max(lo, v));
		return PAD_T + (1 - (clamped - lo) / (hi - lo)) * plotH;
	}

	function linePath(values: number[]): string {
		return values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
	}

	const grid = $derived(
		Array.from({ length: gridLines + 1 }, (_, i) => bounds.lo + ((bounds.hi - bounds.lo) * i) / gridLines)
	);

	function colorOf(index: number): string {
		return series[index]?.color ?? `var(--c-chart-${(index % 4) + 1})`;
	}

	function onMove(event: PointerEvent) {
		if (count === 0) return;
		const rect = (event.currentTarget as SVGElement).getBoundingClientRect();
		const px = event.clientX - rect.left - AXIS;
		const i = Math.round((px / Math.max(1, plotW)) * (count - 1));
		hover = Math.min(count - 1, Math.max(0, i));
	}

	// Au-delà d'une journée, l'heure seule est ambiguë : on ajoute la date (heure locale du navigateur).
	const longSpan = $derived(!!times && times.length > 1 && times[times.length - 1] - times[0] > 20 * 3600_000);
	const axisStyle = $derived(longSpan ? 'datetime' : 'time');

	const tipLeft = $derived(hover === null ? 0 : x(hover) > width - 150 ? x(hover) - 146 : x(hover) + 8);
</script>

<div class="chart" bind:clientWidth={width} style:height="{height}px">
	{#if count === 0}
		<p class="nodata">{t('common.ui.chart.noData')}</p>
	{:else if width > 0}
		<svg
			{width}
			{height}
			role="img"
			aria-label={label}
			onpointermove={onMove}
			onpointerleave={() => (hover = null)}
		>
			{#each grid as g, gi (gi)}
				<line x1={AXIS} x2={width} y1={y(g)} y2={y(g)} class="grid" />
				<text x={AXIS - 6} y={y(g) + 3} class="axis" text-anchor="end">{format(g)}</text>
			{/each}
			{#if times && times.length > 1}
				<text x={AXIS} y={height - 3} class="axis">{formatDate(times[0], axisStyle)}</text>
				<text x={width} y={height - 3} class="axis" text-anchor="end">{formatDate(times[times.length - 1], axisStyle)}</text>
			{/if}
			{#if threshold}
				<line x1={AXIS} x2={width} y1={y(threshold.value)} y2={y(threshold.value)} class="threshold" />
				{#if threshold.label}
					<text x={width - 4} y={y(threshold.value) - 4} class="threshold-label" text-anchor="end">{threshold.label}</text>
				{/if}
			{/if}
			{#each series as s, si (s.label)}
				{#if area && si === 0 && s.values.length > 1}
					<path
						d="{linePath(s.values)} L{x(s.values.length - 1)},{PAD_T + plotH} L{x(0)},{PAD_T + plotH} Z"
						fill={colorOf(si)}
						opacity="0.14"
					/>
				{/if}
				<path d={linePath(s.values)} fill="none" stroke={colorOf(si)} stroke-width="1.6" stroke-linejoin="round" />
			{/each}
			{#if hover !== null}
				<line x1={x(hover)} x2={x(hover)} y1={PAD_T} y2={PAD_T + plotH} class="cursor" />
				{#each series as s, si (s.label)}
					{#if s.values[hover] !== undefined}
						<circle cx={x(hover)} cy={y(s.values[hover])} r="3.5" fill={colorOf(si)} stroke="#000" />
					{/if}
				{/each}
			{/if}
		</svg>
		{#if hover !== null}
			<div class="tip" style:left="{tipLeft}px">
				{#if times?.[hover] !== undefined}<span class="tip-time">{formatDate(times[hover], longSpan ? 'datetime' : 'timeSeconds')}</span>{/if}
				{#each series as s, si (s.label)}
					{#if s.values[hover] !== undefined}
						<span class="tip-row">
							<span class="swatch" style:background={colorOf(si)}></span>
							<span class="tip-label">{s.label}</span>
							<strong>{format(s.values[hover])}</strong>
						</span>
					{/if}
				{/each}
			</div>
		{/if}
	{/if}
</div>

<style>
	.chart {
		position: relative;
		width: 100%;
		min-width: 0;
	}

	svg {
		display: block;
		cursor: crosshair;
	}

	.grid {
		stroke: var(--c-chart-grid);
		stroke-width: 1;
	}

	.axis {
		font-size: 10px;
		fill: var(--c-text-dim);
		font-family: var(--font);
	}

	.threshold {
		stroke: var(--c-warn);
		stroke-width: 1;
		stroke-dasharray: 4 3;
		opacity: 0.7;
	}

	.threshold-label {
		font-size: 10px;
		fill: var(--c-warn);
	}

	.cursor {
		stroke: rgba(255, 255, 255, 0.35);
		stroke-width: 1;
	}

	.tip {
		position: absolute;
		top: 4px;
		z-index: 2;
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 138px;
		padding: var(--sp-2) var(--sp-3);
		font-size: var(--fs-xs);
		background: #1a191a;
		box-shadow: var(--sh-popover);
		pointer-events: none;
	}

	.tip-time {
		color: var(--c-text-muted);
	}

	.tip-row {
		display: flex;
		align-items: center;
		gap: 5px;
		white-space: nowrap;
	}

	.tip-label {
		flex: 1;
		color: var(--c-text-muted);
	}

	.swatch {
		width: 8px;
		height: 8px;
		border-radius: 1px;
	}

	.nodata {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 100%;
		color: var(--c-text-dim);
		font-size: var(--fs-sm);
	}
</style>
