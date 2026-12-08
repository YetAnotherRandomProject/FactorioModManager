<!--
	Joueurs : import d'un fichier de liste Factorio (`server-whitelist.json`, `server-banlist.json`,
	`server-adminlist.json`) lu localement dans le navigateur. Aperçu des ajouts, des doublons et
	des noms refusés avant confirmation.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { FileJson, FileUp, FlaskConical } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import type { PlayerListKind } from '#lib/mock/types.ts';
	import { Alert, Badge, Button, FileDrop, Modal, toast } from '#lib/ui/index.ts';
	import { players } from './players.svelte.ts';

	interface Props {
		open?: boolean;
		kind: PlayerListKind;
	}

	let { open = $bindable(false), kind }: Props = $props();

	type Parsed = NonNullable<ReturnType<typeof players.parseImport>>;

	let fileName = $state('');
	let parsed = $state<Parsed | null>(null);
	let failed = $state(false);
	let working = $state(false);

	$effect(() => {
		if (!open) return;
		untrack(() => {
			fileName = '';
			parsed = null;
			failed = false;
			working = false;
		});
	});

	/** Exemple de démonstration : un fichier exporté d'un ancien serveur. */
	const SAMPLES: Record<PlayerListKind, unknown[]> = {
		whitelist: ['Mira', 'BiterHunter', 'Kraken', 'nanoSpaghetti', 'Robert Tables', 'QuentinTrains'],
		admin: ['Ferrovia', 'TheoBuilder', 'bad name!'],
		ban: [
			{ username: 'xX_Griefer_Xx', reason: 'Vol de ressources' },
			{ username: 'GriefKing', reason: 'Destruction volontaire' },
			{ username: 'TrainWrecker', reason: '' }
		]
	};

	function load(name: string, text: string) {
		fileName = name;
		const result = players.parseImport(kind, text);
		failed = result === null;
		parsed = result;
	}

	async function onfiles(files: File[]) {
		const file = files[0];
		if (!file) return;
		load(file.name, await file.text());
	}

	function sample() {
		load(players.fileName(kind), JSON.stringify(SAMPLES[kind]));
	}

	async function confirm() {
		if (!parsed?.add.length) return;
		working = true;
		const applied = await players.importMany(kind, parsed.add);
		working = false;
		open = false;
		toast.success(t(`mods-joueurs.players.applied.${applied}`), {
			title: t('mods-joueurs.players.import.done', { count: parsed.add.length, list: t(`mods-joueurs.players.kinds.${kind}`) })
		});
	}
</script>

<Modal bind:open title={t('mods-joueurs.players.import.title', { list: t(`mods-joueurs.players.kinds.${kind}`) })} icon={FileUp} size="md" locked={working}>
	<div class="stack">
		<p class="muted">{t('mods-joueurs.players.import.text', { file: players.fileName(kind) })}</p>
		<FileDrop accept=".json" maxSize={1024 * 1024} icon={FileJson} compact {onfiles} />
		<div>
			<Button size="sm" variant="ghost" icon={FlaskConical} onclick={sample}>{t('mods-joueurs.players.import.sample')}</Button>
		</div>

		{#if failed}
			<Alert kind="error" compact title={t('mods-joueurs.players.import.invalidTitle', { file: fileName })}>
				{t('mods-joueurs.players.import.invalidText')}
			</Alert>
		{:else if parsed}
			<div class="result">
				<div class="line">
					<Badge status="ok">{t('mods-joueurs.players.import.toAdd', { count: parsed.add.length })}</Badge>
					<span>{parsed.add.map((a) => a.username).join(', ') || '—'}</span>
				</div>
				{#if parsed.skipped.length}
					<div class="line">
						<Badge status="neutral">{t('mods-joueurs.players.import.skipped', { count: parsed.skipped.length })}</Badge>
						<span class="dim">{parsed.skipped.join(', ')}</span>
					</div>
				{/if}
				{#if parsed.invalid.length}
					<div class="line">
						<Badge status="error">{t('mods-joueurs.players.import.invalid', { count: parsed.invalid.length })}</Badge>
						<span class="dim">{parsed.invalid.join(', ')}</span>
					</div>
				{/if}
			</div>
		{/if}
	</div>

	{#snippet footer()}
		<span class="spacer"></span>
		<Button variant="ghost" disabled={working} onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant={kind === 'ban' ? 'danger' : 'confirm'} icon={FileUp} loading={working} disabled={!parsed?.add.length || working} onclick={confirm}>
			{t('mods-joueurs.players.import.confirm', { count: parsed?.add.length ?? 0 })}
		</Button>
	{/snippet}
</Modal>

<style>
	.result {
		display: grid;
		gap: var(--sp-2);
		padding: var(--sp-3);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.line {
		display: flex;
		align-items: baseline;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}
</style>
