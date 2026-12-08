<!--
	Joueurs : connectés à la partie en cours, avec expulsion, bannissement, ajout à la whitelist
	et promotion (rôle admin).
-->
<script lang="ts">
	import { Ban, DoorOpen, ListChecks, Shield, ShieldOff, Users } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDuration, t } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { PlayerListKind } from '#lib/mock/types.ts';
	import { Badge, Button, EmptyState, Menu, Modal, Panel, StatusDot, TextInput, toast } from '#lib/ui/index.ts';
	import type { MenuItem } from '#lib/ui/types.ts';
	import { players } from './players.svelte.ts';

	interface Props {
		onadd: (kind: PlayerListKind, name?: string) => void;
	}

	let { onadd }: Props = $props();

	let kickTarget = $state<string | null>(null);
	let kickOpen = $state(false);
	let kickReason = $state('');

	const list = $derived([...server.online].sort((a, b) => a.joinedAt - b.joinedAt));
	const canManage = $derived(session.can('players.manage'));
	const canAdmins = $derived(session.can('players.admins'));

	function items(username: string): MenuItem[] {
		const out: MenuItem[] = [
			{ label: t('mods-joueurs.players.online.kick'), icon: DoorOpen, onclick: () => askKick(username) }
		];
		if (!players.has('whitelist', username)) {
			out.push({ label: t('mods-joueurs.players.online.whitelist'), icon: ListChecks, onclick: () => void quickAdd('whitelist', username) });
		}
		if (canAdmins) {
			out.push(
				players.isAdmin(username)
					? { label: t('mods-joueurs.players.online.demote'), icon: ShieldOff, onclick: () => void demote(username) }
					: { label: t('mods-joueurs.players.online.promote'), icon: Shield, onclick: () => void quickAdd('admin', username) }
			);
		}
		out.push({ label: t('mods-joueurs.players.online.ban'), icon: Ban, danger: true, separator: true, onclick: () => onadd('ban', username) });
		return out;
	}

	function askKick(username: string) {
		kickTarget = username;
		kickReason = '';
		kickOpen = true;
	}

	function kick(event?: SubmitEvent) {
		event?.preventDefault();
		if (!kickTarget) return;
		server.kick(kickTarget, kickReason.trim());
		toast.success(t('mods-joueurs.players.online.kicked', { player: kickTarget }));
		kickOpen = false;
	}

	async function quickAdd(kind: PlayerListKind, username: string) {
		const result = await players.add(kind, username);
		if (result.ok) {
			toast.success(t(`mods-joueurs.players.applied.${result.applied}`), { title: t(`mods-joueurs.players.added.${kind}`, { player: username }) });
		} else {
			toast.error(t(`mods-joueurs.players.errors.${result.error}`, { player: username, list: t(`mods-joueurs.players.kinds.${kind}`) }));
		}
	}

	async function demote(username: string) {
		const { applied } = await players.remove('admin', [username]);
		toast.success(t(`mods-joueurs.players.applied.${applied}`), { title: t('mods-joueurs.players.removed.admin', { count: 1 }) });
	}
</script>

<Panel title={t('mods-joueurs.players.online.title')} icon={Users} inset>
	{#snippet actions()}
		<Badge status={server.isRunning && list.length ? 'ok' : 'neutral'}>{server.isRunning ? list.length : 0} / {SERVER.maxPlayers || t('partie-headless-copies.newGame.server.unlimited')}</Badge>
	{/snippet}
	{#if !server.isRunning}
		<EmptyState compact icon={Users} title={t('mods-joueurs.players.online.stopped')} description={t('mods-joueurs.players.online.stoppedText')} />
	{:else if list.length === 0}
		<EmptyState compact icon={Users} title={t('mods-joueurs.players.online.empty')} />
	{:else}
		<ul class="list" role="list">
			{#each list as player (player.username)}
				<li class="player">
					<StatusDot status="ok" size={8} />
					<span class="name">{player.username}</span>
					{#if players.isAdmin(player.username)}<Badge status="warn">{t('mods-joueurs.players.badges.admin')}</Badge>{/if}
					{#if players.whitelistRunning && !players.has('whitelist', player.username)}
						<Badge status="error">{t('mods-joueurs.players.badges.notWhitelisted')}</Badge>
					{/if}
					<span class="since num">{formatDuration((clock.now - player.joinedAt) / 1000)}</span>
					{#if canManage}
						<Menu size="sm" ariaLabel={t('mods-joueurs.players.online.actions', { player: player.username })} items={items(player.username)} />
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
	{#snippet footer()}
		<span class="dim small">{t('mods-joueurs.players.online.footer')}</span>
	{/snippet}
</Panel>

<Modal bind:open={kickOpen} title={t('mods-joueurs.players.online.kickTitle', { player: kickTarget ?? '' })} icon={DoorOpen} size="sm">
	<form id="kick-form" class="stack" onsubmit={kick}>
		<p class="muted">{t('mods-joueurs.players.online.kickText')}</p>
		<TextInput bind:value={kickReason} label={t('common.fields.reason')} optional maxlength={200} />
	</form>
	{#snippet footer()}
		<span class="spacer"></span>
		<Button variant="ghost" onclick={() => (kickOpen = false)}>{t('common.actions.cancel')}</Button>
		<Button type="submit" form="kick-form" variant="danger" icon={DoorOpen}>{t('mods-joueurs.players.online.kick')}</Button>
	{/snippet}
</Modal>

<style>
	.list {
		margin: 0;
		padding: 0;
	}

	.player {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		min-height: var(--row-h);
		padding: 0 var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
	}

	.player:nth-child(odd) {
		background: var(--c-row-alt);
	}

	.name {
		font-weight: 600;
	}

	.since {
		margin-left: auto;
		color: var(--c-text-muted);
		font-size: var(--fs-sm);
	}

	.small {
		font-size: var(--fs-sm);
	}
</style>
