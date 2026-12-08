<!-- Tableau de bord : joueurs connectés, avec expulsion et bannissement rapides. -->
<script lang="ts">
	import { Ban, DoorOpen, Users } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDuration, t } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Badge, Button, EmptyState, Menu, Modal, Panel, StatusDot, TextInput, toast } from '#lib/ui/index.ts';

	let action = $state<{ kind: 'kick' | 'ban'; player: string } | null>(null);
	let reason = $state('');
	let open = $state(false);

	const players = $derived([...server.online].sort((a, b) => a.joinedAt - b.joinedAt));
	const canManage = $derived(session.can('players.manage'));

	function ask(kind: 'kick' | 'ban', player: string) {
		action = { kind, player };
		reason = '';
		open = true;
	}

	function confirm() {
		if (!action) return;
		const { kind, player } = action;
		if (kind === 'kick') server.kick(player, reason);
		else server.ban(player, reason);
		toast.success(t(kind === 'kick' ? 'dashboard.players.kicked' : 'dashboard.players.banned', { player }));
		open = false;
	}
</script>

<Panel title={t('dashboard.players.title')} icon={Users} inset>
	{#snippet actions()}
		<Badge status={players.length ? 'ok' : 'neutral'}>{players.length} / {SERVER.maxPlayers || t('partie-headless-copies.newGame.server.unlimited')}</Badge>
		<Button size="sm" variant="ghost" href="/players">{t('dashboard.players.manage')}</Button>
	{/snippet}
	{#if !server.isRunning}
		<EmptyState compact icon={Users} title={t('dashboard.players.stopped')} />
	{:else if players.length === 0}
		<EmptyState compact icon={Users} title={t('dashboard.players.empty')} />
	{:else}
		<ul class="list" role="list">
			{#each players as player (player.username)}
				<li class="player">
					<StatusDot status="ok" size={8} />
					<span class="name">{player.username}</span>
					{#if player.admin}<Badge status="warn">{t('dashboard.players.admin')}</Badge>{/if}
					<span class="since num">
						{t('dashboard.players.connectedFor', { duration: formatDuration((clock.now - player.joinedAt) / 1000) })}
					</span>
					{#if canManage}
						<Menu
							size="sm"
							ariaLabel={t('dashboard.players.actions', { player: player.username })}
							items={[
								{ label: t('dashboard.players.kick'), icon: DoorOpen, onclick: () => ask('kick', player.username) },
								{ label: t('dashboard.players.ban'), icon: Ban, danger: true, onclick: () => ask('ban', player.username) }
							]}
						/>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</Panel>

<Modal
	bind:open
	size="sm"
	tone={action?.kind === 'ban' ? 'danger' : 'default'}
	icon={action?.kind === 'ban' ? Ban : DoorOpen}
	title={action ? t(action.kind === 'kick' ? 'dashboard.players.kickTitle' : 'dashboard.players.banTitle', { player: action.player }) : ''}
>
	<div class="stack">
		<p>{t(action?.kind === 'ban' ? 'dashboard.players.banText' : 'dashboard.players.kickText')}</p>
		<TextInput label={t('dashboard.players.reason')} placeholder={t('dashboard.players.reasonPlaceholder')} bind:value={reason} maxlength={200} />
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="danger" icon={action?.kind === 'ban' ? Ban : DoorOpen} onclick={confirm}>
			{t(action?.kind === 'ban' ? 'dashboard.players.ban' : 'dashboard.players.kick')}
		</Button>
	{/snippet}
</Modal>

<style>
	.list {
		margin: 0;
		padding: var(--sp-1) 0;
	}

	.player {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		min-height: var(--row-h);
		padding: var(--sp-1) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
	}

	.player:nth-child(odd) {
		background: var(--c-row-alt);
	}

	.name {
		font-weight: 700;
	}

	.since {
		margin-left: auto;
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}
</style>
