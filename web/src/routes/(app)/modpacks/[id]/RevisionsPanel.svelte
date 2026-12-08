<!--
	Révisions d'un pack (PLAN.md §3.4 point 4) : historique des changements, révision publiée
	aux joueurs, restauration (qui crée une nouvelle révision après aperçu).
-->
<script lang="ts">
	import { History, RotateCcw, UserRound } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import type { Pack } from '#lib/mock/types.ts';
	import { Badge, Button, Diff, EmptyState, Panel, Tooltip } from '#lib/ui/index.ts';
	import { toDiffItem, tm } from '../labels.ts';
	import { packs } from '../packs.svelte.ts';

	interface Props {
		pack: Pack;
		canEdit: boolean;
		onrestore: (revision: number) => void;
	}

	let { pack, canEdit, onrestore }: Props = $props();

	const revisions = $derived(packs.revisionsOf(pack.id));
	const published = $derived(packs.publishedRevision(pack.id));
	const oldest = $derived(revisions.length ? revisions[revisions.length - 1].revision : 0);
</script>

<Panel title={tm('revisions.title')} subtitle={tm('revisions.subtitle')} icon={History}>
	{#if revisions.length === 0}
		<EmptyState icon={History} title={tm('revisions.emptyTitle')} description={tm('revisions.emptyText')} />
	{:else}
		<ol class="timeline" role="list">
			{#each revisions as rev (rev.revision)}
				<li class="rev" class:current={rev.revision === pack.revision}>
					<div class="head">
						<span class="number">{tm('list.revisionValue', { revision: rev.revision })}</span>
						{#if rev.revision === pack.revision}<Badge status="info">{tm('revisions.current')}</Badge>{/if}
						{#if published === rev.revision}<Badge status="ok" dot>{tm('revisions.published')}</Badge>{/if}
						{#if rev.restoredFrom}<Badge status="neutral" icon={RotateCcw}>{tm('revisions.restoredFrom', { revision: rev.restoredFrom })}</Badge>{/if}
						<span class="spacer"></span>
						<Tooltip text={formatDate(rev.at, 'long')}><span class="dim small">{formatRelative(rev.at, clock.now)}</span></Tooltip>
						<span class="dim small account"><UserRound size={12} aria-hidden="true" />{rev.account}</span>
						{#if canEdit && rev.revision !== pack.revision}
							<Button size="sm" icon={RotateCcw} onclick={() => onrestore(rev.revision)}>{t('common.actions.restore')}</Button>
						{/if}
					</div>
					<p class="comment" class:dim={!rev.comment}>{rev.comment || tm('revisions.noComment')}</p>
					{#if rev.changes.length}
						<Diff items={rev.changes.map(toDiffItem)} maxHeight="180px" />
					{:else}
						<p class="dim small">{tm('revisions.noDetail')}</p>
					{/if}
				</li>
			{/each}
		</ol>
		{#if oldest > 1}
			<p class="dim small">{tm('revisions.older', { revision: oldest - 1 })}</p>
		{/if}
	{/if}
</Panel>

<style>
	.timeline {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}

	.rev {
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		border-left: 3px solid var(--c-divider);
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}

	.rev.current {
		border-left-color: var(--c-orange);
	}

	.head {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.number {
		font-weight: 700;
		color: var(--c-heading);
	}

	.account {
		display: inline-flex;
		align-items: center;
		gap: 2px;
	}

	.comment {
		font-size: var(--fs-sm);
	}

	.small {
		font-size: var(--fs-xs);
	}
</style>
