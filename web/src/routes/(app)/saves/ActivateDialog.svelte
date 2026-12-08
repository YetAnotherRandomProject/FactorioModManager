<!--
	Aperçu puis activation d'une save (PLAN.md §3.2) : diff des mods (dernier lancement ou en-tête
	→ pack lié), installation headless utilisée, fichiers manquants, DLC, copie `pre_mods`,
	arrêt propre de la partie en cours (délai et message). Le jeton d'aperçu est simulé : si
	l'état du serveur change entre l'aperçu et la confirmation, on refuse (`preview.stale`).
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { untrack } from 'svelte';
	import { Play, RefreshCw } from '@lucide/svelte';
	import { formatBytes, shortHash, t } from '#lib/i18n/index.ts';
	import { SERVER, modFile, saveById } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import {
		compareMods,
		enabledBuiltins,
		headerSnapshot,
		installFor,
		lastRunSnapshot,
		packSnapshot,
		pendingInstallFor,
		serveReason
	} from '#lib/mock/saves.ts';
	import { latency } from '#lib/mock/util.ts';
	import {
		Alert,
		Badge,
		Button,
		Diff,
		KeyValue,
		Modal,
		NumberInput,
		Spinner,
		Textarea,
		toast
	} from '#lib/ui/index.ts';
	import type { DiffItem, KeyValueItem } from '#lib/ui/types.ts';

	interface Props {
		open?: boolean;
		saveId: string;
	}

	let { open = $bindable(false), saveId }: Props = $props();

	interface Preview {
		token: string;
		items: DiffItem[];
		baseKind: 'lastRun' | 'header';
		missing: string[];
		restricted: string[];
		installVersion: string | null;
		pendingVersion: string | null;
	}

	let loading = $state(false);
	let preview = $state<Preview | null>(null);
	let delayS = $state(60);
	let message = $state('');
	let messageEdited = $state(false);

	const save = $derived(saves.get(saveId));
	const pack = $derived(saves.pack(save?.packId));
	const current = $derived(server.activeSave);
	const sameSave = $derived(saves.isActive(save));
	const willStop = $derived(server.isRunning && !sameSave);
	const dlcs = $derived(save ? enabledBuiltins(save.builtins) : []);

	function stateToken(): string {
		return `${server.activeSaveId}|${server.state}|${pack?.revision ?? 0}|${save?.settingsSha1 ?? ''}`;
	}

	async function load() {
		if (!save) return;
		loading = true;
		preview = null;
		await latency(450, 900);
		const lastRun = lastRunSnapshot(save);
		const base = lastRun ?? headerSnapshot(save, pack, saves.rows);
		const target = packSnapshot(pack);
		const items: DiffItem[] = compareMods(base, target)
			.filter((r) => r.kind !== 'same')
			.map((r): DiffItem => {
				if (r.kind === 'added') return { kind: 'added', label: r.name, to: r.b?.version };
				if (r.kind === 'removed') return { kind: 'removed', label: r.name, from: r.a?.version };
				if (r.kind === 'sha1')
					return { kind: 'changed', label: r.name, from: shortHash(r.a?.sha1), to: shortHash(r.b?.sha1), note: t('saves.activate.sha1Changed') };
				return { kind: 'changed', label: r.name, from: r.a?.version, to: r.b?.version };
			});
		const missing = (pack?.mods ?? []).filter((m) => m.enabled && !m.sha1).map((m) => m.name);
		const restricted = (pack?.mods ?? [])
			.filter((m) => m.enabled)
			.map((m) => modFile(m.name, m.version))
			.filter((f) => f && serveReason(f) && !f.redistributable && f.servePublic && !f.licenseAck)
			.map((f) => f?.name ?? '');
		const install = installFor(save.branch, save.gameVersion);
		const pending = pendingInstallFor(save.branch);
		if (mode.live) {
			// Serveur réel : il vérifie les mods et installe le headless au lancement.
			preview = { token: stateToken(), items: [], baseKind: 'header', missing: [], restricted: [], installVersion: install?.version ?? save.gameVersion, pendingVersion: null };
			delayS = willStop && server.online.length > 0 ? 60 : 0;
			loading = false;
			return;
		}
		preview = {
			token: stateToken(),
			items,
			baseKind: lastRun ? 'lastRun' : 'header',
			missing,
			restricted,
			installVersion: install?.version ?? null,
			pendingVersion: pending && pending.id !== install?.id ? pending.version : null
		};
		delayS = willStop && server.online.length > 0 ? 60 : 0;
		messageEdited = false;
		loading = false;
	}

	$effect(() => {
		if (open) untrack(() => void load());
	});

	$effect(() => {
		if (!messageEdited && save) message = t('saves.activate.defaultMessage', { seconds: delayS, save: save.name });
	});

	const blocked = $derived(
		!save || save.status !== 'ready' || !!server.busyJob || !preview || preview.missing.length > 0 || !preview.installVersion || (sameSave && server.isRunning)
	);

	const facts = $derived<KeyValueItem[]>(
		preview && save
			? [
					{ label: t('saves.activate.current'), value: current ? `${current.name} · ${t(`common.status.${server.state}`)}` : t('saves.activate.noCurrent') },
					{ label: t('saves.activate.install'), value: preview.installVersion ?? t('saves.activate.noInstall'), mono: true },
					{ label: t('saves.activate.playersVersion'), value: preview.installVersion ?? '—', mono: true, hint: t('saves.activate.playersVersionHint') },
					{ label: t('saves.activate.modsSource'), value: t(`saves.activate.base.${preview.baseKind}`) },
					{ label: t('saves.activate.modSettings'), value: save.settingsSha1 ? shortHash(save.settingsSha1) : t('saves.activate.noModSettings'), mono: !!save.settingsSha1 }
				]
			: []
	);

	async function confirm() {
		if (!save || !preview || blocked) return;
		await latency(200, 400);
		if (preview.token !== stateToken()) {
			toast.error(t('common.errors.preview.stale'));
			await load();
			return;
		}
		const target = save;
		const withBackup = preview.items.length > 0;
		const options = { delayS: willStop ? delayS : 0, message: willStop ? message : '' };
		open = false;
		if (withBackup) await saves.addSafety(target.id, 'pre_mods');
		if (sameSave) {
			toast.info(t('saves.activate.starting', { save: target.name }));
			if (await server.start()) {
				saves.markStarted(target.id);
				toast.success(t('saves.activate.done', { save: target.name }));
			}
			return;
		}
		if (!mode.live && !saveById(target.id)) {
			toast.info(t('saves.activate.mockOnly', { save: target.name }));
			return;
		}
		toast.info(t('saves.activate.launched', { save: target.name }));
		if (await server.activate(target.id, options)) {
			saves.markStarted(target.id);
			toast.success(t('saves.activate.done', { save: target.name }));
		}
	}
