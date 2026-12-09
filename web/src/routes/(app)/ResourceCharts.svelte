<!-- Tableau de bord : graphiques CPU, RAM, UPS (estimation) et disque, en direct ou sur 24 h / 7 jours. -->
<script lang="ts">
	import { Activity } from '@lucide/svelte';
	import { formatBytes, formatNumber, formatPercent, t } from '#lib/i18n/index.ts';
	import { fetchMetrics } from '#lib/api/live.svelte.ts';
	import { mode } from '#lib/api/mode.ts';
	import { metricsHistory, type MetricsRange } from '#lib/mock/dashboard.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import type { MetricsPoint } from '#lib/mock/types.ts';
	import { InsetBox, MiniChart, Panel, Segmented } from '#lib/ui/index.ts';

	let range = $state<MetricsRange>('live');

	// En production, 24 h / 7 jours viennent du manager (relu chaque minute) ; sinon, données fictives.
	let fetched = $state<MetricsPoint[] | null>(null);
	$effect(() => {
		const r = range;
		fetched = null;
		if (!mode.live || r === 'live') return;
		let alive = true;
		const load = () =>
			fetchMetrics(r)
				.then((p) => alive && (fetched = p))
				.catch(() => alive && (fetched = []));
		void load();
		const timer = setInterval(load, 60_000);
		return () => {
			alive = false;
			clearInterval(timer);
		};
	});

	const history = $derived(range === 'live' ? null : mode.live ? (fetched ?? []) : metricsHistory(range));
	const points = $derived(history ?? server.metrics);
	const times = $derived(points.map((p) => p.at));
	const gameRunning = $derived(points.some((p) => p.ram > 0));
	const hasUps = $derived(points.some((p) => p.ups !== null));

	const GiB = 1024 ** 3;
	const pct = (v: number) => formatPercent(v / 100);
	const gib = (v: number) => formatBytes(v * GiB);
	const ups = (v: number) => formatNumber(v, { maximumFractionDigits: 1 });
</script>

<Panel title={t('dashboard.charts.title')} icon={Activity}>
	{#snippet actions()}
		<Segmented
			size="sm"
			label={t('dashboard.charts.range')}
			bind:value={range}
			options={[
				{ value: 'live', label: t('dashboard.charts.live') },
				{ value: 'day', label: t('dashboard.charts.day') },
				{ value: 'week', label: t('dashboard.charts.week') }
			]}
		/>
	{/snippet}
	<div class="charts">
		<InsetBox>
			<h4>{t('dashboard.charts.cpu')}</h4>
			<MiniChart
				label={t('dashboard.charts.cpu')}
				{times}
				min={0}
				max={100}
				format={pct}
				series={[
					{ label: t('dashboard.charts.system'), values: points.map((p) => p.cpu) },
					{ label: t('dashboard.charts.game'), values: points.map((p) => p.cpuGame), color: 'var(--c-chart-2)' }
				]}
			/>
		</InsetBox>
		<InsetBox>
			<h4>{t('dashboard.charts.ram')}</h4>
			<MiniChart
				label={t('dashboard.charts.ram')}
				{times}
				min={0}
				format={gib}
				series={[{ label: t('dashboard.charts.game'), values: points.map((p) => p.ram / GiB), color: 'var(--c-chart-2)' }]}
			/>
		</InsetBox>
		<InsetBox>
			<h4>{t('dashboard.charts.ups')}</h4>
			{#if !hasUps}
				<p class="stopped">{t('dashboard.charts.upsUnavailable')}</p>
			{:else if gameRunning}
				<MiniChart
					label={t('dashboard.charts.ups')}
					{times}
					min={0}
					max={65}
					format={ups}
					threshold={{ value: 60, label: t('dashboard.charts.target') }}
					series={[{ label: t('dashboard.charts.ups'), values: points.map((p) => p.ups ?? 0), color: 'var(--c-chart-3)' }]}
				/>
			{:else}
				<p class="stopped">{t('dashboard.charts.stopped')}</p>
			{/if}
		</InsetBox>
		<InsetBox>
			<h4>{t('dashboard.charts.disk')}</h4>
			<MiniChart
				label={t('dashboard.charts.disk')}
				{times}
				min={0}
				format={gib}
				area={false}
				series={mode.live
					? [{ label: t('dashboard.charts.data'), values: points.map((p) => p.diskFreeData / GiB) }]
					: [
							{ label: t('dashboard.charts.data'), values: points.map((p) => p.diskFreeData / GiB) },
							{ label: t('dashboard.charts.backups'), values: points.map((p) => p.diskFreeBackups / GiB), color: 'var(--c-chart-4)' }
						]}
			/>
		</InsetBox>
	</div>
</Panel>

<style>
	.charts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 460px), 1fr));
		gap: var(--sp-3);
	}

	h4 {
		margin-bottom: var(--sp-2);
	}

	.stopped {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 120px;
		color: var(--c-text-dim);
		font-size: var(--fs-sm);
	}
</style>
