<!--
	Joueurs : interrupteur « whitelist active » (`use_server_whitelist`). C'est une option de
	lancement : le changement est effectif au prochain démarrage (PLAN.md §5.7).
-->
<script lang="ts">
	import { Clock, RotateCw } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import ServerControlDialog from '#lib/layout/ServerControlDialog.svelte';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Badge, Button, ConfirmDialog, Toggle, toast } from '#lib/ui/index.ts';
	import { players } from './players.svelte.ts';

	let checked = $state(players.whitelistEnabled);
	let busy = $state(false);
	let confirmOpen = $state(false);
	let restartOpen = $state(false);

	$effect(() => {
		checked = players.whitelistEnabled;
	});

	const canManage = $derived(session.can('players.manage'));
	const count = $derived(players.list('whitelist').length);
	const refused = $derived(server.isRunning ? players.onlineNotWhitelisted : []);

	function onchange(value: boolean) {
		if (value) {
			checked = false;
			confirmOpen = true;
			return;
		}
		void apply(false);
	}

	async function apply(value: boolean) {
		busy = true;
		await players.setWhitelistEnabled(value);
		busy = false;
		toast.success(t(players.whitelistPending || !server.isRunning ? 'mods-joueurs.players.whitelist.nextStart' : 'mods-joueurs.players.whitelist.effective'), {
			title: t(value ? 'mods-joueurs.players.whitelist.enabled' : 'mods-joueurs.players.whitelist.disabled')
		});
	}
</script>

<div class="switch">
	<div class="row">
		<Toggle
			bind:checked
			label={t('mods-joueurs.players.whitelist.toggle')}
			description={t('mods-joueurs.players.whitelist.toggleHint')}
			disabled={!canManage || busy}
			{onchange}
		/>
		<span class="spacer"></span>
		{#if players.whitelistPending}
			<Badge status="warn" icon={Clock}>{t('mods-joueurs.players.whitelist.pending')}</Badge>
			{#if session.can('server.control')}
				<Button size="sm" icon={RotateCw} disabled={!!server.busyJob} onclick={() => (restartOpen = true)}>
					{t('mods-joueurs.players.whitelist.restart')}
				</Button>
			{/if}
		{:else}
			<Badge status={players.whitelistRunning && server.isRunning ? 'ok' : 'neutral'}>
				{t(
					server.isRunning
						? players.whitelistRunning
							? 'mods-joueurs.players.whitelist.runningOn'
							: 'mods-joueurs.players.whitelist.runningOff'
						: 'mods-joueurs.players.whitelist.atNextStart'
				)}
			</Badge>
		{/if}
	</div>
	{#if players.whitelistEnabled && count === 0}
		<Alert kind="error" compact>{t('mods-joueurs.players.whitelist.emptyWarn')}</Alert>
	{/if}
	{#if !players.whitelistEnabled}
		<p class="dim small">{t('mods-joueurs.players.whitelist.offHint')}</p>
	{/if}
</div>

<ConfirmDialog
	bind:open={confirmOpen}
	title={t('mods-joueurs.players.whitelist.confirmTitle')}
	confirmLabel={t('common.actions.enable')}
	variant="confirm"
	onconfirm={() => apply(true)}
>
	<div class="stack tight">
		<p>{t('mods-joueurs.players.whitelist.confirmText', { count })}</p>
		{#if count === 0}
			<Alert kind="error" compact>{t('mods-joueurs.players.whitelist.emptyWarn')}</Alert>
		{/if}
		{#if refused.length}
			<Alert kind="warn" compact title={t('mods-joueurs.players.whitelist.refusedTitle', { count: refused.length })}>
				{refused.join(', ')}
			</Alert>
		{/if}
		<p class="muted small">{t('mods-joueurs.players.whitelist.confirmNote')}</p>
	</div>
</ConfirmDialog>

<ServerControlDialog bind:open={restartOpen} mode="restart" />

<style>
	.switch {
		display: grid;
		gap: var(--sp-2);
		padding: var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
		background: var(--c-frame);
	}

	.row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}

	.small {
		font-size: var(--fs-sm);
		margin: 0;
	}

	.tight {
		gap: var(--sp-2);
	}

	.tight p {
		margin: 0;
	}
</style>
