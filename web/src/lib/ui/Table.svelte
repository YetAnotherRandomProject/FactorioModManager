<!--
	Tableau dense façon Factorio : en-tête collant, lignes alternées, tri simple par colonne,
	ligne sélectionnable (orange). Les cellules personnalisées passent par `column.cell`
	(snippet déclaré dans le composant parent) ou par le snippet global `cell`.
-->
<script lang="ts" generics="T">
	import type { Snippet } from 'svelte';
	import { ChevronDown, ChevronUp, ChevronsUpDown } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import type { Column, SortDir } from './types.ts';

	interface Props {
		columns: Column<T>[];
		rows: T[];
		/** Clé unique d'une ligne. */
		rowKey: (row: T) => string | number;
		/** Clé de la ligne sélectionnée (liable). */
		selected?: string | number | null;
		/** Rend les lignes cliquables et sélectionnables. */
		selectable?: boolean;
		onselect?: (row: T) => void;
		/** Rendu de repli pour toutes les cellules (avant `value`). */
		cell?: Snippet<[T, Column<T>]>;
		/** Contenu quand `rows` est vide (sinon texte par défaut). */
		empty?: Snippet;
		emptyText?: string;
		/** Tri initial / courant (liables). */
		sortKey?: string | null;
		sortDir?: SortDir;
		/** Hauteur maximale CSS : active le défilement avec en-tête collant. */
		maxHeight?: string;
		/** Classe CSS supplémentaire par ligne (ex. `muted`, `warn`). */
		rowClass?: (row: T) => string;
		caption?: string;
	}

	let {
		columns,
		rows,
		rowKey,
		selected = $bindable(null),
		selectable = false,
		onselect,
		cell,
		empty,
		emptyText,
		sortKey = $bindable(null),
		sortDir = $bindable('asc'),
		maxHeight,
		rowClass,
		caption
	}: Props = $props();

	function rawValue(row: T, col: Column<T>): unknown {
		return (row as Record<string, unknown>)[col.key];
	}

	function displayValue(row: T, col: Column<T>): string {
		const v = col.value ? col.value(row) : rawValue(row, col);
		return v === null || v === undefined || v === '' ? '—' : String(v);
	}

	function sortValue(row: T, col: Column<T>): string | number {
		const v = col.sortValue ? col.sortValue(row) : col.value ? col.value(row) : rawValue(row, col);
		if (v === null || v === undefined) return '';
		return typeof v === 'number' ? v : String(v).toLowerCase();
	}

	const sorted = $derived.by(() => {
		const col = columns.find((c) => c.key === sortKey);
		if (!col) return rows;
		const factor = sortDir === 'asc' ? 1 : -1;
		return [...rows].sort((a, b) => {
			const va = sortValue(a, col);
			const vb = sortValue(b, col);
			if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * factor;
			return String(va).localeCompare(String(vb), undefined, { numeric: true }) * factor;
		});
	});

	function toggleSort(col: Column<T>) {
		if (!col.sortable) return;
		if (sortKey === col.key) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		else {
			sortKey = col.key;
			sortDir = 'asc';
		}
	}

	function choose(row: T) {
		if (!selectable) return;
		selected = rowKey(row);
		onselect?.(row);
	}

	function onKey(event: KeyboardEvent, row: T) {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			choose(row);
		}
	}
</script>

<div class="table-wrap" style:max-height={maxHeight}>
	<table>
		{#if caption}<caption class="sr-only">{caption}</caption>{/if}
		<thead>
			<tr>
				{#each columns as col (col.key)}
					<th
						style:width={col.width}
						class="align-{col.align ?? 'left'}"
						class:narrow-hide={col.hideOnNarrow}
						aria-sort={sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
					>
						{#if col.sortable}
							<button
								class="sort"
								onclick={() => toggleSort(col)}
								title={sortKey === col.key && sortDir === 'asc' ? t('common.ui.table.sortDesc') : t('common.ui.table.sortAsc')}
							>
								<span>{col.label}</span>
								{#if sortKey === col.key}
									{#if sortDir === 'asc'}<ChevronUp size={13} />{:else}<ChevronDown size={13} />{/if}
								{:else}
									<ChevronsUpDown size={13} class="idle" />
								{/if}
							</button>
						{:else}
							{col.label}
						{/if}
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each sorted as row, i (rowKey(row))}
				{@const key = rowKey(row)}
				<tr
					class={rowClass?.(row)}
					class:odd={i % 2 === 1}
					class:selectable
					class:selected={selectable && selected === key}
					tabindex={selectable ? 0 : undefined}
					aria-selected={selectable ? selected === key : undefined}
					onclick={() => choose(row)}
					onkeydown={(e) => onKey(e, row)}
				>
					{#each columns as col (col.key)}
						<td class="align-{col.align ?? 'left'}" class:mono={col.mono} class:narrow-hide={col.hideOnNarrow}>
							{#if col.cell}
								{@render col.cell(row)}
							{:else if cell}
								{@render cell(row, col)}
							{:else}
								{displayValue(row, col)}
							{/if}
						</td>
					{/each}
				</tr>
			{:else}
				<tr class="empty-row">
					<td colspan={columns.length}>
						{#if empty}{@render empty()}{:else}<span class="empty-text">{emptyText ?? t('common.ui.table.empty')}</span>{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.table-wrap {
		overflow: auto;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	table {
		width: 100%;
		font-size: var(--fs-md);
	}

	th {
		position: sticky;
		top: 0;
		z-index: 1;
		height: var(--row-h);
		padding: 0 var(--sp-3);
		font-size: var(--fs-sm);
		font-weight: 700;
		text-align: left;
		color: var(--c-heading);
		background: #383738;
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.08),
			inset 0 -1px 0 #000;
		white-space: nowrap;
	}

	.sort {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-weight: 700;
		color: inherit;
	}

	.sort:hover {
		color: var(--c-orange-hi);
	}

	.sort :global(.idle) {
		opacity: 0.35;
	}

	td {
		height: var(--row-h);
		padding: var(--sp-1) var(--sp-3);
		vertical-align: middle;
		border-bottom: 1px solid var(--c-divider);
	}

	tbody tr {
		background: var(--c-row);
	}

	tbody tr.odd {
		background: var(--c-row-alt);
	}

	tbody tr.selectable {
		cursor: pointer;
	}

	tbody tr:not(.empty-row):hover {
		background: var(--c-row-hover);
	}

	tbody tr.selected,
	tbody tr.selected:hover {
		background: var(--c-row-selected);
		box-shadow: inset 3px 0 0 var(--c-orange);
	}

	tbody tr:focus-visible {
		outline: 2px solid var(--c-orange);
		outline-offset: -2px;
	}

	tbody tr:global(.muted) td {
		color: var(--c-text-dim);
	}

	tbody tr:global(.warn) {
		box-shadow: inset 3px 0 0 var(--c-warn);
	}

	tbody tr:global(.error) {
		box-shadow: inset 3px 0 0 var(--c-error);
	}

	.align-right {
		text-align: right;
	}

	.align-center {
		text-align: center;
	}

	.mono {
		font-family: var(--font-mono);
		font-size: var(--fs-sm);
	}

	.empty-row td {
		padding: var(--sp-5);
		text-align: center;
		background: var(--c-deep);
	}

	.empty-text {
		color: var(--c-text-dim);
	}

	@media (max-width: 900px) {
		.narrow-hide {
			display: none;
		}
	}
</style>
