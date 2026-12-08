<!--
	Joueurs : historique des connexions (`player_sessions`, alimenté par les lignes JOIN / LEAVE)
	et joueurs connus, avec filtre par save, recherche et pagination.
-->
<script lang="ts">
	import { Ban, History, ListChecks, Search, Shield } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatDuration, formatRelative, t } from '#lib/i18n/index.ts';
	import { SAVES, saveById } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { KnownPlayer, PlayerListKind } from '#lib/mock/types.ts';
	import { Badge, Button, EmptyState, Menu, Pagination, Segmented, Select, Table, TextInput } from '#lib/ui/index.ts';
	import type { Column, MenuItem } from '#lib/ui/types.ts';
	import { players } from './players.svelte.ts';

	interface Props {
		onadd: (kind: PlayerListKind, name?: string) => void;
	}

	let { onadd }: Props = $props();

	type View = 'sessions' | 'known';

	interface Row {
		id: number | string;
		username: string;
		saveId: string;
		joinedAt: number;
		leftAt: number | null;
		online: boolean;
	}

	let view = $state<View>('sessions');
	let saveFilter = $state('all');
	let query = $state('');
	let page = $state(1);
	let pageSize = $state(15);
	let sortKey = $state<string | null>('joinedAt');
	let sortDir = $state<'asc' | 'desc'>('desc');
	let knownSortKey = $state<string | null>('lastSeen');
	let knownSortDir = $state<'asc' | 'desc'>('desc');

	const canManage = $derived(session.can('players.manage'));
	const canAdmins = $derived(session.can('players.admins'));

	/** Sessions enregistrées, plus les connexions en cours que la simulation a ajoutées. */
	const rows = $derived.by((): Row[] => {
		const out: Row[] = players.sessions.map((s) => ({
			id: s.id,
			username: s.username,
			saveId: s.saveId,
			joinedAt: s.joinedAt,
			leftAt: s.leftAt,
			online: s.leftAt === null && server.isRunning && players.isOnline(s.username)
		}));
		if (server.isRunning && server.activeSaveId) {
			for (const p of server.online) {
				if (!out.some((r) => r.online && r.username === p.username)) {
					out.push({ id: `live-${p.username}`, username: p.username, saveId: server.activeSaveId, joinedAt: p.joinedAt, leftAt: null, online: true });
				}
			}
		}
		return out;
	});

	const saveOptions = $derived([
		{ value: 'all', label: t('mods-joueurs.players.history.allSaves') },
		...SAVES.filter((s) => rows.some((r) => r.saveId === s.id)).map((s) => ({ value: s.id, label: s.name }))
	]);

	const filtered = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return rows.filter((r) => (saveFilter === 'all' || r.saveId === saveFilter) && (!q || r.username.toLowerCase().includes(q)));
	});

	const sortedRows = $derived.by(() => {
		const dir = sortDir === 'asc' ? 1 : -1;
		const key = sortKey ?? 'joinedAt';
		const value = (r: Row): string | number =>
			key === 'username' ? r.username.toLowerCase() : key === 'duration' ? duration(r) : key === 'save' ? (saveById(r.saveId)?.name ?? '') : r.joinedAt;
		return [...filtered].sort((a, b) => (value(a) > value(b) ? dir : value(a) < value(b) ? -dir : 0));
	});

	const pageRows = $derived(sortedRows.slice((page - 1) * pageSize, page * pageSize));

	$effect(() => {
		// Revenir à la première page quand le filtre change.
		void saveFilter;
		void query;
		page = 1;
	});

	const knownRows = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return players.known.filter((p) => !q || p.username.toLowerCase().includes(q));
	});

	function duration(r: Row): number {
		return ((r.leftAt ?? clock.now) - r.joinedAt) / 1000;
	}

	const viewOptions = $derived([
		{ value: 'sessions' as View, label: t('mods-joueurs.players.history.sessions'), count: filtered.length },
		{ value: 'known' as View, label: t('mods-joueurs.players.history.known'), count: players.known.length }
	]);

	// Le tri est fait ici (avant pagination) : les colonnes ne déclarent pas de valeur de tri propre.
	const sessionColumns = $derived<Column<Row>[]>([
		{ key: 'username', label: t('common.fields.player'), cell: sessionPlayer, sortable: true, sortValue: () => 0 },
		{ key: 'save', label: t('common.fields.save'), cell: sessionSave, sortable: true, sortValue: () => 0, hideOnNarrow: true },
		{ key: 'joinedAt', label: t('mods-joueurs.players.history.joined'), cell: sessionJoined, sortable: true, sortValue: () => 0, width: '170px' },
		{ key: 'leftAt', label: t('mods-joueurs.players.history.left'), cell: sessionLeft, width: '130px' },
		{ key: 'duration', label: t('common.fields.duration'), cell: sessionDuration, sortable: true, sortValue: () => 0, align: 'right', width: '110px' }
	]);

	const knownColumns = $derived.by((): Column<KnownPlayer>[] => {
		const cols: Column<KnownPlayer>[] = [
			{ key: 'username', label: t('common.fields.player'), cell: knownPlayer, sortable: true, sortValue: (p) => p.username.toLowerCase() },
			{ key: 'firstSeen', label: t('mods-joueurs.players.history.firstSeen'), value: (p) => formatDate(p.firstSeen, 'date'), sortable: true, sortValue: (p) => p.firstSeen, hideOnNarrow: true },
			{ key: 'lastSeen', label: t('mods-joueurs.players.columns.lastSeen'), cell: knownLastSeen, sortable: true, sortValue: (p) => (players.isOnline(p.username) ? clock.now : p.lastSeen) },
			{ key: 'playTimeS', label: t('mods-joueurs.players.history.playTime'), value: (p) => formatDuration(p.playTimeS, 1), sortable: true, align: 'right' },
			{ key: 'sessions', label: t('mods-joueurs.players.history.sessionCount'), sortable: true, align: 'right', width: '90px' }
		];
		if (canManage) cols.push({ key: 'actions', label: '', cell: knownActions, align: 'right', width: '48px' });
		return cols;
	});

	function knownItems(username: string): MenuItem[] {
		const out: MenuItem[] = [];
		if (!players.has('whitelist', username)) out.push({ label: t('mods-joueurs.players.actions.add.whitelist'), icon: ListChecks, onclick: () => onadd('whitelist', username) });
		if (canAdmins && !players.isAdmin(username)) out.push({ label: t('mods-joueurs.players.actions.add.admin'), icon: Shield, onclick: () => onadd('admin', username) });
		if (!players.has('ban', username)) out.push({ label: t('mods-joueurs.players.actions.add.ban'), icon: Ban, danger: true, separator: out.length > 0, onclick: () => onadd('ban', username) });
		return out;
	}
