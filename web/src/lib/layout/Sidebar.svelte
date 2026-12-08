<!-- Barre latérale : navigation groupée vers tous les écrans (PLAN.md §6.2). -->
<script lang="ts">
	import { live } from '#lib/api/live.svelte.ts';
	import { page } from '$app/state';
	import { RotateCcw } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { UPDATE_PROPOSALS } from '#lib/mock/core.ts';
	import { NAV, isActive } from './nav.ts';

	interface Props {
		/** Ouverte sur petit écran (liable). */
		open?: boolean;
	}

	let { open = $bindable(false) }: Props = $props();

	/** Compteurs affichés à droite de certaines entrées. */
	const counters = $derived<Record<string, number>>({
		tasks: jobs.running.length,
		updates: UPDATE_PROPOSALS.filter((p) => p.status === 'open').length
	});

	const groups = $derived(
		NAV.map((group) => ({
			...group,
			items: group.items.filter((item) => !item.permission || session.can(item.permission))
		})).filter((group) => group.items.length > 0)
	);

	function resetDemo() {
		for (const key of Object.keys(localStorage)) {
			if (key.startsWith('fmm.mock')) localStorage.removeItem(key);
		}
		location.assign('/');
	}
</script>

<nav class="sidebar" class:open aria-label={t('nav.topbar.openNav')}>
	{#each groups as group (group.id)}
		<div class="group">
			<h4 class="group-title">{t(group.labelKey)}</h4>
			<ul role="list">
				{#each group.items as item (item.id)}
					{@const active = isActive(item, page.url.pathname)}
					<li>
						<a
							href={item.href}
							class="item"
							class:active
							aria-current={active ? 'page' : undefined}
							onclick={() => (open = false)}
						>
							<item.icon size={16} aria-hidden="true" />
							<span class="label">{t(item.labelKey)}</span>
							{#if counters[item.id]}<span class="count num">{counters[item.id]}</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
	<div class="foot">
		{#if live.enabled}
			<span class="mock">{t('live.connected', { version: live.version })}</span>
		{:else}
			<span class="mock">{t('nav.mock.title')}</span>
			<button class="reset" onclick={resetDemo}>
				<RotateCcw size={13} aria-hidden="true" />
				{t('nav.mock.resetData')}
			</button>
		{/if}
	</div>
</nav>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
		width: var(--sidebar-w);
		height: 100%;
		padding: var(--sp-4) var(--sp-3);
		overflow-y: auto;
		background: var(--c-frame);
		box-shadow:
			inset -1px 0 0 #000,
			inset -2px 0 0 rgba(255, 255, 255, 0.05);
	}

	.group-title {
		padding: 0 var(--sp-3) var(--sp-2);
		font-size: var(--fs-xs);
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0;
		padding: var(--sp-1);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.item {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		height: calc(var(--control-h) + 2px);
		padding: 0 var(--sp-3);
		font-weight: 600;
		color: var(--c-text);
		border-radius: var(--radius);
	}

	.item :global(svg) {
		color: var(--c-ocre);
	}

	.item:hover {
		text-decoration: none;
		background: rgba(255, 255, 255, 0.06);
	}

	.item.active {
		color: var(--c-text-inverse);
		background: linear-gradient(180deg, var(--c-orange-hi), var(--c-orange) 60%, var(--c-orange-lo));
		box-shadow: var(--sh-btn);
	}

	.item.active :global(svg) {
		color: var(--c-text-inverse);
	}

	.label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.count {
		min-width: 20px;
		height: 18px;
		padding: 0 5px;
		font-size: var(--fs-xs);
		font-weight: 700;
		line-height: 18px;
		text-align: center;
		color: var(--c-text-inverse);
		background: var(--c-orange);
		border-radius: 9px;
	}

	.item.active .count {
		background: var(--c-text-inverse);
		color: var(--c-orange);
	}

	.foot {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--sp-1);
		margin-top: auto;
		padding: var(--sp-3);
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}

	.mock {
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--c-ocre);
		font-weight: 700;
	}

	.reset {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--c-text-muted);
	}

	.reset:hover {
		color: var(--c-orange);
	}

	@media (max-width: 960px) {
		.sidebar {
			position: fixed;
			top: var(--topbar-h);
			bottom: 0;
			left: 0;
			z-index: var(--z-popover);
			transform: translateX(-100%);
			transition: transform var(--t-med);
			box-shadow: var(--sh-popover);
		}

		.sidebar.open {
			transform: none;
		}
	}
</style>
