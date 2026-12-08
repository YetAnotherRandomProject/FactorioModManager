<!-- État vide : icône, titre, explication et actions facultatives. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Inbox } from '@lucide/svelte';
	import type { IconComponent } from './types.ts';

	interface Props {
		title: string;
		description?: string;
		icon?: IconComponent;
		compact?: boolean;
		/** Boutons d'action. */
		children?: Snippet;
	}

	let { title, description, icon: Icon = Inbox, compact = false, children }: Props = $props();
</script>

<div class="empty" class:compact>
	<div class="icon-wrap"><Icon size={compact ? 22 : 34} aria-hidden="true" /></div>
	<p class="title">{title}</p>
	{#if description}<p class="desc">{description}</p>{/if}
	{#if children}<div class="actions">{@render children()}</div>{/if}
</div>

<style>
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-7) var(--sp-5);
		text-align: center;
	}

	.empty.compact {
		padding: var(--sp-5) var(--sp-4);
	}

	.icon-wrap {
		display: inline-flex;
		padding: var(--sp-4);
		margin-bottom: var(--sp-2);
		color: var(--c-ocre);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: 50%;
	}

	.compact .icon-wrap {
		padding: var(--sp-3);
	}

	.title {
		font-size: var(--fs-lg);
		font-weight: 700;
		color: var(--c-heading);
	}

	.desc {
		max-width: 52ch;
		color: var(--c-text-muted);
	}

	.actions {
		display: flex;
		gap: var(--sp-3);
		margin-top: var(--sp-3);
		flex-wrap: wrap;
		justify-content: center;
	}
</style>
