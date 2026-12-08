<!-- Barre d'enregistrement collante en bas d'un onglet : état, réinitialiser, enregistrer. -->
<script lang="ts">
	import { CircleCheck, CircleDot, RotateCcw, Save } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { Button } from '#lib/ui/index.ts';

	interface Props {
		dirty: boolean;
		saving: boolean;
		/** Empêche l'enregistrement (formulaire invalide, droits insuffisants). */
		blocked?: boolean;
		/** Raison du blocage ou précision affichée à gauche. */
		note?: string;
		onsave: () => void;
		onreset: () => void;
	}

	let { dirty, saving, blocked = false, note, onsave, onreset }: Props = $props();
</script>

<div class="bar" class:dirty>
	{#if dirty}
		<CircleDot size={15} aria-hidden="true" class="icon-dirty" />
		<span class="state">{t('common.ui.unsavedChanges')}</span>
	{:else}
		<CircleCheck size={15} aria-hidden="true" class="icon-clean" />
		<span class="state dim">{t('parametres-comptes.settings.saveBar.clean')}</span>
	{/if}
	{#if note}<span class="note">{note}</span>{/if}
	<span class="spacer"></span>
	<Button variant="ghost" icon={RotateCcw} disabled={!dirty || saving} onclick={onreset}>{t('common.actions.reset')}</Button>
	<Button variant="confirm" icon={Save} loading={saving} disabled={!dirty || blocked} onclick={onsave}>{t('common.actions.save')}</Button>
</div>

<style>
	.bar {
		position: sticky;
		bottom: 0;
		z-index: 5;
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-3) var(--sp-4);
		background: var(--c-frame);
		box-shadow: var(--sh-window);
		border-radius: var(--radius);
	}

	.bar.dirty {
		box-shadow:
			var(--sh-window),
			inset 3px 0 0 var(--c-orange);
	}

	.bar :global(.icon-dirty) {
		color: var(--c-orange);
	}

	.bar :global(.icon-clean) {
		color: var(--c-ok);
	}

	.state {
		font-weight: 600;
	}

	.note {
		color: var(--c-warn);
		font-size: var(--fs-sm);
	}
</style>
