<!-- Tableau de bord : derniers événements du serveur (démarrages, joueurs, sauvegardes, mises à jour…). -->
<script lang="ts">
	import {
		Archive,
		ArchiveX,
		CircleArrowUp,
		Cpu,
		History,
		LogIn,
		LogOut,
		PackageX,
		Play,
		RotateCw,
		Save,
		Skull,
		Square,
		SquareCheck
	} from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatBytes, formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import { eventText, server } from '#lib/mock/instance.svelte.ts';
	import type { ServerEvent, ServerEventKind } from '#lib/mock/types.ts';
	import { Button, EmptyState, Panel, Tooltip } from '#lib/ui/index.ts';
	import type { IconComponent, Status } from '#lib/ui/types.ts';

	const look: Record<ServerEventKind, [IconComponent, Status]> = {
		start: [Play, 'ok'],
		stop: [Square, 'neutral'],
		restart: [RotateCw, 'info'],
		crash: [Skull, 'error'],
		join: [LogIn, 'ok'],
		leave: [LogOut, 'neutral'],
		backup: [Archive, 'ok'],
		backup_failed: [ArchiveX, 'error'],
		updates: [CircleArrowUp, 'info'],
		headless: [Cpu, 'info'],
		mod_vanished: [PackageX, 'warn'],
		activate: [SquareCheck, 'info'],
		autosave: [Save, 'neutral']
	};

	/**
	 * Plus de copies de sauvegarde à part : les échecs de copie ne sont plus affichés, et une
	 * sauvegarde planifiée réussie est présentée comme telle (elle est rangée avec la save).
	 */
	const events = $derived(server.events.filter((e) => e.kind !== 'backup_failed').slice(0, 14));

	function text(event: ServerEvent): string {
		if (event.kind === 'backup') {
			const size = event.message.params?.size;
			return t('dashboard.events.scheduledSave', { size: typeof size === 'number' ? formatBytes(size) : '—' });
		}
		return eventText(event);
	}
</script>

<Panel title={t('dashboard.events.title')} icon={History} inset>
	{#snippet actions()}
		<Button size="sm" variant="ghost" href="/audit">{t('dashboard.events.viewAudit')}</Button>
	{/snippet}
	{#if events.length === 0}
		<EmptyState compact title={t('dashboard.events.empty')} />
	{:else}
		<ol class="events" role="list">
			{#each events as event (event.id)}
				{@const [Icon, status] = look[event.kind]}
				<li class="event">
					<span class="icon status-{status}"><Icon size={14} aria-hidden="true" /></span>
					<span class="text">{text(event)}</span>
					<Tooltip text={formatDate(event.at, 'long')} placement="left">
						<time class="when" datetime={new Date(event.at).toISOString()}>{formatRelative(event.at, clock.now)}</time>
					</Tooltip>
				</li>
			{/each}
		</ol>
	{/if}
</Panel>

<style>
	.events {
		margin: 0;
		padding: var(--sp-1) 0;
	}

	.event {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		min-height: var(--row-h);
		padding: var(--sp-1) var(--sp-3);
		border-bottom: 1px solid var(--c-divider);
	}

	.event:nth-child(odd) {
		background: var(--c-row-alt);
	}

	.icon {
		display: inline-flex;
		padding: 4px;
		border-radius: var(--radius);
		background: rgba(0, 0, 0, 0.3);
	}

	.status-ok {
		color: var(--c-ok);
	}

	.status-info {
		color: var(--c-info);
	}

	.status-warn {
		color: var(--c-warn);
	}

	.status-error {
		color: var(--c-error);
	}

	.status-neutral {
		color: var(--c-text-muted);
	}

	.text {
		flex: 1;
		min-width: 0;
		font-size: var(--fs-sm);
	}

	.when {
		font-size: var(--fs-xs);
		color: var(--c-text-dim);
		white-space: nowrap;
	}
</style>
