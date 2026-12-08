<!--
	Écran 2 : tableau de bord (PLAN.md §6.2). Écran de référence pour le style des autres :
	PageHeader, grilles `.grid-*`, Panel avec actions, composants de `#lib/ui`, textes via t().
-->
<script lang="ts">
	import { Cpu, Gauge, HardDrive, LayoutDashboard, MemoryStick, Users } from '@lucide/svelte';
	import { formatBytes, formatNumber, formatPercent, t } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { PageHeader, StatTile } from '#lib/ui/index.ts';
	import type { Status } from '#lib/ui/types.ts';
	import AlertsPanel from './AlertsPanel.svelte';
	import EventsPanel from './EventsPanel.svelte';
	import PlayersPanel from './PlayersPanel.svelte';
	import ResourceCharts from './ResourceCharts.svelte';
	import StatusPanel from './StatusPanel.svelte';

	const latest = $derived(server.latestMetrics);
	const recent = $derived(server.metrics.slice(-30));

	const ups = $derived.by((): { value: string; hint: string; status?: Status } => {
		if (!server.isRunning) return { value: '—', hint: t('common.status.stopped') };
		if (!server.upsAvailable) return { value: '—', hint: t('dashboard.tiles.upsUnavailable') };
		const v = latest?.ups;
		if (v === null || v === undefined || v === 0) return { value: '0', hint: t('dashboard.tiles.upsPaused') };
		return {
			value: formatNumber(v, { maximumFractionDigits: 0 }),
			hint: t('dashboard.tiles.upsEstimate'),
			status: v >= 58 ? 'ok' : v >= 45 ? 'warn' : 'error'
		};
	});

	function diskTile(free: number, total: number): { value: string; hint: string; status: Status } {
		const ratio = free / total;
		return {
			value: formatPercent(1 - ratio),
			hint: t('dashboard.tiles.diskFree', { free: formatBytes(free), total: formatBytes(total) }),
			status: ratio < 0.1 ? 'error' : ratio < 0.15 ? 'warn' : 'ok'
		};
	}

	const diskData = $derived(diskTile(latest?.diskFreeData ?? 0, SERVER.disks.data.total));
	const diskBackups = $derived(diskTile(latest?.diskFreeBackups ?? 0, SERVER.disks.backups.total));
</script>

<svelte:head><title>{t('dashboard.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={t('dashboard.title')} description={t('dashboard.description', { name: SERVER.name })} icon={LayoutDashboard} />

	<div class="top">
		<StatusPanel />
		<AlertsPanel />
	</div>

	<div class="tiles">
		<StatTile
			label={t('dashboard.tiles.players')}
			icon={Users}
			value={String(server.online.length)}
			unit={t('dashboard.tiles.playersOf', { max: SERVER.maxPlayers || t('partie-headless-copies.newGame.server.unlimited') })}
			trend={recent.map((p) => p.players)}
			trendMin={0}
			href="/players"
		/>
		<StatTile
			label={t('dashboard.tiles.cpu')}
			icon={Cpu}
			value={formatPercent((latest?.cpu ?? 0) / 100)}
			hint={t('dashboard.tiles.cpuGame', { value: formatPercent((latest?.cpuGame ?? 0) / 100) })}
			status={(latest?.cpu ?? 0) > 85 ? 'warn' : undefined}
			trend={recent.map((p) => p.cpu)}
			trendMin={0}
			trendMax={100}
		/>
		<StatTile
			label={t('dashboard.tiles.ram')}
			icon={MemoryStick}
			value={server.isRunning ? formatBytes(latest?.ram ?? 0) : '—'}
			hint={t('dashboard.tiles.ramOf', { total: formatBytes(SERVER.host.ramTotal) })}
			trend={recent.map((p) => p.ram)}
			trendColor="var(--c-chart-2)"
		/>
		<StatTile
			label={t('dashboard.tiles.ups')}
			icon={Gauge}
			value={ups.value}
			hint={ups.hint}
			status={ups.status}
			trend={server.isRunning ? recent.map((p) => p.ups ?? 0) : undefined}
			trendColor="var(--c-chart-3)"
			trendMin={0}
			trendMax={62}
		/>
		<StatTile label={t('dashboard.tiles.diskData')} icon={HardDrive} value={diskData.value} hint={diskData.hint} status={diskData.status} />
		<StatTile
			label={t('dashboard.tiles.diskBackups')}
			icon={HardDrive}
			value={diskBackups.value}
			hint={diskBackups.hint}
			status={diskBackups.status}
			href="/saves"
		/>
	</div>

	<ResourceCharts />

	<div class="grid-2">
		<PlayersPanel />
		<EventsPanel />
	</div>
</div>

<style>
	.top {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(300px, 1fr);
		gap: var(--sp-4);
		align-items: stretch;
	}

	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: var(--sp-3);
	}

	@media (max-width: 1200px) {
		.top {
			grid-template-columns: 1fr;
		}
	}
</style>
