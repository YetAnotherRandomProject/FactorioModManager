<!--
	Onglet « Partie » : server-settings globaux (PLAN.md §6.2, écran 14). Les saves peuvent les
	surcharger. Le mot de passe de jeu est un secret : seul le propriétaire le modifie.
-->
<script lang="ts">
	import { Eye, FileJson, Gamepad2, KeyRound, Layers, Lock, Pause, Save as SaveIcon, Terminal, Trash2 } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatRelative, t } from '#lib/i18n/index.ts';
	import { audit } from '#lib/mock/audit.svelte.ts';
	import {
		apiErrorText,
		buildServerSettingsJson,
		savesWithOverrides,
		settingsApi,
		type AllowCommands,
		type GameSettings
	} from '#lib/mock/parametres-comptes.ts';
	import { mode } from '#lib/api/mode.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import {
		Alert,
		Badge,
		Button,
		CodeBlock,
		ConfirmDialog,
		Modal,
		NumberInput,
		Panel,
		Select,
		Textarea,
		TextInput,
		Toggle,
		toast
	} from '#lib/ui/index.ts';
	import SaveBar from './SaveBar.svelte';
	import TagsInput from './TagsInput.svelte';
	import { draftOf, notifySaved, same, settings } from './settings.svelte.ts';

	interface Props {
		/** Ouvre un autre onglet (identifiants, sauvegardes). */
		ongoto: (tab: string) => void;
	}

	let { ongoto }: Props = $props();

	const canManage = $derived(session.can('settings.manage'));
	const canSecrets = $derived(session.can('secrets'));

	let draft = $state<GameSettings>(draftOf(settings.data.game));
	let saving = $state(false);
	let serverError = $state<string | null>(null);

	const dirty = $derived(!same(draft, settings.data.game));
	const creds = $derived(settings.data.credentials.game.sameAsPortal ? settings.data.credentials.portal : settings.data.credentials.game);
	const publicWithoutCreds = $derived(draft.visibilityPublic && !creds.configured);

	const errors = $derived({
		name: draft.name.trim() ? null : t('parametres-comptes.errors.settings.name_required'),
		public: publicWithoutCreds ? t('parametres-comptes.errors.settings.public_needs_credentials') : null
	});
	const valid = $derived(!errors.name && !errors.public);

	const commandOptions = $derived<{ value: AllowCommands; label: string }[]>([
		{ value: 'admins-only', label: t('parametres-comptes.settings.game.commands.options.admins-only') },
		{ value: 'true', label: t('parametres-comptes.settings.game.commands.options.true') },
		{ value: 'false', label: t('parametres-comptes.settings.game.commands.options.false') }
	]);

	const overrides = savesWithOverrides();

	const preview = $derived(
		buildServerSettingsJson(draft, {
			publish: settings.data.network.publishInMatchmaking,
			publicUrl: settings.data.network.publicUrl,
			gameCredentials: settings.data.credentials.game,
			portalCredentials: settings.data.credentials.portal,
			gamePasswordSet: settings.data.gamePassword.set,
			saving: settings.data.saving
		})
	);

	function reset() {
		draft = draftOf(settings.data.game);
		serverError = null;
	}

	async function save() {
		if (!valid || saving) return;
		saving = true;
		serverError = null;
		try {
			const saved = await settingsApi.putGame($state.snapshot(draft) as GameSettings);
			const before = settings.data.game;
			const changed = Object.keys(saved).filter((k) => !same(saved[k as keyof GameSettings], before[k as keyof GameSettings]));
			settings.data.game = saved;
			if (!saved.visibilityPublic) settings.data.network.publishInMatchmaking = false;
			draft = draftOf(saved);
			audit.record('settings.update', { kind: 'settings', id: 'server-settings' }, { keys: changed.join(', ') });
			notifySaved(t('parametres-comptes.settings.game.saved'), !mode.live);
		} catch (e) {
			serverError = apiErrorText(e);
		} finally {
			saving = false;
		}
	}

	/* ---- Mot de passe de jeu (secret, propriétaire) ---- */

	let pwOpen = $state(false);
	let pwRemoveOpen = $state(false);
	let pwValue = $state('');
	let pwSaving = $state(false);

	function openPassword() {
		pwValue = '';
		pwOpen = true;
	}

	async function savePassword() {
		if (!pwValue || pwSaving) return;
		pwSaving = true;
		try {
			settings.data.gamePassword = await settingsApi.putGamePassword(pwValue);
			audit.record('settings.credentials', { kind: 'settings', id: 'game-password' }, { operation: 'set' });
			pwOpen = false;
			notifySaved(t('parametres-comptes.settings.game.password.saved'), !mode.live);
		} catch (e) {
			toast.error(apiErrorText(e));
		} finally {
			pwSaving = false;
		}
	}

	async function removePassword() {
		try {
			settings.data.gamePassword = await settingsApi.putGamePassword('');
			audit.record('settings.credentials', { kind: 'settings', id: 'game-password' }, { operation: 'remove' });
			notifySaved(t('parametres-comptes.settings.game.password.removed'), !mode.live);
		} catch (e) {
			toast.error(apiErrorText(e));
			throw e;
		}
	}

	const lowercaseTag = (raw: string) => raw.trim().slice(0, 32);
