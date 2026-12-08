<!--
	En-tête d'assistant par étapes. Le parent affiche le contenu de l'étape `current`
	et ses boutons Précédent / Suivant. Avec `clickable`, on peut revenir aux étapes passées.
-->
<script lang="ts">
	import { Check } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import type { StepItem } from './types.ts';

	interface Props {
		steps: StepItem[];
		/** Index (0) de l'étape courante, liable. */
		current?: number;
		/** Permet de revenir aux étapes déjà franchies. */
		clickable?: boolean;
		/** Index des étapes en erreur. */
		errors?: number[];
		onstep?: (index: number) => void;
	}

	let { steps, current = $bindable(0), clickable = true, errors = [], onstep }: Props = $props();

	function go(index: number) {
		if (!clickable || index >= current) return;
		current = index;
		onstep?.(index);
	}
</script>

<nav class="stepper" aria-label={t('common.ui.stepper.step', { n: current + 1, total: steps.length })}>
	<ol>
		{#each steps as step, i (step.id)}
			<li class:done={i < current} class:current={i === current} class:error={errors.includes(i)}>
				<button
					type="button"
					onclick={() => go(i)}
					disabled={!clickable || i >= current}
					aria-current={i === current ? 'step' : undefined}
				>
					<span class="num">
						{#if i < current && !errors.includes(i)}<Check size={14} strokeWidth={3} />{:else}{i + 1}{/if}
					</span>
					<span class="text">
						<span class="label">{step.label}</span>
						{#if step.description}<span class="desc">{step.description}</span>{/if}
					</span>
				</button>
			</li>
		{/each}
	</ol>
</nav>

<style>
	ol {
		display: flex;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		flex: 1;
		min-width: 0;
	}

	button {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		width: 100%;
		height: 100%;
		padding: var(--sp-2) var(--sp-3);
		text-align: left;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		color: var(--c-text-dim);
	}

	button:disabled {
		cursor: default;
	}

	.done button {
		color: var(--c-text-muted);
		cursor: pointer;
	}

	.done button:hover {
		color: var(--c-text);
	}

	.current button {
		color: var(--c-heading);
		background: var(--c-shallow);
		box-shadow:
			var(--sh-raised),
			inset 0 -3px 0 var(--c-orange);
	}

	.num {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 24px;
		height: 24px;
		font-weight: 700;
		color: var(--c-text-inverse);
		background: var(--c-grey-lo);
		box-shadow: var(--sh-btn);
		border-radius: 50%;
	}

	.current .num {
		background: var(--c-orange);
	}

	.done .num {
		background: var(--c-green);
	}

	.error .num {
		background: var(--c-red);
		color: #fff;
	}

	.text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.label {
		font-weight: 700;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.desc {
		font-size: var(--fs-xs);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	@media (max-width: 720px) {
		.desc {
			display: none;
		}
	}
</style>
