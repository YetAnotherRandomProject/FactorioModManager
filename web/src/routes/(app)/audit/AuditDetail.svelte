<!-- Journal des actions : détail d'une entrée (champs, résumé, JSON brut, filtres rapides). -->
<script lang="ts">
	import { ClipboardList, ExternalLink, Filter } from '@lucide/svelte';
	import { clock } from '#lib/clock.svelte.ts';
	import { formatDate, formatRelative, t } from '#lib/i18n/index.ts';
	import { accountRole, auditCategory, auditSummary, auditTargetHref, auditTargetLabel, auditTone, tm } from '#lib/mock/console-taches-journal.ts';
	import type { AuditEntry } from '#lib/mock/types.ts';
	import { Badge, Button, CodeBlock, KeyValue, Modal } from '#lib/ui/index.ts';
	import type { KeyValueItem } from '#lib/ui/types.ts';

	interface Props {
		open?: boolean;
		entry: AuditEntry | undefined;
		onfilter: (kind: 'account' | 'action' | 'ip', entry: AuditEntry) => void;
	}

	let { open = $bindable(false), entry, onfilter }: Props = $props();

	const href = $derived(entry ? auditTargetHref(entry) : null);

	function accountLabel(e: AuditEntry): string {
		if (e.account) {
			const role = accountRole(e.account);
			return role ? `${e.account} (${t(`common.roles.${role}`)})` : e.account;
		}
		return e.action === 'auth.login_failed' ? tm('audit.anonymous') : tm('audit.system');
	}

	const items = $derived.by((): KeyValueItem[] => {
		if (!entry) return [];
		const summary = auditSummary(entry);
		return [
			{ label: tm('audit.detail.when'), value: `${formatDate(entry.at, 'long')} (${formatRelative(entry.at, clock.now)})` },
			{ label: tm('audit.detail.account'), value: accountLabel(entry) },
			{ label: tm('audit.detail.ip'), value: entry.ip, mono: true },
			{ label: tm('audit.detail.category'), value: tm(`audit.categories.${auditCategory(entry.action)}`) },
			{ label: tm('audit.detail.code'), value: entry.action, mono: true },
			{
				label: tm('audit.detail.target'),
				value: !entry.targetKind
					? '—'
					: entry.targetKind === 'server'
						? auditTargetLabel(entry)
						: `${tm(`audit.targetKind.${entry.targetKind}`)} · ${auditTargetLabel(entry)}`
			},
			{ label: tm('audit.detail.summary'), value: summary || tm('audit.detail.noDetails'), mono: entry.action.startsWith('console.') }
		];
	});
</script>

<Modal bind:open title={entry ? tm('audit.detail.title', { id: String(entry.id) }) : ''} icon={ClipboardList} size="lg">
	{#if entry}
		<div class="stack">
			<div class="row">
				<Badge status={auditTone(entry.action)} dot>{tm(`audit.actions.${entry.action}`)}</Badge>
			</div>
			<KeyValue {items} labelWidth="30%" />
			{#if entry.details}
				<CodeBlock title={tm('audit.detail.raw')} code={JSON.stringify(entry.details, null, 2)} maxHeight="200px" />
			{/if}
			<div class="row wrap">
				<Filter size={14} aria-hidden="true" class="dim" />
				{#if entry.account}
					<Button size="sm" onclick={() => onfilter('account', entry)}>{tm('audit.detail.filterAccount')}</Button>
				{/if}
				<Button size="sm" onclick={() => onfilter('action', entry)}>{tm('audit.detail.filterAction')}</Button>
				<Button size="sm" onclick={() => onfilter('ip', entry)}>{tm('audit.detail.filterIp')}</Button>
			</div>
		</div>
	{/if}

	{#snippet footer()}
		{#if href}
			<Button variant="primary" icon={ExternalLink} {href}>{tm('audit.detail.openTarget')}</Button>
		{/if}
		<span class="spacer"></span>
		<Button onclick={() => (open = false)}>{t('common.actions.close')}</Button>
	{/snippet}
</Modal>

<style>
	.wrap {
		flex-wrap: wrap;
	}
</style>
