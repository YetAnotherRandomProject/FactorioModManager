<!--
	Écran 12 : joueurs (PLAN.md §6.2, §5.7). Onglets Admins (réservé au rôle admin), Whitelist
	(interrupteur « effectif au prochain démarrage »), Bannis, et historique des connexions.
	Les listes sont globales au serveur ; partie en cours : commandes RCON, sinon écrites au
	prochain démarrage.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { Ban, History, ListChecks, Shield, ShieldCheck, Users } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatRelative, t } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { LAST_RECONCILIATION } from '#lib/mock/mods-joueurs.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { PlayerListKind } from '#lib/mock/types.ts';
	import { Alert, Button, PageHeader, Panel, StatTile, Tabs } from '#lib/ui/index.ts';
	import type { TabItem } from '#lib/ui/types.ts';
	import AddPlayerDialog from './AddPlayerDialog.svelte';
	import HistoryTab from './HistoryTab.svelte';
	import ListTab from './ListTab.svelte';
	import OnlinePanel from './OnlinePanel.svelte';
	import { players } from './players.svelte.ts';

	let active = $state('whitelist');
	let reconciliationOpen = $state(true);

	let addOpen = $state(false);
	let addKind = $state<PlayerListKind>('whitelist');
	let addName = $state('');

	const canAdmins = $derived(session.can('players.admins'));

	const tabs = $derived<TabItem[]>([
		{ id: 'admin', label: t('mods-joueurs.players.tabs.admin'), icon: Shield, badge: canAdmins ? players.list('admin').length : undefined, disabled: !canAdmins },
		{ id: 'whitelist', label: t('mods-joueurs.players.tabs.whitelist'), icon: ListChecks, badge: players.list('whitelist').length },
		{ id: 'ban', label: t('mods-joueurs.players.tabs.ban'), icon: Ban, badge: players.list('ban').length },
		{ id: 'history', label: t('mods-joueurs.players.tabs.history'), icon: History }
	]);

	$effect(() => {
		if (active === 'admin' && !canAdmins) active = 'whitelist';
	});

	function openAdd(kind: PlayerListKind, name = '') {
		addKind = kind;
		addName = name;
		addOpen = true;
	}

	const conflict = mode.live ? undefined : LAST_RECONCILIATION.conflicts[0];
</script>

<svelte:head><title>{t('mods-joueurs.players.title')} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={t('mods-joueurs.players.title')} description={t('mods-joueurs.players.description')} icon={Users} />

	<div class="tiles">
		<StatTile
			label={t('mods-joueurs.players.tiles.online')}
			icon={Users}
			value={server.isRunning ? String(server.online.length) : '—'}
			unit={t('mods-joueurs.players.tiles.onlineOf', { max: SERVER.maxPlayers || t('partie-headless-copies.newGame.server.unlimited') })}
			hint={server.isRunning ? (server.activeSave?.name ?? '') : t('common.status.stopped')}
		/>
		<StatTile
			label={t('mods-joueurs.players.tiles.known')}
			icon={History}
			value={String(players.known.length)}
			hint={t('mods-joueurs.players.tiles.knownHint', { count: players.sessions.length })}
		/>
		<StatTile
			label={t('mods-joueurs.players.tiles.whitelist')}
			icon={ListChecks}
			value={String(players.list('whitelist').length)}
			status={players.whitelistEnabled ? 'ok' : undefined}
			hint={t(players.whitelistEnabled ? 'mods-joueurs.players.tiles.whitelistOn' : 'mods-joueurs.players.tiles.whitelistOff')}
		/>
		<StatTile
			label={t('mods-joueurs.players.tiles.bans')}
			icon={Ban}
			value={String(players.list('ban').length)}
			hint={t('mods-joueurs.players.tiles.bansHint')}
		/>
		{#if canAdmins}
			<StatTile
				label={t('mods-joueurs.players.tiles.admins')}
				icon={ShieldCheck}
				value={String(players.list('admin').length)}
				hint={t('mods-joueurs.players.tiles.adminsHint')}
			/>
		{/if}
	</div>

	{#if server.isRunning}
		<Alert kind="info" compact>{t('mods-joueurs.players.mode.running', { save: server.activeSave?.name ?? '' })}</Alert>
	{:else}
		<Alert kind="info" compact>{t('mods-joueurs.players.mode.stopped')}</Alert>
	{/if}

	{#if reconciliationOpen && conflict}
		<Alert
			kind="warn"
			compact
			title={t('mods-joueurs.players.reconciliation.title', { when: formatRelative(LAST_RECONCILIATION.at, clock.now) })}
			dismissible
			ondismiss={() => (reconciliationOpen = false)}
		>
			{t('mods-joueurs.players.reconciliation.conflict', {
				player: conflict.username,
				list: t(`mods-joueurs.players.kinds.${conflict.kind}`),
				kept: t(`mods-joueurs.players.reconciliation.kept.${conflict.kept}`)
			})}
			{#snippet actions()}
				<Button size="sm" variant="ghost" href="/audit">{t('mods-joueurs.players.reconciliation.audit')}</Button>
			{/snippet}
		</Alert>
	{/if}

	<div class="layout">
		<Panel inset>
			<Tabs {tabs} bind:active label={t('mods-joueurs.players.title')}>
				{#snippet children(id)}
					{#if id === 'admin' && canAdmins}
						<ListTab kind="admin" onadd={(name) => openAdd('admin', name)} />
					{:else if id === 'whitelist'}
						<ListTab kind="whitelist" onadd={(name) => openAdd('whitelist', name)} />
					{:else if id === 'ban'}
						<ListTab kind="ban" onadd={(name) => openAdd('ban', name)} />
					{:else if id === 'history'}
						<HistoryTab onadd={openAdd} />
					{/if}
				{/snippet}
			</Tabs>
			{#if !canAdmins}
				<p class="dim note">{t('mods-joueurs.players.adminsReserved')}</p>
			{/if}
		</Panel>

		<OnlinePanel onadd={openAdd} />
	</div>
</div>

<AddPlayerDialog bind:open={addOpen} kind={addKind} initialName={addName} />

<style>
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: var(--sp-3);
	}

	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1.8fr) minmax(300px, 1fr);
		gap: var(--sp-4);
		align-items: start;
	}

	.note {
		margin: 0;
		padding: var(--sp-2) var(--sp-3);
		font-size: var(--fs-sm);
		border-top: 1px solid var(--c-divider);
	}

	@media (max-width: 1200px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
</style>
