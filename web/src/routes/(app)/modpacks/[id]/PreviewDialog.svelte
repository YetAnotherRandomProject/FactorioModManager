<!--
	Boîte d'aperçu d'un changement de mods (PLAN.md §3.4, §6.2) : changements, changelogs et
	mods importants, dépendances évaluées pour chaque save touchée (avec ses DLC), mods retirés
	(perte d'entités, analyse --dump-data facultative), licences, téléchargements, avertissements.
	Application : tâche, sauvegarde de la partie en cours, nouvelle révision, redémarrage proposé.
-->
<script lang="ts">
	import {
		ArrowDownToLine,
		Boxes,
		CircleAlert,
		Eye,
		FileText,
		Gamepad2,
		ListChecks,
		PackageMinus,
		RotateCcw,
		ScanSearch,
		ShieldAlert,
		Sparkles,
		TriangleAlert,
		Wrench
	} from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { mode } from '#lib/api/mode.ts';
	import { formatBytes, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { removedPrototypes, type ChangesPreview, type DepIssue, type PreviewWarningKind } from '#lib/mock/modpacks-majs.ts';
	import { sleep } from '#lib/mock/util.ts';
	import type { Pack } from '#lib/mock/types.ts';
	import { Alert, Badge, Button, Checkbox, Diff, Modal, ProgressBar, Segmented, Spinner, TextInput, Textarea, toast } from '#lib/ui/index.ts';
	import type { Status } from '#lib/ui/types.ts';
	import Changelog from '../Changelog.svelte';
	import { toDiffItem, tm } from '../labels.ts';
	import { StaleError, packs, type RestartChoice } from '../packs.svelte.ts';

	interface Props {
		open?: boolean;
		pack: Pack;
		/** Restauration d'une révision (le brouillon contient l'instantané). */
		restoredFrom?: number | null;
		onapplied?: (revision: number) => void;
	}

	let { open = $bindable(false), pack, restoredFrom = null, onapplied }: Props = $props();

	let preview = $state<ChangesPreview | null>(null);
	let loading = $state(false);
	let applying = $state(false);
	let acked = $state<Record<string, boolean>>({});
	let comment = $state('');
	let restart = $state<RestartChoice>('later');
	let restartAt = $state('04:30');
	let dump = $state<{ running: boolean; progress: number; done: boolean }>({ running: false, progress: 0, done: false });
	let loadId = 0;

	const live = $derived(packs.isLive(pack.id));

	async function load() {
		const id = ++loadId;
		loading = true;
		const result = await packs.preview(pack.id, packs.draftOf(pack.id));
		if (id !== loadId) return;
		acked = Object.fromEntries(result.licences.map((l) => [l.name, acked[l.name] ?? false]));
		preview = result;
		loading = false;
	}

	$effect(() => {
		if (!open) return;
		untrack(() => {
			preview = null;
			acked = {};
			comment = restoredFrom ? tm('preview.restoreComment', { revision: restoredFrom }) : '';
			restart = server.isRunning && !mode.live ? 'empty' : 'later';
			dump = { running: false, progress: 0, done: false };
			applying = false;
			void load();
		});
	});

	const WARNING_STATUS: Record<PreviewWarningKind, 'warn' | 'info' | 'error'> = {
		pinned: 'warn',
		replacesPatch: 'info',
		downgrade: 'warn',
		neighbour: 'warn',
		portalGone: 'warn',
		hashMismatch: 'warn',
		notServable: 'error',
		patched: 'info'
	};

	const importantCount = $derived(preview?.changelogs.filter((c) => c.important).length ?? 0);
	const unacked = $derived(preview?.licences.filter((l) => !acked[l.name]).length ?? 0);
	const timeInvalid = $derived(restart === 'at' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(restartAt.trim()));
	const newErrors = $derived(preview ? preview.saves.reduce((n, s) => n + s.issues.filter((i) => i.error && i.isNew).length, 0) : 0);
	const blocking = $derived((preview?.blocking ?? 0) + unacked + (timeInvalid ? 1 : 0));
	const downloadTotal = $derived(preview?.downloads.reduce((n, d) => n + d.size, 0) ?? 0);
	const job = $derived(applying ? jobs.items.find((j) => j.kind === 'apply_changes' && j.target === pack.name && j.status === 'running') : undefined);

	const restartOptions = $derived([
		{ value: 'now' as RestartChoice, label: tm('preview.restart.now') },
		{ value: 'empty' as RestartChoice, label: tm('preview.restart.empty') },
		{ value: 'at' as RestartChoice, label: tm('preview.restart.at') },
		{ value: 'later' as RestartChoice, label: tm('preview.restart.later') }
	]);

	function issueStatus(i: DepIssue): Status {
		if (!i.error) return 'info';
		return i.isNew ? 'error' : 'warn';
	}

	function fix(issue: DepIssue) {
		const target = issue.fix;
		packs.editDraft(pack.id, (mods) => {
			if (issue.kind === 'disabled') return mods.map((m) => (m.name === issue.dep ? { ...m, enabled: true } : m));
			if (!target) return mods;
			if (mods.some((m) => m.name === target.name)) return mods.map((m) => (m.name === target.name ? { ...m, version: target.version, sha1: target.sha1, enabled: true } : m));
			return [...mods, { name: target.name, version: target.version, sha1: target.sha1, enabled: true, pinned: false }];
		});
		toast.info(issue.kind === 'disabled' ? tm('preview.fixedEnable', { name: issue.dep }) : tm('preview.fixed', { name: target?.name ?? '', version: target?.version ?? '' }));
		void load();
	}

	/** Analyse simulée des prototypes supprimés (`--dump-data` avant / après, ~3 s par passage). */
	async function analyse() {
		dump = { running: true, progress: 0, done: false };
		for (let i = 1; i <= 20; i++) {
			await sleep(150);
			dump.progress = i * 5;
		}
		dump = { running: false, progress: 100, done: true };
	}

	async function apply() {
		if (!preview || blocking) return;
		applying = true;
		try {
			for (const l of preview.licences) {
				const sha1 = packs.draftOf(pack.id).find((m) => m.name === l.name)?.sha1;
				if (sha1) packs.acknowledge(sha1, l.name, l.licenseTitle);
			}
			const revision = await packs.apply(pack.id, preview, packs.draftOf(pack.id), {
				comment,
				restart: live && server.isRunning && !mode.live ? restart : 'later',
				restartAt: restartAt.trim(),
				restoredFrom: restoredFrom ?? undefined
			});
			open = false;
			// Serveur réel : pas de redémarrage programmé, le changement attend le prochain redémarrage.
			const restartText = !live || !server.isRunning
				? tm('preview.done.noRestart')
				: mode.live
					? tm('preview.done.nextRestart')
					: tm(`preview.done.restart.${restart}`, { time: restartAt.trim() });
			toast.success(restartText, { title: restoredFrom ? tm('preview.done.restored', { revision, from: restoredFrom }) : tm('preview.done.title', { revision }) });
			onapplied?.(revision);
		} catch (error) {
			if (error instanceof StaleError) {
				toast.error(t('common.errors.preview.stale'));
				void load();
			} else {
				toast.error(tm('preview.failed'));
			}
		} finally {
			applying = false;
		}
	}
</script>

{#snippet heading(icon: typeof Eye, label: string, count?: number, status: Status = 'neutral')}
	{@const Icon = icon}
	<h4 class="section-title">
		<Icon size={14} aria-hidden="true" />
		{label}
		{#if count !== undefined}<Badge {status}>{count}</Badge>{/if}
	</h4>
{/snippet}

<Modal
	bind:open
	title={restoredFrom ? tm('preview.titleRestore', { revision: restoredFrom, name: pack.name }) : tm('preview.title', { name: pack.name })}
	icon={restoredFrom ? RotateCcw : Eye}
	size="xl"
	locked={applying}
	closeOnBackdrop={false}
	tone={newErrors ? 'danger' : preview && (preview.warnings.length || preview.removed.length) ? 'warn' : 'default'}
>
	{#if loading || !preview}
		<div class="loading"><Spinner label={tm('preview.computing')} /> <span class="muted">{tm('preview.computing')}</span></div>
	{:else}
		<div class="stack">
			<p class="muted">{tm('preview.intro', { revision: preview.baseRevision, next: preview.baseRevision + 1 })}</p>

			{#if preview.changes.length === 0}
				<Alert kind="info">{tm('preview.noChange')}</Alert>
			{/if}

			{#if live}
				<Alert kind="info" icon={Gamepad2} title={tm('preview.liveTitle', { save: server.activeSave?.name ?? '' })}>
					{#if !server.isRunning}{tm('preview.liveStopped')}{:else if mode.live}{tm('preview.liveNextRestart')}{:else if server.distributed}{tm('preview.liveDistributed')}{:else}{tm('preview.liveStopped')}{/if}
				</Alert>
			{/if}

			<div class="columns">
				<div class="stack">
					<section>
						{@render heading(ListChecks, tm('preview.sections.changes'), preview.changes.length)}
						<Diff items={preview.changes.map(toDiffItem)} maxHeight="220px" />
					</section>

					{#if preview.warnings.length}
						<section class="stack-sm">
							{@render heading(TriangleAlert, tm('preview.sections.warnings'), preview.warnings.length, 'warn')}
							{#each preview.warnings as w, i (i)}
								<Alert kind={WARNING_STATUS[w.kind]} compact>{tm(`preview.warning.${w.kind}`, { name: w.name, ...w.params })}</Alert>
							{/each}
						</section>
					{/if}

					<section>
						{@render heading(FileText, tm('preview.sections.changelogs'), preview.changelogs.length)}
						{#if importantCount}
							<Alert kind="warn" compact icon={Sparkles}>{tm('preview.important', { count: importantCount })}</Alert>
						{/if}
						<div class="changelogs">
							{#each preview.changelogs as c (c.name)}
								<details open={c.important || preview.changelogs.length <= 2}>
									<summary>
										<span class="mono strong">{c.name}</span>
										<span class="mono dim">{c.from ?? '∅'} → {c.to}</span>
										{#if c.important}<Badge status="warn" icon={TriangleAlert}>{tm('preview.importantBadge')}</Badge>{/if}
										{#if c.downgrade}<Badge status="warn">{tm('preview.downgradeBadge')}</Badge>{/if}
									</summary>
									<Changelog entries={c.entries} downgrade={c.downgrade} maxHeight="200px" />
								</details>
							{:else}
								<p class="dim">{tm('preview.noChangelog')}</p>
							{/each}
						</div>
					</section>
				</div>

				<div class="stack">
					<section class="stack-sm">
						{@render heading(Boxes, tm('preview.sections.saves'), preview.saves.length, newErrors ? 'error' : 'neutral')}
						{#each preview.saves as s (s.save.id)}
							<div class="save">
								<div class="save-head">
									<a href="/saves/{s.save.id}" class="strong">{s.save.name}</a>
									{#if s.active}<Badge status={server.distributed ? 'ok' : 'neutral'} dot>{server.distributed ? tm('preview.distributed') : tm('preview.activeSave')}</Badge>{/if}
									<span class="spacer"></span>
									{#each s.builtins as b (b)}<Badge status="neutral">{t(`common.dlc.${b}`)}</Badge>{:else}<span class="dim small">{tm('preview.noDlc')}</span>{/each}
								</div>
								{#if s.skipped}
									<p class="dim small">{tm('preview.saveSkipped', { error: s.save.errorCode ? t(`common.errors.${s.save.errorCode}`, { version: s.save.gameVersion }) : '' })}</p>
								{:else if s.issues.length === 0}
									<p class="ok small">{tm('preview.depsOk')}</p>
								{:else}
									<ul role="list" class="issues">
										{#each s.issues as issue, i (i)}
											<li>
												<Badge status={issueStatus(issue)}>{issue.isNew ? tm('preview.new') : tm('preview.existing')}</Badge>
												<span>{tm(`preview.issue.${issue.kind}`, { mod: issue.mod, dep: issue.dep, requirement: issue.requirement, found: issue.found ?? '' })}</span>
												{#if issue.kind === 'disabled' || issue.fix}
													<Button size="sm" variant="ghost" icon={Wrench} onclick={() => fix(issue)}>
														{issue.kind === 'disabled' ? tm('preview.fixEnable') : tm('preview.fix', { name: issue.fix?.name ?? '', version: issue.fix?.version ?? '' })}
													</Button>
												{:else if issue.kind === 'requiredDlc' || issue.kind === 'conflictDlc'}
													<Button size="sm" variant="ghost" href="/saves/{s.save.id}">{tm('preview.openSave')}</Button>
												{/if}
											</li>
										{/each}
									</ul>
								{/if}
								{#if !s.active && !s.skipped && preview.changes.length}
									<p class="dim small">{tm('preview.otherSaveBackup')}</p>
								{/if}
							</div>
						{:else}
							<p class="dim">{tm('preview.noSave')}</p>
						{/each}
					</section>

					{#if preview.removed.length}
						<section class="stack-sm">
							{@render heading(PackageMinus, tm('preview.sections.removed'), preview.removed.length, 'error')}
							<Alert kind="error" compact title={tm('preview.entityLossTitle')}>{tm('preview.entityLoss')}</Alert>
							<ul role="list" class="removed">
								{#each preview.removed as r (r.name)}
									<li>
										<span class="mono strong">{r.name}</span>
										<span class="mono dim">{r.version}</span>
										<Badge status="neutral">{r.disabled ? tm('preview.disabledBadge') : tm('preview.removedBadge')}</Badge>
										{#if dump.done}
											{@const protos = removedPrototypes(r.name)}
											<div class="protos">
												{#if protos.length}
													{tm('preview.prototypes', { count: protos.length })}
													<code>{protos.join(', ')}</code>
												{:else}
													<span class="ok">{tm('preview.noPrototype')}</span>
												{/if}
											</div>
										{/if}
									</li>
								{/each}
							</ul>
							{#if dump.running}
								<ProgressBar value={dump.progress} label={tm('preview.dumpRunning')} status="info" size="sm" />
							{:else if !dump.done}
								<div><Button size="sm" icon={ScanSearch} onclick={analyse}>{tm('preview.dump')}</Button> <span class="dim small">{tm('preview.dumpHint')}</span></div>
							{/if}
						</section>
					{/if}

					{#if preview.licences.length}
						<section class="stack-sm">
							{@render heading(ShieldAlert, tm('preview.sections.licences'), preview.licences.length, 'warn')}
							{#each preview.licences as l (l.name)}
								<Checkbox
									bind:checked={acked[l.name]}
									label={tm('preview.licenceAck', { name: l.name, version: l.version, licence: l.licenseTitle })}
									description={l.servePublic ? tm('preview.licenceServe') : tm('preview.licenceNeverServe')}
								/>
							{/each}
						</section>
					{/if}

					{#if preview.downloads.length}
						<section class="stack-sm">
							{@render heading(ArrowDownToLine, tm('preview.sections.downloads'), preview.downloads.length, 'info')}
							<ul role="list" class="downloads">
								{#each preview.downloads as d (d.name)}
									<li><span class="mono">{d.name} {d.version}</span><span class="dim num">{formatBytes(d.size)}</span></li>
								{/each}
							</ul>
							<p class="dim small">{tm('preview.downloadTotal', { size: formatBytes(downloadTotal) })}</p>
						</section>
					{/if}
				</div>
			</div>

			<div class="apply">
				<Textarea label={tm('preview.comment')} bind:value={comment} rows={2} optional maxlength={200} />
				{#if live}
					{#if server.isRunning && mode.live}
						<Alert kind="info" compact>{tm('preview.done.nextRestart')}</Alert>
					{:else if server.isRunning}
						<div class="stack-sm">
							<Segmented options={restartOptions} bind:value={restart} size="sm" label={tm('preview.restart.label')} />
							{#if restart === 'at'}
								<TextInput label={tm('preview.restart.time')} bind:value={restartAt} size="sm" mono maxlength={5} placeholder="04:30" error={timeInvalid ? tm('preview.restart.timeInvalid') : null} />
							{/if}
							<p class="dim small">{tm(`preview.restart.hint.${restart}`)}</p>
						</div>
					{:else}
						<Alert kind="info" compact>{tm('preview.serverStopped')}</Alert>
					{/if}
				{/if}
			</div>

			{#if applying && job}
				<ProgressBar value={job.progress ?? undefined} label={job.step ? t(job.step.key, job.step.params) : t('common.jobKind.apply_changes')} status="info" />
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		{#if preview && blocking}
			<span class="blocking"><CircleAlert size={14} aria-hidden="true" />{tm('preview.blocking', { count: blocking })}</span>
		{/if}
		<Button onclick={() => (open = false)} disabled={applying}>{t('common.actions.cancel')}</Button>
		<Button variant={restoredFrom ? 'primary' : 'confirm'} icon={restoredFrom ? RotateCcw : ListChecks} loading={applying} disabled={!preview || loading || blocking > 0} onclick={apply}>
			{restoredFrom ? tm('preview.applyRestore', { revision: restoredFrom }) : tm('preview.apply', { revision: (preview?.baseRevision ?? pack.revision) + 1 })}
		</Button>
	{/snippet}
</Modal>

<style>
	.loading {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-5);
		justify-content: center;
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--sp-4);
	}

	@media (max-width: 1000px) {
		.columns {
			grid-template-columns: 1fr;
		}
	}

	.stack-sm {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.section-title {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		font-size: var(--fs-sm);
		color: var(--c-heading);
		margin-bottom: var(--sp-1);
	}

	.changelogs {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		margin-top: var(--sp-2);
	}

	details summary {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		cursor: pointer;
		padding: var(--sp-1) 0;
	}

	.save {
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}

	.save-head {
		display: flex;
		align-items: center;
		gap: var(--sp-1);
		flex-wrap: wrap;
	}

	.issues,
	.removed,
	.downloads {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
		font-size: var(--fs-sm);
	}

	.issues li {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.removed li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-2);
	}

	.protos {
		flex-basis: 100%;
		font-size: var(--fs-xs);
		color: var(--c-text-muted);
	}

	.protos code {
		display: block;
		font-family: var(--font-mono);
		color: var(--c-error);
		word-break: break-word;
	}

	.downloads li {
		display: flex;
		justify-content: space-between;
		gap: var(--sp-2);
	}

	.apply {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--sp-4);
		align-items: start;
		padding-top: var(--sp-3);
		border-top: 1px solid var(--c-deep);
	}

	@media (max-width: 1000px) {
		.apply {
			grid-template-columns: 1fr;
		}
	}

	.blocking {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
		color: var(--c-error);
		font-size: var(--fs-sm);
		margin-right: auto;
	}

	.strong {
		font-weight: 700;
	}

	.small {
		font-size: var(--fs-xs);
	}

	.ok {
		color: var(--c-ok);
	}
</style>
