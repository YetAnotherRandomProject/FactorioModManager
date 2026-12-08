<!--
	Dépôt de mods : suppression des fichiers non référencés (PLAN.md §2.4). Un fichier est
	référencé par un pack, une révision de pack passée, le dernier lancement d'une save ou une sauvegarde
	de partie. Les fichiers ajoutés depuis moins de 24 h (délai de grâce du ramasse-miettes)
	sont décochés par défaut.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { Clock, Trash2 } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatDate, formatDuration, t } from '#lib/i18n/index.ts';
	import { Alert, Badge, Button, Checkbox, EmptyState, Modal, toast } from '#lib/ui/index.ts';
	import { repository } from './repository.svelte.ts';

	interface Props {
		open?: boolean;
	}

	let { open = $bindable(false) }: Props = $props();

	let checked = $state<string[]>([]);
	let working = $state(false);

	const files = $derived(repository.unreferenced);
	const chosen = $derived(files.filter((f) => checked.includes(f.sha1)));
	const size = $derived(chosen.reduce((n, f) => n + f.size, 0));
	const inGrace = $derived(chosen.filter((f) => repository.graceRemaining(f, clock.now) > 0).length);
	const allChecked = $derived(files.length > 0 && chosen.length === files.length);

	$effect(() => {
		if (!open) return;
		untrack(() => {
			checked = files.filter((f) => repository.graceRemaining(f, Date.now()) === 0).map((f) => f.sha1);
			working = false;
		});
	});

	function toggle(sha1: string, on: boolean) {
		checked = on ? [...checked, sha1] : checked.filter((s) => s !== sha1);
	}

	function toggleAll(on: boolean) {
		checked = on ? files.map((f) => f.sha1) : [];
	}

	async function run() {
		if (!chosen.length) return;
		working = true;
		const freed = size;
		const count = await repository.remove(chosen.map((f) => f.sha1));
		working = false;
		open = false;
		toast.success(t('mods-joueurs.mods.cleanup.done', { count, size: formatBytes(freed) }));
	}
</script>

<Modal bind:open title={t('mods-joueurs.mods.cleanup.title')} icon={Trash2} size="md" tone="danger" locked={working}>
	<div class="stack">
		<p class="muted">{t('mods-joueurs.mods.cleanup.text')}</p>
		{#if files.length === 0}
			<EmptyState compact icon={Trash2} title={t('mods-joueurs.mods.cleanup.empty')} />
		{:else}
			<div class="head">
				<Checkbox
					checked={allChecked}
					indeterminate={chosen.length > 0 && !allChecked}
					label={t('common.actions.selectAll')}
					onchange={toggleAll}
				/>
				<span class="muted small">{t('mods-joueurs.mods.cleanup.selected', { count: chosen.length, size: formatBytes(size) })}</span>
			</div>
			<ul class="list" role="list">
				{#each files as file (file.sha1)}
					{@const grace = repository.graceRemaining(file, clock.now)}
					<li>
						<Checkbox
							checked={checked.includes(file.sha1)}
							ariaLabel={`${file.name} ${file.version}`}
							onchange={(on) => toggle(file.sha1, on)}
						/>
						<span class="what">
							<strong>{file.name}</strong>
							<span class="mono">{file.version}</span>
							<span class="dim small">{t('mods-joueurs.mods.cleanup.added', { when: formatDate(file.addedAt, 'date') })}</span>
						</span>
						{#if grace > 0}
							<Badge status="info" icon={Clock}>{t('mods-joueurs.mods.cleanup.grace', { duration: formatDuration(grace / 1000) })}</Badge>
						{/if}
						<span class="num size">{formatBytes(file.size)}</span>
					</li>
				{/each}
			</ul>
			{#if inGrace > 0}
				<Alert kind="warn" compact>{t('mods-joueurs.mods.cleanup.graceWarn', { count: inGrace })}</Alert>
			{/if}
			<p class="dim small">{t('mods-joueurs.mods.cleanup.refsHint')}</p>
		{/if}
	</div>

	{#snippet footer()}
		<span class="spacer"></span>
		<Button variant="ghost" disabled={working} onclick={() => (open = false)}>{t('common.actions.cancel')}</Button>
		<Button variant="danger" icon={Trash2} loading={working} disabled={!chosen.length || working} onclick={run}>
			{t('mods-joueurs.mods.cleanup.confirm', { count: chosen.length })}
		</Button>
	{/snippet}
</Modal>

<style>
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
	}

	.small {
		font-size: var(--fs-sm);
	}

	.list {
		margin: 0;
		padding: 0;
		max-height: 340px;
		overflow: auto;
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.list li {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		min-height: var(--row-h);
		padding: var(--sp-1) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
	}

	.what {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--sp-2);
		flex: 1;
		min-width: 0;
	}

	.size {
		min-width: 6em;
		text-align: right;
	}
</style>
