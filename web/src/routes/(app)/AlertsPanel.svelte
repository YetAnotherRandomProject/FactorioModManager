<!-- Tableau de bord : alertes calculées (mises à jour, mods disparus, headless, disque…). -->
<script lang="ts">
	import { BellRing, ChevronRight } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { UPDATE_PROPOSALS } from '#lib/mock/core.ts';
	import { dashboardAlerts } from '#lib/mock/dashboard.ts';
	import { Alert, Badge, Button, EmptyState, Panel } from '#lib/ui/index.ts';

	let dismissed = $state<string[]>([]);

	const all = $derived(dashboardAlerts(UPDATE_PROPOSALS.filter((p) => p.status === 'open')));
	const visible = $derived(all.filter((a) => !dismissed.includes(a.id)));
	const errors = $derived(visible.filter((a) => a.kind === 'error').length);
	const hidden = $derived(all.length - visible.length);
</script>

<Panel title={t('dashboard.alerts.title')} icon={BellRing} fill>
	{#snippet actions()}
		{#if errors}<Badge status="error" solid>{errors}</Badge>{/if}
		<Badge status={visible.length ? 'warn' : 'ok'}>{visible.length}</Badge>
	{/snippet}
	<div class="alerts">
		{#each visible as alert (alert.id)}
			<Alert kind={alert.kind} title={alert.title} compact dismissible ondismiss={() => (dismissed = [...dismissed, alert.id])}>
				{alert.text}
				{#snippet actions()}
					{#if alert.href}
						<Button size="sm" variant="ghost" href={alert.href} iconRight={ChevronRight}>{t('dashboard.alerts.open')}</Button>
					{/if}
				{/snippet}
			</Alert>
		{:else}
			<EmptyState compact icon={BellRing} title={t('dashboard.alerts.none')} />
		{/each}
		{#if hidden > 0}
			<p class="hidden">
				{t('dashboard.alerts.dismissed', { count: hidden })}
				<button class="link" onclick={() => (dismissed = [])}>{t('dashboard.alerts.showDismissed')}</button>
			</p>
		{/if}
	</div>
</Panel>

<style>
	.alerts {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		max-height: 520px;
		overflow-y: auto;
	}

	.hidden {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}

	.link {
		color: var(--c-link);
		font-weight: 600;
	}

	.link:hover {
		text-decoration: underline;
	}
</style>
