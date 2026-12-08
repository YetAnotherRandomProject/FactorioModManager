<!--
	Fenêtre façon Factorio : cadre en relief, titre beige, actions à droite, corps et pied facultatif.
	`inset` met le corps dans une zone en creux (listes, tableaux).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconComponent } from './types.ts';

	interface Props {
		title?: string;
		subtitle?: string;
		icon?: IconComponent;
		/** Boutons ou contrôles alignés à droite du titre. */
		actions?: Snippet;
		children: Snippet;
		footer?: Snippet;
		/** Corps dans une zone en creux, sans marge interne. */
		inset?: boolean;
		/** Marge interne du corps (ignorée si `inset`). */
		padded?: boolean;
		/** Le panneau remplit la hauteur disponible. */
		fill?: boolean;
		id?: string;
		class?: string;
	}

	let {
		title,
		subtitle,
		icon: Icon,
		actions,
		children,
		footer,
		inset = false,
		padded = true,
		fill = false,
		id,
		class: className = ''
	}: Props = $props();
</script>

<section class="panel {className}" class:fill {id} aria-label={title}>
	{#if title || actions}
		<header class="head">
			{#if Icon}<Icon size={16} class="icon" aria-hidden="true" />{/if}
			<div class="titles">
				{#if title}<h2 class="title">{title}</h2>{/if}
				{#if subtitle}<p class="subtitle">{subtitle}</p>{/if}
			</div>
			{#if actions}<div class="actions">{@render actions()}</div>{/if}
		</header>
	{/if}
	<div class="body" class:inset class:padded={padded && !inset}>
		{@render children()}
	</div>
	{#if footer}
		<footer class="foot">{@render footer()}</footer>
	{/if}
</section>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		min-width: 0;
		background: var(--c-frame);
		box-shadow: var(--sh-window);
		border-radius: var(--radius);
		padding: var(--sp-2) var(--sp-3) var(--sp-3);
	}

	.panel.fill {
		height: 100%;
	}

	.head {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		min-height: calc(var(--control-h) + 2px);
		padding: var(--sp-1) var(--sp-1) var(--sp-2);
	}

	.head :global(.icon) {
		color: var(--c-ocre);
	}

	.titles {
		flex: 1;
		min-width: 0;
	}

	.title {
		font-size: var(--fs-lg);
		font-weight: 700;
		color: var(--c-heading);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.subtitle {
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}

	.actions {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
		justify-content: flex-end;
	}

	.body {
		flex: 1;
		min-height: 0;
		background: var(--c-shallow);
		box-shadow: var(--sh-raised);
	}

	.body.padded {
		padding: var(--sp-4);
	}

	.body.inset {
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		overflow: auto;
	}

	.foot {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--sp-3);
		padding-top: var(--sp-3);
		flex-wrap: wrap;
	}
</style>
