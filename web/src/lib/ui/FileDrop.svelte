<!--
	Zone de glisser-déposer (ou clic pour parcourir). Filtre par extension (`accept`, ex. `.zip`)
	et taille ; les fichiers refusés sont signalés par `onreject`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Upload } from '@lucide/svelte';
	import { formatBytes, t } from '#lib/i18n/index.ts';
	import type { IconComponent } from './types.ts';

	interface Props {
		/** Extensions acceptées, séparées par des virgules (ex. `.zip,.dat`). */
		accept?: string;
		multiple?: boolean;
		/** Taille maximale en octets. */
		maxSize?: number;
		disabled?: boolean;
		/** Titre principal (par défaut : invite générique). */
		title?: string;
		hint?: string;
		icon?: IconComponent;
		compact?: boolean;
		onfiles: (files: File[]) => void;
		/** Fichiers refusés, avec le message d'erreur traduit. */
		onreject?: (errors: string[]) => void;
		children?: Snippet;
	}

	let {
		accept,
		multiple = false,
		maxSize,
		disabled = false,
		title,
		hint,
		icon: Icon = Upload,
		compact = false,
		onfiles,
		onreject,
		children
	}: Props = $props();

	let input: HTMLInputElement | undefined = $state();
	let over = $state(false);
	let depth = 0;
	let errors = $state<string[]>([]);

	const extensions = $derived(
		(accept ?? '')
			.split(',')
			.map((s) => s.trim().toLowerCase())
			.filter(Boolean)
	);

	function validate(list: FileList | null | undefined) {
		if (!list || disabled) return;
		const ok: File[] = [];
		const bad: string[] = [];
		for (const file of Array.from(list).slice(0, multiple ? undefined : 1)) {
			const name = file.name.toLowerCase();
			if (extensions.length && !extensions.some((ext) => name.endsWith(ext))) {
				bad.push(t('common.ui.fileDrop.wrongType', { name: file.name }));
			} else if (maxSize !== undefined && file.size > maxSize) {
				bad.push(t('common.ui.fileDrop.tooLarge', { name: file.name, size: formatBytes(maxSize) }));
			} else ok.push(file);
		}
		errors = bad;
		if (bad.length) onreject?.(bad);
		if (ok.length) onfiles(ok);
	}

	function onDragEnter(event: DragEvent) {
		event.preventDefault();
		if (disabled) return;
		depth++;
		over = true;
	}

	function onDragLeave() {
		depth = Math.max(0, depth - 1);
		if (depth === 0) over = false;
	}

	function onDrop(event: DragEvent) {
		event.preventDefault();
		depth = 0;
		over = false;
		validate(event.dataTransfer?.files);
	}

	function onChange() {
		validate(input?.files);
		if (input) input.value = '';
	}
</script>

<div
	class="drop"
	class:over
	class:compact
	class:disabled
	role="region"
	aria-label={title ?? t('common.ui.fileDrop.prompt')}
	ondragenter={onDragEnter}
	ondragover={(e) => e.preventDefault()}
	ondragleave={onDragLeave}
	ondrop={onDrop}
>
	<Icon size={compact ? 20 : 30} class="icon" aria-hidden="true" />
	<div class="text">
		{#if over}
			<strong>{t('common.ui.fileDrop.release')}</strong>
		{:else}
			{#if title}<strong class="title">{title}</strong>{/if}
			<span>
				{multiple ? t('common.ui.fileDrop.promptMultiple') : t('common.ui.fileDrop.prompt')}
				<button type="button" class="browse" {disabled} onclick={() => input?.click()}>
					{t('common.ui.fileDrop.browse')}
				</button>
			</span>
			<span class="hint">
				{#if hint}{hint}{/if}
				{#if accept}{hint ? ' · ' : ''}{t('common.ui.fileDrop.accept', { accept })}{/if}
				{#if maxSize !== undefined}{' · '}{t('common.ui.fileDrop.maxSize', { size: formatBytes(maxSize) })}{/if}
			</span>
		{/if}
		{#each errors as error (error)}
			<span class="error" role="alert">{error}</span>
		{/each}
		{#if children}{@render children()}{/if}
	</div>
	<input bind:this={input} type="file" {accept} {multiple} {disabled} onchange={onChange} hidden />
</div>

<style>
	.drop {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--sp-3);
		padding: var(--sp-6) var(--sp-5);
		text-align: center;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		outline: 2px dashed #4d4c4d;
		outline-offset: -8px;
		border-radius: var(--radius);
		transition:
			outline-color var(--t-med),
			background var(--t-med);
	}

	.drop.compact {
		flex-direction: row;
		padding: var(--sp-4);
		text-align: left;
	}

	.drop.over {
		background: #2d2618;
		outline-color: var(--c-orange);
	}

	.drop.disabled {
		opacity: 0.5;
	}

	.drop :global(.icon) {
		color: var(--c-ocre);
	}

	.text {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}

	.title {
		color: var(--c-heading);
	}

	.browse {
		font-weight: 700;
		color: var(--c-link);
		text-decoration: underline;
	}

	.hint {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}

	.error {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--c-error);
	}
</style>
