<!-- Cadre des écrans connectés : barre supérieure, navigation, contenu. Redirige vers /login sans session. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';
	import Sidebar from '#lib/layout/Sidebar.svelte';
	import Topbar from '#lib/layout/Topbar.svelte';
	import { session } from '#lib/mock/session.svelte.ts';
	import { live } from '#lib/api/live.svelte.ts';
	import { t } from '#lib/i18n/index.ts';

	// Écrans alimentés par fmm-server ; les autres affichent encore les données de la maquette.
	const WIRED = ['/', '/console', '/saves', '/tasks', '/headless', '/settings', '/accounts'];
	const preview = $derived(
		live.enabled && !WIRED.some((p) => (p === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(p)) && !page.url.pathname.startsWith('/saves/compare'))
	);

	let { children }: LayoutProps = $props();

	let navOpen = $state(false);

	$effect(() => {
		if (!session.account) goto(session.setupDone ? '/login' : '/setup', { replaceState: true });
	});

	$effect(() => {
		void page.url.pathname;
		navOpen = false;
	});
</script>

{#if session.account}
	<div class="shell">
		<Topbar bind:navOpen />
		<div class="body">
			<Sidebar bind:open={navOpen} />
			{#if navOpen}
				<button class="scrim" aria-hidden="true" tabindex="-1" onclick={() => (navOpen = false)}></button>
			{/if}
			<main class="main">
				{#if preview}
					<p class="preview">{t('live.previewOnly')}</p>
				{/if}
				{@render children()}
			</main>
		</div>
	</div>
{/if}

<style>
	.shell {
		display: flex;
		flex-direction: column;
		height: 100vh;
	}

	.body {
		display: flex;
		flex: 1;
		min-height: 0;
	}

	.main {
		flex: 1;
		min-width: 0;
		overflow-y: auto;
		padding: var(--sp-5) var(--sp-5) var(--sp-7);
	}

	.main > :global(*) {
		max-width: 1600px;
		margin: 0 auto;
	}

	.scrim {
		display: none;
	}

	.preview {
		margin-bottom: var(--sp-4) !important;
		padding: var(--sp-2) var(--sp-3);
		border: 1px solid var(--warn, #e39827);
		color: var(--warn, #e39827);
		font-size: 0.9em;
	}

	@media (max-width: 960px) {
		.main {
			padding: var(--sp-4) var(--sp-3) var(--sp-6);
		}

		.scrim {
			display: block;
			position: fixed;
			inset: var(--topbar-h) 0 0 0;
			z-index: calc(var(--z-popover) - 1);
			background: rgba(0, 0, 0, 0.5);
		}
	}
</style>
