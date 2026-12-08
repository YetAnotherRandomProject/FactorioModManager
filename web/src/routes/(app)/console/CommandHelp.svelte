<!-- Console : aide-mémoire des commandes, filtré selon le rôle (liste d'autorisations, Lua). -->
<script lang="ts">
	import { BookOpen, Lock, TriangleAlert } from '@lucide/svelte';
	import { COMMANDS, tm, type CommandInfo } from '#lib/mock/console-taches-journal.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Panel } from '#lib/ui/index.ts';

	interface Props {
		/** Insère le texte dans la ligne de commande. */
		oninsert: (text: string) => void;
	}

	let { oninsert }: Props = $props();

	const canAll = $derived(session.can('console.all'));

	const groups = $derived<{ id: string; label: string; items: CommandInfo[] }[]>([
		{ id: 'allowed', label: tm('console.help.allowed'), items: COMMANDS.filter((c) => c.access === 'moderator') },
		{ id: 'admin', label: tm('console.help.adminOnly'), items: COMMANDS.filter((c) => c.access === 'admin' && !c.breaking) },
		{ id: 'breaking', label: tm('console.help.breaking'), items: COMMANDS.filter((c) => c.breaking) }
	]);
</script>

<Panel title={tm('console.help.title')} icon={BookOpen}>
	<div class="stack">
		<Alert compact kind={canAll ? 'info' : 'warn'}>{canAll ? tm('console.help.adminIntro') : tm('console.help.moderatorIntro')}</Alert>
		{#each groups as group (group.id)}
			<section>
				<h3 class="group" class:breaking={group.id === 'breaking'}>{group.label}</h3>
				<ul class="list" role="list">
					{#each group.items as command (command.id)}
						{@const locked = command.access === 'admin' && !canAll}
						<li>
							<button
								type="button"
								class="cmd"
								class:breaking={command.breaking}
								disabled={locked}
								title={locked ? tm('console.help.locked') : tm('console.help.insert', { command: command.name })}
								onclick={() => oninsert(`${command.name} `)}
							>
								<span class="syntax mono">{tm(`console.help.commands.${command.id}.syntax`)}</span>
								<span class="text">{tm(`console.help.commands.${command.id}.text`)}</span>
								{#if locked}
									<Lock size={12} aria-hidden="true" class="flag" />
								{:else if command.breaking}
									<TriangleAlert size={12} aria-hidden="true" class="flag" />
								{/if}
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
</Panel>

<style>
	.group {
		margin-bottom: var(--sp-2);
		font-size: var(--fs-sm);
		font-weight: 700;
		color: var(--c-ocre);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.group.breaking {
		color: var(--c-error);
	}

	.list {
		display: flex;
		flex-direction: column;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.cmd {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		width: 100%;
		padding: var(--sp-2) var(--sp-6) var(--sp-2) var(--sp-3);
		text-align: left;
		border-bottom: 1px solid var(--c-divider);
	}

	li:last-child .cmd {
		border-bottom: 0;
	}

	.cmd:hover:not(:disabled),
	.cmd:focus-visible {
		background: var(--c-row-hover);
	}

	.cmd:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.syntax {
		font-size: var(--fs-sm);
		color: var(--c-orange-hi);
	}

	.cmd.breaking .syntax {
		color: var(--c-error);
	}

	.text {
		font-size: var(--fs-xs);
		color: var(--c-text-muted);
	}

	.cmd :global(.flag) {
		position: absolute;
		top: var(--sp-3);
		right: var(--sp-3);
		color: var(--c-text-dim);
	}

	.cmd.breaking :global(.flag) {
		color: var(--c-error);
	}
</style>
