<!--
	Onglet « Accès et distribution » : URL publique, HTTPS (off / ACME / certificats), écouteurs,
	publication dans le matchmaking, liens donnés aux joueurs et vérification de l'accès.
	Seule la partie en cours est distribuée (décision du plan, §4.4).
-->
<script lang="ts">
	import { CircleCheck, CircleMinus, CircleX, Copy, Globe, Link2, Lock, Network, Radar, Share2, ShieldCheck, TriangleAlert } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { audit } from '#lib/mock/audit.svelte.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import {
		apiErrorText,
		joinLinks,
		settingsApi,
		validatePublicUrl,
		type NetworkSettings,
		type ReachabilityCheck,
		type TlsMode
	} from '#lib/mock/parametres-comptes.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { mode } from '#lib/api/mode.ts';
	import { Alert, Badge, Button, CodeBlock, Panel, Segmented, Spinner, Table, TextInput, Toggle, toast } from '#lib/ui/index.ts';
	import type { Column } from '#lib/ui/types.ts';
	import SaveBar from './SaveBar.svelte';
	import TagsInput from './TagsInput.svelte';
	import { draftOf, notifySaved, same, settings } from './settings.svelte.ts';

	interface Props {
		ongoto: (tab: string) => void;
	}

	let { ongoto }: Props = $props();

	const P = 'parametres-comptes.settings.network';
	const canManage = $derived(session.can('settings.manage'));

	let draft = $state<NetworkSettings>(draftOf(settings.data.network));
	let saving = $state(false);
	let serverError = $state<string | null>(null);

	const saved = $derived(settings.data.network);
	const dirty = $derived(!same({ ...draft, restartRequired: false }, { ...saved, restartRequired: false }));
	const gamePublic = $derived(settings.data.game.visibilityPublic);

	const errors = $derived({
		url: (() => {
			const code = validatePublicUrl(draft.publicUrl);
			return code ? t(`parametres-comptes.errors.${code}`) : null;
		})(),
		domains: draft.tlsMode === 'acme' && draft.tlsDomains.length === 0 ? t('parametres-comptes.errors.network.acme_needs_domain') : null,
		email: draft.tlsMode === 'acme' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(draft.tlsEmail.trim()) ? t('parametres-comptes.errors.network.acme_needs_email') : null,
		cert: draft.tlsMode === 'files' && !draft.tlsCert.trim() ? t('parametres-comptes.errors.network.files_need_paths') : null,
		key: draft.tlsMode === 'files' && !draft.tlsKey.trim() ? t('parametres-comptes.errors.network.files_need_paths') : null
	});
	const valid = $derived(Object.values(errors).every((e) => e === null));
	const isHttp = $derived(!errors.url && draft.publicUrl.trim().startsWith('http:'));
	const links = $derived(joinLinks(draft.publicUrl, draft.gameHost, draft.gamePort));

	const tlsOptions = $derived([
		{ value: 'off' as TlsMode, label: t(`${P}.tls.modes.off`) },
		{ value: 'acme' as TlsMode, label: t(`${P}.tls.modes.acme`) },
		{ value: 'files' as TlsMode, label: t(`${P}.tls.modes.files`) }
	]);

	function reset() {
		draft = draftOf(saved);
		serverError = null;
	}

	async function save() {
		if (!valid || saving) return;
		saving = true;
		serverError = null;
		try {
			const result = await settingsApi.putNetwork($state.snapshot(draft) as NetworkSettings);
			const restartBefore = saved.restartRequired;
			settings.data.network = result;
			draft = draftOf(result);
			audit.record('settings.update', { kind: 'settings', id: 'network' }, { public_url: result.publicUrl, tls: result.tlsMode, matchmaking: String(result.publishInMatchmaking) });
			if (result.restartRequired && !restartBefore) toast.warn(t(`${P}.restartRequired`));
			notifySaved(t(`${P}.saved`), result.publishInMatchmaking !== restartBefore);
		} catch (e) {
			serverError = apiErrorText(e);
		} finally {
			saving = false;
		}
	}

	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(t('common.actions.copied'));
		} catch {
			toast.error(t('common.errors.unknown'));
		}
	}

	/* ---- Écouteurs (PLAN.md §4.0) ---- */

	interface Listener {
		id: 'public' | 'admin' | 'tls';
		address: string;
		source: string;
	}

	const listeners = $derived<Listener[]>([
		{ id: 'public', address: draft.publicListen, source: 'config' },
		{ id: 'admin', address: draft.adminListen, source: draft.adminListenSource },
		...(draft.tlsMode !== 'off' ? [{ id: 'tls' as const, address: draft.tlsListen, source: 'ui' }] : [])
	]);

	const listenerColumns = $derived<Column<Listener>[]>([
		{ key: 'id', label: t(`${P}.listeners.name`), value: (r) => t(`${P}.listeners.kinds.${r.id}`), width: '22%' },
		{ key: 'address', label: t(`${P}.listeners.address`), mono: true, width: '22%' },
		{ key: 'serves', label: t(`${P}.listeners.serves`), value: (r) => t(`${P}.listeners.servesText.${r.id}`) },
		{ key: 'source', label: t(`${P}.listeners.source`), cell: sourceCell, width: '120px' }
	]);

	/* ---- Vérification de l'accès ---- */

	let checking = $state(false);
	let checks = $state<ReachabilityCheck[]>([]);

	async function runChecks() {
		if (dirty) {
			toast.info(t(`${P}.check.savedOnly`));
		}
		checking = true;
		checks = [];
		await settingsApi.checkReachability((c) => (checks = [...checks, c]));
		checking = false;
		const problems = checks.filter((c) => c.status === 'error' || c.status === 'warn').length;
		if (problems) toast.warn(t(`${P}.check.done`, { count: problems }));
		else toast.success(t(`${P}.check.allOk`));
	}

	const checkIcon = { ok: CircleCheck, warn: TriangleAlert, error: CircleX, skipped: CircleMinus } as const;

	const caddy = $derived(`${new URL(errors.url ? 'https://mods.example.org' : draft.publicUrl).host} {\n\treverse_proxy 127.0.0.1:8080 {\n\t\tflush_interval -1\n\t}\n}`);
	const nginx = `location / {\n\tproxy_pass http://127.0.0.1:8080;\n\tproxy_buffering off;\n\tclient_max_body_size 1g;\n\tproxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n\tproxy_set_header X-Forwarded-Proto $scheme;\n}`;
