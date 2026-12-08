<!-- Headless : bascule d'une branche sur sa version en attente (maintenant ou dès que le serveur est vide). -->
<script lang="ts">
	import { ArrowRightLeft, Clock, Zap } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { defaultStopMessage, server } from '#lib/mock/instance.svelte.ts';
	import { savesOfBranch } from '#lib/mock/partie-headless-copies.ts';
	import { saves } from '#lib/mock/saves.svelte.ts';
	import { Alert, Button, Checkbox, KeyValue, Modal, NumberInput, Segmented, TextInput, toast } from '#lib/ui/index.ts';
	import type { KeyValueItem } from '#lib/ui/types.ts';
	import { headless } from './headless.svelte.ts';

	interface Props {
		open?: boolean;
		branch: string | null;
	}

	let { open = $bindable(false), branch }: Props = $props();

	type When = 'now' | 'empty';
	let when = $state<When>('now');
	let delayS = $state(60);
	let notify = $state(true);
	let message = $state('');
	let messageEdited = $state(false);

	const from = $derived(branch ? headless.current(branch) : undefined);
	const to = $derived(branch ? headless.pending(branch) : undefined);
	const list = $derived(branch ? savesOfBranch(branch, saves.list) : []);
	const onBranch = $derived(!!branch && server.activeSave?.branch === branch);
	const running = $derived(onBranch && server.state === 'running');
	const players = $derived(running ? server.online.length : 0);

	$effect(() => {
		if (open) {
			when = headless.policy === 'when_empty' && running && players > 0 ? 'empty' : 'now';
			delayS = 60;
			notify = true;
			messageEdited = false;
		}
	});

	$effect(() => {
		if (!messageEdited) message = defaultStopMessage('restart', delayS);
	});

	const items = $derived<KeyValueItem[]>([
		{ label: t('partie-headless-copies.headless.switchDialog.from'), value: from?.version ?? '—', mono: true },
		{ label: t('partie-headless-copies.headless.switchDialog.to'), value: to?.version ?? '—', mono: true },
		{
			label: t('partie-headless-copies.headless.switchDialog.saves'),
			value: t('partie-headless-copies.headless.switchDialog.savesValue', { count: list.length })
		},
		{
			label: t('partie-headless-copies.headless.switchDialog.game'),
			value: running
				? t('partie-headless-copies.headless.switchDialog.gameRunning', { save: server.activeSave?.name ?? '', count: players })
				: t('partie-headless-copies.headless.switchDialog.gameIdle')
		}
	]);

	async function submit() {
		if (!branch || !to) return;
		const b = branch;
		const version = to.version;
		open = false;
		if (when === 'empty') {
			const r = await headless.scheduleWhenEmpty(b);
			if (r === 'scheduled') toast.info(t('partie-headless-copies.headless.switchDialog.scheduled', { version }));
			else toast.success(t('partie-headless-copies.headless.switchDialog.done', { version }));
			return;
		}
		if (running) toast.info(t('partie-headless-copies.headless.switchDialog.stopping', { seconds: delayS }));
		const ok = await headless.switchNow(b, { delayS: running ? delayS : 0, message: running && notify ? message : undefined });
		if (ok) toast.success(t('partie-headless-copies.headless.switchDialog.done', { version }));
		else toast.error(t('common.errors.instance.busy'));
	}
</script>

<Modal bind:open title={t('partie-headless-copies.headless.switchDialog.title', { branch: branch ?? '' })} icon={ArrowRightLeft} size="md">
	<div class="stack">
		<KeyValue {items} labelWidth="40%" />
		<Alert kind="info" compact>{t('partie-headless-copies.headless.switchDialog.savesHint')}</Alert>
		{#if onBranch && server.busyJob}
			<Alert kind="warn" compact>
				{t('partie-headless-copies.headless.switchDialog.busy', { job: t(`common.jobKind.${server.busyJob.kind}`) })}
			</Alert>
		{/if}

		{#if running}
			<Segmented
				label={t('partie-headless-copies.headless.switchDialog.when')}
				options={[
					{ value: 'now' as When, label: t('partie-headless-copies.headless.switchDialog.now'), icon: Zap },
					{ value: 'empty' as When, label: t('partie-headless-copies.headless.switchDialog.whenEmpty'), icon: Clock }
				]}
				bind:value={when}
			/>
			{#if when === 'now'}
				<Alert kind="warn" compact>{t('partie-headless-copies.headless.switchDialog.restartWarn', { count: players })}</Alert>
				<NumberInput
					label={t('common.fields.delay')}
					bind:value={delayS}
					min={0}
					max={600}
					step={15}
					unit={t('partie-headless-copies.units.s')}
					hint={t('partie-headless-copies.headless.switchDialog.delayHint')}
				/>
				<Checkbox bind:checked={notify} label={t('partie-headless-copies.headless.switchDialog.notify')} />
				{#if notify}
					<TextInput
						label={t('common.fields.message')}
						bind:value={message}
						maxlength={200}
						oninput={() => (messageEdited = true)}
					/>
				{/if}
			{:else}
				<p class="muted">{t('partie-headless-copies.headless.switchDialog.whenEmptyText')}</p>
			{/if}
		{:else}
			<p class="muted">{t('partie-headless-copies.headless.switchDialog.idleText')}</p>
		{/if}
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="primary" icon={ArrowRightLeft} disabled={!to || (onBranch && !!server.busyJob)} onclick={submit}>
			{when === 'empty' && running
				? t('partie-headless-copies.headless.switchDialog.submitLater')
				: t('partie-headless-copies.headless.switchDialog.submit', { version: to?.version ?? '' })}
		</Button>
	{/snippet}
</Modal>
