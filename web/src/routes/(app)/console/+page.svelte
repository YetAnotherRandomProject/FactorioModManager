<!--
	Écran 3 : console (PLAN.md §6.2 et §5.10). Flux de logs filtrable (chat, connexions, erreurs,
	commandes, tout), saisie RCON avec historique, refus immédiat selon le rôle, bandeau rouge et
	case de confirmation pour les commandes qui désactivent les succès.
-->
<script lang="ts">
	import { Download, Eraser, Play, ScrollText, Search, SquareTerminal, TerminalSquare } from '@lucide/svelte';
	import { formatDate, t } from '#lib/i18n/index.ts';
	import { LOG_FILTERS, LOG_FILTER_LEVELS, downloadText, textSize, tm, type LogFilter } from '#lib/mock/console-taches-journal.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Badge, Button, IconButton, LogView, PageHeader, Panel, Segmented, StatusDot, TextInput, Toggle, toast } from '#lib/ui/index.ts';
	import type { LogLine, Status } from '#lib/ui/types.ts';
	import CommandHelp from './CommandHelp.svelte';
	import CommandHistory from './CommandHistory.svelte';
	import CommandInput from './CommandInput.svelte';
	import { consoleState } from './console-state.svelte.ts';

	let filter = $state<LogFilter>('all');
	let search = $state('');
	let follow = $state(true);
	let showTime = $state(true);
	let wrap = $state(true);
	let command = $state('');
	let inputEl = $state<HTMLInputElement>();
	let starting = $state(false);

	const stateTone: Record<string, Status> = {
		running: 'ok',
		saving: 'info',
		starting: 'info',
		stopping: 'warn',
		stopped: 'neutral',
		crashed: 'error'
	};

	/** Lignes visibles après le vidage de l'affichage. */
	const visible = $derived(
		consoleState.clearedAfter === null ? server.logs : server.logs.filter((l) => Number(l.id) > (consoleState.clearedAfter ?? 0))
	);

	function matches(line: LogLine, f: LogFilter): boolean {
		if (f === 'all') return true;
		if (f === 'commands') return line.level === 'command' || consoleState.responseIds.includes(Number(line.id));
		return LOG_FILTER_LEVELS[f].includes(line.level);
	}

	const needle = $derived(search.trim().toLowerCase());
	const filtered = $derived(
		visible.filter((l) => matches(l, filter) && (!needle || l.text.toLowerCase().includes(needle) || l.source?.toLowerCase().includes(needle)))
	);

	const filterOptions = $derived(
		LOG_FILTERS.map((f) => ({ value: f, label: tm(`console.log.filters.${f}`), count: visible.filter((l) => matches(l, f)).length }))
	);

	const hiddenCount = $derived(server.logs.length - visible.length);
	const busy = $derived(server.busyJob);

	function insert(text: string) {
		command = text;
		inputEl?.focus();
	}

	function clearView() {
		const last = server.logs[server.logs.length - 1];
		consoleState.clearedAfter = last ? Number(last.id) : null;
		toast.info(tm('console.log.cleared'), {
			action: { label: t('common.actions.cancel'), onclick: () => (consoleState.clearedAfter = null) }
		});
	}

	function download() {
		const text = filtered
			.map((l) => `${new Date(l.at).toISOString()} [${l.level.toUpperCase()}]${l.source ? ` (${l.source})` : ''} ${l.text}`)
			.join('\n');
		const slug = server.activeSave?.slug ?? 'server';
		const file = `${slug}-${filter}-${formatDate(Date.now(), 'date').replace(/\W+/g, '-')}.log`;
		downloadText(file, text);
		toast.success(tm('console.log.downloaded', { file, size: textSize(text) }));
	}

	async function start() {
		starting = true;
		const ok = await server.start();
		starting = false;
		if (ok) toast.success(tm('console.notRunning.started'));
		else toast.error(t('common.errors.instance.busy'));
	}
</script>

