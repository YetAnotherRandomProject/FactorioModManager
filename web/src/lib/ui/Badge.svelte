<!-- Étiquette de statut : ok (vert), warn (jaune), error (rouge), info (bleu), neutral (gris). -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconComponent, Status } from './types.ts';

	interface Props {
		status?: Status;
		icon?: IconComponent;
		/** Pastille colorée au lieu d'une icône. */
		dot?: boolean;
		/** Variante pleine (fond coloré, texte sombre) pour attirer l'attention. */
		solid?: boolean;
		title?: string;
		children: Snippet;
	}

	let { status = 'neutral', icon: Icon, dot = false, solid = false, title, children }: Props =
		$props();
</script>

<span class="badge {status}" class:solid {title}>
	{#if Icon}<Icon size={12} aria-hidden="true" />{:else if dot}<span class="dot" aria-hidden="true"></span>{/if}
	<span class="text">{@render children()}</span>
</span>

<style>
	.badge {
		--b-fg: var(--c-neutral);
		--b-bg: var(--c-neutral-bg);
		display: inline-flex;
		align-items: center;
		gap: 4px;
		max-width: 100%;
		height: 20px;
		padding: 0 7px;
		font-size: var(--fs-xs);
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
		color: var(--b-fg);
		background: var(--b-bg);
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--b-fg) 35%, transparent);
		border-radius: var(--radius);
		vertical-align: middle;
	}

	.text {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--b-fg);
		box-shadow: 0 0 4px var(--b-fg);
	}

	.ok {
		--b-fg: var(--c-ok);
		--b-bg: var(--c-ok-bg);
	}

	.warn {
		--b-fg: var(--c-warn);
		--b-bg: var(--c-warn-bg);
	}

	.error {
		--b-fg: var(--c-error);
		--b-bg: var(--c-error-bg);
	}

	.info {
		--b-fg: var(--c-info);
		--b-bg: var(--c-info-bg);
	}

	.solid {
		color: var(--c-text-inverse);
		background: var(--b-fg);
		box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 0 0 1px #000;
	}

	.solid .dot {
		background: var(--c-text-inverse);
		box-shadow: none;
	}
</style>
