<!--
	Liste de différences : ajouté (vert, +), retiré (rouge, −), modifié (orange, ~ avec avant → après).
	Utilisée pour les aperçus (activation, changements de mods, restauration, comparaison).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ArrowRight } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import type { DiffItem, DiffKind } from './types.ts';

	interface Props {
		items: DiffItem[];
		/** Affiche aussi les lignes inchangées. */
		showSame?: boolean;
		/** Affiche le résumé « n ajoutés, n retirés, n modifiés ». */
		summary?: boolean;
		maxHeight?: string;
		/** Contenu supplémentaire à droite d'une ligne (badge, lien). */
		extra?: Snippet<[DiffItem]>;
	}

	let { items, showSame = false, summary = true, maxHeight, extra }: Props = $props();

	const sign: Record<DiffKind, string> = { added: '+', removed: '−', changed: '~', same: '=' };
	const visible = $derived(showSame ? items : items.filter((i) => i.kind !== 'same'));
	const counts = $derived({
		added: items.filter((i) => i.kind === 'added').length,
		removed: items.filter((i) => i.kind === 'removed').length,
		changed: items.filter((i) => i.kind === 'changed').length
	});
</script>

<div class="diff">
	{#if summary}
		<p class="summary">
			{#if counts.added + counts.removed + counts.changed === 0}
				{t('common.ui.diff.empty')}
			{:else}
				{t('common.ui.diff.summary', counts)}
			{/if}
		</p>
	{/if}
	{#if visible.length}
		<ul class="list" role="list" style:max-height={maxHeight}>
			{#each visible as item, i (i)}
				<li class="item {item.kind}" title={t(`common.ui.diff.${item.kind}`)}>
					<span class="sign" aria-hidden="true">{sign[item.kind]}</span>
					<span class="sr-only">{t(`common.ui.diff.${item.kind}`)}</span>
					<span class="label">{item.label}</span>
					<span class="values mono">
						{#if item.kind === 'changed'}
							<span class="from">{item.from ?? '—'}</span>
							<ArrowRight size={12} aria-hidden="true" />
							<span class="to">{item.to ?? '—'}</span>
						{:else if item.kind === 'removed'}
							<span class="from">{item.from ?? ''}</span>
						{:else}
							<span class="to">{item.to ?? item.from ?? ''}</span>
						{/if}
					</span>
					{#if item.note}<span class="note">{item.note}</span>{/if}
					{#if extra}<span class="extra">{@render extra(item)}</span>{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.diff {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		min-width: 0;
	}

	.summary {
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}

	.list {
		margin: 0;
		padding: var(--sp-1) 0;
		list-style: none;
		overflow: auto;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.item {
		--k: var(--c-text-dim);
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		min-height: var(--row-h);
		padding: 0 var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
		box-shadow: inset 3px 0 0 var(--k);
	}

	.added {
		--k: var(--c-ok);
		background: rgba(94, 182, 99, 0.07);
	}

	.removed {
		--k: var(--c-error);
		background: rgba(255, 95, 85, 0.07);
	}

	.changed {
		--k: var(--c-orange);
		background: rgba(255, 159, 27, 0.06);
	}

	.sign {
		width: 1ch;
		font-family: var(--font-mono);
		font-weight: 700;
		color: var(--k);
	}

	.label {
		font-weight: 600;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.values {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}

	.removed .from {
		text-decoration: line-through;
	}

	.changed .to,
	.added .to {
		color: var(--c-text);
	}

	.note {
		flex: 1;
		font-size: var(--fs-sm);
		color: var(--c-text-dim);
		text-align: right;
	}

	.extra {
		margin-left: auto;
	}
</style>
