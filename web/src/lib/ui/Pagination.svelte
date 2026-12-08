<!-- Pagination simple : précédent / suivant, plage affichée, taille de page facultative. -->
<script lang="ts">
	import { ChevronLeft, ChevronRight } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import Button from './Button.svelte';
	import Select from './Select.svelte';

	interface Props {
		/** Page courante, à partir de 1 (liable). */
		page?: number;
		pageSize?: number;
		total: number;
		/** Tailles proposées ; vide pour masquer le sélecteur. */
		pageSizes?: number[];
		onchange?: (page: number, pageSize: number) => void;
	}

	let {
		page = $bindable(1),
		pageSize = $bindable(25),
		total,
		pageSizes = [],
		onchange
	}: Props = $props();

	const pages = $derived(Math.max(1, Math.ceil(total / pageSize)));
	const from = $derived(total === 0 ? 0 : (page - 1) * pageSize + 1);
	const to = $derived(Math.min(total, page * pageSize));

	$effect(() => {
		if (page > pages) page = pages;
	});

	function go(next: number) {
		page = Math.min(pages, Math.max(1, next));
		onchange?.(page, pageSize);
	}
</script>

<nav class="pagination" aria-label={t('common.ui.pagination.label')}>
	<span class="range num">{t('common.ui.pagination.range', { from, to, total })}</span>
	{#if pageSizes.length}
		<Select
			size="sm"
			inline
			label={t('common.ui.pagination.perPage')}
			value={pageSize}
			options={pageSizes.map((n) => ({ value: n, label: String(n) }))}
			onchange={(n) => {
				pageSize = n;
				go(1);
			}}
		/>
	{/if}
	<div class="buttons">
		<Button size="sm" icon={ChevronLeft} disabled={page <= 1} onclick={() => go(page - 1)} aria-label={t('common.ui.pagination.previous')} />
		<span class="page num">{page} / {pages}</span>
		<Button size="sm" icon={ChevronRight} disabled={page >= pages} onclick={() => go(page + 1)} aria-label={t('common.ui.pagination.next')} />
	</div>
</nav>

<style>
	.pagination {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--sp-4);
		flex-wrap: wrap;
		font-size: var(--fs-sm);
	}

	.range {
		color: var(--c-text-muted);
		margin-right: auto;
	}

	.buttons {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}

	.page {
		min-width: 4ch;
		text-align: center;
		font-weight: 700;
	}
</style>
