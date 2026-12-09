<!--
	Nouvelle partie, étape 1 : nom (slug dérivé, unique et immuable) et version du jeu. Le
	sélecteur couvre toutes les versions publiées (2.x, 1.1, 1.0, 0.18, 0.17…) : une version non
	installée est téléchargée (SHA-256 vérifié) au moment de la création.
-->
<script lang="ts">
	import { Download, FlaskConical, Gamepad2, HardDrive, Pin, Server } from '@lucide/svelte';
	import { formatBytes, formatDate, t } from '#lib/i18n/index.ts';
	import { GAME_BRANCHES, GAME_RELEASES, branchIsExperimental, modApiOf, type GameRelease } from '#lib/mock/new-game.ts';
	import { branchOf } from '#lib/mock/partie-headless-copies.ts';
	import { Alert, Badge, Button, KeyValue, Panel, Select, TextInput, Toggle, toast } from '#lib/ui/index.ts';
	import type { KeyValueItem, Status } from '#lib/ui/types.ts';
	import { headless } from '../headless/headless.svelte.ts';
	import { NAME_MAX, installedVersions, versionStatus, type Draft, type VersionStatus } from './draft.svelte.ts';

	interface Props {
		draft: Draft;
	}

	let { draft }: Props = $props();

	const nameError = $derived(draft.name.length > NAME_MAX ? t('partie-headless-copies.newGame.game.nameTooLong', { max: NAME_MAX }) : null);
	const slug = $derived(draft.slug);

	const statusBadge: Record<VersionStatus, Status> = {
		current: 'ok',
		pending: 'warn',
		installed: 'ok',
		downloading: 'info',
		download: 'neutral',
		no_hash: 'error'
	};

	const installed = $derived(installedVersions());
	const branches = $derived(GAME_BRANCHES.filter((b) => draft.showExperimental || !branchIsExperimental(b) || b === draft.branch));

	function visible(r: GameRelease): boolean {
		return draft.showExperimental || r.channel === 'stable' || r.version === draft.version;
	}

	function releasesOf(branch: string): GameRelease[] {
		return GAME_RELEASES.filter((r) => r.branch === branch && visible(r));
	}

	const branchOptions = $derived(
		branches.map((b) => {
			const latest = GAME_RELEASES.find((r) => r.branch === b && (draft.showExperimental || r.channel === 'stable')) ?? GAME_RELEASES.find((r) => r.branch === b);
			const exp = branchIsExperimental(b);
			const count = installed.filter((i) => i.branch === b).length;
			return {
				value: b,
				label: t(exp ? 'new-game.version.branchOptionExperimental' : count ? 'new-game.version.branchOptionInstalled' : 'new-game.version.branchOption', {
					branch: b,
					latest: latest?.version ?? '',
					count
				})
			};
		})
	);

	const versionOptions = $derived(
		releasesOf(draft.branch).map((r) => {
			const s = versionStatus(r.version);
			const status = t(`new-game.version.status.${s}`);
			return {
				value: r.version,
				label: r.channel === 'experimental' ? t('new-game.version.optionExperimental', { version: r.version, status }) : t('new-game.version.option', { version: r.version, status }),
				disabled: s === 'no_hash'
			};
		})
	);

	const rel = $derived(draft.release);
	const status = $derived(draft.status);
	const branchState = $derived(headless.branch(draft.branch));
	const total = $derived(GAME_RELEASES.length);

	const info = $derived<KeyValueItem[]>(
		rel
			? [
					{ label: t('new-game.version.info.channel'), value: t(`common.channel.${rel.channel}`) },
					{ label: t('new-game.version.info.released'), value: formatDate(rel.releasedAt, 'date') },
					{ label: t('new-game.version.info.status'), snippet: statusSnippet },
					{
						label: t('new-game.version.info.archive'),
						value: draft.install ? t('new-game.version.info.installedAt', { date: formatDate(draft.install.installedAt, 'date') }) : rel.archiveSize ? formatBytes(rel.archiveSize) : '—'
					},
					{
						label: t('new-game.version.info.dlc'),
						value: draft.dlcAvailable.length ? draft.dlcAvailable.map((d) => t(`common.dlc.${d}`)).join(', ') : t('new-game.version.info.noDlc')
					},
					{ label: t('new-game.version.info.mods'), value: t('new-game.version.info.modsValue', { api: modApiOf(draft.version) }) }
				]
			: []
	);

	function pickBranch(b: string) {
		const list = GAME_RELEASES.filter((r) => r.branch === b && r.sha256Known);
		const pick =
			installed.find((i) => i.branch === b && headless.role(i) === 'current')?.version ??
			installed.find((i) => i.branch === b)?.version ??
			list.find((r) => r.channel === 'stable')?.version ??
			list[0]?.version;
		if (pick) pickVersion(pick);
	}

	function pickVersion(v: string) {
		const prevBranch = draft.branch;
		draft.setVersion(v);
		if (branchOf(v) !== prevBranch) toast.info(t('new-game.version.switched', { version: v }));
	}
