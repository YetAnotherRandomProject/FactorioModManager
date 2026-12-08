<!-- Indicateur de chargement (icône qui tourne). -->
<script lang="ts">
	import { LoaderCircle } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';

	interface Props {
		size?: number;
		label?: string;
	}

	let { size = 16, label }: Props = $props();
</script>

<span class="spinner" role="status" aria-label={label ?? t('common.ui.loading')}>
	<LoaderCircle {size} aria-hidden="true" />
</span>

<style>
	.spinner {
		display: inline-flex;
		color: var(--c-orange);
	}

	.spinner :global(svg) {
		animation: fmm-spin 0.9s linear infinite;
	}
</style>