</script>

{#snippet listBadges(username: string)}
	{#if players.isAdmin(username)}<Badge status="warn">{t('mods-joueurs.players.badges.admin')}</Badge>{/if}
	{#if players.has('whitelist', username)}<Badge status="info">{t('mods-joueurs.players.badges.whitelisted')}</Badge>{/if}
	{#if players.has('ban', username)}<Badge status="error">{t('mods-joueurs.players.badges.banned')}</Badge>{/if}
{/snippet}

{#snippet sessionPlayer(r: Row)}
	<span class="name"><strong>{r.username}</strong>{@render listBadges(r.username)}</span>
{/snippet}

{#snippet sessionSave(r: Row)}
	{@const save = saveById(r.saveId)}
	{#if save}<a href="/saves/{save.slug}">{save.name}</a>{:else}<span class="dim">—</span>{/if}
{/snippet}

{#snippet sessionJoined(r: Row)}
	<span title={formatDate(r.joinedAt, 'datetime')}>{formatDate(r.joinedAt, 'datetime')}</span>
{/snippet}

{#snippet sessionLeft(r: Row)}
	{#if r.online}
		<Badge status="ok" dot>{t('common.status.online')}</Badge>
	{:else if r.leftAt === null}
		<span class="dim" title={t('mods-joueurs.players.history.leftUnknownHint')}>{t('mods-joueurs.players.history.leftUnknown')}</span>
	{:else}
		<span class="dim">{formatDate(r.leftAt, 'time')}</span>
	{/if}
{/snippet}

{#snippet sessionDuration(r: Row)}
	{#if r.leftAt === null && !r.online}
		<span class="dim">—</span>
	{:else}
		<span class="num">{formatDuration(duration(r))}</span>
	{/if}
{/snippet}

{#snippet knownPlayer(p: KnownPlayer)}
	<span class="name"><strong>{p.username}</strong>{@render listBadges(p.username)}</span>
{/snippet}

{#snippet knownLastSeen(p: KnownPlayer)}
	{#if server.isRunning && players.isOnline(p.username)}
		<Badge status="ok" dot>{t('common.status.online')}</Badge>
	{:else}
		<span title={formatDate(p.lastSeen, 'datetime')}>{formatRelative(p.lastSeen, clock.now)}</span>
	{/if}
{/snippet}

{#snippet knownActions(p: KnownPlayer)}
	{@const menu = knownItems(p.username)}
	{#if menu.length}
		<Menu size="sm" ariaLabel={t('mods-joueurs.players.online.actions', { player: p.username })} items={menu} />
	{/if}
{/snippet}

<div class="tab">
	<div class="toolbar">
		<Segmented options={viewOptions} bind:value={view} size="sm" label={t('mods-joueurs.players.tabs.history')} />
		<div class="search">
			<TextInput bind:value={query} icon={Search} size="sm" placeholder={t('mods-joueurs.players.search')} />
		</div>
		{#if view === 'sessions'}
			<Select bind:value={saveFilter} options={saveOptions} size="sm" label={t('common.fields.save')} inline />
		{/if}
	</div>

	{#if view === 'sessions'}
		<Table columns={sessionColumns} rows={pageRows} rowKey={(r) => r.id} bind:sortKey bind:sortDir caption={t('mods-joueurs.players.history.sessions')}>
			{#snippet empty()}
				<EmptyState compact icon={History} title={t('mods-joueurs.players.history.empty')}>
					{#if query || saveFilter !== 'all'}
						<Button size="sm" onclick={() => ((query = ''), (saveFilter = 'all'))}>{t('common.actions.reset')}</Button>
					{/if}
				</EmptyState>
			{/snippet}
		</Table>
		{#if filtered.length > pageSize}
			<div class="pager">
				<Pagination bind:page bind:pageSize total={filtered.length} pageSizes={[15, 30, 60]} />
			</div>
		{/if}
		<p class="dim note">{t('mods-joueurs.players.history.note')}</p>
	{:else}
		<Table columns={knownColumns} rows={knownRows} rowKey={(p) => p.username} bind:sortKey={knownSortKey} bind:sortDir={knownSortDir} maxHeight="520px" caption={t('mods-joueurs.players.history.known')}>
			{#snippet empty()}
				<EmptyState compact icon={Search} title={t('mods-joueurs.players.noMatch', { query })} />
			{/snippet}
		</Table>
	{/if}
</div>

<style>
	.tab {
		display: flex;
		flex-direction: column;
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-3);
		align-items: center;
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
		background: var(--c-frame);
	}

	.search {
		flex: 1 1 180px;
		max-width: 260px;
	}

	.name {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-2);
	}

	.pager {
		padding: var(--sp-2) var(--sp-3);
		border-top: 1px solid var(--c-divider);
	}

	.note {
		margin: 0;
		padding: var(--sp-2) var(--sp-3);
		font-size: var(--fs-sm);
		border-top: 1px solid var(--c-divider);
	}
</style>
