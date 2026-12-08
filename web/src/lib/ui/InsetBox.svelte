<!-- Zone en creux (#242324) : listes, journaux, contenus secondaires. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
		padded?: boolean;
		/** Hauteur maximale CSS ; active le défilement. */
		maxHeight?: string;
		/** Variante en relief (#403f40) plutôt qu'en creux. */
		raised?: boolean;
		class?: string;
	}

	let { children, padded = true, maxHeight, raised = false, class: className = '' }: Props =
		$props();
</script>

<div
	class="inset {className}"
	class:padded
	class:raised
	class:scroll={!!maxHeight}
	style:max-height={maxHeight}
>
	{@render children()}
</div>

<style>
	.inset {
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		min-width: 0;
	}

	.inset.raised {
		background: var(--c-shallow);
		box-shadow: var(--sh-raised);
	}

	.padded {
		padding: var(--sp-3) var(--sp-4);
	}

	.scroll {
		overflow: auto;
	}
</style>
