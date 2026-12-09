<!--
	Barre supérieure : état du serveur toujours visible (pastille, partie en cours, version,
	bouton rapide), langue, mode compact et compte connecté.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { goto } from '$app/navigation';
	import { LogOut, Menu as MenuIcon, Play, Rows3, Rows4, Share2, Square, UserRound } from '@lucide/svelte';
	import { formatDuration, i18n, setLocale, t, type Locale } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { ROLES, session } from '#lib/mock/session.svelte.ts';
	import type { Role } from '#lib/mock/types.ts';
	import { Badge, Button, IconButton, Menu, Segmented, StatusDot, Tooltip, toast } from '#lib/ui/index.ts';
	import type { Status } from '#lib/ui/types.ts';
	import { prefs } from './prefs.svelte.ts';
	import ServerControlDialog from './ServerControlDialog.svelte';
	import StartDialog from './StartDialog.svelte';
	import { startPicker } from './startPicker.svelte.ts';

	interface Props {
		navOpen?: boolean;
	}

	let { navOpen = $bindable(false) }: Props = $props();

	let stopOpen = $state(false);

	const stateStatus: Record<typeof server.state, Status> = {
		running: 'ok',
		saving: 'info',
		starting: 'warn',
		stopping: 'warn',
		stopped: 'neutral',
		crashed: 'error'
	};

	const transient = $derived(['starting', 'stopping', 'saving'].includes(server.state));
	const busy = $derived(server.busyJob);
	const canControl = $derived(session.can('server.control'));

	function quickStart() {
		startPicker.open = true;
	}

	function logout() {
		const name = session.account?.username;
		session.logout();
		toast.info(t('auth.login.loggedOut'), { title: name });
		goto('/login');
	}

	function changeRole(role: Role) {
		session.setRole(role);
	}
</script>

