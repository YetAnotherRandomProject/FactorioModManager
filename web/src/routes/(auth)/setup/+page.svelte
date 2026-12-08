<!-- Écran 1b : setup initial avec jeton à usage unique (PLAN.md §4.1, « Démarrage initial »). -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { KeyRound, ShieldCheck, Ticket, User } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { SETUP_TOKEN } from '#lib/mock/core.ts';
	import { PASSWORD_MIN_LENGTH, session } from '#lib/mock/session.svelte.ts';
	import { Alert, Button, CodeBlock, Panel, ProgressBar, TextInput, toast } from '#lib/ui/index.ts';

	let token = $state('');
	let username = $state('');
	let password = $state('');
	let confirm = $state('');
	let submitted = $state(false);
	let busy = $state(false);
	let serverError = $state<string | null>(null);

	const USERNAME_RE = /^[A-Za-z0-9._-]{3,32}$/;

	const errors = $derived({
		token: token.trim() ? null : t('auth.setup.errors.tokenRequired'),
		username: !username.trim()
			? t('auth.setup.errors.usernameRequired')
			: USERNAME_RE.test(username.trim())
				? null
				: t('auth.setup.errors.usernameInvalid'),
		password: password.length >= PASSWORD_MIN_LENGTH ? null : t('auth.setup.errors.tooShort', { min: PASSWORD_MIN_LENGTH }),
		confirm: confirm === password ? null : t('auth.setup.errors.mismatch')
	});
	const valid = $derived(Object.values(errors).every((e) => e === null));

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		serverError = null;
		if (!valid || busy) return;
		busy = true;
		const result = await session.setup(token, username, password);
		busy = false;
		if (!result.ok) {
			serverError = t(`common.errors.${result.error}`);
			return;
		}
		toast.success(t('auth.setup.done'));
		goto('/');
	}

	function replay() {
		session.resetSetup();
		token = '';
		submitted = false;
	}
</script>

<svelte:head><title>{t('auth.setup.title')} · {t('common.app.name')}</title></svelte:head>

<div class="wide stack">
	{#if session.setupDone}
		<Alert kind="info">
			{t('auth.setup.alreadyDone')}
			{#snippet actions()}
				<Button size="sm" onclick={replay}>{t('auth.setup.replay')}</Button>
			{/snippet}
		</Alert>
	{/if}

	<Panel title={t('auth.setup.title')} subtitle={t('auth.setup.subtitle')} icon={ShieldCheck}>
		<div class="columns">
			<section class="stack">
				<p>{t('auth.setup.intro')}</p>
				<h4>{t('auth.setup.whereTitle')}</h4>
				<div class="stack small">
					<span class="muted">{t('auth.setup.whereDocker')}</span>
					<CodeBlock code={"docker logs fmm-server 2>&1 | grep 'setup token'"} />
					<span class="muted">{t('auth.setup.whereSystemd')}</span>
					<CodeBlock code={"journalctl -u fmm-server | grep 'setup token'"} />
					<span class="muted">{t('auth.setup.whereCli')}</span>
					<CodeBlock code={`fmm-server admin create --role owner ${username.trim() || 'admin'}`} />
				</div>
				<Alert kind="info" compact>{t('auth.setup.demoToken', { token: SETUP_TOKEN })}</Alert>
			</section>

			<form class="stack" onsubmit={submit} novalidate>
				{#if serverError}<Alert kind="error">{serverError}</Alert>{/if}
				<TextInput
					label={t('auth.setup.tokenLabel')}
					bind:value={token}
					icon={Ticket}
					mono
					autocomplete="off"
					placeholder="FMM-XXXX-XXXX-XXXX"
					hint={t('auth.setup.tokenHint')}
					error={submitted ? errors.token : null}
					required
				/>
				<h4>{t('auth.setup.accountTitle')}</h4>
				<p class="muted small">{t('auth.setup.accountHint')}</p>
				<TextInput
					label={t('auth.setup.username')}
					bind:value={username}
					icon={User}
					autocomplete="username"
					error={submitted ? errors.username : null}
					required
				/>
				<TextInput
					label={t('auth.setup.password')}
					type="password"
					bind:value={password}
					icon={KeyRound}
					autocomplete="new-password"
					revealable
					hint={t('auth.setup.passwordHint', { min: PASSWORD_MIN_LENGTH })}
					error={submitted ? errors.password : null}
					required
				/>
				<ProgressBar
					size="sm"
					value={Math.min(password.length, PASSWORD_MIN_LENGTH)}
					max={PASSWORD_MIN_LENGTH}
					status={password.length >= PASSWORD_MIN_LENGTH ? 'ok' : 'warn'}
					detail={t('auth.setup.passwordLength', { count: password.length, min: PASSWORD_MIN_LENGTH })}
				/>
				<TextInput
					label={t('auth.setup.passwordConfirm')}
					type="password"
					bind:value={confirm}
					icon={KeyRound}
					autocomplete="new-password"
					error={submitted || confirm.length >= password.length ? errors.confirm : null}
					required
				/>
				<Button type="submit" variant="confirm" size="lg" icon={ShieldCheck} loading={busy} full>
					{t('auth.setup.submit')}
				</Button>
			</form>
		</div>
		{#snippet footer()}
			<a href="/login" class="back">{t('auth.setup.backToLogin')}</a>
		{/snippet}
	</Panel>
</div>

<style>
	.columns {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--sp-6);
	}

	.small {
		font-size: var(--fs-sm);
		gap: var(--sp-2);
	}

	.back {
		margin-right: auto;
		font-size: var(--fs-sm);
	}

	@media (max-width: 700px) {
		.columns {
			grid-template-columns: 1fr;
		}
	}
</style>
