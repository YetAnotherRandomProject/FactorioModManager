<!--
	Changelog d'un mod entre deux versions, typé par ligne (nouveauté, correctif, changement,
	important). Les textes viennent des auteurs de mods (`changelog.txt`) : ils ne sont pas traduits.
-->
<script lang="ts">
	import { RefreshCw, Sparkles, TriangleExclamationPoint, Wrench } from '@lucide/svelte';
	import type { ChangelogEntry, ChangelogKind } from '#lib/mock/modpacks-majs.ts';
	import type { IconComponent } from '#lib/ui/types.ts';
	import { tm } from './labels.ts';

	interface Props {
		entries: ChangelogEntry[];
		/** Rétrogradation : ces changements seront annulés. */
		downgrade?: boolean;
		maxHeight?: string;
	}

	let { entries, downgrade = false, maxHeight }: Props = $props();

	const icons: Record<ChangelogKind, IconComponent> = {
		feature: Sparkles,
		fix: Wrench,
		change: RefreshCw,
		important: TriangleExclamationPoint
	};
</script>

<div class="changelog" style:max-height={maxHeight}>
	{#if downgrade}
		<p class="note">{tm('changelog.downgrade')}</p>
	{/if}
	{#each entries as entry (entry.version)}
		<div class="entry" class:reverted={downgrade}>
			<div class="version mono">{entry.version}</div>
			<ul role="list">
				{#each entry.lines as line, i (i)}
					{@const Icon = icons[line.kind]}
					<li class="line {line.kind}">
						<Icon size={13} aria-hidden="true" />
						<span class="kind">{tm(`changelog.kind.${line.kind}`)}</span>
						<span class="text">{line.text}</span>
					</li>
				{/each}
			</ul>
		</div>
	{:else}
		<p class="empty">{tm('changelog.empty')}</p>
	{/each}
</div>

<style>
	.changelog {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		overflow-y: auto;
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		font-size: var(--fs-sm);
	}

	.note {
		color: var(--c-warn);
	}

	.entry {
		display: grid;
		grid-template-columns: 5.5em 1fr;
		gap: var(--sp-2);
	}

	.entry.reverted .text {
		text-decoration: line-through;
		color: var(--c-text-dim);
	}

	.version {
		color: var(--c-heading);
		font-weight: 700;
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.line {
		display: grid;
		grid-template-columns: 14px 6.5em 1fr;
		align-items: baseline;
		gap: var(--sp-2);
	}

	.line :global(svg) {
		align-self: center;
	}

	.kind {
		font-size: var(--fs-xs);
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--c-text-dim);
	}

	.feature :global(svg) {
		color: var(--c-info);
	}

	.fix :global(svg) {
		color: var(--c-ok);
	}

	.change :global(svg) {
		color: var(--c-text-muted);
	}

	.important {
		color: var(--c-warn);
		font-weight: 600;
	}

	.important .kind {
		color: var(--c-warn);
	}

	.empty {
		color: var(--c-text-dim);
	}
</style>
