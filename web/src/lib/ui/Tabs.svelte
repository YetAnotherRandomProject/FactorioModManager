<!--
	Onglets façon Factorio : l'onglet actif se fond dans le panneau.
	Le contenu est rendu par `children(activeId)` (facultatif : le parent peut aussi
	afficher son contenu lui-même en liant `active`).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { TabItem } from './types.ts';

	interface Props {
		tabs: TabItem[];
		/** Identifiant de l'onglet actif (liable). */
		active?: string;
		onchange?: (id: string) => void;
		children?: Snippet<[string]>;
		/** Contrôles alignés à droite de la barre d'onglets. */
		extra?: Snippet;
		label?: string;
	}

	let { tabs, active = $bindable(tabs[0]?.id ?? ''), onchange, children, extra, label }: Props =
		$props();

	const uid = Math.random().toString(36).slice(2, 8);

	function select(id: string) {
		if (id === active) return;
		active = id;
		onchange?.(id);
	}

	function onKey(event: KeyboardEvent) {
		const enabled = tabs.filter((tab) => !tab.disabled);
		const index = enabled.findIndex((tab) => tab.id === active);
		let next = -1;
		if (event.key === 'ArrowRight') next = (index + 1) % enabled.length;
		else if (event.key === 'ArrowLeft') next = (index - 1 + enabled.length) % enabled.length;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = enabled.length - 1;
		if (next < 0) return;
		event.preventDefault();
		select(enabled[next].id);
		document.getElementById(`tab-${uid}-${enabled[next].id}`)?.focus();
	}
</script>

<div class="tabs">
	<div class="bar">
		<div class="list" role="tablist" aria-label={label} tabindex="-1" onkeydown={onKey}>
			{#each tabs as tab (tab.id)}
				{@const Icon = tab.icon}
				<button
					id="tab-{uid}-{tab.id}"
					role="tab"
					class="tab"
					class:active={tab.id === active}
					aria-selected={tab.id === active}
					aria-controls="panel-{uid}"
					tabindex={tab.id === active ? 0 : -1}
					disabled={tab.disabled}
					onclick={() => select(tab.id)}
				>
					{#if Icon}<Icon size={15} aria-hidden="true" />{/if}
					<span>{tab.label}</span>
					{#if tab.badge !== undefined}<span class="count">{tab.badge}</span>{/if}
				</button>
			{/each}
		</div>
		{#if extra}<div class="extra">{@render extra()}</div>{/if}
	</div>
	{#if children}
		<div class="panel" role="tabpanel" id="panel-{uid}" aria-labelledby="tab-{uid}-{active}">
			{@render children(active)}
		</div>
	{/if}
</div>

<style>
	.tabs {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.bar {
		display: flex;
		align-items: flex-end;
		gap: var(--sp-3);
	}

	.list {
		display: flex;
		gap: 2px;
		flex-wrap: wrap;
		flex: 1;
		min-width: 0;
	}

	.extra {
		display: flex;
		gap: var(--sp-2);
		padding-bottom: var(--sp-2);
	}

	.tab {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		height: var(--control-h);
		padding: 0 var(--sp-4);
		font-weight: 700;
		color: var(--c-text-inverse);
		background: linear-gradient(180deg, var(--c-grey-hi), var(--c-grey) 60%, var(--c-grey-lo));
		box-shadow: var(--sh-btn);
		border-radius: var(--radius) var(--radius) 0 0;
	}

	.tab:hover:not(:disabled):not(.active) {
		filter: brightness(1.1);
	}

	.tab:disabled {
		opacity: 0.45;
	}

	.tab.active {
		color: var(--c-heading);
		background: var(--c-shallow);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.12),
			0 0 0 1px #0c0c0c;
		position: relative;
		z-index: 1;
	}

	.tab.active::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		bottom: -2px;
		height: 3px;
		background: var(--c-shallow);
	}

	.count {
		min-width: 18px;
		height: 18px;
		padding: 0 5px;
		font-size: var(--fs-xs);
		line-height: 18px;
		text-align: center;
		color: var(--c-text);
		background: rgba(0, 0, 0, 0.45);
		border-radius: 9px;
	}

	.tab.active .count {
		background: var(--c-orange);
		color: var(--c-text-inverse);
	}

	.panel {
		padding: var(--sp-4);
		background: var(--c-shallow);
		box-shadow: var(--sh-raised);
		min-width: 0;
	}
</style>