</script>

<div class="stack">
	{#if serverError}
		<Alert kind="error" dismissible ondismiss={() => (serverError = null)}>{serverError}</Alert>
	{/if}

	<div class="grid-2">
		<Panel title={t('parametres-comptes.settings.game.identity.title')} icon={Gamepad2} subtitle={t('parametres-comptes.settings.game.identity.subtitle')}>
			<div class="stack">
				<TextInput
					label={t('parametres-comptes.settings.game.name')}
					bind:value={draft.name}
					required
					maxlength={50}
					disabled={!canManage}
					error={errors.name}
				/>
				<Textarea
					label={t('parametres-comptes.settings.game.descriptionField')}
					bind:value={draft.description}
					rows={3}
					maxlength={500}
					counter
					disabled={!canManage}
					hint={t('parametres-comptes.settings.game.descriptionHint')}
				/>
				<TagsInput
					label={t('parametres-comptes.settings.game.tags')}
					bind:value={draft.tags}
					placeholder={t('parametres-comptes.settings.game.tagsPlaceholder')}
					hint={t('parametres-comptes.settings.game.tagsHint')}
					disabled={!canManage}
					max={20}
					normalize={lowercaseTag}
				/>
			</div>
		</Panel>

		<Panel title={t('parametres-comptes.settings.game.access.title')} icon={Eye}>
			<div class="stack">
				<Toggle
					bind:checked={draft.visibilityPublic}
					label={t('parametres-comptes.settings.game.access.public')}
					description={t('parametres-comptes.settings.game.access.publicDesc')}
					disabled={!canManage}
				/>
				{#if publicWithoutCreds}
					<Alert kind="error" compact>
						{t('parametres-comptes.errors.settings.public_needs_credentials')}
						{#snippet actions()}
							<Button size="sm" icon={KeyRound} onclick={() => ongoto('credentials')}>{t('parametres-comptes.settings.game.access.credsLink')}</Button>
						{/snippet}
					</Alert>
				{:else if draft.visibilityPublic}
					<p class="dim small">{t('parametres-comptes.settings.game.access.publicAs', { username: creds.username ?? '—' })}</p>
				{/if}
				<Toggle
					bind:checked={draft.visibilityLan}
					label={t('parametres-comptes.settings.game.access.lan')}
					description={t('parametres-comptes.settings.game.access.lanDesc')}
					disabled={!canManage}
				/>
				<Toggle
					bind:checked={draft.requireUserVerification}
					label={t('parametres-comptes.settings.game.access.verification')}
					description={t('parametres-comptes.settings.game.access.verificationDesc')}
					disabled={!canManage}
				/>
				<div class="numbers">
					<NumberInput
						label={t('parametres-comptes.settings.game.access.maxPlayers')}
						bind:value={draft.maxPlayers}
						min={0}
						max={65535}
						hint={t('parametres-comptes.settings.game.access.zeroUnlimited')}
						disabled={!canManage}
					/>
					<NumberInput
						label={t('parametres-comptes.settings.game.access.afk')}
						bind:value={draft.afkAutokickMin}
						min={0}
						max={1440}
						unit={t('parametres-comptes.settings.units.min')}
						hint={t('parametres-comptes.settings.game.access.zeroNever')}
						disabled={!canManage}
					/>
					<NumberInput
						label={t('parametres-comptes.settings.game.access.upload')}
						bind:value={draft.maxUploadKbps}
						min={0}
						max={100000}
						step={100}
						unit={t('parametres-comptes.settings.units.kbps')}
						hint={t('parametres-comptes.settings.game.access.zeroUnlimited')}
						disabled={!canManage}
					/>
				</div>

				<div class="secret">
					<Lock size={15} aria-hidden="true" />
					<div class="secret-text">
						<span class="label">{t('parametres-comptes.settings.game.password.label')}</span>
						{#if settings.data.gamePassword.set}
							<Badge status="ok">{t('parametres-comptes.settings.game.password.set')}</Badge>
						{:else}
							<Badge status="neutral">{t('parametres-comptes.settings.game.password.notSet')}</Badge>
						{/if}
						{#if settings.data.gamePassword.updatedAt}
							<span class="dim small">
								{t('parametres-comptes.settings.updatedBy', {
									when: formatRelative(settings.data.gamePassword.updatedAt, clock.now),
									by: settings.data.gamePassword.updatedBy ?? '—'
								})}
							</span>
						{/if}
					</div>
					{#if canSecrets}
						<Button size="sm" icon={KeyRound} onclick={openPassword}>
							{settings.data.gamePassword.set ? t('parametres-comptes.settings.game.password.change') : t('parametres-comptes.settings.game.password.define')}
						</Button>
						{#if settings.data.gamePassword.set}
							<Button size="sm" variant="ghost" icon={Trash2} onclick={() => (pwRemoveOpen = true)}>{t('common.actions.remove')}</Button>
						{/if}
					{:else}
						<span class="dim small">{t('parametres-comptes.settings.ownerOnly')}</span>
					{/if}
				</div>
			</div>
		</Panel>

		<Panel title={t('parametres-comptes.settings.game.saving.title')} icon={Pause}>
			<div class="stack">
				<Toggle
					bind:checked={draft.autoPause}
					label={t('parametres-comptes.settings.game.saving.autoPause')}
					description={t('parametres-comptes.settings.game.saving.autoPauseDesc')}
					disabled={!canManage}
				/>
				<Toggle
					bind:checked={draft.onlyAdminsCanPause}
					label={t('parametres-comptes.settings.game.saving.adminsPause')}
					description={t('parametres-comptes.settings.game.saving.adminsPauseDesc')}
					disabled={!canManage}
				/>
				<div class="moved">
					<span class="dim small">{t('parametres-comptes.settings.game.saving.moved')}</span>
					<Button size="sm" icon={SaveIcon} onclick={() => ongoto('saving')}>{t('parametres-comptes.settings.game.saving.movedLink')}</Button>
				</div>
			</div>
		</Panel>

		<Panel title={t('parametres-comptes.settings.game.commands.title')} icon={Terminal}>
			<div class="stack">
				<Select
					label={t('parametres-comptes.settings.game.commands.allow')}
					bind:value={draft.allowCommands}
					options={commandOptions}
					disabled={!canManage}
					hint={t(`parametres-comptes.settings.game.commands.hints.${draft.allowCommands}`)}
				/>
				{#if draft.allowCommands === 'true'}
					<Alert kind="error" compact>{t('parametres-comptes.settings.game.commands.warnTrue')}</Alert>
				{/if}
				<p class="dim small">{t('parametres-comptes.settings.game.commands.note')}</p>
			</div>
		</Panel>
	</div>

	<div class="grid-2">
		<Panel title={t('parametres-comptes.settings.game.overrides.title')} icon={Layers} subtitle={t('parametres-comptes.settings.game.overrides.subtitle')}>
			{#if overrides.length}
				<ul class="overrides">
					{#each overrides as o (o.id)}
						<li>
							<a href="/saves/{o.id}">{o.name}</a>
							<span class="keys">
								{#each o.keys as key (key)}<code>{key}</code>{/each}
							</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="dim">{t('parametres-comptes.settings.game.overrides.none')}</p>
			{/if}
		</Panel>
		<Panel title={t('parametres-comptes.settings.game.preview.title')} icon={FileJson} subtitle={t('parametres-comptes.settings.game.preview.subtitle')}>
			<CodeBlock code={preview} title="server-settings.json" maxHeight="320px" />
		</Panel>
	</div>

	{#if canManage}
		<SaveBar {dirty} {saving} blocked={!valid} note={dirty && !valid ? t('parametres-comptes.settings.saveBar.invalid') : undefined} onsave={save} onreset={reset} />
	{/if}
</div>

<Modal bind:open={pwOpen} title={t('parametres-comptes.settings.game.password.dialogTitle')} icon={Lock} size="sm" locked={pwSaving}>
	<div class="stack">
		<p>{t('parametres-comptes.settings.game.password.dialogText')}</p>
		<TextInput
			label={t('parametres-comptes.settings.game.password.field')}
			type="password"
			revealable
			bind:value={pwValue}
			autocomplete="new-password"
			maxlength={128}
		/>
	</div>
	{#snippet footer()}
		<Button variant="ghost" disabled={pwSaving} onclick={() => (pwOpen = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="confirm" icon={KeyRound} loading={pwSaving} disabled={!pwValue} onclick={savePassword}>{t('common.actions.save')}</Button>
	{/snippet}
</Modal>

<ConfirmDialog
	bind:open={pwRemoveOpen}
	title={t('parametres-comptes.settings.game.password.removeTitle')}
	message={t('parametres-comptes.settings.game.password.removeText')}
	confirmLabel={t('common.actions.remove')}
	variant="danger"
	onconfirm={removePassword}
/>

<style>
	.numbers {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-4);
	}

	.small {
		font-size: var(--fs-sm);
	}

	.moved {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-3);
		padding-top: var(--sp-3);
		border-top: 1px solid var(--c-divider);
	}

	.secret {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-3);
		padding: var(--sp-3) var(--sp-4);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		color: var(--c-ocre);
	}

	.secret-text {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-3);
		flex: 1;
		color: var(--c-text);
	}

	.label {
		font-weight: 600;
	}

	.overrides {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}

	.overrides li {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: var(--sp-3);
	}

	.keys {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}

	code {
		font-family: var(--font-mono);
		font-size: var(--fs-xs);
		padding: 0 var(--sp-2);
		background: var(--c-deep);
		color: var(--c-ocre);
		border-radius: var(--radius);
	}
</style>
