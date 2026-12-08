<!-- Statut d'une save (prête, mods manquants, analyse, migration, erreur), avec le nombre de mods à résoudre. -->
<script lang="ts">
	import { CircleAlert, CircleCheck, LoaderCircle, TriangleAlert } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import type { Save } from '#lib/mock/types.ts';
	import { Badge } from '#lib/ui/index.ts';
	import type { IconComponent, Status } from '#lib/ui/types.ts';

	interface Props {
		save: Save;
		/** Affiche le nombre de mods à résoudre. */
		showPending?: boolean;
	}

	let { save, showPending = true }: Props = $props();

	const look: Record<Save['status'], { status: Status; icon: IconComponent }> = {
		ready: { status: 'ok', icon: CircleCheck },
		needs_mods: { status: 'warn', icon: TriangleAlert },
		analyzing: { status: 'info', icon: LoaderCircle },
		migrating: { status: 'info', icon: LoaderCircle },
		error: { status: 'error', icon: CircleAlert }
	};

	const pending = $derived(save.status === 'needs_mods' ? saves.pendingCount(save.id) : 0);
</script>

<Badge status={look[save.status].status} icon={look[save.status].icon}>
	{t(`common.status.${save.status}`)}{#if showPending && pending > 0}{' · '}{t('saves.list.pending', { count: pending })}{/if}
</Badge>
