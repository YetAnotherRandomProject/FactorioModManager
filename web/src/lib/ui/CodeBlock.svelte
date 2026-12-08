<!-- Bloc de code / texte monospace avec bouton copier (JSON, commandes, empreintes). -->
<script lang="ts">
	import { Check, Copy } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';

	interface Props {
		code: string;
		/** Libellé affiché en haut à gauche (ex. « server-settings.json »). */
		title?: string;
		maxHeight?: string;
		copyable?: boolean;
		wrap?: boolean;
	}

	let { code, title, maxHeight = '360px', copyable = true, wrap = false }: Props = $props();

	let copied = $state(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(code);
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			copied = false;
		}
	}
</script>

<div class="code">
	{#if title || copyable}
		<div class="bar">
			<span class="title">{title ?? ''}</span>
			{#if copyable}
				<button class="copy" onclick={copy} aria-label={t('common.ui.copyToClipboard')}>
					{#if copied}<Check size={13} />{t('common.actions.copied')}{:else}<Copy size={13} />{t('common.actions.copy')}{/if}
				</button>
			{/if}
		</div>
	{/if}
	<pre class:wrap style:max-height={maxHeight}><code>{code}</code></pre>
</div>

<style>
	.code {
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		min-width: 0;
	}

	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		padding: var(--sp-1) var(--sp-3);
		border-bottom: 1px solid #000;
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}

	.copy {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--c-text-muted);
	}

	.copy:hover {
		color: var(--c-orange);
	}

	pre {
		overflow: auto;
		padding: var(--sp-3);
		font-size: var(--fs-sm);
		line-height: 1.5;
	}

	pre.wrap {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	code {
		padding: 0;
		background: none;
		color: var(--c-text);
		font-size: inherit;
	}
</style>
