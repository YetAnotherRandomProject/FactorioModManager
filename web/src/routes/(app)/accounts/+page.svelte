<!--
	Écran 15 : comptes d'administration (PLAN.md §6.2 et §4.1), réservé au propriétaire.
	Créer, changer le rôle ou la langue, réinitialiser le mot de passe, désactiver, supprimer ;
	sessions ouvertes ; rappel des droits par rôle ; activité récente des comptes.
	Le dernier propriétaire actif ne peut être ni supprimé, ni désactivé, ni rétrogradé.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import {
		History,
		KeyRound,
		Lock,
		LogOut,
		MonitorSmartphone,
		RefreshCw,
		Search,
		ShieldCheck,
		Trash2,
		UserCheck,
		UserCog,
		UserPlus,
		UserRound,
		UserRoundPen,
		UserX,
		Users
	} from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import { audit } from '#lib/mock/audit.svelte.ts';
	import { accountsApi, apiErrorText, type AccountRow, type AdminSession } from '#lib/mock/parametres-comptes.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import type { AuditAction, AuditEntry, Role } from '#lib/mock/types.ts';
	import {
		Alert,
		Badge,
		Button,
		CodeBlock,
		ConfirmDialog,
		EmptyState,
		Menu,
		Modal,
		PageHeader,
		Panel,
		Segmented,
		Spinner,
		Table,
		TextInput,
		Tooltip,
		toast
	} from '#lib/ui/index.ts';
	import type { Column, MenuItem, Status } from '#lib/ui/types.ts';
	import AccountFormModal from './AccountFormModal.svelte';
	import RolesMatrix from './RolesMatrix.svelte';

	const P = 'parametres-comptes.accounts';

	const allowed = $derived(session.can('accounts'));

	let accounts = $state<AccountRow[]>([]);
	let sessions = $state<AdminSession[]>([]);
	let meId = $state<number | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);

	async function load() {
		loading = true;
		loadError = null;
		try {
			const result = await accountsApi.list();
			accounts = result.accounts;
			sessions = result.sessions.sort((a, b) => b.lastSeen - a.lastSeen);
			meId = result.meId;
		} catch (e) {
			loadError = apiErrorText(e);
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		if (session.can('accounts')) load();
	});

	/* ---- Filtres ---- */

	type StatusFilter = 'all' | 'active' | 'disabled';
	let query = $state('');
	let statusFilter = $state<StatusFilter>('all');

	const filtered = $derived(
		accounts.filter((a) => {
			if (statusFilter === 'active' && a.disabled) return false;
			if (statusFilter === 'disabled' && !a.disabled) return false;
			const q = query.trim().toLowerCase();
			return !q || a.username.toLowerCase().includes(q) || t(`common.roles.${a.role}`).toLowerCase().includes(q);
		})
	);

	const statusOptions = $derived([
		{ value: 'all' as StatusFilter, label: t(`${P}.filters.all`), count: accounts.length },
		{ value: 'active' as StatusFilter, label: t(`${P}.filters.active`), count: accounts.filter((a) => !a.disabled).length },
		{ value: 'disabled' as StatusFilter, label: t(`${P}.filters.disabled`), count: accounts.filter((a) => a.disabled).length }
	]);

	const lastOwner = $derived(accounts.find((a) => a.lastOwner) ?? null);
	const ownersCount = $derived(accounts.filter((a) => a.role === 'owner' && !a.disabled).length);

	/* ---- Création et modification ---- */

	let formOpen = $state(false);
	let editing = $state<AccountRow | null>(null);

	function openCreate() {
		editing = null;
		formOpen = true;
	}

	function openEdit(row: AccountRow) {
		editing = row;
		formOpen = true;
	}

	async function onCreated(row: AccountRow, password: string | null) {
		audit.record('account.create', { kind: 'account', id: row.username }, { role: row.role });
		toast.success(t(`${P}.toasts.created`, { username: row.username, role: t(`common.roles.${row.role}`) }));
		await load();
		if (password) showPassword(row.username, password, 'created');
	}

	async function onUpdated(row: AccountRow, before: AccountRow) {
		const details: Record<string, string> = {};
		if (before.role !== row.role) details.role = `${before.role} → ${row.role}`;
		if (before.locale !== row.locale) details.locale = `${before.locale} → ${row.locale}`;
		audit.record('account.update', { kind: 'account', id: row.username }, details);
		toast.success(t(`${P}.toasts.updated`, { username: row.username }));
		if (row.id === meId && before.role !== row.role) {
			session.setRole(row.role);
			if (row.role !== 'owner') toast.warn(t(`${P}.toasts.selfDemoted`, { role: t(`common.roles.${row.role}`) }));
		}
		if (session.can('accounts')) await load();
	}

	/* ---- Mot de passe affiché une seule fois ---- */

	let reveal = $state<{ username: string; password: string; reason: 'created' | 'reset'; revoked?: number } | null>(null);
	let revealOpen = $state(false);

	function showPassword(username: string, password: string, reason: 'created' | 'reset', revoked?: number) {
		reveal = { username, password, reason, revoked };
		revealOpen = true;
	}

	function closeReveal() {
		revealOpen = false;
		reveal = null;
	}

	/* ---- Actions confirmées ---- */

	type Pending = { kind: 'reset' | 'disable' | 'delete'; row: AccountRow };
	let pending = $state<Pending | null>(null);
	let confirmOpen = $state(false);

	function ask(kind: Pending['kind'], row: AccountRow) {
		pending = { kind, row };
		confirmOpen = true;
	}

	async function runPending() {
		if (!pending) return;
		const { kind, row } = pending;
		try {
			if (kind === 'reset') {
				const { password, revoked } = await accountsApi.resetPassword(row.id);
				audit.record('account.reset_password', { kind: 'account', id: row.username });
				await load();
				showPassword(row.username, password, 'reset', revoked);
			} else if (kind === 'disable') {
				const { revoked } = await accountsApi.setDisabled(row.id, true);
				audit.record('account.disable', { kind: 'account', id: row.username }, { disabled: 'true' });
				toast.success(t(`${P}.toasts.disabled`, { username: row.username, count: revoked }));
				await load();
			} else {
				await accountsApi.remove(row.id);
				audit.record('account.update', { kind: 'account', id: row.username }, { operation: 'delete' });
				toast.success(t(`${P}.toasts.deleted`, { username: row.username }));
				await load();
			}
		} catch (e) {
			toast.error(apiErrorText(e));
			throw e;
		}
	}

	async function enable(row: AccountRow) {
		try {
			await accountsApi.setDisabled(row.id, false);
			audit.record('account.disable', { kind: 'account', id: row.username }, { disabled: 'false' });
			toast.success(t(`${P}.toasts.enabled`, { username: row.username }));
			await load();
		} catch (e) {
			toast.error(apiErrorText(e));
		}
	}

	const confirmText = $derived.by(() => {
		if (!pending) return { title: '', message: '', label: '' };
		const { kind, row } = pending;
		const sessionsCount = row.sessions;
		return {
			title: t(`${P}.confirm.${kind}.title`, { username: row.username }),
			message: t(`${P}.confirm.${kind}.message`, { username: row.username, count: sessionsCount }),
			label: t(`${P}.confirm.${kind}.button`)
		};
	});

	function rowItems(row: AccountRow): MenuItem[] {
		const self = row.id === meId;
		return [
			{ label: t(`${P}.menu.edit`), icon: UserRoundPen, onclick: () => openEdit(row) },
			{ label: t(`${P}.menu.reset`), icon: KeyRound, onclick: () => ask('reset', row), disabled: row.disabled },
			row.disabled
				? { label: t(`${P}.menu.enable`), icon: UserCheck, onclick: () => enable(row), separator: true }
				: {
						label: self ? t(`${P}.menu.disableSelf`) : row.lastOwner ? t(`${P}.menu.disableLastOwner`) : t(`${P}.menu.disable`),
						icon: UserX,
						onclick: () => ask('disable', row),
						disabled: self || row.lastOwner,
						separator: true
					},
			{
				label: self ? t(`${P}.menu.deleteSelf`) : row.lastOwner ? t(`${P}.menu.deleteLastOwner`) : t(`${P}.menu.delete`),
				icon: Trash2,
				danger: true,
				onclick: () => ask('delete', row),
				disabled: self || row.lastOwner
			}
		];
	}

	const roleStatus: Record<Role, Status> = { owner: 'warn', admin: 'info', moderator: 'neutral' };

	const columns = $derived<Column<AccountRow>[]>([
		{ key: 'username', label: t('common.fields.account'), cell: userCell, sortable: true },
		{ key: 'role', label: t('common.fields.role'), cell: roleCell, sortable: true, sortValue: (r) => ['owner', 'admin', 'moderator'].indexOf(r.role), width: '190px' },
		{ key: 'locale', label: t(`${P}.columns.locale`), value: (r) => r.locale.toUpperCase(), width: '80px', hideOnNarrow: true },
		{
			key: 'lastLoginAt',
			label: t(`${P}.columns.lastLogin`),
			value: (r) => (r.lastLoginAt ? formatRelative(r.lastLoginAt, clock.now) : t(`${P}.never`)),
			sortable: true,
			sortValue: (r) => r.lastLoginAt ?? 0,
			width: '140px'
		},
		{
			key: 'passwordChangedAt',
			label: t(`${P}.columns.password`),
			value: (r) => formatRelative(r.passwordChangedAt, clock.now),
			sortable: true,
			width: '140px',
			hideOnNarrow: true
		},
		{ key: 'sessions', label: t(`${P}.columns.sessions`), align: 'right', width: '90px', sortable: true },
		{ key: 'actions', label: '', cell: actionsCell, width: '56px', align: 'right' }
	]);

	/* ---- Sessions ---- */

	let revoking = $state<string | null>(null);

	async function revoke(row: AdminSession) {
		revoking = row.id;
		try {
			await accountsApi.revokeSession(row.id);
			audit.record('auth.logout', { kind: 'account', id: row.username }, { session: row.id, ip: row.ip, operation: 'revoke' });
			toast.success(t(`${P}.sessions.revoked`, { username: row.username, ip: row.ip }));
			await load();
		} catch (e) {
			toast.error(apiErrorText(e));
		} finally {
			revoking = null;
		}
	}

	const currentSession = $derived(sessions.find((s) => s.accountId === meId)?.id ?? null);

	const sessionColumns = $derived<Column<AdminSession>[]>([
		{ key: 'username', label: t('common.fields.account'), cell: sessionUserCell, width: '160px', sortable: true },
		{ key: 'userAgent', label: t('parametres-comptes.settings.prefs.sessions.device') },
		{ key: 'ip', label: t('parametres-comptes.settings.prefs.sessions.ip'), mono: true, width: '130px' },
		{
			key: 'createdAt',
			label: t(`${P}.sessions.opened`),
			value: (r) => formatDate(r.createdAt, 'datetime'),
			width: '150px',
			hideOnNarrow: true
		},
		{ key: 'lastSeen', label: t('parametres-comptes.settings.prefs.sessions.lastSeen'), value: (r) => formatRelative(r.lastSeen, clock.now), width: '130px', sortable: true },
		{ key: 'expiresAt', label: t('parametres-comptes.settings.prefs.sessions.expires'), value: (r) => formatRelative(r.expiresAt, clock.now), width: '130px', hideOnNarrow: true },
		{ key: 'actions', label: '', cell: sessionActionCell, width: '120px', align: 'right' }
	]);

	/* ---- Activité récente ---- */

	const ACTIVITY: AuditAction[] = [
		'auth.login',
		'auth.login_failed',
		'auth.logout',
		'auth.password_changed',
		'setup.completed',
		'account.create',
		'account.update',
		'account.disable',
		'account.reset_password'
	];

	const activity = $derived(audit.items.filter((e) => ACTIVITY.includes(e.action)).slice(0, 10));

	function activityText(entry: AuditEntry): string {
		const d = entry.details ?? {};
		let key: string = entry.action;
		if (entry.action === 'account.update' && d.operation === 'delete') key = 'account.delete';
		if (entry.action === 'account.disable' && d.disabled === 'false') key = 'account.enable';
		if (entry.action === 'auth.logout' && d.operation === 'revoke') key = 'auth.revoke';
		return t(`${P}.activity.actions.${key.replace('.', '_')}`, {
			account: entry.account ?? t(`${P}.activity.anonymous`),
			target: entry.targetId ?? '',
			username: d.username ?? '',
			role: d.role
				? d.role
						.split(' → ')
						.map((r) => t(`common.roles.${r}`))
						.join(' → ')
				: '',
			ip: entry.ip
		});
	}

	function activityStatus(entry: AuditEntry): Status {
		if (entry.action === 'auth.login_failed') return 'error';
		if (entry.action === 'account.disable' || (entry.action === 'account.update' && entry.details?.operation === 'delete')) return 'warn';
		if (entry.action.startsWith('account.')) return 'info';
		return 'neutral';
	}
