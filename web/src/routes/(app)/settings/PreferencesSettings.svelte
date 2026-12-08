<!--
	Onglet « Interface et compte » : langue de l'interface (enregistrée sur le compte), mode
	compact, mot de passe et sessions du compte connecté. Accessible à tous les rôles.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { KeyRound, Languages, LogOut, Monitor, MonitorSmartphone, UserRound } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatRelative, i18n, LOCALES, setLocale, t, type Locale } from '#lib/i18n/index.ts';
	import { prefs } from '#lib/layout/prefs.svelte.ts';
	import { audit } from '#lib/mock/audit.svelte.ts';
	import { accountsApi, apiErrorText, PASSWORD_MIN, type AdminSession } from '#lib/mock/parametres-comptes.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Badge, Button, KeyValue, Modal, Panel, Segmented, Spinner, Table, TextInput, Toggle, toast } from '#lib/ui/index.ts';
	import type { Column, KeyValueItem } from '#lib/ui/types.ts';
	import PasswordStrength from '../accounts/PasswordStrength.svelte';

	const P = 'parametres-comptes.settings.prefs';

	/* ---- Langue ---- */

	const localeOptions = $derived(LOCALES.map((l) => ({ value: l, label: t(`parametres-comptes.settings.locales.${l}`) })));

	async function changeLocale(locale: Locale) {
		setLocale(locale);
		try {
			await accountsApi.setOwnLocale(locale);
			toast.success(t(`${P}.language.saved`, { locale: t(`parametres-comptes.settings.locales.${locale}`) }));
		} catch (e) {
			toast.error(apiErrorText(e));
		}
	}

	/* ---- Sessions ---- */

	let sessions = $state<AdminSession[]>([]);
	let currentId = $state<string | null>(null);
	let passwordChangedAt = $state<number | null>(null);
	let loading = $state(true);
	let revoking = $state<string | null>(null);
	let revokingAll = $state(false);

	async function loadSessions() {
		loading = true;
		const result = await accountsApi.mySessions();
		sessions = result.sessions.sort((a, b) => b.lastSeen - a.lastSeen);
		currentId = result.currentId;
		passwordChangedAt = result.passwordChangedAt;
		loading = false;
	}

	onMount(loadSessions);

	async function revoke(row: AdminSession) {
		revoking = row.id;
		try {
			await accountsApi.revokeSession(row.id);
			sessions = sessions.filter((s) => s.id !== row.id);
			toast.success(t(`${P}.sessions.revoked`, { ip: row.ip }));
		} catch (e) {
			toast.error(apiErrorText(e));
		} finally {
			revoking = null;
		}
	}

	async function revokeOthers() {
		revokingAll = true;
		try {
			const count = await accountsApi.revokeOtherSessions();
			sessions = sessions.filter((s) => s.id === currentId);
			toast.success(t(`${P}.sessions.revokedOthers`, { count }));
		} catch (e) {
			toast.error(apiErrorText(e));
		} finally {
			revokingAll = false;
		}
	}

	const sessionColumns = $derived<Column<AdminSession>[]>([
		{ key: 'userAgent', label: t(`${P}.sessions.device`), cell: deviceCell },
		{ key: 'ip', label: t(`${P}.sessions.ip`), mono: true, width: '130px' },
		{ key: 'lastSeen', label: t(`${P}.sessions.lastSeen`), value: (r) => formatRelative(r.lastSeen, clock.now), width: '130px' },
		{ key: 'expiresAt', label: t(`${P}.sessions.expires`), value: (r) => formatRelative(r.expiresAt, clock.now), width: '130px', hideOnNarrow: true },
		{ key: 'actions', label: '', cell: revokeCell, width: '120px', align: 'right' }
	]);

	/* ---- Mot de passe ---- */

	let pwOpen = $state(false);
	let current = $state('');
	let next = $state('');
	let confirm = $state('');
	let submitted = $state(false);
	let pwSaving = $state(false);
	let pwError = $state<string | null>(null);

	const pwErrors = $derived({
		current: current ? null : t('parametres-comptes.errors.auth.wrong_password'),
		next:
			next.length < PASSWORD_MIN
				? t('parametres-comptes.errors.password.too_short', { min: String(PASSWORD_MIN) })
				: next === current
					? t('parametres-comptes.errors.password.same')
					: null,
		confirm: confirm === next ? null : t('parametres-comptes.errors.password.mismatch')
	});

	function openPassword() {
		current = '';
		next = '';
		confirm = '';
		submitted = false;
		pwError = null;
		pwOpen = true;
	}

	async function changePassword(event?: SubmitEvent) {
		event?.preventDefault();
		submitted = true;
		pwError = null;
		if (pwErrors.current || pwErrors.next || pwErrors.confirm || pwSaving) return;
		pwSaving = true;
		try {
			const { revoked } = await accountsApi.changeOwnPassword(current, next);
			audit.record('auth.password_changed', { kind: 'account', id: session.account?.username ?? '' });
			pwOpen = false;
			toast.success(t(`${P}.account.passwordChanged`, { count: revoked }));
			await loadSessions();
		} catch (e) {
			pwError = apiErrorText(e);
		} finally {
			pwSaving = false;
			current = '';
			next = '';
			confirm = '';
		}
	}

	const accountItems = $derived<KeyValueItem[]>([
		{ label: t('common.fields.username'), value: session.account?.username ?? '—', mono: true },
		{ label: t('common.fields.role'), snippet: roleValue },
		{
			label: t(`${P}.account.passwordChangedAt`),
			value: passwordChangedAt ? `${formatDate(passwordChangedAt, 'date')} (${formatRelative(passwordChangedAt, clock.now)})` : '—'
		}
	]);