</script>

<Modal bind:open title={t('saves.activate.title', { save: save?.name ?? '' })} icon={Play} size="lg">
	{#if loading || !preview}
		<div class="loading"><Spinner label={t('saves.activate.computing')} /></div>
	{:else if save}
		<div class="stack">
			{#if save.status !== 'ready'}
				<Alert kind="error">{t('saves.activate.notReady')}</Alert>
			{/if}
			{#if server.busyJob}
				<Alert kind="warn">{t('saves.activate.busy', { job: t(`common.jobKind.${server.busyJob.kind}`) })}</Alert>
			{/if}
			{#if sameSave && server.isRunning}
				<Alert kind="info">{t('saves.activate.alreadyRunning')}</Alert>
			{/if}

			<KeyValue items={facts} columns={2} labelWidth="42%" />

			{#if preview.pendingVersion}
				<Alert kind="info" compact>{t('saves.activate.pendingHeadless', { version: preview.pendingVersion })}</Alert>
			{/if}
			{#if !preview.installVersion}
				<Alert kind="error" title={t('saves.activate.noInstall')}>{t('saves.activate.noInstallText', { version: save.gameVersion })}</Alert>
			{/if}

			<section class="stack-sm">
				<h4>{t('saves.activate.modsDiff')}</h4>
				<Diff items={preview.items} maxHeight="220px" />
				{#if preview.items.length}
					<Alert kind="info" compact>{t('saves.activate.preMods')}</Alert>
				{:else}
					<p class="dim small">{t('saves.activate.noBackupNeeded')}</p>
				{/if}
			</section>

			{#if preview.missing.length}
				<Alert kind="error" title={t('saves.activate.missingTitle', { count: preview.missing.length })}>
					{t('saves.activate.missingText', { mods: preview.missing.join(', ') })}
				</Alert>
			{/if}

			{#if preview.restricted.length}
				<Alert kind="warn">{t('saves.activate.restricted', { mods: preview.restricted.join(', ') })}</Alert>
			{/if}

			<section class="stack-sm">
				<h4>{t('saves.activate.dlc')}</h4>
				<div class="row">
					{#each dlcs as dlc (dlc)}<Badge status="info">{t(`common.dlc.${dlc}`)}</Badge>{:else}<span class="dim">{t('saves.dlc.none')}</span>{/each}
				</div>
				{#if save.builtins['space-age']}
					<Alert kind="warn" compact>{t('saves.activate.spaceAgeWarn')}</Alert>
				{/if}
			</section>

			{#if willStop}
				<section class="stack-sm">
					<h4>{t('saves.activate.stopTitle')}</h4>
					<Alert kind="warn" compact>
						{t('saves.activate.stopText', { save: current?.name ?? '', players: t('common.units.players', { count: server.online.length }) })}
					</Alert>
					<div class="stop">
						<NumberInput bind:value={delayS} label={t('saves.activate.delay')} min={0} max={600} step={10} unit={t('saves.units.s')} />
						<Textarea
							bind:value={message}
							label={t('saves.activate.message')}
							rows={2}
							maxlength={200}
							counter
							oninput={() => (messageEdited = true)}
						/>
					</div>
					<p class="dim small">{t('saves.activate.stopHint', { seconds: SERVER.stopTimeoutS })}</p>
				</section>
			{/if}

			<p class="dim small">{t('saves.activate.distributionNote', { size: formatBytes(save.size) })}</p>
		</div>
	{/if}

	{#snippet footer()}
		<Button variant="ghost" icon={RefreshCw} onclick={load} disabled={loading}>{t('saves.activate.refresh')}</Button>
		<span class="spacer"></span>
		<Button variant="ghost" onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="confirm" icon={Play} disabled={blocked || loading} onclick={confirm}>
			{sameSave ? t('saves.activate.confirmStart') : t('saves.activate.confirm')}
		</Button>
	{/snippet}
</Modal>

<style>
	.loading {
		display: flex;
		justify-content: center;
		padding: var(--sp-6);
	}

	.stack-sm {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}

	.stop {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--sp-4);
		align-items: start;
	}

	.small {
		font-size: var(--fs-sm);
	}

	@media (max-width: 640px) {
		.stop {
			grid-template-columns: 1fr;
		}
	}
</style>
