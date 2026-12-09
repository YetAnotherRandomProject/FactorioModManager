<!-- Tableau de bord : état de l'instance et pilotage (démarrer, arrêter, redémarrer, sauvegarder). -->
<script lang="ts">
	import { startPicker } from '#lib/layout/startPicker.svelte.ts';
	import { mode } from '#lib/api/mode.ts';
	import { Bug, Play, RotateCw, Save as SaveIcon, Server, Share2, Square } from '@lucide/svelte';
	import { formatDate, formatDuration, t } from '#lib/i18n/index.ts';
	import ServerControlDialog from '#lib/layout/ServerControlDialog.svelte';
	import { SERVER, packById } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { BUILTIN_MODS } from '#lib/mock/types.ts';
	import { Alert, Badge, Button, KeyValue, Menu, Panel, ProgressBar, StatusDot, Tooltip, toast } from '#lib/ui/index.ts';
	import type { KeyValueItem, Status } from '#lib/ui/types.ts';

	let dialogMode = $state<'stop' | 'restart'>('stop');
	let dialogOpen = $state(false);

	const stateStatus: Record<typeof server.state, Status> = {
		running: 'ok',
		saving: 'info',
		starting: 'warn',
		stopping: 'warn',
		stopped: 'neutral',
		crashed: 'error'
	};

	const save = $derived(server.activeSave);
	const pack = $derived(packById(save?.packId));
	const busy = $derived(server.busyJob);
	const canControl = $derived(session.can('server.control'));
	const dlcs = $derived(save ? BUILTIN_MODS.filter((b) => save.builtins[b]) : []);
	const graceTooShort = $derived(SERVER.hostStopGraceS < SERVER.stopTimeoutS);
	const busyLabel = $derived(busy ? t('dashboard.control.busy', { job: t(`common.jobKind.${busy.kind}`) }) : '');

	function openDialog(mode: 'stop' | 'restart') {
		dialogMode = mode;
		dialogOpen = true;
	}

	function start() {
		startPicker.open = true;
	}

	async function saveNow() {
		if (await server.saveNow()) toast.success(t('dashboard.control.saved'));
	}

	const details = $derived<KeyValueItem[]>([
		{ label: t('dashboard.status.branch'), value: save?.branch },
		{ label: t('dashboard.status.installVersion'), value: server.installVersion, mono: true },
		{ label: t('dashboard.status.playersVersion'), snippet: playersVersion, hint: t('dashboard.status.playersVersionHint') },
		{ label: t('dashboard.status.uptime'), snippet: uptime },
		{ label: t('dashboard.status.dlc'), snippet: dlcList },
		{ label: t('dashboard.status.mods'), snippet: modpack },
		{ label: t('dashboard.status.distribution'), snippet: distribution },
		{ label: t('dashboard.status.stopTimeout'), value: t('dashboard.status.stopTimeoutValue', { seconds: SERVER.stopTimeoutS }) },
		{ label: t('dashboard.status.hostGrace'), snippet: hostGrace },
		{ label: t('dashboard.status.lastExit'), value: server.lastExitCode ?? '—', mono: true }
	]);
</script>

