<!-- Console : historique des commandes envoyées (clic = reprise dans la saisie). -->
<script lang="ts">
	import { History, Trash2 } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import { tm, type HistoryEntry } from '#lib/mock/console-taches-journal.ts';
	import { Badge, EmptyState, IconButton, Panel, toast } from '#lib/ui/index.ts';
	import type { Status } from '#lib/ui/types.ts';
	import { consoleState } from './console-state.svelte.ts';

	interface Props {
		onrecall: (command: string) => void;
	}

	let { onrecall }: Props = $props();

	const tone: Record<HistoryEntry['result'], Status> = { ok: 'ok', refused: 'error', error: 'warn' };
	const entries = $derived([...consoleState.history].reverse().slice(0, 30));

	function clear() {
		const previous = consoleState.history;
		consoleState.clear();
		toast.info(tm('console.history.cleared'), {
			action: {
				label: t('common.actions.cancel'),
				onclick: () => {
					for (const entry of previous) consoleState.add(entry);
				}
			}
		});
	}
</script>

<Panel title={tm('console.history.title')} subtitle={tm('console.history.subtitle')} icon={History} inset>
	{#snippet actions()}
		<IconButton icon={Trash2} label={tm('console.history.clear')} size="sm" disabled={!entries.length} onclick={clear} />
	{/snippet}
	{#if entries.length === 0}
		<EmptyState compact title={tm('console.history.empty')} />
	{:else}
		<ol class="list" role="list">
			{#each entries as entry (entry.id)}
				<li>
					<button type="button" class="entry" title={tm('console.history.recall')} onclick={() => onrecall(entry.command)}>
						<span class="cmd mono">{entry.command}</span>
						<span class="meta">
							<Badge status={tone[entry.result]}>{tm(`console.history.result.${entry.result}`)}</Badge>
							<span>{entry.account}</span>
							<span>·</span>
							<time datetime={new Date(entry.at).toISOString()} title={formatDate(entry.at, 'long')}>{formatRelative(entry.at, clock.now)}</time>
						</span>
					</button>
				</li>
			{/each}
		</ol>
	{/if}
</Panel>

<style>
	.list {
		max-height: 260px;
		overflow: auto;
	}

	.entry {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		width: 100%;
		padding: var(--sp-2) var(--sp-3);
		text-align: left;
		border-bottom: 1px solid var(--c-divider);
	}

	li:nth-child(odd) .entry {
		background: var(--c-row-alt);
	}

	.entry:hover,
	.entry:focus-visible {
		background: var(--c-row-hover);
	}

	.cmd {
		max-width: 100%;
		overflow: hidden;
		font-size: var(--fs-sm);
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--c-orange-hi);
	}

	.meta {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}
</style>
