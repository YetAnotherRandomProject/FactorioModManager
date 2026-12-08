<!--
	Joueurs : une liste (admins, whitelist ou bannis). Recherche, ajout, retrait (un ou plusieurs),
	import d'un fichier Factorio, aperçu du fichier écrit au démarrage. La whitelist porte en plus
	l'interrupteur « whitelist active », effectif au prochain démarrage.
-->
<script lang="ts">
	import { FileJson, FileUp, ListChecks, Plus, Search, Trash2, UserMinus } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import type { PlayerListEntry, PlayerListKind } from '#lib/mock/types.ts';
	import {
		Alert,
		Badge,
		Button,
		Checkbox,
		CodeBlock,
		ConfirmDialog,
		EmptyState,
		IconButton,
		Modal,
		Table,
		TextInput,
		toast
	} from '#lib/ui/index.ts';
	import type { Column } from '#lib/ui/types.ts';
	import ImportDialog from './ImportDialog.svelte';
	import WhitelistSwitch from './WhitelistSwitch.svelte';
	import { players, type Applied } from './players.svelte.ts';

	interface Props {
		kind: PlayerListKind;
		onadd: (name?: string) => void;
	}

	let { kind, onadd }: Props = $props();

	let query = $state('');
	let checked = $state<string[]>([]);
	let sortKey = $state<string | null>('addedAt');
	let sortDir = $state<'asc' | 'desc'>('desc');
	let removeTarget = $state<string[]>([]);
	let removeOpen = $state(false);
	let previewOpen = $state(false);
	let importOpen = $state(false);

	const canManage = $derived(players.canManage(kind));
	const entries = $derived(players.list(kind));
	const visible = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return q ? entries.filter((e) => e.username.toLowerCase().includes(q) || (e.reason ?? '').toLowerCase().includes(q)) : entries;
	});
	const visibleChecked = $derived(visible.filter((e) => checked.includes(e.username)));
	const allChecked = $derived(visible.length > 0 && visibleChecked.length === visible.length);

	function toggle(name: string, on: boolean) {
		checked = on ? [...checked, name] : checked.filter((n) => n !== name);
	}

	function toggleAll(on: boolean) {
		checked = on ? visible.map((e) => e.username) : [];
	}

	function askRemove(names: string[]) {
		removeTarget = names;
		removeOpen = true;
	}

	function appliedText(applied: Applied): string {
		return t(`mods-joueurs.players.applied.${applied}`);
	}

	async function remove() {
		const { count, applied } = await players.remove(kind, removeTarget);
		checked = checked.filter((n) => !removeTarget.includes(n));
		toast.success(appliedText(applied), { title: t(`mods-joueurs.players.removed.${kind}`, { count }) });
	}

	const columns = $derived.by((): Column<PlayerListEntry>[] => {
		const cols: Column<PlayerListEntry>[] = [];
		if (canManage) cols.push({ key: 'check', label: '', cell: checkCell, width: '36px' });
		cols.push({ key: 'username', label: t('common.fields.player'), cell: nameCell, sortable: true, sortValue: (e) => e.username.toLowerCase() });
		if (kind === 'ban') cols.push({ key: 'reason', label: t('common.fields.reason'), value: (e) => e.reason || '—' });
		cols.push(
			{ key: 'lastSeen', label: t('mods-joueurs.players.columns.lastSeen'), cell: seenCell, sortable: true, sortValue: (e) => players.knownPlayer(e.username)?.lastSeen ?? 0, hideOnNarrow: true },
			{ key: 'addedAt', label: t('mods-joueurs.players.columns.added'), cell: addedCell, sortable: true, sortValue: (e) => e.addedAt, width: '170px' }
		);
		if (canManage) cols.push({ key: 'actions', label: '', cell: actionsCell, align: 'right', width: '48px' });
		return cols;
	});
</script>

