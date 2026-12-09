<!--
	Nouvelle partie, étape 2 : pack (nouveau figé, ou partagé existant), DLC de la save, recherche
	unique de mods (dépôt + portail, versions, dépendances automatiques) et contrôle des mods
	(version incompatible, téléchargement depuis le portail, fichier introuvable, version voisine,
	licence restrictive, mod patché, hash différent, mod disparu du portail, DLC requis ou interdit).
-->
<script lang="ts">
	import { Boxes, Globe, Link2, Package, Puzzle, Share2, Snowflake, Trash2 } from '@lucide/svelte';
	import { formatBytes, t } from '#lib/i18n/index.ts';
	import { modApiOf } from '#lib/mock/new-game.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { builtinRequiredBy, type BuiltinMod } from '#lib/mock/types.ts';
	import { Alert, Badge, Button, Checkbox, EmptyState, IconButton, Panel, Segmented, Select, TextInput, Toggle, toast } from '#lib/ui/index.ts';
	import type { Status } from '#lib/ui/types.ts';
	import { DLC_LIST, EXTRA_CHECK_KINDS, type Draft, type NgCheck, type NgCheckKind, type PackMode } from './draft.svelte.ts';
	import ModSearch from './ModSearch.svelte';
	import { versionOptions } from './labels.ts';

	interface Props {
		draft: Draft;
	}

	let { draft }: Props = $props();

	const editable = $derived(draft.packMode === 'new');
	const checks = $derived(draft.checks);
	const byName = $derived(new Map(checks.map((c) => [c.name, c])));
	const counts = $derived({
		blocking: checks.filter((c) => c.blocking).length,
		warn: checks.filter((c) => !c.blocking && c.kind !== 'ok' && c.kind !== 'portal_download').length,
		downloads: checks.filter((c) => c.kind === 'portal_download').length,
		ok: checks.filter((c) => c.kind === 'ok').length
	});
	const usedBy = $derived(draft.sharedPack ? saves.savesUsingPack(draft.sharedPack.id) : []);
	const noDlc = $derived(draft.dlcAvailable.length === 0);

	const kindStatus: Record<NgCheckKind, Status> = {
		ok: 'ok',
		patched: 'info',
		hash_mismatch: 'warn',
		license_ack: 'info',
		license_needed: 'warn',
		private: 'warn',
		portal_gone: 'warn',
		missing: 'error',
		nearest: 'warn',
		needs_dlc: 'error',
		conflicts_dlc: 'error',
		portal_download: 'info',
		portal_offline: 'error',
		incompatible: 'error'
	};

	function kindLabel(kind: NgCheckKind): string {
		return EXTRA_CHECK_KINDS.includes(kind) ? t(`new-game.checks.kind.${kind}`) : t(`partie-headless-copies.newGame.checks.kind.${kind}`);
	}

	function setMode(mode: PackMode) {
		draft.packMode = mode;
		if (mode === 'shared' && !draft.sharedPack) draft.sharedPackId = draft.sharedPacks[0]?.id ?? '';
	}

	function detail(c: NgCheck): string {
		if (EXTRA_CHECK_KINDS.includes(c.kind)) {
			return t(`new-game.checks.text.${c.kind}`, {
				size: c.size ? formatBytes(c.size) : '',
				api: c.factorioVersion ?? '',
				game: draft.version,
				expected: modApiOf(draft.version)
			});
		}
		const p = {
			version: c.nearest ?? c.version,
			license: c.file?.licenseTitle ?? '',
			dlc: c.dlc ? t(`common.dlc.${c.dlc}`) : '',
			from: c.file?.patchedFrom ?? '',
			status: c.file ? t(`common.portalStatus.${c.file.portalStatus}`) : ''
		};
		const key = c.kind === 'nearest' && !c.blocking ? 'nearestAccepted' : c.kind;
		return t(`partie-headless-copies.newGame.checks.text.${key}`, p);
	}

	function fixDlc(dlc: BuiltinMod, on: boolean) {
		draft.setBuiltin(dlc, on);
		toast.info(t(on ? 'partie-headless-copies.newGame.pack.dlcOn' : 'partie-headless-copies.newGame.pack.dlcOff', { dlc: t(`common.dlc.${dlc}`) }));
	}

	function changeVersion(name: string, version: string) {
		const deps = draft.setModVersion(name, version);
		if (deps.length) toast.success(t('new-game.pack.versionWithDeps', { mod: name, version, count: deps.length, deps: deps.join(', ') }));
		else toast.info(t('new-game.pack.versionChanged', { mod: name, version }));
	}

	function remove(name: string) {
		const deps = draft.dependents(name);
		draft.removeMod(name);
		if (deps.length) toast.warn(t('new-game.pack.removedRequired', { mod: name, count: deps.length, mods: deps.join(', ') }));
		else toast.info(t('new-game.pack.removed', { mod: name }));
	}
</script>

