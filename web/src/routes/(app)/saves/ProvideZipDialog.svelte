<!--
	Zip d'un mod fourni à la main (PLAN.md §3.1 étape 7b et §3.6) : lecture simulée de
	l'`info.json`, contrôle du nom et de la version, choix « servir tel quel » ou « patcher »
	(version re-numérotée major.minor.65000+k), note de patch, avertissement de licence
	restrictive avec confirmation obligatoire et interrupteur « ne jamais servir publiquement ».
-->
<script lang="ts">
	import { FileArchive, Scale, Upload, Wrench, X } from '@lucide/svelte';
	import { formatBytes, t } from '#lib/i18n/index.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { licenseOf, patchedVersion, readZipInfo } from '#lib/mock/saves.ts';
	import {
		Alert,
		Button,
		Checkbox,
		FileDrop,
		IconButton,
		KeyValue,
		Modal,
		Segmented,
		Textarea,
		Toggle,
		toast
	} from '#lib/ui/index.ts';
	import type { KeyValueItem } from '#lib/ui/types.ts';

	interface Props {
		open?: boolean;
		saveId: string;
		mod: string;
		/** Mode proposé à l'ouverture (`patch` pour un hash différent qu'on veut re-versionner). */
		initialMode?: 'as_is' | 'patch';
	}

	let { open = $bindable(false), saveId, mod, initialMode = 'as_is' }: Props = $props();

	let file = $state<File | null>(null);
	let mode = $state<'as_is' | 'patch'>('as_is');
	let note = $state('');
	let licenseAck = $state(false);
	let neverPublic = $state(false);
	let sending = $state(false);

	const row = $derived(saves.row(saveId, mod));
	const license = $derived(licenseOf(mod));
	const restricted = $derived(!license.redistributable);
	const info = $derived(file && row ? readZipInfo(file.name, { name: row.name, version: row.wantedVersion }) : null);
	const wrongName = $derived(!!info && !!row && info.name !== row.name);
	const wrongVersion = $derived(!!info && !!row && !wrongName && info.version !== row.wantedVersion);
	const newVersion = $derived(row ? patchedVersion(row.wantedVersion) : '');

	const blocked = $derived(
		!file || !row || wrongName || (wrongVersion && mode !== 'patch') || (restricted && !licenseAck) || (mode === 'patch' && !note.trim())
	);

	$effect(() => {
		if (open) {
			file = null;
			mode = initialMode;
			note = '';
			licenseAck = false;
			neverPublic = false;
		}
	});

	const facts = $derived<KeyValueItem[]>(
		info && file
			? [
					{ label: t('saves.provide.zipName'), value: info.name, mono: true },
					{ label: t('saves.provide.zipVersion'), value: info.version, mono: true },
					{ label: t('saves.provide.zipSize'), value: formatBytes(file.size) },
					{ label: t('common.fields.license'), value: license.title }
				]
			: []
	);

	async function send() {
		if (blocked || !file || !row) return;
		sending = true;
		const name = row.name;
		open = false;
		toast.info(t('saves.provide.sending', { file: file.name }));
		await saves.provide(saveId, name, {
			file,
			fileName: file.name,
			size: file.size,
			patch: mode === 'patch',
			patchVersion: mode === 'patch' ? newVersion : undefined,
			note: mode === 'patch' ? note.trim() : undefined,
			licenseAck,
			servePublic: !neverPublic
		});
		sending = false;
		toast.success(mode === 'patch' ? t('saves.provide.donePatched', { mod: name, version: newVersion }) : t('saves.provide.done', { mod: name }));
	}
</script>

<Modal bind:open title={t('saves.provide.title', { mod })} icon={Upload} size="md">
	{#if row}
		<div class="stack">
			<p class="dim">{t('saves.provide.expected', { mod: row.name, version: row.wantedVersion })}</p>

			{#if !file}
				<FileDrop
					accept=".zip"
					compact
					icon={FileArchive}
					title={t('saves.provide.drop')}
					hint={t('saves.provide.dropHint', { file: `${row.name}_${row.wantedVersion}.zip` })}
					onfiles={(f) => (file = f[0] ?? null)}
				/>
			{:else}
				<div class="file">
					<FileArchive size={18} aria-hidden="true" />
					<span class="fname">{file.name}</span>
					<span class="spacer"></span>
					<IconButton icon={X} label={t('saves.upload.changeFile')} onclick={() => (file = null)} />
				</div>
				<KeyValue items={facts} columns={2} />

				{#if wrongName}
					<Alert kind="error" title={t('saves.provide.wrongNameTitle')}>
						{t('saves.provide.wrongName', { found: info?.name ?? '', expected: row.name })}
					</Alert>
				{:else if wrongVersion}
					<Alert kind="warn" title={t('saves.provide.wrongVersionTitle')}>
						{t('saves.provide.wrongVersion', { found: info?.version ?? '', expected: row.wantedVersion })}
					</Alert>
				{/if}

				{#if !wrongName}
					<Segmented
						label={t('saves.provide.modeLabel')}
						bind:value={mode}
						options={[
							{ value: 'as_is', label: t('saves.provide.mode.as_is') },
							{ value: 'patch', label: t('saves.provide.mode.patch'), icon: Wrench }
						]}
					/>
					{#if mode === 'as_is'}
						<Alert kind="info" compact>{t('saves.provide.asIsHelp')}</Alert>
					{:else}
						<Alert kind="info" compact>{t('saves.provide.patchHelp', { from: row.wantedVersion, to: newVersion })}</Alert>
						<Textarea
							bind:value={note}
							label={t('saves.provide.note')}
							placeholder={t('saves.provide.notePlaceholder')}
							rows={2}
							maxlength={300}
							required
							error={note.trim() ? null : t('saves.provide.noteRequired')}
						/>
					{/if}
				{/if}

				{#if restricted}
					<Alert kind="warn" icon={Scale} title={t('saves.license.restrictedTitle', { license: license.title })}>
						{t('saves.license.restrictedText')}
					</Alert>
					<Checkbox bind:checked={licenseAck} label={t('saves.license.ack')} />
				{/if}
				<Toggle bind:checked={neverPublic} label={t('saves.license.neverPublic')} description={t('saves.license.neverPublicHint')} />
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="primary" icon={mode === 'patch' ? Wrench : Upload} disabled={blocked} loading={sending} onclick={send}>
			{mode === 'patch' ? t('saves.provide.sendPatch', { version: newVersion }) : t('saves.provide.send')}
		</Button>
	{/snippet}
</Modal>

<style>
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

	.fname {
		font-weight: 700;
		color: var(--c-text);
		overflow-wrap: anywhere;
	}
</style>
