<!--
	Joueurs : ajout à une liste (admins, whitelist, bannis). Nom validé et assaini, suggestions
	parmi les joueurs connus, raison pour un bannissement, aperçu de la commande RCON ou de
	l'écriture au prochain démarrage.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { Ban, ListChecks, Shield, User } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatRelative, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { PLAYER_REASON_MAX } from '#lib/mock/mods-joueurs.ts';
	import type { PlayerListKind } from '#lib/mock/types.ts';
	import { Alert, Button, Modal, TextInput, Textarea, toast } from '#lib/ui/index.ts';
	import { players, sanitizeName, sanitizeReason, type PlayerError } from './players.svelte.ts';

	interface Props {
		open?: boolean;
		kind: PlayerListKind;
		initialName?: string;
	}

	let { open = $bindable(false), kind, initialName = '' }: Props = $props();

	let name = $state('');
	let reason = $state('');
	let touched = $state(false);
	let saving = $state(false);
	let serverError = $state<PlayerError | null>(null);

	$effect(() => {
		if (!open) return;
		untrack(() => {
			name = initialName;
			reason = '';
			touched = initialName !== '';
			saving = false;
			serverError = null;
		});
	});

	const clean = $derived(sanitizeName(name));
	const error = $derived(players.validate(kind, name, reason));
	const shownError = $derived(serverError ?? (touched && error && error !== 'reason_too_long' ? error : null));
	const known = $derived(clean ? players.knownPlayer(clean) : undefined);
	const online = $derived(clean ? players.isOnline(clean) : false);
	const suggestions = $derived.by(() => {
		const q = clean.toLowerCase();
		return players.known
			.filter((p) => !players.has(kind, p.username) && (!q || p.username.toLowerCase().includes(q)) && p.username.toLowerCase() !== q)
			.sort((a, b) => b.lastSeen - a.lastSeen)
			.slice(0, 6);
	});
	const icon = $derived(kind === 'admin' ? Shield : kind === 'ban' ? Ban : ListChecks);

	async function submit(event?: SubmitEvent) {
		event?.preventDefault();
		touched = true;
		if (error) return;
		saving = true;
		const result = await players.add(kind, name, reason);
		saving = false;
		if (!result.ok) {
			serverError = result.error;
			return;
		}
		open = false;
		toast.success(t(`mods-joueurs.players.applied.${result.applied}`), {
			title: t(`mods-joueurs.players.added.${kind}`, { player: clean })
		});
	}
</script>

<Modal bind:open title={t(`mods-joueurs.players.actions.add.${kind}`)} {icon} size="md" tone={kind === 'ban' ? 'danger' : 'default'} locked={saving}>
	<form id="add-player-form" class="stack" onsubmit={submit} novalidate>
		<TextInput
			bind:value={name}
			label={t('mods-joueurs.players.form.name')}
			hint={t('mods-joueurs.players.form.nameHint')}
			error={shownError ? t(`mods-joueurs.players.errors.${shownError}`, { player: clean, list: t(`mods-joueurs.players.kinds.${kind}`) }) : null}
			icon={User}
			required
			maxlength={60}
			autocomplete="off"
			oninput={() => {
				serverError = null;
				touched = true;
			}}
		/>

		{#if suggestions.length}
			<div class="suggest">
				<span class="dim small">{t('mods-joueurs.players.form.suggestions')}</span>
				{#each suggestions as p (p.username)}
					<button type="button" class="chip" onclick={() => ((name = p.username), (touched = true), (serverError = null))}>
						{p.username}
					</button>
				{/each}
			</div>
		{/if}

		{#if clean && !error}
			{#if known}
				<p class="dim small">
					{t('mods-joueurs.players.form.known', { when: formatRelative(known.lastSeen, clock.now), count: known.sessions })}
					{#if online}· <strong class="ok">{t('common.status.online')}</strong>{/if}
				</p>
			{:else}
				<Alert kind="info" compact>{t('mods-joueurs.players.form.unknown', { player: clean })}</Alert>
			{/if}
		{/if}

		{#if kind === 'ban'}
			<Textarea
				bind:value={reason}
				label={t('common.fields.reason')}
				placeholder={t('mods-joueurs.players.form.reasonPlaceholder')}
				rows={2}
				maxlength={PLAYER_REASON_MAX}
				counter
				optional
				hint={t('mods-joueurs.players.form.reasonHint')}
			/>
			{#if online}
				<Alert kind="warn" compact>{t('mods-joueurs.players.form.banOnline', { player: clean })}</Alert>
			{/if}
			{#if clean && players.isAdmin(clean)}
				<Alert kind="warn" compact>{t('mods-joueurs.players.form.banAdmin', { player: clean })}</Alert>
			{/if}
		{/if}

		{#if kind === 'whitelist' && clean && players.has('ban', clean)}
			<Alert kind="warn" compact>{t('mods-joueurs.players.form.whitelistBanned', { player: clean })}</Alert>
		{/if}

		{#if kind === 'admin'}
			<Alert kind="warn" compact>{t('mods-joueurs.players.form.adminWarn')}</Alert>
		{/if}

		<div class="effect">
			<span class="muted small">{t(`mods-joueurs.players.applied.${server.isRunning ? 'rcon' : 'next_start'}`)}</span>
			{#if server.isRunning}
				<code>{players.command(kind, 'add', clean || '…', sanitizeReason(reason))}</code>
			{:else}
				<code>{players.fileName(kind)}</code>
			{/if}
		</div>
	</form>

	{#snippet footer()}
		<span class="spacer"></span>
		<Button variant="ghost" disabled={saving} onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button
			type="submit"
			form="add-player-form"
			variant={kind === 'ban' ? 'danger' : 'confirm'}
			icon={icon}
			loading={saving}
			disabled={saving || (touched && !!error)}
		>
			{t(`mods-joueurs.players.form.submit.${kind}`)}
		</Button>
	{/snippet}
</Modal>

<style>
	.small {
		font-size: var(--fs-sm);
		margin: 0;
	}

	.ok {
		color: var(--c-ok);
	}

	.suggest {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-1);
	}

	.chip {
		padding: 0 var(--sp-2);
		min-height: var(--control-h-sm);
		font: inherit;
		font-size: var(--fs-sm);
		color: var(--c-text);
		background: var(--c-shallow);
		border: 0;
		border-radius: var(--radius);
		box-shadow: var(--sh-btn);
		cursor: pointer;
	}

	.chip:hover {
		background: var(--c-row-hover);
	}

	.effect {
		display: grid;
		gap: var(--sp-1);
	}

	.effect code {
		font-family: var(--font-mono);
		font-size: var(--fs-sm);
		padding: var(--sp-1) var(--sp-2);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		white-space: pre-wrap;
		word-break: break-all;
	}
</style>
