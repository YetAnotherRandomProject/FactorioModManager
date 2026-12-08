<!--
	Dépôt de mods : fiche d'un fichier. Licence et confirmation, distribution (« ne jamais servir
	publiquement »), références, CRC mesurés par save, actions (patcher, télécharger, supprimer).
-->
<script lang="ts">
	import {
		CircleCheck,
		Copy,
		Download,
		EyeOff,
		FileArchive,
		Globe,
		Lock,
		Radio,
		ShieldCheck,
		Trash2,
		WandSparkles
	} from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatDate, formatDuration, formatRelative, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { crcMeasures, serveReason, servedByServer } from '#lib/mock/mods-joueurs.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import {
		Alert,
		Badge,
		Button,
		ConfirmDialog,
		IconButton,
		InsetBox,
		KeyValue,
		Panel,
		Toggle,
		Tooltip,
		toast
	} from '#lib/ui/index.ts';
	import type { KeyValueItem } from '#lib/ui/types.ts';
	import { repository, type RepoFile } from './repository.svelte.ts';

	interface Props {
		file: RepoFile;
		onconvert: () => void;
		ondeleted: () => void;
	}

	let { file, onconvert, ondeleted }: Props = $props();

	const canManage = $derived(session.can('game.manage'));
	const refs = $derived(repository.refs(file));
	const crcs = $derived(crcMeasures(file, repository.packs));
	const reason = $derived(serveReason(file));
	const served = $derived(servedByServer(file));
	const restricted = $derived(repository.isRestricted(file));
	const needsAck = $derived((restricted || file.origin === 'patched') && served);
	const live = $derived(repository.distributedNow(file));
	const replacing = $derived(repository.replacingUpdate(file));
	const grace = $derived(repository.graceRemaining(file, clock.now));
	const zipName = $derived(`${file.name}_${file.version}.zip`);

	let neverPublic = $state(false);
	let toggling = $state(false);
	let ackOpen = $state(false);
	let deleteOpen = $state(false);
	/** Après confirmation de la licence, rouvrir la distribution publique. */
	let enableAfterAck = false;

	$effect(() => {
		neverPublic = !file.servePublic;
	});

	async function onNeverPublic(value: boolean) {
		if (!value && needsAck && !file.licenseAck) {
			neverPublic = true;
			enableAfterAck = true;
			ackOpen = true;
			return;
		}
		toggling = true;
		await repository.setServePublic(file.sha1, !value);
		toggling = false;
		toast.success(t(value ? 'mods-joueurs.mods.detail.neverPublicOn' : 'mods-joueurs.mods.detail.neverPublicOff', { name: file.name }));
	}

	async function acknowledge() {
		await repository.acknowledgeLicense(file.sha1);
		if (enableAfterAck) await repository.setServePublic(file.sha1, true);
		enableAfterAck = false;
		toast.success(t('mods-joueurs.mods.detail.ackDone', { name: file.name }));
	}

	async function remove() {
		const count = await repository.remove([file.sha1]);
		if (count === 0) {
			toast.error(t('mods-joueurs.mods.detail.deleteBlocked', { count: refs.total }));
			throw new Error('referenced');
		}
		toast.success(t('mods-joueurs.mods.detail.deleted', { name: file.name, version: file.version }));
		ondeleted();
	}

	async function copySha1() {
		try {
			await navigator.clipboard.writeText(file.sha1);
			toast.success(t('mods-joueurs.mods.detail.sha1Copied'));
		} catch {
			toast.error(t('mods-joueurs.mods.detail.copyFailed'));
		}
	}

	function download() {
		toast.info(t('mods-joueurs.mods.detail.downloadStarted', { file: zipName }));
	}

	const items = $derived.by((): KeyValueItem[] => {
		const out: KeyValueItem[] = [
			{ label: t('mods-joueurs.mods.detail.fields.title'), value: file.title },
			{ label: t('common.fields.author'), value: file.author },
			{ label: t('common.fields.version'), value: file.version, mono: true },
			{ label: t('common.fields.source'), snippet: sourceValue },
			{ label: t('mods-joueurs.mods.detail.fields.portalStatus'), snippet: portalValue },
			{ label: t('mods-joueurs.mods.detail.fields.factorioVersion'), value: file.factorioVersion, mono: true },
			{ label: t('common.fields.size'), value: formatBytes(file.size) },
			{ label: t('common.fields.sha1'), value: file.sha1, mono: true }
		];
		if (file.portalSha1 && file.portalSha1 !== file.sha1) {
			out.push({ label: t('mods-joueurs.mods.detail.fields.portalSha1'), value: file.portalSha1, mono: true });
		}
		out.push({
			label: t('mods-joueurs.mods.detail.fields.added'),
			value: file.addedBy
				? t('mods-joueurs.mods.detail.fields.addedBy', { when: formatDate(file.addedAt, 'date'), account: file.addedBy })
				: t('mods-joueurs.mods.detail.fields.addedAuto', { when: formatDate(file.addedAt, 'date') })
		});
		if (file.dependencies.length) out.push({ label: t('mods-joueurs.mods.detail.fields.dependencies'), snippet: depsValue });
		return out;
	});