{#snippet checkCell(e: PlayerListEntry)}
	<Checkbox checked={checked.includes(e.username)} ariaLabel={e.username} onchange={(on) => toggle(e.username, on)} />
{/snippet}

{#snippet nameCell(e: PlayerListEntry)}
	<span class="name">
		<strong>{e.username}</strong>
		{#if server.isRunning && players.isOnline(e.username)}<Badge status="ok" dot>{t('common.status.online')}</Badge>{/if}
		{#if kind !== 'ban' && players.has('ban', e.username)}<Badge status="error">{t('mods-joueurs.players.badges.banned')}</Badge>{/if}
		{#if kind === 'whitelist' && players.isAdmin(e.username)}<Badge status="warn">{t('mods-joueurs.players.badges.admin')}</Badge>{/if}
		{#if !players.knownPlayer(e.username)}<Badge status="neutral">{t('mods-joueurs.players.badges.neverSeen')}</Badge>{/if}
	</span>
{/snippet}

{#snippet seenCell(e: PlayerListEntry)}
	{@const known = players.knownPlayer(e.username)}
	<span class="dim">{known ? formatRelative(known.lastSeen, clock.now) : '—'}</span>
{/snippet}

{#snippet addedCell(e: PlayerListEntry)}
	<span title={formatDate(e.addedAt, 'datetime')}>{formatDate(e.addedAt, 'date')}</span>
	<span class="dim small">{t('mods-joueurs.players.addedBy', { account: e.addedBy })}</span>
{/snippet}

{#snippet actionsCell(e: PlayerListEntry)}
	<IconButton
		icon={UserMinus}
		size="sm"
		label={t(`mods-joueurs.players.removeOne.${kind}`, { player: e.username })}
		onclick={() => askRemove([e.username])}
	/>
{/snippet}

<div class="tab">
	{#if kind === 'whitelist'}
		<WhitelistSwitch />
	{:else if kind === 'admin'}
		<p class="intro muted">{t('mods-joueurs.players.intro.admin')}</p>
	{:else}
		<p class="intro muted">{t('mods-joueurs.players.intro.ban')}</p>
	{/if}

	<div class="toolbar">
		<div class="search">
			<TextInput bind:value={query} icon={Search} size="sm" placeholder={t('mods-joueurs.players.search')} />
		</div>
		<span class="spacer"></span>
		<Button size="sm" variant="ghost" icon={FileJson} onclick={() => (previewOpen = true)}>{t('mods-joueurs.players.actions.preview')}</Button>
		{#if canManage}
			<Button size="sm" icon={FileUp} onclick={() => (importOpen = true)}>{t('common.actions.import')}</Button>
			<Button size="sm" variant={kind === 'ban' ? 'danger' : 'primary'} icon={Plus} onclick={() => onadd()}>
				{t(`mods-joueurs.players.actions.add.${kind}`)}
			</Button>
		{/if}
	</div>

	{#if canManage && visibleChecked.length > 0}
		<div class="bulk">
			<Checkbox checked={allChecked} indeterminate={!allChecked} label={t('mods-joueurs.players.selected', { count: visibleChecked.length })} onchange={toggleAll} />
			<span class="spacer"></span>
			<Button size="sm" variant="danger" icon={Trash2} onclick={() => askRemove(visibleChecked.map((e) => e.username))}>
				{t(`mods-joueurs.players.actions.removeMany.${kind}`, { count: visibleChecked.length })}
			</Button>
		</div>
	{/if}

	<Table {columns} rows={visible} rowKey={(e) => e.username} bind:sortKey bind:sortDir maxHeight="520px" caption={t(`mods-joueurs.players.tabs.${kind}`)}>
		{#snippet empty()}
			{#if entries.length === 0}
				<EmptyState compact icon={ListChecks} title={t(`mods-joueurs.players.empty.${kind}.title`)} description={t(`mods-joueurs.players.empty.${kind}.text`)}>
					{#if canManage}
						<Button size="sm" variant="primary" icon={Plus} onclick={() => onadd()}>{t(`mods-joueurs.players.actions.add.${kind}`)}</Button>
					{/if}
				</EmptyState>
			{:else}
				<EmptyState compact icon={Search} title={t('mods-joueurs.players.noMatch', { query })}>
					<Button size="sm" onclick={() => (query = '')}>{t('common.actions.clear')}</Button>
					{#if canManage && query.trim()}
						<Button size="sm" variant="primary" icon={Plus} onclick={() => onadd(query.trim())}>
							{t(`mods-joueurs.players.actions.addNamed.${kind}`, { player: query.trim() })}
						</Button>
					{/if}
				</EmptyState>
			{/if}
		{/snippet}
	</Table>
</div>

<ConfirmDialog
	bind:open={removeOpen}
	title={t(`mods-joueurs.players.confirmRemove.${kind}.title`, { count: removeTarget.length })}
	confirmLabel={t(`mods-joueurs.players.confirmRemove.${kind}.confirm`)}
	variant={kind === 'ban' ? 'primary' : 'danger'}
	onconfirm={remove}
>
	<div class="stack tight">
		<p><strong>{removeTarget.join(', ')}</strong></p>
		<p class="muted">{t(`mods-joueurs.players.confirmRemove.${kind}.text`)}</p>
		<p class="dim small">{appliedText(server.isRunning ? 'rcon' : 'next_start')}</p>
		{#if server.isRunning}
			<code class="cmd">{removeTarget.map((n) => players.command(kind, 'remove', n)).join('\n')}</code>
		{/if}
	</div>
</ConfirmDialog>

<Modal bind:open={previewOpen} title={t('mods-joueurs.players.preview.title', { file: players.fileName(kind) })} icon={FileJson} size="md">
	<div class="stack">
		<p class="muted">{t('mods-joueurs.players.preview.text')}</p>
		{#if kind === 'whitelist' && !players.whitelistEnabled}
			<Alert kind="info" compact>{t('mods-joueurs.players.preview.whitelistOff')}</Alert>
		{/if}
		<CodeBlock code={players.fileContent(kind)} title={players.fileName(kind)} maxHeight="360px" />
	</div>
	{#snippet footer()}
		<span class="spacer"></span>
		<Button onclick={() => (previewOpen = false)}>{t('common.actions.close')}</Button>
	{/snippet}
</Modal>

<ImportDialog bind:open={importOpen} {kind} />

<style>
	.tab {
		display: flex;
		flex-direction: column;
	}

	.intro {
		margin: 0;
		padding: var(--sp-2) var(--sp-3);
		font-size: var(--fs-sm);
		border-bottom: 1px solid var(--c-divider);
	}

	.toolbar,
	.bulk {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
		align-items: center;
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
		background: var(--c-frame);
	}

	.bulk {
		background: var(--c-row-selected);
	}

	.search {
		flex: 1 1 200px;
		max-width: 300px;
	}

	.name {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-2);
	}

	.small {
		font-size: var(--fs-xs);
		margin-left: var(--sp-1);
	}

	.tight {
		gap: var(--sp-2);
	}

	.tight p {
		margin: 0;
	}

	.cmd {
		display: block;
		white-space: pre;
		font-family: var(--font-mono);
		font-size: var(--fs-sm);
		padding: var(--sp-2);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
	}
</style>
