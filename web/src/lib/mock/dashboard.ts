/** Données propres au tableau de bord : alertes calculées et historiques de métriques. */
import { formatBytes, formatPercent, t } from '#lib/i18n/index.ts';
import type { Status } from '#lib/ui/types.ts';
import { BRANCHES, HEADLESS_INSTALLS, MOD_FILES, PACKS, SAVES, SERVER } from './core.ts';
import { server } from './instance.svelte.ts';
import { saves } from './saves.svelte.ts';
import { mode } from '#lib/api/mode.ts';
import type { MetricsPoint } from './types.ts';
import { HOUR, MOCK_NOW, seeded } from './util.ts';

export interface DashboardAlert {
	id: string;
	kind: Exclude<Status, 'neutral'>;
	title: string;
	text: string;
	href?: string;
}

const GiB = 1024 ** 3;

/** Alertes du tableau de bord (PLAN.md §6.2, écran 2). À appeler dans un `$derived`. */
export function dashboardAlerts(proposalsOpen: { packId: string }[]): DashboardAlert[] {
	const alerts: DashboardAlert[] = [];
	if (mode.live) {
		// Serveur réel : seules les alertes calculables depuis l'API.
		for (const save of saves.list.filter((x) => x.status === 'needs_mods' || x.status === 'error')) {
			alerts.push({
				id: `needsMods-${save.id}`,
				kind: 'warn',
				title: t('dashboard.alerts.needsMods.title'),
				text: t('dashboard.alerts.needsMods.text', { save: save.name }),
				href: `/saves/${save.id}`
			});
		}
		return alerts;
	}

	if (server.state === 'crashed') {
		alerts.push({
			id: 'crashed',
			kind: 'error',
			title: t('dashboard.alerts.crashed.title'),
			text: t('dashboard.alerts.crashed.text', { code: String(server.lastExitCode ?? '?') }),
			href: '/console'
		});
	}

	const needsMods = SAVES.filter((s) => s.status === 'needs_mods');
	for (const save of needsMods) {
		alerts.push({
			id: `needsMods-${save.id}`,
			kind: 'warn',
			title: t('dashboard.alerts.needsMods.title'),
			text: t('dashboard.alerts.needsMods.text', { save: save.name }),
			href: `/saves/${save.id}`
		});
	}

	const referenced = new Set(PACKS.flatMap((p) => p.mods.map((m) => `${m.name}@${m.version}`)));
	const vanished = MOD_FILES.filter(
		(m) => (m.portalStatus === 'mod_deleted' || m.portalStatus === 'version_deleted') && referenced.has(`${m.name}@${m.version}`)
	);
	if (vanished.length) {
		alerts.push({
			id: 'modVanished',
			kind: 'warn',
			title: t('dashboard.alerts.modVanished.title'),
			text: t('dashboard.alerts.modVanished.text', { mods: vanished.map((m) => `${m.name} ${m.version}`).join(', ') }),
			href: '/mods'
		});
	}

	for (const [key, disk] of Object.entries(SERVER.disks) as [keyof typeof SERVER.disks, { total: number; used: number }][]) {
		const free = disk.total - disk.used;
		if (free / disk.total < 0.15) {
			alerts.push({
				id: `disk-${key}`,
				kind: 'warn',
				title: t('dashboard.alerts.diskLow.title'),
				text: t('dashboard.alerts.diskLow.text', {
					disk: t(key === 'data' ? 'dashboard.tiles.diskData' : 'dashboard.tiles.diskBackups'),
					free: formatBytes(free),
					percent: formatPercent(free / disk.total)
				}),
				href: key === 'backups' ? '/saves' : '/settings'
			});
		}
	}

	if (SERVER.publicUrl.startsWith('http:')) {
		alerts.push({
			id: 'publicUrlHttp',
			kind: 'warn',
			title: t('dashboard.alerts.publicUrlHttp.title'),
			text: t('dashboard.alerts.publicUrlHttp.text', { url: SERVER.publicUrl }),
			href: '/settings'
		});
	}

	if (!SERVER.landlockAvailable) {
		alerts.push({
			id: 'landlock',
			kind: 'warn',
			title: t('dashboard.alerts.landlock.title'),
			text: t('dashboard.alerts.landlock.text')
		});
	}

	for (const branch of BRANCHES) {
		const pending = HEADLESS_INSTALLS.find((i) => i.id === branch.pendingInstallId);
		if (pending) {
			alerts.push({
				id: `headless-${branch.branch}`,
				kind: 'info',
				title: t('dashboard.alerts.headlessPending.title', { version: pending.version }),
				text: t('dashboard.alerts.headlessPending.text'),
				href: '/headless'
			});
		}
	}

	if (proposalsOpen.length) {
		const packs = [...new Set(proposalsOpen.map((p) => PACKS.find((pk) => pk.id === p.packId)?.name ?? '?'))];
		alerts.push({
			id: 'updates',
			kind: 'info',
			title: t('dashboard.alerts.updates.title', { count: proposalsOpen.length }),
			text: t('dashboard.alerts.updates.text', { packs: packs.join(', ') }),
			href: '/updates'
		});
	}

	if (!server.upsAvailable && server.isRunning) {
		alerts.push({
			id: 'ups',
			kind: 'info',
			title: t('dashboard.alerts.upsUnavailable.title'),
			text: t('dashboard.alerts.upsUnavailable.text')
		});
	}

	return alerts;
}

export type MetricsRange = 'live' | 'day' | 'week';

/** Historique simulé (`metrics_minute`) : 24 h au quart d'heure, 7 jours à l'heure. */
export function metricsHistory(range: Exclude<MetricsRange, 'live'>): MetricsPoint[] {
	const rand = seeded(range === 'day' ? 2401 : 7007);
	const step = range === 'day' ? 15 * 60_000 : HOUR;
	const count = range === 'day' ? 96 : 168;
	const out: MetricsPoint[] = [];
	const dataFree = SERVER.disks.data.total - SERVER.disks.data.used;
	const backupFree = SERVER.disks.backups.total - SERVER.disks.backups.used;
	for (let i = count - 1; i >= 0; i--) {
		const at = MOCK_NOW - i * step;
		const hour = new Date(at).getHours();
		// Plus de monde le soir et le week-end.
		const evening = hour >= 18 && hour <= 23 ? 1 : hour >= 12 ? 0.5 : 0.1;
		const players = Math.max(0, Math.round(evening * 6 + (rand() - 0.5) * 3));
		const cpuGame = 10 + players * 3 + rand() * 6;
		out.push({
			at,
			cpu: Math.min(98, cpuGame + 8 + rand() * 8),
			cpuGame,
			ram: (5.2 + players * 0.09 + rand() * 0.3) * GiB,
			ups: rand() < 0.04 ? 48 + rand() * 8 : 59 + rand(),
			players,
			diskFreeData: dataFree + (i / count) * 2 * GiB,
			diskFreeBackups: Math.max(6 * GiB, backupFree + (i / count) * 6 * GiB - (i % 24 === 0 ? 1.5 * GiB : 0))
		});
	}
	return out;
}
