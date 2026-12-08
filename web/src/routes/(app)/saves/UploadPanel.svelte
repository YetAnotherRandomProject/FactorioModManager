<!--
	Envoi d'une save par glisser-déposer (PLAN.md §3.1) : nom (slug immuable dérivé), réglages
	`mod-settings.dat` facultatifs, détection d'un doublon (même SHA256), puis réception et
	analyse simulées. Un headless expérimental à installer demande une confirmation explicite.
-->
<script lang="ts">
	import { mode } from '#lib/api/mode.ts';
	import { onDestroy } from 'svelte';
	import { FileArchive, FileCog, FlaskConical, Upload, X } from '@lucide/svelte';
	import { formatBytes, t } from '#lib/i18n/index.ts';
	import { jobs } from '#lib/mock/jobs.svelte.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { MAX_SAVE_BYTES, MAX_SETTINGS_BYTES, detectScenario, nameFromFile } from '#lib/mock/saves.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import {
		Alert,
		Button,
		ConfirmDialog,
		FileDrop,
		IconButton,
		Panel,
		ProgressBar,
		TextInput,
		toast
	} from '#lib/ui/index.ts';
	import { saveErrorText } from './text.ts';

	interface Props {
		/** Ouvre l'assistant d'analyse d'une save. */
		onanalyze: (saveId: string) => void;
	}

	let { onanalyze }: Props = $props();

	let file = $state<File | null>(null);
	let settingsFile = $state<File | null>(null);
	let name = $state('');
	let sending = $state(false);
	let mounted = true;

	let expOpen = $state(false);
	let expVersion = $state('');
	let expResolve: ((ok: boolean) => void) | null = null;

	const canManage = $derived(session.can('game.manage'));
	const slug = $derived(name.trim() ? saves.uniqueSlug(name) : '');
	const duplicate = $derived(file ? saves.duplicateOf(file.name) : undefined);
	const scenario = $derived(file ? detectScenario(file.name) : 'normal');
	const nameError = $derived(file && !name.trim() ? t('saves.upload.nameRequired') : null);

	onDestroy(() => {
		mounted = false;
		expResolve?.(false);
	});

	function pick(files: File[]) {
		file = files[0] ?? null;
		if (file) name = nameFromFile(file.name);
	}

	function reset() {
		file = null;
		settingsFile = null;
		name = '';
	}

	function confirmExperimental(version: string): Promise<boolean> {
		expVersion = version;
		expOpen = true;
		return new Promise((resolve) => (expResolve = resolve));
	}

	function answerExperimental(ok: boolean) {
		expResolve?.(ok);
		expResolve = null;
	}

	function analyzed(saveId: string) {
		const save = saves.get(saveId);
		if (!save) return;
		if (save.status === 'error') {
			toast.error(saveErrorText(save), { title: t('saves.upload.failedTitle', { save: save.name }) });
		} else if (save.status === 'needs_mods') {
			const count = saves.pendingCount(saveId);
			toast.warn(t('saves.upload.needsMods', { count }), {
				title: t('saves.upload.analyzedTitle', { save: save.name }),
				action: { label: t('saves.actions.resolve'), onclick: () => onanalyze(saveId) }
			});
			if (mounted) onanalyze(saveId);
		} else {
			toast.success(t('saves.upload.ready', { save: save.name }));
		}
	}

	async function send() {
		if (!file || nameError || sending) return;
		sending = true;
		const input = { file, settingsFile, name };
		toast.info(t('saves.upload.started', { file: file.name }));
		reset();
		sending = false;
		await saves.upload(input, { confirmExperimental, onAnalyzed: analyzed });
	}
</script>

