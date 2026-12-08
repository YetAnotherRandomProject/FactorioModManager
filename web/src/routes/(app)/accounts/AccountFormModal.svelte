<!--
	Création d'un compte (identifiant, rôle, langue, mot de passe saisi ou généré) ou
	modification d'un compte existant (rôle et langue). Les erreurs de l'API (identifiant pris,
	dernier propriétaire…) s'affichent dans la fenêtre.
-->
<script lang="ts">
	import { Dices, Shield, UserPlus, UserRound, UserRoundPen } from '@lucide/svelte';
	import { LOCALES, t, type Locale } from '#lib/i18n/index.ts';
	import {
		accountsApi,
		apiErrorText,
		generatePassword,
		PASSWORD_MIN,
		USERNAME_RE,
		type AccountRow
	} from '#lib/mock/parametres-comptes.ts';
	import { ROLES } from '#lib/mock/session.svelte.ts';
	import type { Role } from '#lib/mock/types.ts';
	import { Alert, Button, Modal, Segmented, Select, TextInput } from '#lib/ui/index.ts';
	import PasswordStrength from './PasswordStrength.svelte';

	interface Props {
		open: boolean;
		/** Compte à modifier ; absent = création. */
		account?: AccountRow | null;
		/** Identifiant du compte connecté (pour prévenir d'une rétrogradation de soi-même). */
		meId: number | null;
		/** Après création : le mot de passe est renvoyé pour être montré une fois s'il a été généré. */
		oncreated?: (account: AccountRow, password: string | null) => void;
		onupdated?: (account: AccountRow, before: AccountRow) => void;
	}

	let { open = $bindable(false), account = null, meId, oncreated, onupdated }: Props = $props();

	const P = 'parametres-comptes.accounts.form';
	const editing = $derived(!!account);

	let username = $state('');
	let role = $state<Role>('moderator');
	let locale = $state<Locale>('fr');
	let password = $state('');
	let generated = $state(false);
	let submitted = $state(false);
	let saving = $state(false);
	let error = $state<string | null>(null);

	$effect(() => {
		if (open) {
			username = account?.username ?? '';
			role = account?.role ?? 'moderator';
			locale = account?.locale ?? 'fr';
			password = '';
			generated = false;
			submitted = false;
			error = null;
		}
	});

	const roleOptions = $derived(ROLES.map((r) => ({ value: r, label: t(`common.roles.${r}`) })));
	const localeOptions = $derived(LOCALES.map((l) => ({ value: l, label: t(`parametres-comptes.settings.locales.${l}`) })));

	const errors = $derived({
		username: editing ? null : USERNAME_RE.test(username.trim()) ? null : t('parametres-comptes.errors.account.username_invalid'),
		password: editing ? null : password.length >= PASSWORD_MIN ? null : t('parametres-comptes.errors.password.too_short', { min: String(PASSWORD_MIN) })
	});

	const demotingSelf = $derived(editing && account?.id === meId && account?.role === 'owner' && role !== 'owner');
	const unchanged = $derived(editing && account?.role === role && account?.locale === locale);

	function generate() {
		password = generatePassword();
		generated = true;
	}

	async function submit(event?: SubmitEvent) {
		event?.preventDefault();
		submitted = true;
		error = null;
		if (errors.username || errors.password || saving) return;
		saving = true;
		try {
			if (account) {
				const before = account;
				const result = await accountsApi.update(account.id, { role, locale });
				open = false;
				onupdated?.(result, before);
			} else {
				const result = await accountsApi.create({ username, role, locale, password });
				open = false;
				oncreated?.(result, generated ? password : null);
			}
		} catch (e) {
			error = apiErrorText(e);
		} finally {
			saving = false;
		}
	}
</script>

<Modal
	bind:open
	title={editing ? t(`${P}.editTitle`, { username: account?.username ?? '' }) : t(`${P}.createTitle`)}
	icon={editing ? UserRoundPen : UserPlus}
	size="md"
	locked={saving}
>
	<form class="stack" id="account-form" onsubmit={submit} novalidate>
		{#if !editing}
			<TextInput
				label={t('common.fields.username')}
				bind:value={username}
				icon={UserRound}
				autocomplete="off"
				maxlength={32}
				hint={t(`${P}.usernameHint`)}
				error={submitted ? errors.username : null}
				disabled={saving}
			/>
		{/if}

		<div class="field-group">
			<span class="label">{t('common.fields.role')}</span>
			<Segmented options={roleOptions} bind:value={role} label={t('common.fields.role')} />
			<p class="dim small"><Shield size={12} aria-hidden="true" /> {t(`common.roleHint.${role}`)}</p>
		</div>
		{#if role === 'owner' && account?.role !== 'owner'}
			<Alert kind="warn" compact>{t(`${P}.ownerWarn`)}</Alert>
		{/if}
		{#if demotingSelf}
			<Alert kind="warn" compact>{t(`${P}.selfDemote`)}</Alert>
		{/if}

		<Select label={t(`${P}.locale`)} bind:value={locale} options={localeOptions} hint={t(`${P}.localeHint`)} />

		{#if !editing}
			<TextInput
				label={t('common.fields.password')}
				type="password"
				revealable
				mono={generated}
				bind:value={password}
				autocomplete="new-password"
				hint={t('parametres-comptes.password.rule', { min: PASSWORD_MIN })}
				error={submitted ? errors.password : null}
				disabled={saving}
				oninput={() => (generated = false)}
			>
				{#snippet trailing()}
					<Button size="sm" variant="ghost" icon={Dices} onclick={generate}>{t(`${P}.generate`)}</Button>
				{/snippet}
			</TextInput>
			<PasswordStrength {password} />
			<p class="dim small">{t(generated ? `${P}.generatedNote` : `${P}.passwordNote`)}</p>
		{/if}

		{#if error}
			<Alert kind="error" compact>{error}</Alert>
		{/if}
	</form>
	{#snippet footer()}
		<Button variant="ghost" disabled={saving} onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="confirm" type="submit" form="account-form" icon={editing ? UserRoundPen : UserPlus} loading={saving} disabled={unchanged}>
			{editing ? t('common.actions.save') : t(`${P}.create`)}
		</Button>
	{/snippet}
</Modal>

<style>
	.field-group {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.label {
		font-weight: 600;
		font-size: var(--fs-sm);
		color: var(--c-text-muted);
	}

	.small {
		font-size: var(--fs-sm);
		margin: 0;
	}
</style>
