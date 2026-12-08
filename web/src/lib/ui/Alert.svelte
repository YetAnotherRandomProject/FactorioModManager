<!-- Bandeau d'information / d'avertissement. `actions` pour un bouton à droite. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { CircleExclamationPoint, CircleCheck, Info, TriangleExclamationPoint, X } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import type { IconComponent, Status } from './types.ts';

	type AlertKind = Exclude<Status, 'neutral'>;

	interface Props {
		kind?: AlertKind;
		title?: string;
		icon?: IconComponent;
		children?: Snippet;
		actions?: Snippet;
		dismissible?: boolean;
		ondismiss?: () => void;
		compact?: boolean;
	}

	let {
		kind = 'info',
		title,
		icon,
		children,
		actions,
		dismissible = false,
		ondismiss,
		compact = false
	}: Props = $props();

	const defaults: Record<AlertKind, IconComponent> = {
		ok: CircleCheck,
		info: Info,
		warn: TriangleExclamationPoint,
		error: CircleExclamationPoint
	};
	const Icon = $derived(icon ?? defaults[kind]);
</script>

<div class="alert {kind}" class:compact role={kind === 'error' ? 'alert' : 'status'}>
	<Icon size={compact ? 15 : 18} class="icon" aria-hidden="true" />
	<div class="body">
		{#if title}<strong class="title">{title}</strong>{/if}
		{#if children}<div class="text">{@render children()}</div>{/if}
	</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
	{#if dismissible}
		<button class="close" onclick={() => ondismiss?.()} aria-label={t('common.actions.dismiss')}>
			<X size={14} />
		</button>
	{/if}
</div>

<style>
	.alert {
		--k: var(--c-info);
		--kb: var(--c-info-bg);
		display: flex;
		align-items: flex-start;
		gap: var(--sp-3);
		padding: var(--sp-3) var(--sp-4);
		background: linear-gradient(90deg, var(--kb), transparent 80%), var(--c-deep);
		box-shadow:
			var(--sh-inset),
			inset 3px 0 0 var(--k);
		border-radius: var(--radius);
	}

	.compact {
		padding: var(--sp-2) var(--sp-3);
		font-size: var(--fs-sm);
	}

	.ok {
		--k: var(--c-ok);
		--kb: var(--c-ok-bg);
	}

	.warn {
		--k: var(--c-warn);
		--kb: var(--c-warn-bg);
	}

	.error {
		--k: var(--c-error);
		--kb: var(--c-error-bg);
	}

	.alert :global(.icon) {
		color: var(--k);
		margin-top: 2px;
	}

	.body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}

	.title {
		color: var(--c-text);
	}

	.text {
		color: var(--c-text-muted);
	}

	.actions {
		display: flex;
		gap: var(--sp-2);
		align-self: center;
	}

	.close {
		display: inline-flex;
		color: var(--c-text-dim);
	}

	.close:hover {
		color: var(--c-text);
	}
</style>
