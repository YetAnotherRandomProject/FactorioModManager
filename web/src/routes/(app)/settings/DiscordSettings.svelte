<!--
	Onglet « Discord » (PLAN.md §5.8) : webhook (secret, propriétaire), langue des notifications,
	événements notifiés, bouton de test et aperçu des messages dans la langue choisie.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { Bell, Check, Lock, MessageSquare, Pencil, Send, Trash2, Webhook, X } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatRelative, t, type Locale } from '#lib/i18n/index.ts';
	import { audit } from '#lib/mock/audit.svelte.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import {
		apiErrorText,
		DISCORD_EVENTS,
		DISCORD_HOSTS,
		renderDiscordTemplate,
		settingsApi,
		validateDiscordUrl,
		type DiscordEvent
	} from '#lib/mock/parametres-comptes.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Badge, Button, Checkbox, ConfirmDialog, Panel, Segmented, Select, TextInput, toast } from '#lib/ui/index.ts';
	import SaveBar from './SaveBar.svelte';
	import { draftOf, same, settings } from './settings.svelte.ts';

	const P = 'parametres-comptes.settings.discord';
	const canManage = $derived(session.can('settings.manage'));
	const canSecrets = $derived(session.can('secrets'));
	const saved = $derived(settings.data.discord);

	let locale = $state<Locale>(settings.data.discord.locale);
	let events = $state<Record<DiscordEvent, boolean>>(draftOf(settings.data.discord.events));
	let editingUrl = $state(!settings.data.discord.configured);
	let url = $state('');
	let saving = $state(false);
	let serverError = $state<string | null>(null);

	const urlError = $derived(editingUrl && url.trim() ? validateDiscordUrl(url) : null);
	const urlChanged = $derived(editingUrl && url.trim() !== '');
	const dirty = $derived(urlChanged || locale !== saved.locale || !same(events, saved.events));
	const valid = $derived(!urlError);

	/** Règles de l'URL, affichées en liste de contrôle pendant la saisie. */
	const rules = $derived.by(() => {
		let parsed: URL | null = null;
		try {
			parsed = new URL(url.trim());
		} catch {
			parsed = null;
		}
		return [
			{ id: 'https', ok: parsed?.protocol === 'https:' },
			{ id: 'host', ok: !!parsed && (DISCORD_HOSTS as readonly string[]).includes(parsed.hostname) },
			{ id: 'userinfo', ok: !!parsed && !parsed.username && !parsed.password && !parsed.port },
			{ id: 'path', ok: !!parsed && /^\/api\/webhooks\/\d+\/[\w-]+\/?$/.test(parsed.pathname) }
		];
	});

	const localeOptions = $derived([
		{ value: 'fr' as Locale, label: t('parametres-comptes.settings.locales.fr') },
		{ value: 'en' as Locale, label: t('parametres-comptes.settings.locales.en') }
	]);

	function reset() {
		locale = saved.locale;
		events = draftOf(saved.events);
		editingUrl = !saved.configured;
		url = '';
		serverError = null;
	}

	async function save() {
		if (!valid || saving) return;
		saving = true;
		serverError = null;
		try {
			const result = await settingsApi.putDiscord({ url: urlChanged ? url : null, locale, events: $state.snapshot(events) as Record<DiscordEvent, boolean> });
			settings.data.discord = result;
			audit.record(urlChanged ? 'settings.credentials' : 'settings.update', { kind: 'settings', id: 'discord' }, urlChanged ? { operation: 'webhook' } : { locale });
			editingUrl = false;
			url = '';
			toast.success(t(`${P}.saved`));
		} catch (e) {
			serverError = apiErrorText(e);
		} finally {
			saving = false;
		}
	}

	/* ---- Retrait du webhook ---- */

	let removeOpen = $state(false);

	async function removeWebhook() {
		try {
			settings.data.discord = await settingsApi.putDiscord({ url: '', locale: saved.locale, events: $state.snapshot(saved.events) as Record<DiscordEvent, boolean> });
			audit.record('settings.credentials', { kind: 'settings', id: 'discord' }, { operation: 'remove' });
			editingUrl = true;
			toast.success(t(`${P}.removed`));
		} catch (e) {
			toast.error(apiErrorText(e));
			throw e;
		}
	}

	/* ---- Test ---- */

	let testing = $state(false);
	let retryInfo = $state<number | null>(null);

	async function test() {
		testing = true;
		retryInfo = null;
		try {
			settings.data.discord = await settingsApi.testDiscord((s) => {
				retryInfo = s;
				toast.info(t(`${P}.testRetry`, { seconds: s }));
			});
			toast.success(t(`${P}.testOk`, { locale: t(`parametres-comptes.settings.locales.${saved.locale}`) }));
		} catch (e) {
			toast.error(apiErrorText(e));
		} finally {
			testing = false;
			retryInfo = null;
		}
	}

	/* ---- Aperçu ---- */

	let sample = $state<DiscordEvent>('start');
	/** Événements que fmm-server envoie (mises à jour et mods disparus : pas encore). */
	const shownEvents = $derived(mode.live ? DISCORD_EVENTS.filter((e) => e !== 'updates' && e !== 'mod_vanished') : DISCORD_EVENTS);
	const sampleOptions = $derived(shownEvents.map((e) => ({ value: e, label: t(`${P}.events.${e}.label`) })));
	const values = $derived({
		server: settings.data.game.name,
		save: server.activeSave?.name ?? '—',
		version: server.installVersion,
		account: session.account?.username ?? '—'
	});
	const previewTest = $derived(renderDiscordTemplate(locale, 'test', values));
	const previewSample = $derived(renderDiscordTemplate(locale, sample, values));
	const sampleColor = $derived(
		sample === 'crash' || sample === 'backup_failed' ? 'var(--c-red)' : sample === 'start' || sample === 'backup_ok' || sample === 'migration_done' ? 'var(--c-green)' : 'var(--c-orange)'
	);