</script>

{#snippet userCell(row: AccountRow)}
	<span class="user">
		<UserRound size={14} aria-hidden="true" />
		<strong>{row.username}</strong>
		{#if row.id === meId}<Badge status="ok">{t(`${P}.you`)}</Badge>{/if}
		{#if row.disabled}<Badge status="neutral" icon={UserX}>{t('common.status.disabled')}</Badge>{/if}
	</span>
{/snippet}

{#snippet roleCell(row: AccountRow)}
	<span class="user">
		<Badge status={roleStatus[row.role]}>{t(`common.roles.${row.role}`)}</Badge>
		{#if row.lastOwner}
			<Tooltip text={t(`${P}.lastOwnerTip`)}>
				<span class="lock" aria-label={t(`${P}.lastOwnerTip`)}><Lock size={13} /></span>
			</Tooltip>
		{/if}
	</span>
{/snippet}

{#snippet actionsCell(row: AccountRow)}
	<Menu ariaLabel={t(`${P}.menu.label`, { username: row.username })} size="sm" items={rowItems(row)} />
{/snippet}

{#snippet sessionUserCell(row: AdminSession)}
	<span class="user">
		<strong>{row.username}</strong>
		{#if row.id === currentSession}<Badge status="ok">{t('parametres-comptes.settings.prefs.sessions.current')}</Badge>{/if}
	</span>
{/snippet}

{#snippet sessionActionCell(row: AdminSession)}
	{#if row.id !== currentSession}
		<Button size="sm" variant="ghost" icon={LogOut} loading={revoking === row.id} onclick={() => revoke(row)}>
			{t('parametres-comptes.settings.prefs.sessions.revoke')}
		</Button>
	{/if}
{/snippet}

<svelte:head><title>{t(`${P}.title`)} · {t('common.app.name')}</title></svelte:head>

<div class="stack">
	<PageHeader title={t(`${P}.title`)} description={t(`${P}.description`)} icon={UserCog}>
		{#snippet meta()}
			{#if allowed && !loading}
				<Badge status="neutral" icon={Users}>{t(`${P}.count`, { count: accounts.length })}</Badge>
				<Badge status={ownersCount > 1 ? 'ok' : 'warn'} icon={ShieldCheck}>{t(`${P}.owners`, { count: ownersCount })}</Badge>
			{/if}
		{/snippet}
		{#snippet actions()}
			{#if allowed}
				<Button variant="primary" icon={UserPlus} onclick={openCreate} disabled={loading}>{t(`${P}.new`)}</Button>
			{/if}
		{/snippet}
	</PageHeader>

	{#if !allowed}
		<Panel>
			<EmptyState icon={Lock} title={t(`${P}.forbidden.title`)} description={t(`${P}.forbidden.text`, { role: t(`common.roles.${session.role ?? 'moderator'}`) })}>
				<Button icon={KeyRound} href="/settings?tab=prefs">{t(`${P}.forbidden.ownAccount`)}</Button>
			</EmptyState>
		</Panel>
	{:else if loadError}
		<Panel>
			<EmptyState icon={UserX} title={t(`${P}.loadError`)} description={loadError}>
				<Button icon={RefreshCw} onclick={load}>{t('common.actions.retry')}</Button>
			</EmptyState>
		</Panel>
	{:else if loading && accounts.length === 0}
		<div class="loading"><Spinner label={t('common.ui.loading')} /></div>
	{:else}
		{#if lastOwner}
			<Alert kind="info" icon={ShieldCheck} compact>{t(`${P}.lastOwnerAlert`, { username: lastOwner.username })}</Alert>
		{/if}

		<Panel title={t(`${P}.list.title`)} icon={Users} inset>
			{#snippet actions()}
				<div class="toolbar">
					<TextInput bind:value={query} icon={Search} placeholder={t(`${P}.filters.search`)} size="sm" />
					<Segmented options={statusOptions} bind:value={statusFilter} size="sm" label={t(`${P}.filters.label`)} />
				</div>
			{/snippet}
			<Table
				{columns}
				rows={filtered}
				rowKey={(r) => r.id}
				rowClass={(r) => (r.disabled ? 'muted' : '')}
				sortKey="role"
			>
				{#snippet empty()}
					<EmptyState compact icon={Search} title={t(`${P}.list.empty`)} description={t(`${P}.list.emptyHint`)}>
						<Button size="sm" onclick={() => ((query = ''), (statusFilter = 'all'))}>{t(`${P}.filters.clear`)}</Button>
					</EmptyState>
				{/snippet}
			</Table>
		</Panel>

		<Panel title={t(`${P}.sessions.title`)} icon={MonitorSmartphone} subtitle={t(`${P}.sessions.subtitle`)} inset>
			<Table columns={sessionColumns} rows={sessions} rowKey={(r) => r.id} emptyText={t(`${P}.sessions.empty`)} maxHeight="320px" />
		</Panel>

		<div class="grid-2">
			<Panel title={t(`${P}.roles.title`)} icon={ShieldCheck} subtitle={t(`${P}.roles.subtitle`)}>
				<RolesMatrix />
			</Panel>
			<Panel title={t(`${P}.activity.title`)} icon={History}>
				{#snippet actions()}
					<Button size="sm" variant="ghost" href="/audit">{t('common.actions.viewAll')}</Button>
				{/snippet}
				{#if activity.length === 0}
					<EmptyState compact title={t(`${P}.activity.empty`)} />
				{:else}
					<ul class="activity">
						{#each activity as entry (entry.id)}
							<li>
								<Badge status={activityStatus(entry)} dot>{formatRelative(entry.at, clock.now)}</Badge>
								<span class="activity-text">{activityText(entry)}</span>
								<span class="mono dim small">{entry.ip}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</Panel>
		</div>
	{/if}
</div>

<AccountFormModal bind:open={formOpen} account={editing} {meId} oncreated={onCreated} onupdated={onUpdated} />

<ConfirmDialog
	bind:open={confirmOpen}
	title={confirmText.title}
	message={confirmText.message}
	confirmLabel={confirmText.label}
	variant={pending?.kind === 'reset' ? 'primary' : 'danger'}
	requireText={pending?.kind === 'delete' ? pending.row.username : undefined}
	irreversible={pending?.kind === 'delete'}
	onconfirm={runPending}
/>

<Modal bind:open={revealOpen} title={t(`${P}.reveal.title`, { username: reveal?.username ?? '' })} icon={KeyRound} size="md" closeOnBackdrop={false} onclose={closeReveal}>
	{#if reveal}
		<div class="stack">
			<p>{t(`${P}.reveal.${reveal.reason}`, { username: reveal.username })}</p>
			<CodeBlock code={reveal.password} />
			<Alert kind="warn" compact>{t(`${P}.reveal.once`)}</Alert>
			{#if reveal.reason === 'reset'}
				<p class="dim small">{t(`${P}.reveal.revoked`, { count: reveal.revoked ?? 0 })}</p>
			{/if}
		</div>
	{/if}
	{#snippet footer()}
		<Button variant="confirm" icon={UserCheck} onclick={closeReveal}>{t(`${P}.reveal.done`)}</Button>
	{/snippet}
</Modal>

<style>
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-3);
	}

	.user {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
	}

	.lock {
		display: inline-flex;
		color: var(--c-ocre);
	}

	.loading {
		display: flex;
		justify-content: center;
		padding: var(--sp-7);
	}

	.activity {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.activity li {
		display: grid;
		grid-template-columns: 130px 1fr auto;
		align-items: center;
		gap: var(--sp-3);
		font-size: var(--fs-sm);
	}

	.activity-text {
		min-width: 0;
	}

	.small {
		font-size: var(--fs-sm);
	}
</style>