<svelte:head><title>{tm('console.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader
		title={tm('console.title')}
		description={tm('console.description', { save: server.activeSave?.name ?? tm('console.noSave') })}
		icon={SquareTerminal}
	>
		{#snippet meta()}
			<Badge status={stateTone[server.state]} dot>{t(`common.status.${server.state}`)}</Badge>
			{#if session.role}
				<Badge status={session.can('console.all') ? 'info' : 'warn'}>{tm('console.role', { role: t(`common.roles.${session.role}`) })}</Badge>
			{/if}
		{/snippet}
	</PageHeader>

	{#if busy}
		<Alert kind="info" compact>
			{tm('console.notRunning.busy', { job: t(`common.jobKind.${busy.kind}`) })}
			{#snippet actions()}
				<Button size="sm" variant="ghost" href="/tasks">{tm('tasks.busyView')}</Button>
			{/snippet}
		</Alert>
	{:else if server.state === 'crashed'}
		<Alert kind="error" title={tm('console.notRunning.title')}>
			{tm('console.notRunning.crashed', { code: String(server.lastExitCode ?? '?') })}
			{#snippet actions()}
				{#if session.can('server.control')}
					<Button size="sm" variant="confirm" icon={Play} loading={starting} onclick={start}>{tm('console.notRunning.start')}</Button>
				{/if}
			{/snippet}
		</Alert>
	{:else if server.state === 'stopped'}
		<Alert kind="warn" title={tm('console.notRunning.title')}>
			{tm('console.notRunning.text')}
			{#snippet actions()}
				{#if session.can('server.control')}
					<Button size="sm" variant="confirm" icon={Play} loading={starting} onclick={start}>{tm('console.notRunning.start')}</Button>
				{/if}
				<Button size="sm" variant="ghost" href="/">{tm('console.notRunning.dashboard')}</Button>
			{/snippet}
		</Alert>
	{/if}

	<div class="layout">
		<div class="main stack">
			<Panel title={tm('console.log.title')} subtitle={tm('console.log.subtitle')} icon={ScrollText}>
				{#snippet actions()}
					<IconButton icon={Eraser} label={tm('console.log.clear')} size="sm" disabled={!visible.length} onclick={clearView} />
					<IconButton icon={Download} label={tm('console.log.download')} size="sm" disabled={!filtered.length} onclick={download} />
				{/snippet}
				<div class="stack">
					<div class="toolbar">
						<Segmented options={filterOptions} bind:value={filter} label={tm('console.log.filtersLabel')} size="sm" />
						<div class="search">
							<TextInput bind:value={search} type="search" size="sm" icon={Search} placeholder={tm('console.log.search')} />
						</div>
						<Toggle bind:checked={showTime} size="sm" label={tm('console.log.showTime')} />
						<Toggle bind:checked={wrap} size="sm" label={tm('console.log.wrap')} />
					</div>

					{#if hiddenCount > 0}
						<div class="hidden-note">
							<span class="dim">{tm('console.log.hidden', { count: hiddenCount })}</span>
							<Button size="sm" variant="ghost" onclick={() => (consoleState.clearedAfter = null)}>{tm('console.log.showAll')}</Button>
						</div>
					{/if}

					<LogView
						lines={filtered}
						bind:follow
						{showTime}
						{wrap}
						highlight={search.trim()}
						height="min(56vh, 560px)"
						emptyText={consoleState.clearedAfter !== null && !visible.length ? tm('console.log.emptyCleared') : tm('console.log.emptyFiltered')}
					/>

					<div class="footline dim">
						<span>{tm('console.log.shown', { shown: filtered.length, total: visible.length })}</span>
						<span class="spacer"></span>
						<StatusDot status={follow ? 'ok' : 'neutral'} pulse={follow && server.isRunning} size={8} />
						<span>{follow ? tm('console.log.following') : tm('console.log.paused')}</span>
					</div>
				</div>
			</Panel>

			<Panel title={tm('console.input.title')} icon={TerminalSquare}>
				<CommandInput bind:value={command} bind:inputEl />
			</Panel>
		</div>

		<aside class="side stack">
			<CommandHelp oninsert={insert} />
			<CommandHistory onrecall={insert} />
		</aside>
	</div>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(280px, 340px);
		gap: var(--sp-4);
		align-items: start;
	}

	.toolbar {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-3);
	}

	.search {
		flex: 1;
		min-width: 180px;
	}

	.hidden-note,
	.footline {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		font-size: var(--fs-sm);
	}

	@media (max-width: 1100px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
</style>
