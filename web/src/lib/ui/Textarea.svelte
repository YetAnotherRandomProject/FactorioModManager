<!-- Zone de texte multiligne en creux (JSON brut, descriptions, notes). -->
<script lang="ts">
	import Field from './Field.svelte';

	interface Props {
		value?: string;
		label?: string;
		placeholder?: string;
		hint?: string;
		error?: string | null;
		rows?: number;
		mono?: boolean;
		disabled?: boolean;
		readonly?: boolean;
		required?: boolean;
		optional?: boolean;
		maxlength?: number;
		/** Affiche « n / max » sous le champ. */
		counter?: boolean;
		id?: string;
		oninput?: (value: string) => void;
		class?: string;
	}

	let {
		value = $bindable(''),
		label,
		placeholder,
		hint,
		error,
		rows = 4,
		mono = false,
		disabled = false,
		readonly = false,
		required = false,
		optional = false,
		maxlength,
		counter = false,
		id,
		oninput,
		class: className = ''
	}: Props = $props();
</script>

<Field {label} {hint} {error} {required} {optional} {id} class={className}>
	{#snippet children(fieldId)}
		<textarea
			bind:value
			id={fieldId}
			{rows}
			{placeholder}
			{disabled}
			{readonly}
			{required}
			{maxlength}
			class:mono
			class:invalid={!!error}
			aria-invalid={error ? true : undefined}
			oninput={() => oninput?.(value)}
		></textarea>
		{#if counter && maxlength}
			<span class="counter num">{value.length} / {maxlength}</span>
		{/if}
	{/snippet}
</Field>

<style>
	textarea {
		width: 100%;
		min-height: calc(var(--control-h) * 2);
		padding: var(--sp-2) var(--sp-3);
		resize: vertical;
		color: var(--c-text);
		background: var(--c-deep);
		border: 0;
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		outline: none;
		line-height: 1.45;
	}

	textarea:focus {
		box-shadow:
			var(--sh-inset),
			0 0 0 1px var(--c-orange);
	}

	textarea.invalid {
		box-shadow:
			var(--sh-inset),
			0 0 0 1px var(--c-error);
	}

	textarea:disabled {
		opacity: 0.55;
	}

	textarea.mono {
		font-family: var(--font-mono);
		font-size: var(--fs-sm);
	}

	.counter {
		align-self: flex-end;
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}
</style>
