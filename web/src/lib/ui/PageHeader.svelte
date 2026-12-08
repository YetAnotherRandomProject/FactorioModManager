<!-- En-tête d'écran : titre, description, lien retour, actions principales à droite. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ArrowLeft } from '@lucide/svelte';
	import type { IconComponent } from './types.ts';

	interface Props {
		title: string;
		description?: string;
		icon?: IconComponent;
		/** Lien de retour (ex. vers la liste depuis un détail). */
		back?: { href: string; label: string };
		/** Badges ou méta-informations à côté du titre. */
		meta?: Snippet;
		actions?: Snippet;
	}

	let { title, description, icon: Icon, back, meta, actions }: Props = $props();
</script>

<header class="page-header">
	{#if back}
		<a class="back" href={back.href}><ArrowLeft size={14} aria-hidden="true" />{back.label}</a>
	{/if}
	<div class="row">
		{#if Icon}<span class="icon-wrap"><Icon size={20} aria-hidden="true" /></span>{/if}
		<div class="titles">
			<div class="title-line">
				<h1>{title}</h1>
				{#if meta}<div class="meta">{@render meta()}</div>{/if}
			</div>
			{#if description}<p class="desc">{description}</p>{/if}
		</div>
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</div>
</header>

<style>
	.page-header {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		align-self: flex-start;
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--c-text-muted);
	}

	.back:hover {
		color: var(--c-orange);
		text-decoration: none;
	}

	.row {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		flex-wrap: wrap;
	}

	.icon-wrap {
		display: inline-flex;
		padding: var(--sp-2);
		color: var(--c-orange);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.titles {
		flex: 1;
		min-width: 220px;
	}

	.title-line {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		flex-wrap: wrap;
	}

	h1 {
		font-size: var(--fs-xl);
	}

	.meta {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.desc {
		color: var(--c-text-muted);
		font-size: var(--fs-sm);
	}

	.actions {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		flex-wrap: wrap;
	}
</style>
