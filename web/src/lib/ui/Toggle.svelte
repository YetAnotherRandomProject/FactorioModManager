<!-- Interrupteur on/off (role="switch"). Vert quand actif. -->
<script lang="ts">
	interface Props {
		checked?: boolean;
		label?: string;
		description?: string;
		disabled?: boolean;
		size?: 'sm' | 'md';
		onchange?: (checked: boolean) => void;
		id?: string;
		/** Libellé accessible quand aucun libellé visible. */
		ariaLabel?: string;
	}

	let {
		checked = $bindable(false),
		label,
		description,
		disabled = false,
		size = 'md',
		onchange,
		id,
		ariaLabel
	}: Props = $props();

	const uid = $derived(id ?? `tg-${Math.random().toString(36).slice(2, 9)}`);

	function toggle() {
		if (disabled) return;
		checked = !checked;
		onchange?.(checked);
	}
</script>

<div class="toggle {size}" class:disabled>
	<button
		id={uid}
		type="button"
		role="switch"
		aria-checked={checked}
		aria-describedby={description ? `${uid}-desc` : undefined}
		aria-label={label ? undefined : ariaLabel}
		class="track"
		class:on={checked}
		{disabled}
		onclick={toggle}
	>
		<span class="thumb"></span>
	</button>
	{#if label || description}
		<div class="text">
			{#if label}<label for={uid} class="label">{label}</label>{/if}
			{#if description}<p id="{uid}-desc" class="desc">{description}</p>{/if}
		</div>
	{/if}
</div>

<style>
	.toggle {
		display: inline-flex;
		align-items: flex-start;
		gap: var(--sp-3);
	}

	.disabled {
		opacity: 0.55;
	}

	.track {
		position: relative;
		flex-shrink: 0;
		width: 38px;
		height: 20px;
		margin-top: 1px;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: 10px;
		transition: background var(--t-med);
	}

	.sm .track {
		width: 30px;
		height: 16px;
	}

	.track.on {
		background: var(--c-green-lo);
	}

	.thumb {
		position: absolute;
		top: 2px;
		left: 2px;
		width: 16px;
		height: 16px;
		background: linear-gradient(180deg, var(--c-grey-hi), var(--c-grey-lo));
		box-shadow: var(--sh-btn);
		border-radius: 50%;
		transition: transform var(--t-med);
	}

	.sm .thumb {
		width: 12px;
		height: 12px;
	}

	.on .thumb {
		transform: translateX(18px);
		background: linear-gradient(180deg, var(--c-green-hi), var(--c-green));
	}

	.sm .on .thumb {
		transform: translateX(14px);
	}

	.text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.label {
		font-weight: 600;
		cursor: pointer;
	}

	.desc {
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}
</style>