{#snippet playersVersion()}
	<span class="mono strong">{server.installVersion}</span>
{/snippet}

{#snippet uptime()}
	{#if server.isRunning && server.startedAt}
		<span class="num">{formatDuration(server.uptimeS, 3)}</span>
		<span class="dim small">· {t('dashboard.status.startedAt', { date: formatDate(server.startedAt) })}</span>
	{:else}
		—
	{/if}
{/snippet}

{#snippet dlcList()}
	{#if dlcs.length}
		<span class="badges">
			{#each dlcs as dlc (dlc)}<Badge status="info">{t(`common.dlc.${dlc}`)}</Badge>{/each}
		</span>
	{:else}
		<span class="dim">{t('dashboard.status.noDlc')}</span>
	{/if}
{/snippet}

{#snippet modpack()}
	{#if pack}
		<a href="/modpacks/{pack.id}">{t('dashboard.status.modsCount', { pack: pack.name, count: pack.mods.filter((m) => m.enabled).length })}</a>
		<Badge status="neutral">{t(`common.packKind.${pack.kind}`)}</Badge>
	{:else}
		—
	{/if}
{/snippet}

{#snippet distribution()}
	{#if server.distributed}
		<Badge status="ok" icon={Share2}>{t('dashboard.status.distributedYes')}</Badge>
	{:else}
		<Badge status="neutral">{t('dashboard.status.distributedNo')}</Badge>
	{/if}
{/snippet}

{#snippet hostGrace()}
	<span>{t('dashboard.status.hostGraceValue', { seconds: SERVER.hostStopGraceS, source: 'stop_grace_period' })}</span>
	{#if graceTooShort}
		<Tooltip text={t('dashboard.status.hostGraceWarn')}><Badge status="warn">{t('common.status.warn')}</Badge></Tooltip>
	{/if}
{/snippet}

<Panel title={t('dashboard.status.title')} icon={Server}>
	{#snippet actions()}
		{#if canControl}
			{#if server.state === 'stopped' || server.state === 'crashed'}
				<Button variant="confirm" icon={Play} disabled={!!busy} title={busyLabel} onclick={start}>
					{t('dashboard.control.start')}
				</Button>
			{:else}
				<Button icon={SaveIcon} disabled={!!busy || server.state !== 'running'} title={busy ? busyLabel : t('dashboard.control.saveNowHint')} onclick={saveNow}>
					{t('dashboard.control.saveNow')}
				</Button>
				<Button variant="primary" icon={RotateCw} disabled={!!busy || server.state !== 'running'} title={busyLabel} onclick={() => openDialog('restart')}>
					{t('dashboard.control.restart')}
				</Button>
				<Button variant="danger" icon={Square} disabled={!!busy || server.state !== 'running'} title={busyLabel} onclick={() => openDialog('stop')}>
					{t('dashboard.control.stop')}
				</Button>
			{/if}
			{#if !mode.live}
				<Menu
					ariaLabel={t('common.actions.more')}
					size="md"
					items={[{ label: t('dashboard.control.simulateCrash'), icon: Bug, danger: true, disabled: server.state !== 'running', onclick: () => server.simulateCrash() }]}
				/>
			{/if}
		{/if}
	{/snippet}

	<div class="layout">
		<div class="hero">
			<div class="state">
				<StatusDot status={stateStatus[server.state]} pulse={server.state !== 'running' && server.state !== 'stopped' && server.state !== 'crashed'} size={16} />
				<span class="state-label status-{stateStatus[server.state]}">{t(`common.status.${server.state}`)}</span>
			</div>
			<div class="save">
				<span class="caption">{t('dashboard.status.activeSave')}</span>
				{#if save}
					<a class="save-name" href="/saves/{save.id}">{save.name}</a>
				{:else}
					<span class="dim">{t('dashboard.status.noActiveSave')}</span>
				{/if}
				<a class="change" href="/saves">{t('dashboard.status.changeSave')}</a>
			</div>
			{#if server.countdown !== null}
				<Badge status="warn" solid>{t('dashboard.control.countdown', { seconds: server.countdown })}</Badge>
			{/if}
			{#if busy}
				<div class="job">
					<ProgressBar
						value={busy.progress}
						label={busy.step ? t(busy.step.key, busy.step.params) : t(`common.jobKind.${busy.kind}`)}
						status="info"
					/>
				</div>
			{/if}
		</div>
		<div class="details">
			{#if server.state === 'crashed'}
				<Alert kind="error">{t('dashboard.status.crashed', { code: String(server.lastExitCode ?? '?') })}</Alert>
			{/if}
			<KeyValue items={details} columns={2} labelWidth="45%" />
		</div>
	</div>
</Panel>

<ServerControlDialog bind:open={dialogOpen} mode={dialogMode} />

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(200px, 260px) 1fr;
		gap: var(--sp-5);
	}

	.hero {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
		padding: var(--sp-4);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.state {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
	}

	.state-label {
		font-size: var(--fs-xl);
		font-weight: 700;
	}

	.status-ok {
		color: var(--c-ok);
	}

	.status-warn {
		color: var(--c-warn);
	}

	.status-error {
		color: var(--c-error);
	}

	.status-info {
		color: var(--c-info);
	}

	.status-neutral {
		color: var(--c-text-muted);
	}

	.save {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.caption {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.save-name {
		font-size: var(--fs-lg);
		font-weight: 700;
		color: var(--c-heading);
	}

	.change {
		font-size: var(--fs-sm);
	}

	.job {
		margin-top: var(--sp-2);
	}

	.details {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
		min-width: 0;
	}

	.badges {
		display: inline-flex;
		gap: var(--sp-1);
		flex-wrap: wrap;
	}

	.strong {
		font-weight: 700;
		color: var(--c-orange-hi);
	}

	.small {
		font-size: var(--fs-xs);
	}

	@media (max-width: 760px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
</style>
