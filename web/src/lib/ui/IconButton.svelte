<!-- Bouton carré à icône seule. `label` est obligatoire : aria-label + infobulle. -->
<script lang="ts">
	import Button from './Button.svelte';
	import Tooltip from './Tooltip.svelte';
	import type { ButtonVariant, IconComponent, Size } from './types.ts';

	interface Props {
		icon: IconComponent;
		label: string;
		variant?: ButtonVariant;
		size?: Size;
		disabled?: boolean;
		loading?: boolean;
		href?: string;
		pressed?: boolean;
		/** Infobulle (désactivable si un parent en affiche déjà une). */
		tooltip?: boolean;
		type?: 'button' | 'submit';
		onclick?: (event: MouseEvent) => void;
		class?: string;
	}

	let {
		icon,
		label,
		variant = 'ghost',
		size = 'md',
		disabled = false,
		loading = false,
		href,
		pressed,
		tooltip = true,
		type = 'button',
		onclick,
		class: className = ''
	}: Props = $props();
</script>

{#if tooltip}
	<Tooltip text={label}>
		<Button {icon} {variant} {size} {disabled} {loading} {href} {pressed} {type} {onclick} class={className} aria-label={label} />
	</Tooltip>
{:else}
	<Button {icon} {variant} {size} {disabled} {loading} {href} {pressed} {type} {onclick} class={className} aria-label={label} title={label} />
{/if}
