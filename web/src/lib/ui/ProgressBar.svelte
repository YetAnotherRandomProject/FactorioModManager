<!-- Barre de progression façon Factorio (déterminée 0–100, ou indéterminée). -->
<script lang="ts">
	import { formatPercent } from '#lib/i18n/index.ts';
	import type { Status } from './types.ts';

	interface Props {
		/** 0 à `max`. Omettre pour une barre indéterminée. */
		value?: number | null;
		max?: number;
		indeterminate?: boolean;
		label?: string;
		/** Affiche le pourcentage à droite du libellé. */
		showValue?: boolean;
		/** Texte à droite à la place du pourcentage (ex. « 12 / 40 Mio »). */
		detail?: string;
		status?: Status | 'default';
		size?: 'sm' | 'md';
	}

	let {
		value,
		max = 100,
		indeterminate = false,
		label,
		showValue = true,
		detail,
		status = 'default',
		size = 'md'
	}: Props = $props();

	const isIndeterminate = $derived(indeterminate || value === undefined || value === null);
	const ratio = $derived(isIndeterminate ? 0 : Math.min(1, Math.max(0, (value ?? 0) / max)));
</script>

<div class="progress {size}">
	{#if label || (showValue && !isIndeterminate) || detail}
		<div class="meta">
			<span class="label">{label ?? ''}</span>
			<span class="value num">{detail ?? (isIndeterminate || !showValue ? '' : formatPercent(ratio))}</span>
		</div>
	{/if}
	<div
		class="track"
		role="progressbar"
		aria-label={label}
		aria-valuemin={0}
		aria-valuemax={max}
		aria-valuenow={isIndeterminate ? undefined : value ?? undefined}
	>
		<div
			class="fill status-{status}"
			class:indeterminate={isIndeterminate}
			style:width={isIndeterminate ? undefined : `${ratio * 100}%`}
		></div>
	</div>
</div>

<style>
	.progress {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		min-width: 0;
	}

	.meta {
		display: flex;
		justify-content: space-between;
		gap: var(--sp-3);
		font-size: var(--fs-sm);
	}

	.label {
		color: var(--c-text-muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.value {
		color: var(--c-text);
		font-weight: 600;
		white-space: nowrap;
	}

	.track {
		position: relative;
		height: 14px;
		overflow: hidden;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.sm .track {
		height: 8px;
	}

	.fill {
		--f: var(--c-orange);
		height: 100%;
		background:
			linear-gradient(180deg, rgba(255, 255, 255, 0.35), transparent 45%, rgba(0, 0, 0, 0.25)),
			var(--f);
		box-shadow: inset -1px 0 0 rgba(0, 0, 0, 0.4);
		transition: width 300ms ease-out;
	}

	.status-ok {
		--f: var(--c-green);
	}

	.status-warn {
		--f: var(--c-warn);
	}

	.status-error {
		--f: var(--c-red);
	}

	.status-info {
		--f: var(--c-info);
	}

	.status-neutral {
		--f: var(--c-grey);
	}

	.fill.indeterminate {
		position: absolute;
		width: 35%;
		animation: slide 1.3s ease-in-out infinite;
	}

	@keyframes slide {
		0% {
			left: -35%;
		}
		100% {
			left: 100%;
		}
	}
</style>
