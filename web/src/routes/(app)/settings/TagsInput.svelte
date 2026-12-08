<!-- Saisie d'une liste de mots (tags, domaines, proxys) : Entrée ou virgule ajoute, Retour arrière retire. -->
<script lang="ts">
	import { X } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { Field } from '#lib/ui/index.ts';

	interface Props {
		value: string[];
		label?: string;
		hint?: string;
		error?: string | null;
		placeholder?: string;
		disabled?: boolean;
		mono?: boolean;
		max?: number;
		/** Normalisation d'une entrée (ex. minuscules) ; renvoyer '' pour la refuser. */
		normalize?: (raw: string) => string;
		onchange?: (value: string[]) => void;
	}

	let {
		value = $bindable([]),
		label,
		hint,
		error,
		placeholder,
		disabled = false,
		mono = false,
		max,
		normalize = (raw) => raw.trim(),
		onchange
	}: Props = $props();

	let text = $state('');

	function add(raw: string) {
		const item = normalize(raw);
		if (!item || value.includes(item) || (max !== undefined && value.length >= max)) return;
		value = [...value, item];
		onchange?.(value);
	}

	function remove(item: string) {
		value = value.filter((v) => v !== item);
		onchange?.(value);
	}

	function onKey(event: KeyboardEvent) {
		if (event.key === 'Enter' || event.key === ',') {
			event.preventDefault();
			add(text);
			text = '';
		} else if (event.key === 'Backspace' && !text && value.length) {
			remove(value[value.length - 1]);
		}
	}

	function onBlur() {
		if (text.trim()) add(text);
		text = '';
	}
</script>

<Field {label} {hint} {error}>
	{#snippet children(id)}
		<div class="tags" class:disabled class:invalid={!!error}>
			{#each value as item (item)}
				<span class="tag" class:mono>
					{item}
					{#if !disabled}
						<button type="button" class="remove" aria-label={t('parametres-comptes.settings.tagRemove', { tag: item })} onclick={() => remove(item)}>
							<X size={12} />
						</button>
					{/if}
				</span>
			{/each}
			<input
				{id}
				class:mono
				bind:value={text}
				{disabled}
				placeholder={value.length ? '' : placeholder}
				onkeydown={onKey}
				onblur={onBlur}
				autocomplete="off"
			/>
		</div>
	{/snippet}
</Field>

<style>
	.tags {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-1);
		min-height: var(--control-h);
		padding: 3px var(--sp-2);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.tags:focus-within {
		outline: 1px solid var(--c-orange);
	}

	.tags.invalid {
		outline: 1px solid var(--c-error);
	}

	.tags.disabled {
		opacity: 0.6;
	}

	.tag {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 1px var(--sp-1) 1px var(--sp-2);
		background: var(--c-shallow);
		box-shadow: var(--sh-raised);
		border-radius: var(--radius);
		font-size: var(--fs-sm);
		color: var(--c-ocre);
	}

	.remove {
		display: inline-flex;
		padding: 1px;
		background: none;
		border: 0;
		color: var(--c-text-dim);
		cursor: pointer;
	}

	.remove:hover {
		color: var(--c-red-hi);
	}

	input {
		flex: 1;
		min-width: 8ch;
		background: none;
		border: 0;
		outline: none;
		color: var(--c-text);
		font: inherit;
		font-size: var(--fs-sm);
	}

	.mono {
		font-family: var(--font-mono);
	}
</style>
