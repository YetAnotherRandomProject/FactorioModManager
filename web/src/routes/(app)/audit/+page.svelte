<!--
	Écran 16 : journal des actions, avec filtres (PLAN.md §6.2, §2.2 `audit_log`, §4.2
	`GET /audit?cursor=&limit=&action=&account=`). Catalogue fermé `AuditAction`, pagination par
	curseur (« Charger les suivantes »), détail d'une entrée, export CSV local.
-->
<script lang="ts">
	import { ChevronsDown, ClipboardList, Download, Lock, RotateCcw, ShieldAlert, Terminal, UserCheck, Activity, Search } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import { audit } from '#lib/mock/audit.svelte.ts';
	import {
		AUDIT_CATEGORIES,
		AUDIT_CATEGORY_LIST,
		AUDIT_PAGE_SIZE,
		OLDER_AUDIT,
		accountRole,
		auditCategory,
		auditCsv,
		auditSummary,
		auditTargetHref,
		auditTargetLabel,
		auditTone,
		downloadText,
		fetchAuditPage,
		textSize,
		tm,
		type AuditCategory
	} from '#lib/mock/console-taches-journal.ts';
	import { ACCOUNTS } from '#lib/mock/core.ts';
	import type { AuditAction, AuditEntry } from '#lib/mock/types.ts';
	import { DAY } from '#lib/mock/util.ts';
	import { Alert, Badge, Button, EmptyState, PageHeader, Panel, Segmented, Select, StatTile, Table, TextInput, Tooltip, toast } from '#lib/ui/index.ts';
	import type { Column } from '#lib/ui/types.ts';
	import AuditDetail from './AuditDetail.svelte';

	type Period = 'day' | 'week' | 'month' | 'all';
	const PERIOD_MS: Record<Period, number> = { day: DAY, week: 7 * DAY, month: 30 * DAY, all: Infinity };
	const NO_ACCOUNT = '__none__';

	let search = $state('');
	let category = $state<AuditCategory | ''>('');
	let action = $state<AuditAction | ''>('');
	let account = $state('');
	let period = $state<Period>('all');
	let shown = $state(AUDIT_PAGE_SIZE);
	let loading = $state(false);
	let detailId = $state<number | null>(null);
	let detailOpen = $state(false);
	let sortKey = $state<string | null>(null);
	let sortDir = $state<'asc' | 'desc'>('desc');

	/** Journal complet : entrées vivantes (`audit.items`, enrichi par les autres écrans) + historique. */
	const all = $derived([...audit.items, ...OLDER_AUDIT].sort((a, b) => b.at - a.at || b.id - a.id));

	const needle = $derived(search.trim().toLowerCase());

	function haystack(e: AuditEntry): string {
		return [e.ip, e.targetId ?? '', auditTargetLabel(e), auditSummary(e), tm(`audit.actions.${e.action}`), e.account ?? ''].join(' ').toLowerCase();
	}

	const filtered = $derived(
		all.filter(
			(e) =>
				(period === 'all' || e.at > clock.now - PERIOD_MS[period]) &&
				(!category || AUDIT_CATEGORIES[category].includes(e.action)) &&
				(!action || e.action === action) &&
				(!account || (account === NO_ACCOUNT ? e.account === null : e.account === account)) &&
				(!needle || haystack(e).includes(needle))
		)
	);

	const visible = $derived(filtered.slice(0, shown));
	const hasMore = $derived(shown < filtered.length);
	const activeFilters = $derived([needle, category, action, account, period !== 'all'].filter(Boolean).length);

	/* ------------------------------------------------------------ indicateurs */
	const dayEntries = $derived(all.filter((e) => e.at > clock.now - DAY));
	const failedDay = $derived(dayEntries.filter((e) => e.action === 'auth.login_failed'));
	const failedIps = $derived([...new Set(failedDay.map((e) => e.ip))].join(', '));
	const luaMonth = $derived(all.filter((e) => e.action === 'console.lua' && e.at > clock.now - 30 * DAY).length);
	const activeAccounts = $derived(new Set(all.filter((e) => e.account && e.at > clock.now - 7 * DAY).map((e) => e.account)).size);

	/* ------------------------------------------------------------ options des filtres */
	const categoryOptions = $derived([
		{ value: '' as AuditCategory | '', label: tm('audit.filters.categoryAll') },
		...AUDIT_CATEGORY_LIST.map((c) => ({ value: c as AuditCategory | '', label: tm(`audit.categories.${c}`) }))
	]);

	const actionOptions = $derived([
		{ value: '' as AuditAction | '', label: tm('audit.filters.actionAll') },
		...(category ? AUDIT_CATEGORIES[category] : AUDIT_CATEGORY_LIST.flatMap((c) => AUDIT_CATEGORIES[c])).map((a) => ({
			value: a as AuditAction | '',
			label: tm(`audit.actions.${a}`)
		}))
	]);

	const accountOptions = $derived([
		{ value: '', label: tm('audit.filters.accountAll') },
		...ACCOUNTS.map((a) => ({ value: a.username, label: `${a.username} · ${t(`common.roles.${a.role}`)}${a.disabled ? ` (${t('common.status.disabled')})` : ''}` })),
		{ value: NO_ACCOUNT, label: tm('audit.filters.noAccount') }
	]);

	const periodOptions = $derived(
		(['day', 'week', 'month', 'all'] as Period[]).map((p) => ({ value: p, label: tm(`audit.filters.periods.${p}`) }))
	);

	function resetPaging() {
		shown = AUDIT_PAGE_SIZE;
	}

	function resetFilters() {
		search = '';
		category = '';
		action = '';
		account = '';
		period = 'all';
		resetPaging();
	}

	function onCategory(c: AuditCategory | '') {
		if (c && action && !AUDIT_CATEGORIES[c].includes(action)) action = '';
		resetPaging();
	}

	async function loadMore() {
		loading = true;
		const cursor = visible.length ? btoa(String(visible[visible.length - 1].id)) : null;
		const page = await fetchAuditPage(filtered, cursor);
		shown += page.items.length;
		loading = false;
	}

	function showFailedLogins() {
		resetFilters();
		category = 'auth';
		action = 'auth.login_failed';
		period = 'day';
	}

	function quickFilter(kind: 'account' | 'action' | 'ip', entry: AuditEntry) {
		if (kind === 'account') account = entry.account ?? NO_ACCOUNT;
		else if (kind === 'action') {
			category = auditCategory(entry.action);
			action = entry.action;
		} else search = entry.ip;
		resetPaging();
		detailOpen = false;
	}

	function exportCsv() {
		const csv = auditCsv(filtered);
		downloadText(`audit-${new Date(clock.now).toISOString().slice(0, 10)}.csv`, csv, 'text/csv');
		toast.success(tm('audit.exported', { count: filtered.length, size: textSize(csv) }));
	}

	function open(e: AuditEntry) {
		detailId = e.id;
		detailOpen = true;
	}

	const detail = $derived(detailId === null ? undefined : all.find((e) => e.id === detailId));

	function accountText(e: AuditEntry): string {
		return e.account ?? (e.action === 'auth.login_failed' ? tm('audit.anonymous') : tm('audit.system'));
	}

	const columns = $derived<Column<AuditEntry>[]>([
		{ key: 'when', label: tm('audit.table.when'), cell: whenCell, sortable: true, sortValue: (e) => e.at, width: '140px' },
		{ key: 'account', label: tm('audit.table.account'), cell: accountCell, sortable: true, sortValue: (e) => e.account ?? '', width: '150px' },
		{ key: 'action', label: tm('audit.table.action'), cell: actionCell, sortable: true, sortValue: (e) => tm(`audit.actions.${e.action}`) },
		{ key: 'target', label: tm('audit.table.target'), cell: targetCell, hideOnNarrow: true },
		{ key: 'details', label: tm('audit.table.details'), cell: detailsCell },
		{ key: 'ip', label: tm('audit.table.ip'), value: (e) => e.ip, mono: true, sortable: true, hideOnNarrow: true, width: '130px' }
	]);
