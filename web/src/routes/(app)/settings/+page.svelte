<!--
	Écran 14 : Paramètres (PLAN.md §6.2). Un onglet par section ; chaque onglet garde son
	brouillon (tous restent montés pour ne rien perdre en changeant d'onglet) et s'enregistre
	à part. L'onglet actif est dans l'URL (`?tab=`).
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { onMount } from 'svelte';
	import { Bell, Gamepad2, Globe, Hourglass, KeyRound, RefreshCw, Save as SaveIcon, Settings, SlidersHorizontal } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { t } from '#lib/i18n/index.ts';
	import ServerControlDialog from '#lib/layout/ServerControlDialog.svelte';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Badge, Button, EmptyState, PageHeader, Spinner, Tabs } from '#lib/ui/index.ts';
	import type { TabItem } from '#lib/ui/types.ts';
	import CredentialsSettings from './CredentialsSettings.svelte';
	import DiscordSettings from './DiscordSettings.svelte';
	import GameSettings from './GameSettings.svelte';
	import NetworkSettings from './NetworkSettings.svelte';
	import PreferencesSettings from './PreferencesSettings.svelte';
	import SavingSettings from './SavingSettings.svelte';
	import ShutdownSettings from './ShutdownSettings.svelte';
	import { settings } from './settings.svelte.ts';

	const P = 'parametres-comptes.settings';
	const TAB_IDS = ['game', 'saving', 'credentials', 'network', 'discord', 'shutdown', 'prefs'] as const;
	type TabId = (typeof TAB_IDS)[number];

	function isTab(id: string | null): id is TabId {
		return !!id && (TAB_IDS as readonly string[]).includes(id);
	}

	const fromUrl = page.url.searchParams.get('tab');
	let active = $state<TabId>(isTab(fromUrl) ? fromUrl : 'game');

	onMount(() => {
		settings.load();
	});

	function select(id: string) {
		if (!isTab(id)) return;
		active = id;
		const url = new URL(page.url.href);
		url.searchParams.set('tab', id);
		goto(url, { replace: true, shallow: true });
	}

	/** Pastilles d'alerte sur les onglets (« ! » quand quelque chose demande une action). */
	const tabs = $derived.by((): TabItem[] => {
		const data = settings.bundle;
		const credsMissing = data ? !data.credentials.portal.configured : false;
		const httpUrl = data && !mode.live ? data.network.publicUrl.startsWith('http:') || data.network.restartRequired : false;
		const hostShort = data ? data.shutdown.hostGraceS < data.shutdown.stopTimeoutS + data.shutdown.hostMarginS : false;
		const discordOff = data ? !data.discord.configured : false;
		return [
			{ id: 'game', label: t(`${P}.tabs.game`), icon: Gamepad2 },
			{ id: 'saving', label: t(`${P}.tabs.saving`), icon: SaveIcon },
			{ id: 'credentials', label: t(`${P}.tabs.credentials`), icon: KeyRound, badge: credsMissing ? '!' : undefined },
			{ id: 'network', label: t(`${P}.tabs.network`), icon: Globe, badge: httpUrl ? '!' : undefined },
			{ id: 'discord', label: t(`${P}.tabs.discord`), icon: Bell, badge: discordOff ? '!' : undefined },
			{ id: 'shutdown', label: t(`${P}.tabs.shutdown`), icon: Hourglass, badge: hostShort && !mode.live ? '!' : undefined },
			{ id: 'prefs', label: t(`${P}.tabs.prefs`), icon: SlidersHorizontal }
		];
	});
</script>

<svelte:head><title>{t(`${P}.title`)} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={t(`${P}.title`)} description={t(`${P}.description`)} icon={Settings}>
		{#snippet meta()}
			{#if !session.can('settings.manage')}
				<Badge status="neutral">{t(`${P}.readOnlyBadge`)}</Badge>
			{/if}
		{/snippet}
	</PageHeader>

	{#if !session.can('settings.manage')}
		<Alert kind="info" compact>{t(`${P}.readOnly`, { role: t(`common.roles.${session.role ?? 'moderator'}`) })}</Alert>
	{/if}

	{#if settings.error}
		<EmptyState title={t(`${P}.loadError`)} description={settings.error}>
			<Button icon={RefreshCw} onclick={() => settings.load(true)}>{t('common.actions.retry')}</Button>
		</EmptyState>
	{:else if !settings.bundle}
		<div class="loading"><Spinner label={t('common.ui.loading')} /></div>
	{:else}
		<Tabs {tabs} {active} onchange={select} label={t(`${P}.title`)}>
			{#snippet children(current)}
				<div hidden={current !== 'game'}><GameSettings ongoto={select} /></div>
				<div hidden={current !== 'saving'}><SavingSettings /></div>
				<div hidden={current !== 'credentials'}><CredentialsSettings /></div>
				<div hidden={current !== 'network'}><NetworkSettings ongoto={select} /></div>
				<div hidden={current !== 'discord'}><DiscordSettings /></div>
				<div hidden={current !== 'shutdown'}><ShutdownSettings ongoto={select} /></div>
				<div hidden={current !== 'prefs'}><PreferencesSettings /></div>
			{/snippet}
		</Tabs>
	{/if}
</div>

<ServerControlDialog bind:open={settings.restartOpen} mode="restart" />

<style>
	.loading {
		display: flex;
		justify-content: center;
		padding: var(--sp-7);
	}
</style>