<Panel title={t('saves.upload.title')} icon={Upload} subtitle={t('saves.upload.subtitle')}>
	<div class="stack">
		{#if !canManage}
			<Alert kind="info" compact>{t('saves.upload.forbidden')}</Alert>
		{:else if !file}
			<FileDrop
				accept=".zip"
				maxSize={MAX_SAVE_BYTES}
				compact
				icon={FileArchive}
				title={t('saves.upload.dropTitle')}
				hint={t('saves.upload.dropHint')}
				onfiles={pick}
			/>
			{#if !mode.live}<p class="demo dim">{t('saves.upload.demoHint')}</p>{/if}
		{:else}
			<div class="pending">
				<div class="file">
					<FileArchive size={18} aria-hidden="true" />
					<span class="fname">{file.name}</span>
					<span class="dim">{formatBytes(file.size)}</span>
					<span class="spacer"></span>
					<IconButton icon={X} label={t('saves.upload.changeFile')} onclick={reset} />
				</div>
				<div class="grid-2">
					<TextInput
						bind:value={name}
						label={t('saves.upload.name')}
						required
						maxlength={80}
						error={nameError}
						hint={slug ? t('saves.upload.slugHint', { slug }) : undefined}
					/>
					<div class="settings">
						{#if settingsFile}
							<span class="label">{t('saves.upload.modSettings')}</span>
							<div class="file small">
								<FileCog size={16} aria-hidden="true" />
								<span class="fname">{settingsFile.name}</span>
								<span class="dim">{formatBytes(settingsFile.size)}</span>
								<span class="spacer"></span>
								<IconButton icon={X} size="sm" label={t('saves.upload.removeSettings')} onclick={() => (settingsFile = null)} />
							</div>
						{:else}
							<FileDrop
								accept=".dat"
								maxSize={MAX_SETTINGS_BYTES}
								compact
								icon={FileCog}
								title={t('saves.upload.modSettingsOptional')}
								onfiles={(f) => (settingsFile = f[0] ?? null)}
							/>
						{/if}
					</div>
				</div>
				{#if !settingsFile}
					<Alert kind="warn" compact>{t('saves.upload.noSettingsWarn')}</Alert>
				{/if}
				{#if duplicate}
					<Alert kind="warn" compact title={t('saves.upload.duplicateTitle')}>
						{t('saves.upload.duplicateText', { save: duplicate.name })}
					</Alert>
				{/if}
				{#if scenario !== 'normal'}
					<Alert kind="info" compact>{t(`saves.upload.scenario.${scenario}`)}</Alert>
				{/if}
				<Alert kind="info" compact>{t('saves.upload.notPublic')}</Alert>
				<div class="row end">
					<Button variant="ghost" onclick={reset}>{t('common.actions.cancel')}</Button>
					<Button variant="primary" icon={Upload} disabled={!!nameError} loading={sending} onclick={send}>
						{duplicate ? t('saves.upload.sendAnyway') : t('saves.upload.send')}
					</Button>
				</div>
			</div>
		{/if}

		{#each saves.uploads as up (up.saveId)}
			{@const job = jobs.get(up.jobId)}
			{@const target = saves.get(up.saveId)}
			<div class="progress">
				<ProgressBar
					value={job?.progress ?? null}
					label={`${target?.name ?? up.fileName} — ${job?.step ? t(job.step.key, job.step.params) : t('common.jobKind.analyze_save')}`}
					status="info"
				/>
			</div>
		{/each}
	</div>
</Panel>

<ConfirmDialog
	bind:open={expOpen}
	title={t('saves.upload.experimental.title', { version: expVersion })}
	variant="danger"
	confirmLabel={t('saves.upload.experimental.confirm', { version: expVersion })}
	checkboxLabel={t('saves.upload.experimental.checkbox')}
	onconfirm={() => answerExperimental(true)}
	oncancel={() => answerExperimental(false)}
>
	<div class="exp">
		<FlaskConical size={20} aria-hidden="true" />
		<p>{t('saves.upload.experimental.text', { version: expVersion })}</p>
	</div>
	<Alert kind="warn" compact>{t('saves.upload.experimental.players', { version: expVersion })}</Alert>
</ConfirmDialog>

<style>
	.pending {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}

	.file {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
		color: var(--c-ocre);
	}

	.file.small {
		padding: var(--sp-1) var(--sp-2);
	}

	.fname {
		font-weight: 700;
		color: var(--c-text);
		overflow-wrap: anywhere;
	}

	.settings {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}

	.label {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--c-text-muted);
	}

	.end {
		justify-content: flex-end;
	}

	.demo {
		font-size: var(--fs-xs);
	}

	.progress {
		padding: var(--sp-2) var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.exp {
		display: flex;
		gap: var(--sp-3);
		align-items: flex-start;
		color: var(--c-warn);
	}

	.exp p {
		color: var(--c-text);
	}
</style>