<div class="cols">
	<div class="stack">
		<Panel title={t('partie-headless-copies.newGame.pack.title')} icon={Boxes}>
			<div class="stack">
				<Segmented
					label={t('partie-headless-copies.newGame.pack.mode')}
					options={[
						{ value: 'new' as PackMode, label: t('partie-headless-copies.newGame.pack.modeNew'), icon: Snowflake },
						{ value: 'shared' as PackMode, label: t('partie-headless-copies.newGame.pack.modeShared'), icon: Share2, count: draft.sharedPacks.length }
					]}
					value={draft.packMode}
					onchange={setMode}
				/>
				{#if draft.packMode === 'new'}
					<p class="dim small">{t('partie-headless-copies.newGame.pack.newHint')}</p>
					<TextInput
						label={t('partie-headless-copies.newGame.pack.packName')}
						value={draft.packName}
						required
						maxlength={64}
						oninput={(v) => {
							draft.packName = v;
							draft.packNameEdited = true;
						}}
					/>
					<Select
						label={t('partie-headless-copies.newGame.pack.source')}
						value={draft.sourcePackId}
						options={[
							{ value: '', label: t('partie-headless-copies.newGame.pack.sourceEmpty') },
							...draft.sourcePacks.map((p) => ({
								value: p.id,
								label: t('partie-headless-copies.newGame.pack.sourceCopy', { name: p.name, count: p.mods.length })
							}))
						]}
						onchange={(v) => draft.setSource(v)}
						hint={t('new-game.pack.sourceHint', { branch: draft.branch })}
					/>
				{:else if draft.sharedPacks.length}
					<Select
						label={t('partie-headless-copies.newGame.pack.shared')}
						value={draft.sharedPackId}
						options={draft.sharedPacks.map((p) => ({ value: p.id, label: t('partie-headless-copies.newGame.pack.sharedOption', { name: p.name, revision: p.revision }) }))}
						onchange={(v) => (draft.sharedPackId = v)}
					/>
					<Alert kind="info" compact>
						{t('partie-headless-copies.newGame.pack.sharedHint', { count: usedBy.length, saves: usedBy.map((s) => s.name).join(', ') })}
					</Alert>
				{:else}
					<EmptyState compact icon={Share2} title={t('partie-headless-copies.newGame.pack.noShared', { branch: draft.branch })} description={t('partie-headless-copies.newGame.pack.noSharedText')} />
				{/if}
			</div>
		</Panel>

		<Panel title={t('partie-headless-copies.newGame.pack.dlcTitle')} icon={Package}>
			<div class="stack">
				{#each DLC_LIST.filter((d) => d !== 'recycler' || draft.dlcAvailable.includes(d)) as d (d)}
					{@const requiredBy = d === 'recycler' ? builtinRequiredBy(draft.builtins, d) : undefined}
					<Toggle
						checked={draft.builtins[d]}
						label={t(`common.dlc.${d}`)}
						description={requiredBy ? t('saves.dlc.requiredBy', { dlc: t(`common.dlc.${requiredBy}`) }) : t(`partie-headless-copies.newGame.pack.dlcHint.${d}`)}
						disabled={!draft.dlcAvailable.includes(d) || !!requiredBy}
						onchange={(on) => draft.setBuiltin(d, on)}
					/>
				{/each}
				{#if noDlc}
					<Alert kind="info" compact>{t('new-game.pack.noDlc', { version: draft.version })}</Alert>
				{:else}
					<p class="dim small">{t('partie-headless-copies.newGame.pack.dlcNote')}</p>
				{/if}
			</div>
		</Panel>
	</div>

	<div class="stack">
		{#if editable}
			<ModSearch {draft} />
		{/if}

		<Panel
			title={t('partie-headless-copies.newGame.checks.title')}
			subtitle={t('partie-headless-copies.newGame.checks.subtitle', { count: checks.length })}
			icon={Puzzle}
			inset
		>
			{#snippet actions()}
				{#if counts.blocking}<Badge status="error">{t('partie-headless-copies.newGame.checks.blocking', { count: counts.blocking })}</Badge>{/if}
				{#if counts.warn}<Badge status="warn">{t('partie-headless-copies.newGame.checks.warnings', { count: counts.warn })}</Badge>{/if}
				{#if counts.downloads}<Badge status="info" icon={Globe}>{t('new-game.checks.downloads', { count: counts.downloads })}</Badge>{/if}
				<Badge status="ok">{t('partie-headless-copies.newGame.checks.ok', { count: counts.ok })}</Badge>
			{/snippet}

			{#if draft.effectiveMods.length === 0}
				<EmptyState compact icon={Puzzle} title={t('partie-headless-copies.newGame.checks.vanilla')} description={t('new-game.pack.vanillaText')} />
			{:else}
				<ul class="mods">
					{#each draft.effectiveMods as m (m.name)}
						{@const c = byName.get(m.name)}
						<li class:off={!m.enabled}>
							<div class="mod-main">
								<div class="mod-name">
									<span class="strong">{m.name}</span>
									{#if !editable}<span class="mono dim">{c?.version ?? m.version}</span>{/if}
									{#if m.source === 'portal'}<Badge status={draft.portalConnected ? 'info' : 'neutral'} icon={Globe}>{t('new-game.search.source.portal')}</Badge>{/if}
									{#if m.requiredBy}<Badge icon={Link2}>{t('new-game.pack.requiredBy', { mod: m.requiredBy })}</Badge>{/if}
									{#if c?.file}<span class="dim small">· {formatBytes(c.file.size)}</span>{/if}
								</div>
								{#if !m.enabled}
									<span class="dim small">{t('partie-headless-copies.newGame.checks.disabled')}</span>
								{:else if c}
									<div class="mod-state">
										<Badge status={kindStatus[c.kind]}>{kindLabel(c.kind)}</Badge>
										{#if c.kind !== 'ok'}<span class="small detail">{detail(c)}</span>{/if}
									</div>
								{/if}
							</div>
							<div class="mod-acts">
								{#if m.enabled && c}
									{#if c.kind === 'incompatible' && editable && c.compatibleVersion}
										<Button size="sm" variant="confirm" onclick={() => c.compatibleVersion && changeVersion(m.name, c.compatibleVersion)}>
											{t('new-game.checks.useCompatible', { version: c.compatibleVersion })}
										</Button>
									{:else if c.kind === 'nearest' && c.blocking && editable && c.nearest}
										<Button size="sm" variant="confirm" onclick={() => draft.acceptNearest(m.name)}>
											{t('partie-headless-copies.newGame.checks.acceptNearest', { version: c.nearest })}
										</Button>
									{:else if c.kind === 'portal_offline'}
										<Button size="sm" href="/settings?tab=credentials">{t('new-game.search.credentials')}</Button>
									{:else if c.kind === 'missing'}
										<Button size="sm" href="/mods">{t('partie-headless-copies.newGame.checks.upload')}</Button>
									{:else if c.kind === 'needs_dlc' && c.dlc && draft.dlcAvailable.includes(c.dlc)}
										<Button size="sm" variant="confirm" onclick={() => c.dlc && fixDlc(c.dlc, true)}>
											{t('partie-headless-copies.newGame.checks.enableDlc', { dlc: t(`common.dlc.${c.dlc}`) })}
										</Button>
									{:else if c.kind === 'conflicts_dlc' && c.dlc}
										<Button size="sm" onclick={() => c.dlc && fixDlc(c.dlc, false)}>
											{t('partie-headless-copies.newGame.checks.disableDlc', { dlc: t(`common.dlc.${c.dlc}`) })}
										</Button>
									{/if}
								{/if}
								{#if editable}
									<div class="ver">
										<Select
											size="sm"
											value={m.version}
											options={versionOptions(draft.modChoices(m.name), draft.portalConnected, m.version)}
											onchange={(v) => changeVersion(m.name, v)}
										/>
									</div>
									<Toggle size="sm" checked={m.enabled} ariaLabel={t('partie-headless-copies.newGame.checks.toggle', { mod: m.name })} onchange={() => draft.toggleMod(m.name)} />
									<IconButton size="sm" icon={Trash2} label={t('partie-headless-copies.newGame.checks.remove', { mod: m.name })} onclick={() => remove(m.name)} />
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{/if}

			{#if draft.needsLicense}
				<div class="license">
					<Alert kind="warn" title={t('partie-headless-copies.newGame.checks.licenseTitle')}>
						{t('partie-headless-copies.newGame.checks.licenseText')}
					</Alert>
					<Checkbox bind:checked={draft.licenseConfirmed} label={t('partie-headless-copies.newGame.checks.licenseConfirm')} />
				</div>
			{/if}

			{#if !editable && counts.blocking && draft.sharedPack}
				<div class="license">
					<Alert kind="error" compact>
						{t('partie-headless-copies.newGame.checks.sharedBlocking')}
						<a href="/modpacks/{draft.sharedPack.id}">{t('partie-headless-copies.newGame.checks.openPack', { name: draft.sharedPack.name })}</a>
					</Alert>
				</div>
			{/if}

			{#snippet footer()}
				{#if draft.portalDownloads.length}
					<span class="dim small">{t('new-game.pack.downloadsFooter', { count: draft.portalDownloads.length })}</span>
				{:else}
					<span class="dim small">{t('new-game.pack.footer')}</span>
				{/if}
			{/snippet}
		</Panel>
	</div>
</div>

<style>
	.cols {
		display: grid;
		grid-template-columns: minmax(300px, 2fr) minmax(0, 3fr);
		gap: var(--sp-4);
		align-items: start;
	}

	.small {
		font-size: var(--fs-xs);
	}

	.strong {
		font-weight: 700;
	}

	.mods {
		list-style: none;
		margin: 0;
		padding: 0;
		max-height: 560px;
		overflow: auto;
	}

	.mods li {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
		min-height: var(--row-h);
	}

	.mods li:nth-child(even) {
		background: var(--c-row-alt);
	}

	.mods li.off .mod-main {
		opacity: 0.55;
	}

	.mod-main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}

	.mod-name,
	.mod-state {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.detail {
		color: var(--c-text-muted);
	}

	.mod-acts {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-shrink: 0;
	}

	.ver {
		width: 230px;
	}

	.license {
		padding: var(--sp-3);
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	@media (max-width: 1200px) {
		.cols {
			grid-template-columns: 1fr;
		}
	}
</style>
