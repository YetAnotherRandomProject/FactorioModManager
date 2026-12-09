<!-- Headless : épingler une branche sur une version publiée quelconque (refusé si une save est plus récente). -->
<script lang="ts">
	import { Pin } from '@lucide/svelte';
	import { formatBytes, t } from '#lib/i18n/index.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { RELEASES, releasesOfBranch, savesNewerThan } from '#lib/mock/partie-headless-copies.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { Alert, Badge, Button, Modal, Select, toast } from '#lib/ui/index.ts';
	import { headless } from './headless.svelte.ts';

	interface Props {
		open?: boolean;
		branch: string | null;
		/** Version proposée d'emblée (choisie dans le catalogue ou le tableau des installations). */
		preset?: string | null;
	}

	let { open = $bindable(false), branch, preset = null }: Props = $props();

	let version = $state('');
	let busy = $state(false);

	const b = $derived(branch ? headless.branch(branch) : undefined);
	/** Toutes les versions installables de la branche (les expérimentales sont signalées). */
	const versions = $derived(branch ? releasesOfBranch(branch).filter((r) => r.sha256Known) : []);

	$effect(() => {
		if (open && branch) {
			version = preset ?? b?.pinnedVersion ?? headless.current(branch)?.version ?? versions[0]?.version ?? '';
			busy = false;
		}
	});

	const installed = $derived(headless.installs.find((i) => i.branch === branch && i.version === version && i.state !== 'downloading'));
	const release = $derived(RELEASES.find((r) => r.version === version));
	const newer = $derived(branch && version ? savesNewerThan(branch, version, saves.list) : []);
	const current = $derived(branch ? headless.current(branch) : undefined);
	const runningHere = $derived(!!branch && server.activeSave?.branch === branch && server.isRunning);

	async function submit() {
		if (!branch || !version) return;
		busy = true;
		if (!installed) toast.info(t('partie-headless-copies.headless.pinDialog.downloading', { version }));
		const r = await headless.pin(branch, version);
		busy = false;
		if (!r.ok) {
			toast.error(t('partie-headless-copies.headless.pinDialog.refused', { count: r.saves.length }));
			return;
		}
		open = false;
		toast.success(
			r.applied === 'next_start'
				? t('partie-headless-copies.headless.pinDialog.doneNextStart', { branch, version })
				: t('partie-headless-copies.headless.pinDialog.done', { branch, version })
		);
	}
</script>

<Modal bind:open title={t('partie-headless-copies.headless.pinDialog.title', { branch: branch ?? '' })} icon={Pin} size="md" locked={busy}>
	<div class="stack">
		<p class="muted">{t('partie-headless-copies.headless.pinDialog.intro')}</p>
		<Select
			label={t('common.fields.version')}
			bind:value={version}
			options={versions.map((r) => ({
				value: r.version,
				label: t(
					headless.installs.some((i) => i.version === r.version && i.state !== 'downloading')
						? r.channel === 'experimental'
							? 'partie-headless-copies.headless.pinDialog.optionInstalledExperimental'
							: 'partie-headless-copies.headless.pinDialog.optionInstalled'
						: r.channel === 'experimental'
							? 'partie-headless-copies.headless.pinDialog.optionDownloadExperimental'
							: 'partie-headless-copies.headless.pinDialog.optionDownload',
					{ version: r.version }
				)
			}))}
		/>
		<div class="row">
			{#if installed}
				<Badge status="ok">{t('partie-headless-copies.headless.pinDialog.installed')}</Badge>
			{:else if release}
				<Badge status="info">
					{t('partie-headless-copies.headless.pinDialog.willDownload', { size: release.archiveSize ? formatBytes(release.archiveSize) : '—' })}
				</Badge>
			{/if}
			{#if current && version !== current.version}
				<Badge status="neutral">{t('partie-headless-copies.headless.pinDialog.replaces', { version: current.version })}</Badge>
			{/if}
		</div>

		{#if newer.length}
			<Alert kind="error" title={t('partie-headless-copies.headless.pinDialog.refusedTitle')}>
				{t('partie-headless-copies.headless.pinDialog.refusedText', { version })}
				<ul class="list">
					{#each newer as s (s.id)}
						<li><a href="/saves/{s.id}">{s.name}</a> <span class="mono dim">{s.gameVersion}</span></li>
					{/each}
				</ul>
			</Alert>
		{:else}
			<Alert kind="info" compact>{t('partie-headless-copies.headless.pinDialog.effect', { version })}</Alert>
			{#if release?.channel === 'experimental' && b?.channel !== 'experimental'}
				<Alert kind="warn" compact>{t('partie-headless-copies.headless.pinDialog.experimental', { version })}</Alert>
			{/if}
			{#if runningHere && current && version !== current.version}
				<Alert kind="warn" compact>{t('partie-headless-copies.headless.pinDialog.nextStart')}</Alert>
			{/if}
		{/if}
	</div>
	{#snippet footer()}
		<Button variant="ghost" disabled={busy} onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="primary" icon={Pin} loading={busy} disabled={!version || newer.length > 0} onclick={submit}>
			{t('partie-headless-copies.headless.pinDialog.submit', { version })}
		</Button>
	{/snippet}
</Modal>

<style>
	.list {
		margin: var(--sp-2) 0 0;
		padding-left: var(--sp-5);
	}
</style>