</script>

{#snippet roleValue()}
	{#if session.role}
		<Badge status={session.role === 'owner' ? 'warn' : session.role === 'admin' ? 'info' : 'neutral'}>{t(`common.roles.${session.role}`)}</Badge>
		<span class="dim small">{t(`common.roleHint.${session.role}`)}</span>
	{/if}
{/snippet}

{#snippet deviceCell(row: AdminSession)}
	<span class="device">
		<MonitorSmartphone size={14} aria-hidden="true" />
		{row.userAgent}
		{#if row.id === currentId}<Badge status="ok">{t(`${P}.sessions.current`)}</Badge>{/if}
	</span>
{/snippet}

{#snippet revokeCell(row: AdminSession)}
	{#if row.id !== currentId}
		<Button size="sm" variant="ghost" icon={LogOut} loading={revoking === row.id} onclick={() => revoke(row)}>{t(`${P}.sessions.revoke`)}</Button>
	{/if}
{/snippet}

<div class="stack">
	<div class="grid-2">
		<Panel title={t(`${P}.language.title`)} icon={Languages}>
			<div class="stack">
				<Segmented options={localeOptions} value={i18n.locale} label={t(`${P}.language.title`)} onchange={changeLocale} />
				<p class="dim small">{t(`${P}.language.hint`)}</p>
			</div>
		</Panel>
		<Panel title={t(`${P}.display.title`)} icon={Monitor}>
			<Toggle
				checked={prefs.density === 'compact'}
				label={t(`${P}.display.compact`)}
				description={t(`${P}.display.compactDesc`)}
				onchange={(on) => prefs.setDensity(on ? 'compact' : 'normal')}
			/>
		</Panel>
	</div>

	<Panel title={t(`${P}.account.title`)} icon={UserRound}>
		{#snippet actions()}
			<Button icon={KeyRound} onclick={openPassword}>{t(`${P}.account.changePassword`)}</Button>
		{/snippet}
		<KeyValue items={accountItems} columns={1} labelWidth="220px" />
	</Panel>

	<Panel title={t(`${P}.sessions.title`)} icon={MonitorSmartphone} subtitle={t(`${P}.sessions.subtitle`)} inset>
		{#snippet actions()}
			<Button size="sm" icon={LogOut} loading={revokingAll} disabled={loading || sessions.length < 2} onclick={revokeOthers}>
				{t(`${P}.sessions.revokeOthers`)}
			</Button>
		{/snippet}
		{#if loading}
			<div class="loading"><Spinner label={t('common.ui.loading')} /></div>
		{:else}
			<Table columns={sessionColumns} rows={sessions} rowKey={(r) => r.id} emptyText={t(`${P}.sessions.empty`)} />
		{/if}
	</Panel>
</div>

<Modal bind:open={pwOpen} title={t(`${P}.account.changePassword`)} icon={KeyRound} size="sm" locked={pwSaving}>
	<form class="stack" id="own-password-form" onsubmit={changePassword} novalidate>
		<TextInput
			label={t(`${P}.account.current`)}
			type="password"
			revealable
			bind:value={current}
			autocomplete="current-password"
			error={submitted ? pwErrors.current : null}
			disabled={pwSaving}
		/>
		<TextInput
			label={t(`${P}.account.new`)}
			type="password"
			revealable
			bind:value={next}
			autocomplete="new-password"
			hint={t('parametres-comptes.password.rule', { min: PASSWORD_MIN })}
			error={submitted ? pwErrors.next : null}
			disabled={pwSaving}
		/>
		<PasswordStrength password={next} />
		<TextInput
			label={t(`${P}.account.confirm`)}
			type="password"
			revealable
			bind:value={confirm}
			autocomplete="new-password"
			error={submitted ? pwErrors.confirm : null}
			disabled={pwSaving}
		/>
		{#if pwError}
			<Alert kind="error" compact>{pwError}</Alert>
		{/if}
		<Alert kind="info" compact>{t(`${P}.account.sessionsNote`)}</Alert>
	</form>
	{#snippet footer()}
		<Button variant="ghost" disabled={pwSaving} onclick={() => (pwOpen = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="confirm" type="submit" form="own-password-form" icon={KeyRound} loading={pwSaving}>{t(`${P}.account.submit`)}</Button>
	{/snippet}
</Modal>

<style>
	.small {
		font-size: var(--fs-sm);
	}

	.device {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
	}

	.loading {
		display: flex;
		justify-content: center;
		padding: var(--sp-5);
	}
</style>
