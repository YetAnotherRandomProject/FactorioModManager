<!--
	Enveloppe de champ de formulaire : libellé, aide, erreur. Utilisée par les contrôles,
	exportée pour les champs composites. `children` reçoit l'id à poser sur le contrôle.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { t } from '#lib/i18n/index.ts';

	interface Props {
		label?: string;
		hint?: string;
		error?: string | null;
		required?: boolean;
		optional?: boolean;
		id?: string;
		/** Libellé à gauche du contrôle au lieu d'au-dessus. */
		inline?: boolean;
		children: Snippet<[string]>;
		class?: string;
	}

	let {
		label,
		hint,
		error,
		required = false,
		optional = false,
		id,
		inline = false,
		children,
		class: className = ''
	}: Props = $props();

	const fieldId = $derived(id ?? `f-${Math.random().toString(36).slice(2, 9)}`);
</script>

<div class="field {className}" class:inline class:has-error={!!error}>
	{#if label}
		<label for={fieldId} class="label">
			{label}
			{#if required}<span class="req" aria-hidden="true">*</span>{/if}
			{#if optional}<span class="opt">({t('common.ui.optional')})</span>{/if}
		</label>
	{/if}
	<div class="control">
		{@render children(fieldId)}
		{#if error}
			<p class="error" id="{fieldId}-error" role="alert">{error}</p>
		{:else if hint}
			<p class="hint" id="{fieldId}-hint">{hint}</p>
		{/if}
	</div>
</div>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		min-width: 0;
	}

	.field.inline {
		flex-direction: row;
		align-items: baseline;
		gap: var(--sp-3);
	}

	.field.inline .label {
		flex: 0 0 38%;
	}

	.control {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		min-width: 0;
		flex: 1;
	}

	.label {
		font-size: var(--fs-sm);
		font-weight: 700;
		color: var(--c-text);
	}

	.req {
		color: var(--c-orange);
		margin-left: 2px;
	}

	.opt {
		margin-left: 4px;
		font-weight: 400;
		color: var(--c-text-dim);
	}

	.hint {
		font-size: var(--fs-xs);
		color: var(--c-text-muted);
	}

	.error {
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--c-error);
	}
</style>