</script>

{#snippet sourceValue()}
	<Badge status={file.origin === 'portal' ? 'neutral' : reason === 'hash_mismatch' ? 'warn' : 'info'}>{t(`common.source.${file.origin}`)}</Badge>
	{#if file.patchedFrom}<span class="muted small">{t('mods-joueurs.mods.detail.fields.patchedFrom', { version: file.patchedFrom })}</span>{/if}
{/snippet}

{#snippet portalValue()}
	<span>{t(`common.portalStatus.${file.portalStatus}`)}</span>
	{#if file.portalStatus !== 'unknown'}
		<span class="dim small">{t('mods-joueurs.mods.detail.fields.checked', { when: formatRelative(file.portalCheckedAt, clock.now) })}</span>
	{/if}
{/snippet}

{#snippet depsValue()}
	<span class="deps">
		{#each file.dependencies as dep, i (i)}<code>{dep}</code>{/each}
	</span>
{/snippet}

<Panel title="{file.name} {file.version}" subtitle={file.summary || file.title} icon={FileArchive}>
	{#snippet actions()}
		<IconButton icon={Copy} label={t('mods-joueurs.mods.detail.copySha1')} size="sm" onclick={copySha1} />
		<IconButton icon={Download} label={t('mods-joueurs.mods.detail.download', { file: zipName })} size="sm" onclick={download} />
	{/snippet}

	<div class="stack">
		{#if file.portalStatus === 'version_deleted' || file.portalStatus === 'mod_deleted'}
			<Alert kind="warn" compact title={t(`mods-joueurs.mods.detail.portalGone.${file.portalStatus}`)}>
				{t('mods-joueurs.mods.detail.portalGone.text')}
			</Alert>
		{/if}

		{#if reason === 'hash_mismatch'}
			<Alert kind="warn" compact title={t('mods-joueurs.mods.detail.hash.title')}>
				{t('mods-joueurs.mods.detail.hash.text')}
				{#snippet actions()}
					{#if canManage}
						<Button size="sm" icon={WandSparkles} onclick={onconvert}>{t('mods-joueurs.mods.actions.convert')}</Button>
					{/if}
				{/snippet}
			</Alert>
		{/if}

		{#if file.origin === 'patched'}
			<Alert kind="info" compact title={t('mods-joueurs.mods.detail.patched.title', { from: file.patchedFrom ?? '?' })}>
				{#if file.patchNote}<p class="note">{t('mods-joueurs.mods.detail.patched.note', { note: file.patchNote })}</p>{/if}
				<p>{t('mods-joueurs.mods.detail.patched.text')}</p>
			</Alert>
			{#if replacing}
				<Alert kind="info" compact>
					{t('mods-joueurs.mods.detail.patched.replacedBy', { version: replacing, from: file.patchedFrom ?? '?' })}
					{#snippet actions()}
						<Button size="sm" variant="ghost" href="/updates">{t('mods-joueurs.mods.detail.patched.viewUpdates')}</Button>
					{/snippet}
				</Alert>
			{/if}
		{/if}

		<section class="section">
			<h3>{t('mods-joueurs.mods.detail.sections.distribution')}</h3>
			<InsetBox>
				<div class="stack tight">
					<div class="dist">
						{#if live}
							<Radio size={16} class="ok-icon" aria-hidden="true" />
							<span>{t('mods-joueurs.mods.detail.dist.live', { save: server.activeSave?.name ?? '' })}</span>
						{:else if served && !file.servePublic}
							<EyeOff size={16} aria-hidden="true" />
							<span>{t('mods-joueurs.mods.detail.dist.never')}</span>
						{:else if served}
							<Globe size={16} class="ocre" aria-hidden="true" />
							<span>{t('mods-joueurs.mods.detail.dist.server', { reason: t(`mods-joueurs.mods.reasons.${reason}`) })}</span>
						{:else}
							<Globe size={16} class="dim" aria-hidden="true" />
							<span>{t('mods-joueurs.mods.detail.dist.portal')}</span>
						{/if}
					</div>

					{#if restricted || file.origin === 'patched'}
						<div class="license" class:acked={!!file.licenseAck}>
							{#if file.licenseAck}
								<ShieldCheck size={16} aria-hidden="true" />
								<span>
									{t('mods-joueurs.mods.license.title', { license: file.licenseTitle || t('mods-joueurs.mods.license.unknown') })}
									— {t('mods-joueurs.mods.license.acked', { account: file.licenseAck.by, when: formatRelative(file.licenseAck.at, clock.now) })}
								</span>
							{:else}
								<Lock size={16} aria-hidden="true" />
								<span>
									<strong>{t('mods-joueurs.mods.license.title', { license: file.licenseTitle || t('mods-joueurs.mods.license.unknown') })}</strong>
									— {t(restricted ? 'mods-joueurs.mods.license.restricted' : 'mods-joueurs.mods.license.patched')}
								</span>
							{/if}
						</div>
						{#if !file.licenseAck && served && canManage}
							<div>
								<Button size="sm" variant="primary" icon={ShieldCheck} onclick={() => ((enableAfterAck = false), (ackOpen = true))}>
									{t('mods-joueurs.mods.actions.ackLicense')}
								</Button>
							</div>
						{/if}
					{:else}
						<div class="license acked">
							<CircleCheck size={16} aria-hidden="true" />
							<span>{t('mods-joueurs.mods.license.title', { license: file.licenseTitle || t('mods-joueurs.mods.license.unknown') })}</span>
						</div>
					{/if}

					{#if served}
						<Toggle
							bind:checked={neverPublic}
							size="sm"
							label={t('mods-joueurs.mods.detail.neverPublic')}
							description={t('mods-joueurs.mods.detail.neverPublicHint')}
							disabled={!canManage || toggling}
							onchange={onNeverPublic}
						/>
						{#if neverPublic && live}
							<span class="warn-text">{t('mods-joueurs.mods.detail.neverPublicLive')}</span>
						{/if}
					{/if}
				</div>
			</InsetBox>
		</section>

		<section class="section">
			<h3>{t('mods-joueurs.mods.detail.sections.file')}</h3>
			<KeyValue {items} labelWidth="38%" />
		</section>

		<section class="section">
			<h3>{t('mods-joueurs.mods.detail.sections.refs')} <span class="dim">({refs.total})</span></h3>
			{#if refs.total === 0}
				<p class="muted">{t('mods-joueurs.mods.detail.refs.none')}</p>
				{#if grace > 0}
					<p class="dim small">{t('mods-joueurs.mods.detail.refs.grace', { duration: formatDuration(grace / 1000) })}</p>
				{/if}
			{:else}
				<ul class="refs" role="list">
					{#each refs.packs as pack (pack.id)}
						<li>
							<span class="kind">{t('mods-joueurs.mods.detail.refs.pack')}</span>
							<a href="/modpacks/{pack.id}">{pack.name}</a>
							<span class="dim">{t('mods-joueurs.mods.detail.refs.revision', { revision: pack.revision })}</span>
							{#if !pack.enabled}<Badge status="neutral">{t('mods-joueurs.mods.detail.refs.disabled')}</Badge>{/if}
							{#if pack.pinned}<Badge status="info">{t('mods-joueurs.mods.detail.refs.pinned')}</Badge>{/if}
						</li>
					{/each}
					{#each refs.revisions as rev (rev.packId + rev.revision)}
						<li>
							<span class="kind">{t('mods-joueurs.mods.detail.refs.pastRevision')}</span>
							<a href="/modpacks/{rev.packId}">{rev.packName}</a>
							<span class="dim">{t('mods-joueurs.mods.detail.refs.revision', { revision: rev.revision })}</span>
						</li>
					{/each}
					{#each refs.lastRuns as run (run.saveId)}
						<li>
							<span class="kind">{t('mods-joueurs.mods.detail.refs.lastRun')}</span>
							<a href="/saves/{run.slug}">{run.name}</a>
						</li>
					{/each}
					{#if refs.backups > 0}
						<li>
							<span class="kind">{t('mods-joueurs.mods.detail.refs.backups')}</span>
							<a href="/saves">{t('mods-joueurs.mods.detail.refs.backupsCount', { count: refs.backups })}</a>
						</li>
					{/if}
				</ul>
			{/if}
		</section>

		<section class="section">
			<h3>{t('mods-joueurs.mods.detail.sections.crc')}</h3>
			{#if crcs.length === 0}
				<p class="muted">{t('mods-joueurs.mods.detail.crc.none')}</p>
			{:else}
				<table class="crc">
					<thead>
						<tr>
							<th>{t('common.fields.save')}</th>
							<th>{t('mods-joueurs.mods.detail.crc.context')}</th>
							<th class="r">{t('mods-joueurs.mods.detail.crc.header')}</th>
							<th class="r">{t('mods-joueurs.mods.detail.crc.measured')}</th>
						</tr>
					</thead>
					<tbody>
						{#each crcs as c (c.saveId)}
							<tr class:bad={!c.match}>
								<td><a href="/saves/{c.saveSlug}">{c.saveName}</a></td>
								<td class="dim">
									{c.factorioVersion} ·
									{c.builtins.length ? c.builtins.map((b) => t(`common.dlc.${b}`)).join(', ') : t('mods-joueurs.mods.detail.crc.noDlc')}
								</td>
								<td class="r mono">{c.header ?? '—'}</td>
								<td class="r mono">
									{c.measured}
									{#if !c.match}
										<Tooltip text={t('mods-joueurs.mods.detail.crc.mismatchHint')}>
											<Badge status="error">{t('mods-joueurs.mods.detail.crc.mismatch')}</Badge>
										</Tooltip>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
	</div>

	{#snippet footer()}
		<Button size="sm" icon={Download} onclick={download}>{t('common.actions.download')}</Button>
		{#if canManage && file.origin === 'upload'}
			<Button size="sm" icon={WandSparkles} onclick={onconvert}>{t('mods-joueurs.mods.actions.convert')}</Button>
		{/if}
		{#if canManage}
			<span class="spacer"></span>
			{#if refs.total > 0}
				<Tooltip text={t('mods-joueurs.mods.detail.deleteBlocked', { count: refs.total })}>
					<Button size="sm" variant="danger" icon={Trash2} disabled>{t('common.actions.delete')}</Button>
				</Tooltip>
			{:else}
				<Button size="sm" variant="danger" icon={Trash2} onclick={() => (deleteOpen = true)}>{t('common.actions.delete')}</Button>
			{/if}
		{/if}
	{/snippet}
</Panel>

<ConfirmDialog
	bind:open={ackOpen}
	title={t('mods-joueurs.mods.detail.ackTitle')}
	confirmLabel={t('mods-joueurs.mods.actions.ackLicense')}
	checkboxLabel={t('mods-joueurs.mods.license.ack')}
	variant="primary"
	onconfirm={acknowledge}
	oncancel={() => (enableAfterAck = false)}
>
	<div class="stack tight">
		<p><strong>{file.name} {file.version}</strong> — {t('mods-joueurs.mods.license.title', { license: file.licenseTitle || t('mods-joueurs.mods.license.unknown') })}</p>
		<p>{t(restricted ? 'mods-joueurs.mods.license.restricted' : 'mods-joueurs.mods.license.patched')}</p>
		<p class="muted">{t('mods-joueurs.mods.detail.ackText')}</p>
	</div>
</ConfirmDialog>

<ConfirmDialog
	bind:open={deleteOpen}
	title={t('mods-joueurs.mods.detail.deleteTitle', { name: file.name, version: file.version })}
	message={t('mods-joueurs.mods.detail.deleteText')}
	confirmLabel={t('common.actions.delete')}
	variant="danger"
	irreversible
	onconfirm={remove}
/>

<style>
	.section h3 {
		margin: 0 0 var(--sp-2);
		font-size: var(--fs-md);
		color: var(--c-heading);
	}

	.tight {
		gap: var(--sp-2);
	}

	.small {
		font-size: var(--fs-sm);
		margin-left: var(--sp-2);
	}

	.note {
		font-style: italic;
		margin: 0 0 var(--sp-1);
	}

	.dist,
	.license {
		display: flex;
		align-items: flex-start;
		gap: var(--sp-2);
	}

	.dist :global(svg),
	.license :global(svg) {
		flex: none;
		margin-top: 2px;
	}

	.dist :global(.ok-icon) {
		color: var(--c-ok);
	}

	.license {
		color: var(--c-warn);
	}

	.license.acked {
		color: var(--c-text);
	}

	.license.acked :global(svg) {
		color: var(--c-ok);
	}

	.warn-text {
		color: var(--c-warn);
		font-size: var(--fs-sm);
	}

	.deps {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-1);
	}

	.deps code {
		font-family: var(--font-mono);
		font-size: var(--fs-sm);
		padding: 0 var(--sp-1);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
	}

	.refs {
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--sp-1);
	}

	.refs li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-2);
	}

	.kind {
		min-width: 9em;
		color: var(--c-text-muted);
		font-size: var(--fs-sm);
	}

	.crc {
		width: 100%;
		font-size: var(--fs-sm);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
	}

	.crc th {
		text-align: left;
		color: var(--c-heading);
		padding: var(--sp-1) var(--sp-2);
		border-bottom: 1px solid var(--c-divider);
	}

	.crc td {
		padding: var(--sp-1) var(--sp-2);
		border-bottom: 1px solid var(--c-divider);
	}

	.crc .r {
		text-align: right;
	}

	.crc tr.bad td {
		background: var(--c-error-bg);
	}
</style>
