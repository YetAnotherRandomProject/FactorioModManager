<!-- Liste clé / valeur (fiche de détails). `columns={2}` sur les écrans larges. -->
<script lang="ts">
	import type { KeyValueItem } from './types.ts';

	interface Props {
		items: KeyValueItem[];
		columns?: 1 | 2;
		/** Largeur de la colonne des clés. */
		labelWidth?: string;
	}

	let { items, columns = 1, labelWidth = '40%' }: Props = $props();
</script>

<dl class="kv cols-{columns}" style:--kv-label={labelWidth}>
	{#each items as item, i (i)}
		<div class="pair">
			<dt title={item.hint}>{item.label}</dt>
			<dd class:mono={item.mono}>
				{#if item.snippet}
					{@render item.snippet()}
				{:else}
					{item.value === null || item.value === undefined || item.value === '' ? '—' : item.value}
				{/if}
			</dd>
		</div>
	{/each}
</dl>

<style>
	.kv {
		display: grid;
		column-gap: var(--sp-5);
		margin: 0;
	}

	.cols-2 {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
	}

	.pair {
		display: flex;
		align-items: baseline;
		gap: var(--sp-3);
		min-height: var(--row-h);
		padding: var(--sp-1) 0;
		border-bottom: 1px solid rgba(0, 0, 0, 0.35);
	}

	dt {
		flex: 0 0 var(--kv-label);
		color: var(--c-text-muted);
		font-size: var(--fs-sm);
	}

	dd {
		flex: 1;
		min-width: 0;
		margin: 0;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	dd.mono {
		font-family: var(--font-mono);
		font-size: var(--fs-sm);
		font-weight: 400;
	}
</style>