<header class="topbar">
	<button class="burger" onclick={() => (navOpen = !navOpen)} aria-label={t('nav.topbar.toggleMenu')} aria-expanded={navOpen}>
		<MenuIcon size={20} />
	</button>
	<a class="brand" href="/">
		<span class="logo" aria-hidden="true"></span>
		<span class="brand-text">{t('common.app.name')}</span>
	</a>

	<div class="server">
		<div class="state">
			<StatusDot status={stateStatus[server.state]} pulse={transient} size={11} />
			<span class="state-label">{t(`common.status.${server.state}`)}</span>
		</div>
		<span class="sep" aria-hidden="true"></span>
		<div class="save">
			{#if server.activeSave}
				<a href="/saves/{server.activeSave.id}" class="save-name">{server.activeSave.name}</a>
				<span class="meta">
					{t('nav.topbar.gameVersion', { version: server.installVersion })}
					{#if server.isRunning}· {t('nav.topbar.uptime', { duration: formatDuration(server.uptimeS) })}{/if}
				</span>
			{:else}
				<span class="meta">{t('nav.topbar.noActiveSave')}</span>
			{/if}
		</div>
		{#if server.distributed}
			<Tooltip text={t('nav.topbar.distributedHint')} placement="bottom">
				<Badge status="ok" icon={Share2}>{t('nav.topbar.distributed')}</Badge>
			</Tooltip>
		{/if}
		{#if server.countdown !== null}
			<Badge status="warn" solid>{t('dashboard.control.countdown', { seconds: server.countdown })}</Badge>
		{:else if busy}
			<Badge status="info">{t('nav.topbar.busyJob', { job: t(`common.jobKind.${busy.kind}`) })}</Badge>
		{/if}
		{#if canControl}
			{#if server.state === 'running'}
				<Button size="sm" variant="danger" icon={Square} disabled={!!busy} onclick={() => (stopOpen = true)} title={t('nav.topbar.quickStop')}>
					{t('common.actions.stop')}
				</Button>
			{:else if server.state === 'stopped' || server.state === 'crashed'}
				<Button size="sm" variant="confirm" icon={Play} disabled={!!busy} onclick={quickStart} title={t('nav.topbar.quickStart')}>
					{t('common.actions.start')}
				</Button>
			{/if}
		{/if}
	</div>

	<div class="tools">
		<Segmented
			size="sm"
			label={t('nav.topbar.language')}
			value={i18n.locale}
			options={[
				{ value: 'fr' as Locale, label: 'FR' },
				{ value: 'en' as Locale, label: 'EN' }
			]}
			onchange={(locale) => setLocale(locale)}
		/>
		<IconButton
			icon={prefs.density === 'compact' ? Rows4 : Rows3}
			label={t('nav.topbar.density')}
			pressed={prefs.density === 'compact'}
			size="sm"
			onclick={() => prefs.toggleDensity()}
		/>
		{#if session.account}
			<Menu label={session.account.username} icon={UserRound} variant="ghost" size="sm">
				{#snippet children(close)}
					<div class="account">
						<p class="muted">{t('nav.topbar.signedInAs', { name: session.account?.username ?? '' })}</p>
						<Badge status="info">{t(`common.roles.${session.role}`)}</Badge>
						{#if !mode.live}
							<p class="demo-label">{t('nav.topbar.demoRole')}</p>
							<div class="roles">
								{#each ROLES as role (role)}
									<Button size="sm" variant={session.role === role ? 'primary' : 'default'} onclick={() => changeRole(role)}>
										{t(`common.roles.${role}`)}
									</Button>
								{/each}
							</div>
						{/if}
						<hr />
						<Button
							variant="ghost"
							icon={LogOut}
							full
							onclick={() => {
								close();
								logout();
							}}>{t('common.actions.logout')}</Button
						>
					</div>
				{/snippet}
			</Menu>
		{/if}
	</div>
</header>

<ServerControlDialog bind:open={stopOpen} mode="stop" />
<StartDialog />

<style>
	.topbar {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		height: var(--topbar-h);
		padding: 0 var(--sp-4);
		background: linear-gradient(180deg, #3a393a, var(--c-frame));
		box-shadow:
			inset 0 -1px 0 #000,
			inset 0 -2px 0 rgba(255, 255, 255, 0.04),
			0 2px 6px rgba(0, 0, 0, 0.45);
		position: relative;
		z-index: var(--z-sticky);
	}

	.burger {
		display: none;
		color: var(--c-text);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		width: calc(var(--sidebar-w) - var(--sp-4) * 2);
		color: var(--c-heading);
		font-weight: 700;
		font-size: var(--fs-lg);
		white-space: nowrap;
	}

	.brand:hover {
		text-decoration: none;
	}

	/* engrenage stylisé en CSS pur */
	.logo {
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background:
			radial-gradient(circle, var(--c-frame) 0 4px, transparent 4.5px),
			radial-gradient(circle, var(--c-orange) 0 8px, transparent 8.5px),
			conic-gradient(var(--c-orange) 0 10%, transparent 10% 20%, var(--c-orange) 20% 30%, transparent 30% 40%, var(--c-orange) 40% 50%, transparent 50% 60%, var(--c-orange) 60% 70%, transparent 70% 80%, var(--c-orange) 80% 90%, transparent 90%);
		filter: drop-shadow(0 1px 0 #000);
	}

	.server {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		flex: 1;
		min-width: 0;
		height: calc(var(--topbar-h) - 12px);
		padding: 0 var(--sp-4);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.state {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		font-weight: 700;
		white-space: nowrap;
	}

	.sep {
		width: 1px;
		align-self: stretch;
		margin: var(--sp-2) 0;
		background: #000;
		box-shadow: 1px 0 0 rgba(255, 255, 255, 0.06);
	}

	.save {
		display: flex;
		flex-direction: column;
		justify-content: center;
		min-width: 0;
		line-height: 1.15;
		flex: 1;
	}

	.save-name {
		font-weight: 700;
		color: var(--c-heading);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.meta {
		font-size: var(--fs-xs);
		color: var(--c-text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tools {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
	}

	.account {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--sp-2);
		min-width: 240px;
		padding: var(--sp-2);
	}

	.demo-label {
		margin-top: var(--sp-2);
		font-size: var(--fs-xs);
		color: var(--c-ocre);
	}

	.roles {
		display: flex;
		gap: var(--sp-1);
		flex-wrap: wrap;
	}

	.account hr {
		width: 100%;
		margin: var(--sp-2) 0;
	}

	@media (max-width: 960px) {
		.burger {
			display: inline-flex;
		}

		.brand {
			width: auto;
		}

		.brand-text {
			display: none;
		}
	}

	@media (max-width: 720px) {
		.save,
		.sep,
		.server :global(.badge) {
			display: none;
		}
	}
</style>
