<!--
	Un jeu d'identifiants factorio.com (portail des mods, ou partie publique). Écriture seule :
	l'interface ne voit que l'état (configuré, identifiant, mode, dernière vérification).
	Saisie au choix : token, ou identifiant + mot de passe (le serveur obtient alors le token).
-->
<script lang="ts">
	import { CircleCheck, KeyRound, Link2, Lock, Pencil, RefreshCw, ShieldCheck, Trash2, UserRound } from '@lucide/svelte';
	import type { IconComponent } from '#lib/ui/types.ts';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatRelative, t } from '#lib/i18n/index.ts';
	import { audit } from '#lib/mock/audit.svelte.ts';
	import {
		apiErrorText,
		DEMO_REJECTED_USERNAME,
		settingsApi,
		TOKEN_RE,
		type CredentialKind,
		type CredentialMode,
		type CredentialStatus
	} from '#lib/mock/parametres-comptes.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import {
		Alert,
		Badge,
		Button,
		ConfirmDialog,
		KeyValue,
		Modal,
		Panel,
		ProgressBar,
		Segmented,
		TextInput,
		Toggle,
		toast
	} from '#lib/ui/index.ts';
	import type { KeyValueItem } from '#lib/ui/types.ts';
	import { settings } from './settings.svelte.ts';

	interface Props {
		kind: CredentialKind;
		icon: IconComponent;
	}

	let { kind, icon }: Props = $props();

	const P = 'parametres-comptes.settings.credentials';
	const status = $derived<CredentialStatus>(settings.data.credentials[kind]);
	const portal = $derived(settings.data.credentials.portal);
	const effective = $derived(status.sameAsPortal ? portal : status);
	const canSecrets = $derived(session.can('secrets'));

	let verifying = $state(false);

	async function verify() {
		verifying = true;
		try {
			const result = await settingsApi.verifyCredentials(kind);
			settings.data.credentials[kind] = result;
			toast.success(t(`${P}.verified`, { username: (result.sameAsPortal ? portal : result).username ?? '—' }));
		} catch (e) {
			toast.error(apiErrorText(e), { title: t(`${P}.verifyFailed`) });
		} finally {
			verifying = false;
		}
	}

	/* ---- Formulaire ---- */

	let formOpen = $state(false);
	let mode = $state<CredentialMode>('token');
	let username = $state('');
	let secret = $state('');
	let submitted = $state(false);
	let saving = $state(false);
	let step = $state<'connecting' | 'checking' | 'encrypting' | null>(null);
	let formError = $state<string | null>(null);

	const modeOptions = $derived([
		{ value: 'token' as CredentialMode, label: t(`${P}.modes.token`), icon: KeyRound },
		{ value: 'password' as CredentialMode, label: t(`${P}.modes.password`), icon: UserRound }
	]);

	const fieldErrors = $derived({
		username: username.trim() ? null : t('parametres-comptes.errors.credentials.username_required'),
		secret: !secret
			? t('parametres-comptes.errors.credentials.secret_required')
			: mode === 'token' && !TOKEN_RE.test(secret.trim())
				? t('parametres-comptes.errors.credentials.token_format')
				: null
	});

	const stepProgress = $derived(step === 'connecting' ? 25 : step === 'checking' ? 60 : step === 'encrypting' ? 90 : 0);

	function openForm() {
		mode = effective.mode ?? 'token';
		username = effective.username ?? '';
		secret = '';
		submitted = false;
		formError = null;
		step = null;
		formOpen = true;
	}

	async function submit(event?: SubmitEvent) {
		event?.preventDefault();
		submitted = true;
		formError = null;
		if (fieldErrors.username || fieldErrors.secret || saving) return;
		saving = true;
		try {
			const result = await settingsApi.putCredentials(kind, { mode, username, secret }, (s) => (step = s));
			settings.data.credentials[kind] = result;
			if (kind === 'portal' && settings.data.credentials.game.sameAsPortal) {
				settings.data.credentials.game = { ...result, kind: 'game', sameAsPortal: true };
			}
			audit.record('settings.credentials', { kind: 'settings', id: kind }, { mode, username: result.username ?? '' });
			formOpen = false;
			toast.success(t(`${P}.saved`, { username: result.username ?? '' }), { title: t(`${P}.${kind}.title`) });
		} catch (e) {
			formError = apiErrorText(e);
		} finally {
			saving = false;
			step = null;
			secret = '';
		}
	}

	/* ---- Effacer ---- */

	let clearOpen = $state(false);

	async function clear() {
		try {
			const { status: cleared, publicDisabled } = await settingsApi.clearCredentials(kind);
			settings.data.credentials[kind] = cleared;
			if (kind === 'portal' && settings.data.credentials.game.sameAsPortal) {
				settings.data.credentials.game = { ...cleared, kind: 'game' };
			}
			if (publicDisabled) {
				settings.data.game.visibilityPublic = false;
				settings.data.network.publishInMatchmaking = false;
			}
			audit.record('settings.credentials', { kind: 'settings', id: kind }, { operation: 'clear' });
			toast.success(t(`${P}.clear.done`));
			if (publicDisabled) toast.warn(t(`${P}.clear.publicDisabled`));
		} catch (e) {
			toast.error(apiErrorText(e));
			throw e;
		}
	}

	/* ---- Même compte que le portail (partie publique) ---- */

	let sameSaving = $state(false);

	async function toggleSame(value: boolean) {
		sameSaving = true;
		try {
			settings.data.credentials.game = await settingsApi.setGameSameAsPortal(value);
			audit.record('settings.credentials', { kind: 'settings', id: 'game' }, { sameAsPortal: String(value) });
			toast.success(t(value ? `${P}.game.sameOn` : `${P}.game.sameOff`));
		} catch (e) {
			toast.error(apiErrorText(e));
		} finally {
			sameSaving = false;
		}
	}

	const verifyBadge = $derived.by((): { status: 'ok' | 'error' | 'neutral'; label: string } => {
		if (!effective.configured) return { status: 'neutral', label: t(`${P}.status.notConfigured`) };
		if (status.verifyStatus === 'error') return { status: 'error', label: t(`${P}.status.verifyError`) };
		return { status: 'ok', label: t(`${P}.status.configured`) };
	});

	const details = $derived<KeyValueItem[]>(
		effective.configured
			? [
					{ label: t(`${P}.fields.mode`), value: effective.mode ? t(`${P}.modes.${effective.mode}`) : '—' },
					{ label: t(`${P}.fields.username`), value: effective.username, mono: true },
					{ label: t(`${P}.fields.secret`), snippet: secretValue },
					...(effective.mode === 'password'
						? [{ label: t(`${P}.fields.tokenObtained`), value: status.tokenObtainedAt ? formatRelative(status.tokenObtainedAt, clock.now) : '—', hint: t(`${P}.fields.tokenObtainedHint`) }]
						: []),
					{ label: t(`${P}.fields.lastCheck`), snippet: lastCheck },
					{
						label: t(`${P}.fields.updated`),
						value: status.updatedAt ? t('parametres-comptes.settings.updatedBy', { when: formatRelative(status.updatedAt, clock.now), by: status.updatedBy ?? '—' }) : '—'
					}
				]
			: []
	);
