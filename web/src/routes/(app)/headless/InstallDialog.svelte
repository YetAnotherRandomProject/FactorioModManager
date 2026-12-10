<!--
	Headless : installer une version choisie dans le catalogue (n'importe quelle branche publiée).
	Résume l'archive, l'espace, la vérification et ce que deviendra la version (courante d'une
	nouvelle branche, en attente de bascule, ou installée à côté), avec épinglage facultatif.
-->
<script lang="ts">
	import { Download, FlaskConical } from '@lucide/svelte';
	import { formatBytes, formatDate, t } from '#lib/i18n/index.ts';
	import { SERVER } from '#lib/mock/core.ts';
	import { builtinsOf, checkInstall, compareVersions, savesNewerThan, type InstallCheck } from '#lib/mock/partie-headless-copies.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { Alert, Button, Checkbox, KeyValue, Modal, toast } from '#lib/ui/index.ts';
	import type { KeyValueItem } from '#lib/ui/types.ts';
	import { headless } from './headless.svelte.ts';

	interface Props {
		open?: boolean;
		version: string | null;
	}

	let { open = $bindable(false), version }: Props = $props();

	let confirmed = $state(false);
	let pinAfter = $state(false);

	$effect(() => {
		if (open) {
			confirmed = false;
			pinAfter = false;
		}
	});

	const check = $derived<InstallCheck | null>(version ? checkInstall(version, headless.installedVersions) : null);
	const rel = $derived(check?.ok ? check.release : null);
	const enoughSpace = $derived(check?.ok ? check.required * 1.2 < SERVER.disks.data.total - SERVER.disks.data.used : true);
	const branchState = $derived(rel ? headless.branch(rel.branch) : undefined);
	const current = $derived(rel ? headless.current(rel.branch) : undefined);
	const newerSaves = $derived(rel && branchState ? savesNewerThan(rel.branch, rel.version, saves.list) : []);
	/** L'épinglage n'a de sens que pour une branche déjà installée et une version autre que la courante. */
	const canPinAfter = $derived(!!rel && !!branchState && !!current && current.version !== rel.version);

	type Outcome = 'newBranch' | 'pinned' | 'pending' | 'older';
	const outcome = $derived.by<Outcome | null>(() => {
		if (!rel) return null;
		if (!branchState || !current) return 'newBranch';
		if (branchState.pinnedVersion) return 'pinned';
		return compareVersions(rel.version, current.version) > 0 ? 'pending' : 'older';
	});

	const details = $derived<KeyValueItem[]>(
		rel
			? [
					{ label: t('common.fields.branch'), value: rel.branch, mono: true },
					{ label: t('partie-headless-copies.headless.install.channel'), value: t(`common.channel.${rel.channel}`) },
					{ label: t('partie-headless-copies.headless.install.released'), value: formatDate(rel.releasedAt, 'date') },
					{
						label: t('partie-headless-copies.headless.install.builtins'),
						value: builtinsOf(rel.version).join(', ') || t('partie-headless-copies.headless.install.builtinsNone'),
						mono: builtinsOf(rel.version).length > 0
					},
					{ label: t('partie-headless-copies.headless.install.archive'), value: rel.archiveSize ? `factorio-headless_linux64_${rel.version}.tar.xz · ${formatBytes(rel.archiveSize)}` : `factorio-headless_linux64_${rel.version}.tar.xz`, mono: true },
					{ label: t('partie-headless-copies.headless.install.space'), value: t('partie-headless-copies.headless.install.spaceValue', { needed: formatBytes(rel.archiveSize + rel.installedSize), free: formatBytes(SERVER.disks.data.total - SERVER.disks.data.used) }) },
					{ label: t('partie-headless-copies.headless.install.verification'), value: t('partie-headless-copies.headless.install.verificationValue') },
					{ label: t('partie-headless-copies.headless.install.target'), value: `/data/headless/${rel.version}-${SERVER.arch}/`, mono: true }
				]
			: []
	);

	const canInstall = $derived(!!check?.ok && enoughSpace && (!check.experimental || confirmed));

	async function install() {
		if (!rel) return;
		const v = rel.version;
		const b = rel.branch;
		const pin = canPinAfter && pinAfter && newerSaves.length === 0;
		open = false;
		toast.info(t('partie-headless-copies.headless.install.started', { version: v }));
		const result = await headless.installVersion(v, { asPending: !pin });
		if (!result) {
			toast.warn(t('partie-headless-copies.headless.install.cancelled', { version: v }));
			return;
		}
		if (pin) {
			const r = await headless.pin(b, v);
			if (r.ok) {
				toast.success(t('partie-headless-copies.headless.install.donePinned', { version: v, branch: b }));
				return;
			}
		}
		toast.success(t('partie-headless-copies.headless.install.done', { version: v }));
	}
</script>

<Modal bind:open title={t('partie-headless-copies.headless.install.title', { version: version ?? '' })} icon={Download} size="lg">
	<div class="stack">
		{#if check && !check.ok}
			<Alert kind={check.code === 'installed' ? 'info' : 'error'} compact>
				{t(`partie-headless-copies.headless.install.errors.${check.code}`, { version: version ?? '' })}
			</Alert>
		{/if}

		{#if rel && outcome}
			<KeyValue items={details} labelWidth="34%" />
			<Alert kind="info" compact>
				{t(`partie-headless-copies.headless.install.outcome.${outcome}`, {
					branch: rel.branch,
					current: current?.version ?? '',
					pinned: branchState?.pinnedVersion ?? ''
				})}
			</Alert>

			{#if canPinAfter}
				<Checkbox
					bind:checked={pinAfter}
					disabled={newerSaves.length > 0}
					label={t('partie-headless-copies.headless.install.pinAfter', { branch: rel.branch, version: rel.version })}
					description={newerSaves.length
						? t('partie-headless-copies.headless.install.pinRefused', { count: newerSaves.length })
						: t('partie-headless-copies.headless.install.pinAfterHint')}
				/>
			{/if}

			{#if !enoughSpace}
				<Alert kind="error" compact>{t('partie-headless-copies.headless.install.noSpace')}</Alert>
			{/if}
			{#if check?.ok && check.experimental}
				<Alert kind="error" icon={FlaskConical} title={t('partie-headless-copies.headless.experimental.alertTitle')}>
					{t('partie-headless-copies.headless.install.experimentalText', { version: rel.version })}
				</Alert>
				<Checkbox bind:checked={confirmed} label={t('partie-headless-copies.headless.experimental.checkbox')} />
			{/if}
		{/if}
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="primary" icon={Download} disabled={!canInstall} onclick={install}>
			{t('partie-headless-copies.headless.install.submit', { version: version ?? '' })}
		</Button>
	{/snippet}
</Modal>
