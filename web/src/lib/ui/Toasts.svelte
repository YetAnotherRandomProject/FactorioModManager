<!-- Pile de notifications (en bas à droite). Monté une seule fois par le layout racine. -->
<script lang="ts">
	import { CircleExclamationPoint, CircleCheck, Info, TriangleExclamationPoint, X } from '@lucide/svelte';
	import { fly } from 'svelte/transition';
	import { t } from '#lib/i18n/index.ts';
	import { toast, type ToastKind } from './toasts.svelte.ts';
	import type { IconComponent } from './types.ts';

	const icons: Record<ToastKind, IconComponent> = {
		ok: CircleCheck,
		info: Info,
		warn: TriangleExclamationPoint,
		error: CircleExclamationPoint
	};
</script>

<div class="toasts" aria-live="polite" aria-relevant="additions">
	{#each toast.items as item (item.id)}
		{@const Icon = icons[item.kind]}
		<div class="toast {item.kind}" role={item.kind === 'error' ? 'alert' : 'status'} transition:fly={{ x: 40, duration: 180 }}>
			<Icon size={18} class="icon" aria-hidden="true" />
			<div class="body">
				{#if item.title}<strong class="title">{item.title}</strong>{/if}
				<span class="message">{item.message}</span>
				{#if item.action}
					{@const action = item.action}
					<button
						class="action"
						onclick={() => {
							action.onclick();
							toast.dismiss(item.id);
						}}>{action.label}</button
					>
				{/if}
			</div>
			<button class="close" onclick={() => toast.dismiss(item.id)} aria-label={t('common.ui.toast.dismiss')}>
				<X size={14} />
			</button>
		</div>
	{/each}
</div>

<style>
	.toasts {
		position: fixed;
		right: var(--sp-5);
		bottom: var(--sp-5);
		z-index: var(--z-toast);
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
		width: min(380px, calc(100vw - 32px));
		pointer-events: none;
	}

	.toast {
		--k: var(--c-info);
		display: flex;
		align-items: flex-start;
		gap: var(--sp-3);
		padding: var(--sp-3) var(--sp-3) var(--sp-3) var(--sp-4);
		background: var(--c-frame);
		box-shadow:
			var(--sh-window),
			inset 3px 0 0 var(--k);
		border-radius: var(--radius);
		pointer-events: auto;
	}

	.ok {
		--k: var(--c-ok);
	}

	.warn {
		--k: var(--c-warn);
	}

	.error {
		--k: var(--c-error);
	}

	.toast :global(.icon) {
		color: var(--k);
		margin-top: 1px;
	}

	.body {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.title {
		color: var(--c-heading);
	}

	.message {
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}

	.action {
		align-self: flex-start;
		margin-top: var(--sp-1);
		font-weight: 700;
		color: var(--c-link);
	}

	.action:hover {
		text-decoration: underline;
	}

	.close {
		display: inline-flex;
		color: var(--c-text-dim);
	}

	.close:hover {
		color: var(--c-text);
	}
</style>
