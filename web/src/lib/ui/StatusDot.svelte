<!-- Pastille d'état lumineuse (serveur, joueur connecté…). `pulse` pour un état transitoire. -->
<script lang="ts">
	import type { Status } from './types.ts';

	interface Props {
		status?: Status;
		pulse?: boolean;
		size?: number;
		label?: string;
	}

	let { status = 'neutral', pulse = false, size = 10, label }: Props = $props();
</script>

<span
	class="dot {status}"
	class:pulse
	style:width="{size}px"
	style:height="{size}px"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
></span>

<style>
	.dot {
		--d: var(--c-neutral);
		display: inline-block;
		flex-shrink: 0;
		border-radius: 50%;
		background: radial-gradient(circle at 35% 35%, #fff8 0, transparent 45%), var(--d);
		box-shadow:
			0 0 0 1px #000,
			0 0 6px var(--d);
	}

	.ok {
		--d: var(--c-ok);
	}

	.warn {
		--d: var(--c-warn);
	}

	.error {
		--d: var(--c-error);
	}

	.info {
		--d: var(--c-info);
	}

	.neutral {
		box-shadow: 0 0 0 1px #000;
	}

	.pulse {
		animation: fmm-pulse 1.1s ease-in-out infinite;
	}
</style>
