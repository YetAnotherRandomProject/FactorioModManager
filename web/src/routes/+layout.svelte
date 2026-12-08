<script lang="ts">
	import '#lib/theme/index.ts';
	import type { LayoutProps } from './$types';
	import { i18n } from '#lib/i18n/index.ts';
	import { prefs } from '#lib/layout/prefs.svelte.ts';
	import { Toasts } from '#lib/ui/index.ts';
	import { initLive } from '#lib/api/live.svelte.ts';

	let { children }: LayoutProps = $props();

	// Détecte fmm-server avant le premier rendu : sans lui, la maquette reste en mode démo.
	let ready = $state(false);
	initLive().finally(() => (ready = true));

	$effect(() => {
		document.documentElement.lang = i18n.locale;
	});

	$effect(() => {
		document.documentElement.dataset.density = prefs.density;
	});
</script>

{#if ready}
	{@render children()}
{/if}
<Toasts />