</script>

{#snippet statusSnippet()}
	<Badge status={statusBadge[status]} icon={status === 'download' ? Download : status === 'current' || status === 'installed' ? HardDrive : undefined}>
		{t(`new-game.version.status.${status}`)}
	</Badge>
{/snippet}

<div class="grid-2">
	<Panel title={t('partie-headless-copies.newGame.game.nameTitle')} icon={Server}>
		<div class="stack">
			<TextInput
				label={t('common.fields.name')}
				value={draft.name}
				required
				maxlength={NAME_MAX + 10}
				placeholder={t('partie-headless-copies.newGame.game.namePlaceholder')}
				error={nameError}
				oninput={(v) => draft.setName(v)}
			/>
			<div class="slug">
				<span class="dim">{t('partie-headless-copies.newGame.game.slug')}</span>
				<span class="mono strong">{draft.name.trim() ? slug.slug : '—'}</span>
				{#if slug.adjusted && draft.name.trim()}
					<Badge status="info">{t('partie-headless-copies.newGame.game.slugAdjusted')}</Badge>
				{/if}
			</div>
			<p class="dim small">{t('partie-headless-copies.newGame.game.slugHint')}</p>
		</div>
	</Panel>

	<Panel title={t('new-game.version.title')} subtitle={t('new-game.version.subtitle', { count: total })} icon={Gamepad2}>
		<div class="stack">
			<div class="quick">
				<span class="lbl">{t('new-game.version.installed')}</span>
				<div class="chips" role="radiogroup" aria-label={t('new-game.version.installed')}>
					{#each installed as i (i.id)}
						{@const s = versionStatus(i.version)}
						<Button size="sm" pressed={draft.version === i.version} role="radio" aria-checked={draft.version === i.version} onclick={() => pickVersion(i.version)}>
							<span class="mono">{i.version}</span>
							{#if s === 'current'}<span class="tag ok">{t('new-game.version.status.current')}</span>{/if}
							{#if s === 'pending'}<span class="tag warn">{t('new-game.version.status.pending')}</span>{/if}
							{#if i.channel === 'experimental'}<FlaskConical size={13} />{/if}
						</Button>
					{/each}
				</div>
			</div>

			<div class="pickers">
				<Select label={t('common.fields.branch')} value={draft.branch} options={branchOptions} onchange={pickBranch} />
				<Select label={t('new-game.version.version')} value={draft.version} options={versionOptions} onchange={pickVersion} />
			</div>
			<Toggle
				size="sm"
				checked={draft.showExperimental}
				label={t('new-game.version.showExperimental')}
				onchange={(v) => (draft.showExperimental = v)}
			/>

			{#if rel}
				<KeyValue items={info} labelWidth="38%" />
			{/if}

			{#if status === 'download' && rel}
				<Alert kind="info" compact icon={Download}>{t('new-game.version.downloadHint', { version: draft.version, size: rel.archiveSize ? formatBytes(rel.archiveSize) : '—' })}</Alert>
			{:else if status === 'no_hash'}
				<Alert kind="error" compact>{t('new-game.version.noHash', { version: draft.version })}</Alert>
			{:else if status === 'pending'}
				<Alert kind="warn" compact>{t('partie-headless-copies.newGame.game.pendingWarn', { version: draft.version })}</Alert>
			{/if}
			{#if branchState?.pinnedVersion && branchState.pinnedVersion !== draft.version && branchState.branch === draft.branch && !branchIsExperimental(draft.branch)}
				<Alert kind="info" compact icon={Pin}>{t('partie-headless-copies.newGame.game.pinned', { version: branchState.pinnedVersion })}</Alert>
			{/if}
			{#if rel?.channel === 'experimental'}
				<Alert kind="warn" compact icon={FlaskConical}>{t('partie-headless-copies.newGame.game.experimental')}</Alert>
			{/if}
			{#if !draft.dlcAvailable.length}
				<Alert kind="warn" compact>{t('new-game.version.legacy', { api: modApiOf(draft.version) })}</Alert>
			{/if}
			<p class="dim small">{t('partie-headless-copies.newGame.game.installHint')}</p>
			<a class="small" href="/headless">{t('partie-headless-copies.newGame.game.manageHeadless')}</a>
		</div>
	</Panel>
</div>

<style>
	.slug {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.strong {
		color: var(--c-orange-hi);
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
	}

	.quick {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.lbl {
		font-size: var(--fs-sm);
		font-weight: 700;
	}

	.chips {
		display: flex;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.tag {
		font-size: var(--fs-xs);
		font-weight: 700;
	}

	.tag.ok {
		color: var(--c-green-lo);
	}

	.tag.warn {
		color: var(--c-orange-lo);
	}

	.pickers {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--sp-4);
	}
</style>
