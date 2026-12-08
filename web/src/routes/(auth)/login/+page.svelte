<!-- Écran 1a : connexion (PLAN.md §4.1). -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { KeyRound, LogIn, User } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Button, Panel, TextInput, toast } from '#lib/ui/index.ts';

	let username = $state('');
	let password = $state('');
	let error = $state<string | null>(null);
	let busy = $state(false);
	let usernameInput: HTMLInputElement | undefined = $state();

	onMount(() => {
		if (session.account) goto('/', { replaceState: true });
		else usernameInput?.focus();
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		error = null;
		busy = true;
		const result = await session.login(username, password);
		busy = false;
		if (!result.ok) {
			error = t(`common.errors.${result.error}`);
			password = '';
			return;
		}
		toast.success(t('auth.login.welcome', { name: session.account?.username ?? '' }));
		goto('/');
	}
</script>

<svelte:head><title>{t('auth.login.title')} · {t('common.app.name')}</title></svelte:head>

<Panel title={t('auth.login.title')} subtitle={t('auth.login.subtitle', { name: SERVER.name })} icon={LogIn}>
	<form class="stack" onsubmit={submit} novalidate>
		{#if !session.setupDone}
			<Alert kind="warn" title={t('auth.login.firstStart')}>
				<a href="/setup">{t('auth.login.setupLink')}</a>
			</Alert>
		{/if}
		{#if error}
			<Alert kind="error">{error}</Alert>
		{/if}
		<TextInput
			label={t('auth.login.username')}
			bind:value={username}
			bind:inputEl={usernameInput}
			icon={User}
			autocomplete="username"
			required
		/>
		<TextInput
			label={t('auth.login.password')}
			type="password"
			bind:value={password}
			icon={KeyRound}
			autocomplete="current-password"
			revealable
			required
		/>
		<Button type="submit" variant="confirm" size="lg" icon={LogIn} loading={busy} disabled={!username || !password} full>
			{t('auth.login.submit')}
		</Button>
		<p class="fine">{t('auth.login.remember')} {t('auth.login.throttle')}</p>
	</form>
	{#snippet footer()}
		<span class="first">{t('auth.login.firstStart')} <a href="/setup">{t('auth.login.setupLink')}</a></span>
	{/snippet}
</Panel>

<Alert kind="info" title={t('auth.login.demoTitle')} compact>{t('auth.login.demoHint')}</Alert>

<style>
	.fine {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}

	.first {
		margin-right: auto;
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}
</style>