</script>

{#snippet embed(message: { title: string; text: string }, color: string)}
	<div class="embed" style:--embed={color}>
		<span class="embed-author">{settings.data.game.name}</span>
		<span class="embed-title">{message.title}</span>
		<span class="embed-text">{message.text}</span>
		<span class="embed-foot">FMM Server</span>
	</div>
{/snippet}

<div class="stack">
	{#if serverError}
		<Alert kind="error" dismissible ondismiss={() => (serverError = null)}>{serverError}</Alert>
	{/if}

	<div class="grid-2">
		<div class="stack">
			<Panel title={t(`${P}.webhook.title`)} icon={Webhook}>
				{#snippet actions()}
					{#if saved.configured}
						<Badge status="ok" dot>{t(`${P}.webhook.configured`)}</Badge>
					{:else}
						<Badge status="neutral" dot>{t(`${P}.webhook.none`)}</Badge>
					{/if}
				{/snippet}
				<div class="stack">
					{#if saved.configured && saved.urlMasked}
						<div class="masked">
							<Lock size={14} aria-hidden="true" />
							<span class="mono">{saved.urlMasked}</span>
						</div>
						<p class="dim small">
							{t('parametres-comptes.settings.updatedBy', { when: formatRelative(saved.updatedAt ?? 0, clock.now), by: saved.updatedBy ?? '—' })}
						</p>
					{/if}

					{#if canSecrets}
						{#if editingUrl}
							<TextInput
								label={saved.configured ? t(`${P}.webhook.newUrl`) : t(`${P}.webhook.url`)}
								type="url"
								mono
								bind:value={url}
								placeholder="https://discord.com/api/webhooks/…"
								autocomplete="off"
								hint={t(`${P}.webhook.urlHint`)}
								error={urlError ? t(`parametres-comptes.errors.${urlError}`) : null}
							/>
							{#if url.trim()}
								<ul class="rules">
									{#each rules as rule (rule.id)}
										<li class:ok={rule.ok}>
											{#if rule.ok}<Check size={13} aria-hidden="true" />{:else}<X size={13} aria-hidden="true" />{/if}
											{t(`${P}.webhook.rules.${rule.id}`)}
										</li>
									{/each}
								</ul>
							{/if}
							{#if saved.configured}
								<div><Button size="sm" variant="ghost" onclick={() => ((editingUrl = false), (url = ''))}>{t('common.actions.cancel')}</Button></div>
							{/if}
						{:else}
							<div class="buttons">
								<Button size="sm" icon={Pencil} onclick={() => (editingUrl = true)}>{t(`${P}.webhook.change`)}</Button>
								<Button size="sm" variant="ghost" icon={Trash2} onclick={() => (removeOpen = true)}>{t(`${P}.webhook.remove`)}</Button>
							</div>
						{/if}
					{:else}
						<p class="dim small"><Lock size={12} aria-hidden="true" /> {t('parametres-comptes.settings.ownerOnly')}</p>
					{/if}
				</div>
			</Panel>

			<Panel title={t(`${P}.language.title`)} icon={MessageSquare}>
				<div class="stack">
					<Segmented options={localeOptions} bind:value={locale} label={t(`${P}.language.title`)} />
					<p class="dim small">{t(`${P}.language.hint`)}</p>
				</div>
			</Panel>

			<Panel title={t(`${P}.test.title`)} icon={Send}>
				<div class="stack">
					<p class="small">{t(`${P}.test.text`)}</p>
					<div class="buttons">
						<Button variant="primary" icon={Send} loading={testing} disabled={!saved.configured || urlChanged || !canManage} onclick={test}>
							{t(`${P}.test.button`)}
						</Button>
						{#if retryInfo !== null}
							<Badge status="warn">{t(`${P}.testRetryShort`, { seconds: retryInfo })}</Badge>
						{/if}
					</div>
					{#if urlChanged}
						<p class="warn small">{t(`${P}.test.saveFirst`)}</p>
					{:else if !saved.configured}
						<p class="dim small">{t(`${P}.test.noWebhook`)}</p>
					{/if}
					{#if saved.lastTest}
						<p class="dim small">
							{t(saved.lastTest.ok ? `${P}.test.lastOk` : `${P}.test.lastFailed`, { when: formatRelative(saved.lastTest.at, clock.now) })}
						</p>
					{/if}
				</div>
			</Panel>
		</div>

		<div class="stack">
			<Panel title={t(`${P}.events.title`)} icon={Bell} subtitle={t(`${P}.events.subtitle`)}>
				<div class="events">
					{#each shownEvents as event (event)}
						<Checkbox
							bind:checked={events[event]}
							label={t(`${P}.events.${event}.label`)}
							description={t(`${P}.events.${event}.desc`)}
							disabled={!canManage}
						/>
					{/each}
				</div>
			</Panel>

			<Panel title={t(`${P}.preview.title`)} icon={MessageSquare} subtitle={t(`${P}.preview.subtitle`, { locale: t(`parametres-comptes.settings.locales.${locale}`) })}>
				<div class="stack">
					{@render embed(previewTest, 'var(--c-info)')}
					<Select label={t(`${P}.preview.sample`)} bind:value={sample} options={sampleOptions} size="sm" />
					{@render embed(previewSample, sampleColor)}
					{#if !events[sample]}
						<p class="dim small">{t(`${P}.preview.disabled`)}</p>
					{/if}
					<p class="dim small">{t(`${P}.preview.safety`)}</p>
				</div>
			</Panel>
		</div>
	</div>

	{#if canManage}
		<SaveBar {dirty} {saving} blocked={!valid} note={dirty && !valid ? t('parametres-comptes.settings.saveBar.invalid') : undefined} onsave={save} onreset={reset} />
	{/if}
</div>

<ConfirmDialog
	bind:open={removeOpen}
	title={t(`${P}.webhook.removeTitle`)}
	message={t(`${P}.webhook.removeText`)}
	confirmLabel={t(`${P}.webhook.remove`)}
	variant="danger"
	onconfirm={removeWebhook}
/>

<style>
	.masked {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-3) var(--sp-4);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		color: var(--c-ocre);
		overflow-wrap: anywhere;
		font-size: var(--fs-sm);
	}

	.rules {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--sp-1);
		font-size: var(--fs-sm);
	}

	.rules li {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		color: var(--c-error);
	}

	.rules li.ok {
		color: var(--c-ok);
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-3);
	}

	.events {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: var(--sp-3) var(--sp-5);
	}

	.embed {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		padding: var(--sp-3) var(--sp-4);
		background: var(--c-deep);
		box-shadow:
			var(--sh-inset),
			inset 4px 0 0 var(--embed);
		border-radius: var(--radius);
	}

	.embed-author {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}

	.embed-title {
		font-weight: 700;
		color: var(--c-heading);
	}

	.embed-text {
		font-size: var(--fs-sm);
	}

	.embed-foot {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
	}

	.small {
		font-size: var(--fs-sm);
	}

	.warn {
		color: var(--c-warn);
	}
</style>
