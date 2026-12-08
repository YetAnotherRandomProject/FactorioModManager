<!--
	Fenêtre d'arrêt / de redémarrage : délai (compte à rebours) et message de chat aux joueurs.
	Partagée par la barre supérieure et le tableau de bord.
-->
<script lang="ts">
	import { RotateCw, Square } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { defaultStopMessage, server } from '#lib/mock/instance.svelte.ts';
	import { Alert, Button, Checkbox, Modal, NumberInput, Segmented, TextInput, toast } from '#lib/ui/index.ts';

	interface Props {
		open?: boolean;
		mode: 'stop' | 'restart';
	}

	let { open = $bindable(false), mode }: Props = $props();

	type Preset = '0' | '30' | '60' | '300';
	let preset = $state<Preset>('60');
	let delayS = $state(60);
	let notify = $state(true);
	let message = $state('');
	let messageEdited = $state(false);

	$effect(() => {
		if (open) {
			preset = '60';
			delayS = 60;
			notify = true;
			messageEdited = false;
		}
	});

	$effect(() => {
		if (!messageEdited) message = defaultStopMessage(mode, delayS);
	});

	const presets = $derived([
		{ value: '0' as Preset, label: t('dashboard.control.delayNow') },
		{ value: '30' as Preset, label: t('common.duration.s', { n: '30' }) },
		{ value: '60' as Preset, label: t('common.duration.min', { n: '1' }) },
		{ value: '300' as Preset, label: t('common.duration.min', { n: '5' }) }
	]);

	function submit() {
		const options = { delayS, message: notify ? message.replace(/^[/\\]+/, '') : undefined };
		open = false;
		const run = mode === 'stop' ? server.stop(options) : server.restart(options);
		run.then((ok) => {
			if (ok) toast.success(t(mode === 'stop' ? 'dashboard.control.stopped' : 'dashboard.control.restarted'));
		});
	}
</script>

<Modal
	bind:open
	title={t(mode === 'stop' ? 'dashboard.control.stopTitle' : 'dashboard.control.restartTitle')}
	icon={mode === 'stop' ? Square : RotateCw}
	tone={mode === 'stop' ? 'danger' : 'default'}
	size="md"
>
	<div class="stack">
		<Alert kind={mode === 'stop' ? 'warn' : 'info'} compact>
			{t(mode === 'stop' ? 'dashboard.control.stopWarning' : 'dashboard.control.restartWarning')}
		</Alert>
		{#if server.online.length}
			<p class="muted">{t('dashboard.control.playersOnline', { count: server.online.length })}</p>
		{/if}
		<div class="row delay">
			<Segmented
				label={t('dashboard.control.delay')}
				options={presets}
				bind:value={preset}
				onchange={(v) => (delayS = Number(v))}
			/>
			<NumberInput
				label={t('dashboard.control.delay')}
				bind:value={delayS}
				min={0}
				max={3600}
				step={10}
				unit={t('common.duration.s', { n: '' }).trim()}
				hint={t('dashboard.control.delayHint')}
			/>
		</div>
		<Checkbox bind:checked={notify} label={t('dashboard.control.notify')} />
		{#if notify}
			<TextInput
				label={t('dashboard.control.message')}
				bind:value={message}
				maxlength={200}
				hint={t('dashboard.control.messageHint')}
				oninput={() => (messageEdited = true)}
			/>
		{/if}
	</div>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant={mode === 'stop' ? 'danger' : 'primary'} icon={mode === 'stop' ? Square : RotateCw} onclick={submit}>
			{t(mode === 'stop' ? 'dashboard.control.confirmStop' : 'dashboard.control.confirmRestart')}
		</Button>
	{/snippet}
</Modal>

<style>
	.delay {
		align-items: flex-end;
	}
</style>