</script>

{#snippet secretValue()}
	<span class="secret"><Lock size={13} aria-hidden="true" /> ••••••••••••</span>
	<span class="dim small">{t(`${P}.fields.secretHint`)}</span>
{/snippet}

{#snippet lastCheck()}
	{#if status.verifiedAt}
		<span class="check"><CircleCheck size={13} aria-hidden="true" /> {formatRelative(status.verifiedAt, clock.now)}</span>
	{:else}
		<span class="dim">{t(`${P}.status.never`)}</span>
	{/if}
{/snippet}

<Panel title={t(`${P}.${kind}.title`)} {icon} subtitle={t(`${P}.${kind}.subtitle`)}>
	{#snippet actions()}
		<Badge status={verifyBadge.status} dot>{verifyBadge.label}</Badge>
	{/snippet}

	<div class="stack">
		<p class="usage">{t(`${P}.${kind}.usage`)}</p>

		{#if kind === 'game'}
			<Toggle
				checked={status.sameAsPortal}
				label={t(`${P}.game.same`)}
				description={portal.configured ? t(`${P}.game.sameDesc`, { username: portal.username ?? '—' }) : t(`${P}.game.sameNeedsPortal`)}
				disabled={!canSecrets || sameSaving || (!portal.configured && !status.sameAsPortal)}
				onchange={toggleSame}
			/>
		{/if}

		{#if effective.configured}
			{#if status.sameAsPortal}
				<Alert kind="info" compact icon={Link2}>{t(`${P}.game.sameActive`, { username: portal.username ?? '—' })}</Alert>
			{/if}
			<KeyValue items={details} columns={1} labelWidth="40%" />
		{:else}
			<Alert kind={kind === 'portal' ? 'warn' : 'info'} compact>{t(`${P}.${kind}.missing`)}</Alert>
		{/if}

		<div class="buttons">
			<Button icon={RefreshCw} loading={verifying} disabled={!effective.configured} onclick={verify}>{t(`${P}.actions.verify`)}</Button>
			{#if canSecrets && !status.sameAsPortal}
				<Button variant={effective.configured ? 'default' : 'primary'} icon={effective.configured ? Pencil : KeyRound} onclick={openForm}>
					{effective.configured ? t(`${P}.actions.edit`) : t(`${P}.actions.configure`)}
				</Button>
				{#if status.configured}
					<Button variant="ghost" icon={Trash2} onclick={() => (clearOpen = true)}>{t(`${P}.actions.clear`)}</Button>
				{/if}
			{/if}
		</div>
		{#if !canSecrets}
			<p class="dim small"><Lock size={12} aria-hidden="true" /> {t('parametres-comptes.settings.ownerOnly')}</p>
		{/if}
	</div>
</Panel>

<Modal bind:open={formOpen} title={t(`${P}.form.title`, { target: t(`${P}.${kind}.title`) })} icon={ShieldCheck} size="md" locked={saving}>
	<form class="stack" id="cred-form-{kind}" onsubmit={submit} novalidate>
		<Segmented options={modeOptions} bind:value={mode} label={t(`${P}.fields.mode`)} />
		<p class="dim small">{t(`${P}.modeHint.${mode}`)}</p>

		<TextInput
			label={t(`${P}.fields.username`)}
			bind:value={username}
			icon={UserRound}
			autocomplete="off"
			hint={t(`${P}.form.usernameHint`)}
			error={submitted ? fieldErrors.username : null}
			disabled={saving}
		/>
		{#if mode === 'token'}
			<TextInput
				label={t(`${P}.form.token`)}
				type="password"
				revealable
				mono
				bind:value={secret}
				autocomplete="off"
				maxlength={64}
				hint={t(`${P}.form.tokenHint`)}
				error={submitted ? fieldErrors.secret : null}
				disabled={saving}
			/>
		{:else}
			<TextInput
				label={t('common.fields.password')}
				type="password"
				revealable
				bind:value={secret}
				autocomplete="off"
				hint={t(`${P}.form.passwordHint`)}
				error={submitted ? fieldErrors.secret : null}
				disabled={saving}
			/>
		{/if}

		{#if saving && step}
			<ProgressBar value={stepProgress} label={t(`${P}.form.steps.${step}`)} status="info" showValue={false} />
		{/if}
		{#if formError}
			<Alert kind="error" compact>{formError}</Alert>
		{/if}
		<Alert kind="info" compact>{t(`${P}.form.storage`)}</Alert>
		<p class="dim small">{t(`${P}.form.demo`, { username: DEMO_REJECTED_USERNAME })}</p>
	</form>
	{#snippet footer()}
		<Button variant="ghost" disabled={saving} onclick={() => (formOpen = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="confirm" type="submit" form="cred-form-{kind}" icon={ShieldCheck} loading={saving}>{t(`${P}.form.submit`)}</Button>
	{/snippet}
</Modal>

<ConfirmDialog
	bind:open={clearOpen}
	title={t(`${P}.clear.title`, { target: t(`${P}.${kind}.title`) })}
	message={t(`${P}.clear.${kind}`)}
	confirmLabel={t(`${P}.actions.clear`)}
	variant="danger"
	onconfirm={clear}
/>

<style>
	.usage {
		margin: 0;
		color: var(--c-text-muted);
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-3);
	}

	.secret {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		color: var(--c-ocre);
		letter-spacing: 0.1em;
	}

	.check {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		color: var(--c-ok);
	}

	.small {
		font-size: var(--fs-sm);
	}
</style>