</script>

{#snippet whenCell(e: AuditEntry)}
	<Tooltip text={formatDate(e.at, 'long')}>
		<time datetime={new Date(e.at).toISOString()}>{formatRelative(e.at, clock.now)}</time>
	</Tooltip>
{/snippet}

{#snippet accountCell(e: AuditEntry)}
	{@const role = accountRole(e.account)}
	<span class="account" class:anon={!e.account}>
		{accountText(e)}
		{#if role}<span class="role">{t(`common.roles.${role}`)}</span>{/if}
	</span>
{/snippet}

{#snippet actionCell(e: AuditEntry)}
	<Badge status={auditTone(e.action)} dot>{tm(`audit.actions.${e.action}`)}</Badge>
{/snippet}

{#snippet targetCell(e: AuditEntry)}
	{#if e.targetKind}
		{@const href = auditTargetHref(e)}
		<span class="target">
			{#if e.targetKind !== 'server'}<span class="dim">{tm(`audit.targetKind.${e.targetKind}`)}</span>{/if}
			{#if href}
				<a {href} onclick={(ev) => ev.stopPropagation()}>{auditTargetLabel(e)}</a>
			{:else}
				{auditTargetLabel(e)}
			{/if}
		</span>
	{:else}
		<span class="dim">—</span>
	{/if}
{/snippet}

{#snippet detailsCell(e: AuditEntry)}
	{@const summary = auditSummary(e)}
	<span class="details" class:mono={e.action.startsWith('console.')} class:lua={e.action === 'console.lua'} title={summary}>{summary || '—'}</span>
{/snippet}

<svelte:head><title>{tm('audit.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={tm('audit.title')} description={tm('audit.description')} icon={ClipboardList}>
		{#snippet actions()}
			<Button icon={Download} disabled={!filtered.length} onclick={exportCsv}>{tm('audit.export')}</Button>
		{/snippet}
	</PageHeader>

	{#if failedDay.length}
		<Alert kind="warn" icon={ShieldAlert}>
			{tm('audit.alerts.failedLogins', { count: failedDay.length, ips: failedIps })}
			<span class="dim">{tm('audit.alerts.hint')}</span>
			{#snippet actions()}
				<Button size="sm" variant="ghost" onclick={showFailedLogins}>{tm('audit.alerts.show')}</Button>
			{/snippet}
		</Alert>
	{/if}

	<div class="tiles">
		<StatTile label={tm('audit.tiles.day')} icon={Activity} value={String(dayEntries.length)} hint={tm('audit.tiles.dayHint')} />
		<StatTile
			label={tm('audit.tiles.failedLogins')}
			icon={Lock}
			value={String(failedDay.length)}
			hint={failedDay.length ? tm('audit.tiles.failedHint', { ips: failedIps }) : tm('audit.tiles.none')}
			status={failedDay.length ? 'warn' : 'ok'}
		/>
		<StatTile label={tm('audit.tiles.lua')} icon={Terminal} value={String(luaMonth)} hint={tm('audit.tiles.luaHint')} status={luaMonth ? 'warn' : undefined} />
		<StatTile label={tm('audit.tiles.accounts')} icon={UserCheck} value={String(activeAccounts)} href="/accounts" />
	</div>

	<Panel title={tm('audit.filters.title')} icon={Search}>
		{#snippet actions()}
			{#if activeFilters}
				<Badge status="info">{tm('audit.filters.active', { count: activeFilters })}</Badge>
				<Button size="sm" variant="ghost" icon={RotateCcw} onclick={resetFilters}>{tm('audit.filters.reset')}</Button>
			{/if}
		{/snippet}
		<div class="filters">
			<div class="grow">
				<TextInput bind:value={search} type="search" size="sm" icon={Search} label={t('common.actions.search')} placeholder={tm('audit.filters.search')} oninput={resetPaging} />
			</div>
			<Select bind:value={category} options={categoryOptions} size="sm" label={tm('audit.filters.category')} onchange={onCategory} />
			<Select bind:value={action} options={actionOptions} size="sm" label={tm('audit.filters.action')} onchange={resetPaging} />
			<Select bind:value={account} options={accountOptions} size="sm" label={tm('audit.filters.account')} onchange={resetPaging} />
			<div class="period">
				<span class="label">{tm('audit.filters.period')}</span>
				<Segmented options={periodOptions} bind:value={period} size="sm" label={tm('audit.filters.period')} onchange={resetPaging} />
			</div>
		</div>
	</Panel>

	<Panel title={tm('audit.title')} icon={ClipboardList} subtitle={tm('audit.loaded', { count: visible.length })}>
		<div class="stack">
			<Table
				{columns}
				rows={visible}
				rowKey={(e) => e.id}
				selectable
				selected={detailOpen ? detailId : null}
				onselect={open}
				bind:sortKey
				bind:sortDir
				rowClass={(e) => (e.action === 'auth.login_failed' ? 'error' : e.action === 'console.lua' ? 'warn' : '')}
				caption={tm('audit.table.caption')}
			>
				{#snippet empty()}
					<EmptyState compact title={tm('audit.empty')} description={tm('audit.emptyText')}>
						<Button size="sm" icon={RotateCcw} onclick={resetFilters}>{tm('audit.filters.reset')}</Button>
					</EmptyState>
				{/snippet}
			</Table>

			{#if filtered.length}
				<div class="more">
					{#if hasMore}
						<Button icon={ChevronsDown} {loading} onclick={loadMore}>{tm('audit.loadMore')}</Button>
					{:else}
						<span class="dim">{tm('audit.end')}</span>
					{/if}
				</div>
			{/if}
		</div>
	</Panel>
</div>

<AuditDetail bind:open={detailOpen} entry={detail} onfilter={quickFilter} />

<style>
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
		gap: var(--sp-3);
	}

	.filters {
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: var(--sp-3);
	}

	.grow {
		flex: 1;
		min-width: 220px;
	}

	.period {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}

	.label {
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}

	.account {
		display: inline-flex;
		flex-direction: column;
		line-height: 1.2;
	}

	.account.anon {
		font-style: italic;
		color: var(--c-text-muted);
	}

	.role {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}

	.target {
		display: inline-flex;
		gap: var(--sp-2);
		align-items: baseline;
	}

	.target a {
		color: var(--c-link);
	}

	.details {
		display: inline-block;
		max-width: 360px;
		overflow: hidden;
		font-size: var(--fs-sm);
		white-space: nowrap;
		text-overflow: ellipsis;
		vertical-align: bottom;
		color: var(--c-text-muted);
	}

	.details.lua {
		color: var(--c-warn);
	}

	.more {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--sp-3);
		font-size: var(--fs-sm);
	}
</style>
