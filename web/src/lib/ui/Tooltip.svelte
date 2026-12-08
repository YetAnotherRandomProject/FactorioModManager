<!--
	Infobulle au survol et au focus. Positionnée en `fixed` pour ne pas être coupée
	par les conteneurs qui défilent (tableaux, panneaux).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		text: string;
		placement?: 'top' | 'bottom' | 'left' | 'right';
		/** Délai d'apparition en ms. */
		delay?: number;
		children: Snippet;
		/** Occupe la largeur du parent au lieu d'être en ligne. */
		block?: boolean;
	}

	let { text, placement = 'top', delay = 250, children, block = false }: Props = $props();

	let anchor: HTMLSpanElement | undefined = $state();
	let visible = $state(false);
	let x = $state(0);
	let y = $state(0);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const id = `tt-${Math.random().toString(36).slice(2, 9)}`;

	function show() {
		clearTimeout(timer);
		timer = setTimeout(() => {
			if (!anchor || !text) return;
			const r = anchor.getBoundingClientRect();
			if (placement === 'top') [x, y] = [r.left + r.width / 2, r.top];
			else if (placement === 'bottom') [x, y] = [r.left + r.width / 2, r.bottom];
			else if (placement === 'left') [x, y] = [r.left, r.top + r.height / 2];
			else [x, y] = [r.right, r.top + r.height / 2];
			visible = true;
		}, delay);
	}

	function hide() {
		clearTimeout(timer);
		visible = false;
	}
</script>

<span
	bind:this={anchor}
	class="anchor"
	class:block
	role="presentation"
	aria-describedby={visible ? id : undefined}
	onmouseenter={show}
	onmouseleave={hide}
	onfocusin={show}
	onfocusout={hide}
>
	{@render children()}
</span>

{#if visible}
	<span {id} role="tooltip" class="bubble {placement}" style:left="{x}px" style:top="{y}px">{text}</span>
{/if}

<style>
	.anchor {
		display: inline-flex;
		max-width: 100%;
	}

	.anchor.block {
		display: flex;
	}

	.bubble {
		position: fixed;
		z-index: var(--z-tooltip);
		max-width: 320px;
		padding: var(--sp-2) var(--sp-3);
		font-size: var(--fs-sm);
		line-height: 1.35;
		color: var(--c-text);
		background: #1a191a;
		box-shadow: var(--sh-popover);
		border-left: 2px solid var(--c-orange);
		pointer-events: none;
		white-space: pre-line;
	}

	.top {
		transform: translate(-50%, calc(-100% - 6px));
	}

	.bottom {
		transform: translate(-50%, 6px);
	}

	.left {
		transform: translate(calc(-100% - 6px), -50%);
	}

	.right {
		transform: translate(6px, -50%);
	}
</style>
