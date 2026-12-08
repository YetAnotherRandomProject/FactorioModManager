<!-- DLC activés d'une save (Space Age, Quality, Elevated Rails) ou « aucun DLC ». -->
<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import { enabledBuiltins } from '#lib/mock/saves.ts';
	import type { BuiltinMod } from '#lib/mock/types.ts';
	import { Badge } from '#lib/ui/index.ts';

	interface Props {
		builtins: Record<BuiltinMod, boolean>;
	}

	let { builtins }: Props = $props();

	const list = $derived(enabledBuiltins(builtins));
</script>

{#if list.length}
	<span class="dlcs">
		{#each list as dlc (dlc)}<Badge status="info">{t(`common.dlc.${dlc}`)}</Badge>{/each}
	</span>
{:else}
	<span class="dim">{t('saves.dlc.none')}</span>
{/if}

<style>
	.dlcs {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--sp-1);
	}
</style>