</script>

{#snippet sourceCell(row: Listener)}
	<Badge status={row.source === 'env' ? 'warn' : row.source === 'ui' ? 'info' : 'neutral'}>{t(`${P}.sources.${row.source}`)}</Badge>
{/snippet}

{#snippet linkRow(label: string, value: string, hint?: string)}
	<div class="link-row">
		<div class="link-text">
			<span class="link-label">{label}</span>
			<span class="mono link-value">{value}</span>
			{#if hint}<span class="dim small">{hint}</span>{/if}
		</div>
		<Button size="sm" variant="ghost" icon={Copy} onclick={() => copy(value)}>{t('common.actions.copy')}</Button>
	</div>
{/snippet}

<div class="stack">
	{#if serverError}
		<Alert kind="error" dismissible ondismiss={() => (serverError = null)}>{serverError}</Alert>
	{/if}
	{#if saved.restartRequired}
		<Alert kind="warn" title={t(`${P}.restartTitle`)}>{t(`${P}.restartRequired`)}</Alert>
	{/if}

	<div class="grid-2">
		<Panel title={t(`${P}.url.title`)} icon={Globe}>
			<div class="stack">
				<TextInput
					label={t(`${P}.url.publicUrl`)}
					type="url"
					mono
					bind:value={draft.publicUrl}
					hint={t(`${P}.url.publicUrlHint`)}
					error={errors.url}
					disabled={!canManage}
				/>
				{#if isHttp && !mode.live}
					<Alert kind="warn" compact title={t(`${P}.url.httpTitle`)}>{t(`${P}.url.httpText`)}</Alert>
				{:else if !errors.url && !isHttp}
					<p class="ok small"><Lock size={12} aria-hidden="true" /> {t(`${P}.url.httpsOk`)}</p>
				{/if}
				<div class="row-fields">
					<TextInput label={t(`${P}.url.gameHost`)} mono bind:value={draft.gameHost} hint={t(`${P}.url.gameHostHint`)} disabled={!canManage} />
					<TextInput label={t(`${P}.url.gamePort`)} mono value={String(draft.gamePort)} readonly hint={mode.live ? undefined : t(`${P}.url.gamePortHint`)} />
				</div>
			</div>
		</Panel>

		{#if !mode.live}
		<Panel title={t(`${P}.tls.title`)} icon={ShieldCheck}>
			<div class="stack">
				<Segmented options={tlsOptions} bind:value={draft.tlsMode} label={t(`${P}.tls.title`)} />
				<p class="dim small">{t(`${P}.tls.hints.${draft.tlsMode}`)}</p>
				{#if draft.tlsMode === 'acme'}
					<TagsInput
						label={t(`${P}.tls.domains`)}
						bind:value={draft.tlsDomains}
						mono
						placeholder="mods.example.org"
						hint={t(`${P}.tls.domainsHint`)}
						error={errors.domains}
						normalize={(raw) => raw.trim().toLowerCase()}
						disabled={!canManage}
					/>
					<TextInput label={t(`${P}.tls.email`)} type="email" bind:value={draft.tlsEmail} hint={t(`${P}.tls.emailHint`)} error={errors.email} disabled={!canManage} />
					<TextInput label={t(`${P}.tls.listen`)} mono bind:value={draft.tlsListen} hint={t(`${P}.tls.listenHint`)} disabled={!canManage} />
					<Alert kind="info" compact>{t(`${P}.tls.acmePort`)}</Alert>
				{:else if draft.tlsMode === 'files'}
					<TextInput label={t(`${P}.tls.cert`)} mono bind:value={draft.tlsCert} placeholder="/data/tls/fullchain.pem" error={errors.cert} disabled={!canManage} />
					<TextInput label={t(`${P}.tls.key`)} mono bind:value={draft.tlsKey} placeholder="/data/tls/privkey.pem" error={errors.key} disabled={!canManage} />
					<TextInput label={t(`${P}.tls.listen`)} mono bind:value={draft.tlsListen} hint={t(`${P}.tls.listenHint`)} disabled={!canManage} />
					<p class="dim small">{t(`${P}.tls.reload`)}</p>
				{:else}
					<TagsInput
						label={t(`${P}.tls.trustedProxies`)}
						bind:value={draft.trustedProxies}
						mono
						placeholder="172.18.0.0/16"
						hint={t(`${P}.tls.trustedHint`)}
						disabled={!canManage}
					/>
					<div class="grid-2 tight">
						<CodeBlock title="Caddyfile" code={caddy} />
						<CodeBlock title="nginx" code={nginx} />
					</div>
				{/if}
			</div>
		</Panel>
		{:else}
		<Panel title={t(`${P}.tls.title`)} icon={ShieldCheck}>
			<div class="stack">
				<p class="dim small">{t(`${P}.tls.hints.off`)}</p>
				<div class="grid-2 tight">
					<CodeBlock title="Caddyfile" code={caddy} />
					<CodeBlock title="nginx" code={nginx} />
				</div>
			</div>
		</Panel>
		{/if}
	</div>

	{#if !mode.live}
	<Panel title={t(`${P}.listeners.title`)} icon={Network} subtitle={t(`${P}.listeners.subtitle`)} inset>
		<Table columns={listenerColumns} rows={listeners} rowKey={(r) => r.id} />
		{#snippet footer()}
			<div class="foot">
				<Toggle
					checked={draft.allowInsecureAdmin}
					label={t(`${P}.listeners.insecure`)}
					description={t(`${P}.listeners.insecureDesc`)}
					disabled
				/>
			</div>
		{/snippet}
	</Panel>
	{/if}

	<div class="grid-2">
		<Panel title={t(`${P}.distribution.title`)} icon={Share2}>
			{#snippet actions()}
				{#if server.distributed}
					<Badge status="ok" icon={Share2}>{t(`${P}.distribution.distributedNow`, { save: server.activeSave?.name ?? '—' })}</Badge>
				{:else}
					<Badge status="neutral">{t(`${P}.distribution.notDistributed`)}</Badge>
				{/if}
			{/snippet}
			<div class="stack">
				<Alert kind="info" compact>{t(`${P}.distribution.onlyRunning`)}</Alert>
				{#if !mode.live}
				<Toggle
					bind:checked={draft.publishInMatchmaking}
					label={t(`${P}.distribution.publish`)}
					description={t(`${P}.distribution.publishDesc`)}
					disabled={!canManage || (!gamePublic && !draft.publishInMatchmaking)}
				/>
				{#if !gamePublic}
					<Alert kind="warn" compact>
						{t('parametres-comptes.errors.network.matchmaking_needs_public')}
						{#snippet actions()}
							<Button size="sm" onclick={() => ongoto('game')}>{t(`${P}.distribution.toGame`)}</Button>
						{/snippet}
					</Alert>
				{/if}
				{#if draft.publishInMatchmaking}
					<div class="publish">
						<span class="dim small">{t(`${P}.distribution.adds`)}</span>
						<code>tags: "{links.tag}"</code>
						<code>description: "…\n{links.descriptionLine}"</code>
					</div>
				{/if}
				{/if}
				<p class="dim small">
					{t(`${P}.distribution.licenses`)}
					<a href="/mods">{t(`${P}.distribution.licensesLink`)}</a>
				</p>
			</div>
		</Panel>

		<Panel title={t(`${P}.links.title`)} icon={Link2} subtitle={t(`${P}.links.subtitle`)}>
			<div class="links">
				{@render linkRow(t(`${P}.links.full`), links.full, t(`${P}.links.fullHint`))}
				{#if mode.live}
					{@render linkRow(t(`${P}.links.manifest`), links.manifest, t(`${P}.links.manifestHint`))}
					{@render linkRow(t(`${P}.links.game`), links.game, t(`${P}.links.gameHint`))}
				{:else}
					{@render linkRow(t(`${P}.links.short`), links.short, t(`${P}.links.shortHint`))}
					{@render linkRow(t(`${P}.links.page`), links.page, t(`${P}.links.pageHint`))}
					{@render linkRow(t(`${P}.links.wellKnown`), links.wellKnown)}
				{/if}
			</div>
		</Panel>
	</div>

	{#if !mode.live}
	<Panel title={t(`${P}.check.title`)} icon={Radar} subtitle={t(`${P}.check.subtitle`)}>
		{#snippet actions()}
			<Button variant="primary" icon={Radar} loading={checking} onclick={runChecks}>{t(`${P}.check.run`)}</Button>
		{/snippet}
		{#if checks.length === 0 && !checking}
			<p class="dim">{t(`${P}.check.empty`)}</p>
		{:else}
			<ul class="checks">
				{#each checks as check (check.id)}
					{@const Icon = checkIcon[check.status]}
					<li class="check {check.status}">
						<Icon size={16} aria-hidden="true" />
						<div class="check-text">
							<span class="check-title">{t(`${P}.check.items.${check.id}.${check.status}`)}</span>
							<span class="mono dim small">{check.target}</span>
						</div>
					</li>
				{/each}
				{#if checking}
					<li class="check pending"><Spinner size={16} /> <span class="dim">{t(`${P}.check.running`)}</span></li>
				{/if}
			</ul>
		{/if}
	</Panel>
	{/if}

	{#if canManage}
		<SaveBar {dirty} {saving} blocked={!valid} note={dirty && !valid ? t('parametres-comptes.settings.saveBar.invalid') : undefined} onsave={save} onreset={reset} />
	{/if}
</div>

<style>
	.small {
		font-size: var(--fs-sm);
	}

	.ok {
		color: var(--c-ok);
		margin: 0;
	}

	.row-fields {
		display: grid;
		grid-template-columns: 2fr 1fr;
		gap: var(--sp-4);
	}

	.tight {
		gap: var(--sp-3);
	}

	.foot {
		padding: var(--sp-2) 0;
	}

	.publish {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		padding: var(--sp-3) var(--sp-4);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	code {
		font-family: var(--font-mono);
		font-size: var(--fs-sm);
		color: var(--c-ocre);
		overflow-wrap: anywhere;
	}

	.links {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}

	.link-row {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.link-text {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}

	.link-label {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.link-value {
		color: var(--c-ocre);
		overflow-wrap: anywhere;
		font-size: var(--fs-sm);
	}

	.checks {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}

	.check {
		display: flex;
		align-items: flex-start;
		gap: var(--sp-3);
	}

	.check-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.check-title {
		font-weight: 600;
	}

	.check.ok {
		color: var(--c-ok);
	}

	.check.warn {
		color: var(--c-warn);
	}

	.check.error {
		color: var(--c-error);
	}

	.check.skipped {
		color: var(--c-text-dim);
	}

	.check .check-title {
		color: var(--c-text);
	}

	.pending {
		align-items: center;
	}

	@media (max-width: 700px) {
		.row-fields {
			grid-template-columns: 1fr;
		}
	}
</style>
