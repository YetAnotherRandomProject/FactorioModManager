<!--
	Console : saisie RCON avec historique (↑ ↓), complétion (Tab), refus immédiat des commandes
	hors liste d'autorisations, bandeau rouge et case à cocher pour les commandes qui
	désactivent les succès (PLAN.md §5.10 et §6.2).
-->
<script lang="ts">
	import { CircleCheck, CircleX, Info, Keyboard, MessageSquare, Send, ShieldX, TriangleAlert } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.ts';
	import { audit } from '#lib/mock/audit.svelte.ts';
	import { COMMANDS, COMMAND_MAX_LENGTH, analyzeCommand, tm } from '#lib/mock/console-taches-journal.ts';
	import { KNOWN_PLAYERS } from '#lib/mock/core.ts';
	import { server } from '#lib/mock/instance.svelte.ts';
	import { session } from '#lib/mock/session.svelte.ts';
	import { Alert, Button, Checkbox, TextInput, toast } from '#lib/ui/index.ts';
	import { consoleState } from './console-state.svelte.ts';

	interface Props {
		/** Ligne en cours de saisie (liable, pour l'aide-mémoire et l'historique). */
		value?: string;
		inputEl?: HTMLInputElement;
	}

	let { value = $bindable(''), inputEl = $bindable() }: Props = $props();

	let sending = $state(false);
	let ack = $state(false);
	let suggestions = $state<string[]>([]);
	let last = $state<{ ok: boolean; text: string } | null>(null);
	/** Position dans l'historique pendant la navigation ↑ ↓ (null = saisie libre). */
	let cursor: number | null = null;
	let draft = '';
	let ackFor = '';

	const canAll = $derived(session.can('console.all'));
	const running = $derived(server.isRunning);
	const analysis = $derived(analyzeCommand(value, canAll));
	const roleLabel = $derived(session.role ? t(`common.roles.${session.role}`) : '');
	const info = $derived(
		analysis.kind === 'command' ? COMMANDS.find((c) => c.name === analysis.name || c.aliases?.includes(analysis.name)) : undefined
	);
	const breaking = $derived(analysis.kind === 'command' && analysis.allowed && analysis.breaking);
	const forbidden = $derived(analysis.kind === 'command' && !analysis.allowed);
	const blocked = $derived(
		!running || sending || analysis.kind === 'empty' || analysis.kind === 'invalid' || forbidden || (breaking && !ack)
	);

	// La confirmation vaut pour une commande donnée : elle se réinitialise si le nom change.
	$effect(() => {
		const key = analysis.kind === 'command' ? analysis.name : '';
		if (key !== ackFor) {
			ackFor = key;
			ack = false;
		}
	});

	/** Les commandes `/editor`, `/cheat`, `/mc` doivent aussi apparaître comme `console.lua`. */
	function ensureLuaAudit(command: string, sinceId: number) {
		const fresh = audit.items.filter((e) => e.id > sinceId);
		if (fresh.some((e) => e.action === 'console.lua')) return;
		const plain = fresh.find((e) => e.action === 'console.command');
		if (plain) plain.action = 'console.lua';
		else audit.record('console.lua', { kind: 'server', id: 'console' }, { command });
	}

	async function send() {
		if (blocked) return;
		const command = value.trim();
		const current = analysis;
		const name = current.kind === 'command' ? current.name : '';
		const logBefore = Number(server.logs[server.logs.length - 1]?.id ?? 0);
		const auditBefore = audit.items[0]?.id ?? 0;
		const account = session.account?.username ?? '';
		sending = true;
		const result = await server.sendCommand(command);
		sending = false;
		if (result.ok) {
			consoleState.markResponses(
				server.logs.filter((l) => Number(l.id) > logBefore && l.level !== 'command').map((l) => Number(l.id))
			);
			const lines = result.lines.filter(Boolean).length;
			last =
				current.kind === 'chat'
					? { ok: true, text: tm('console.input.chatSent') }
					: { ok: true, text: tm('console.input.sentOk', { command: name, count: lines }) };
			if (current.kind === 'command' && current.breaking) {
				ensureLuaAudit(command, auditBefore);
				toast.warn(tm('console.achievements.sent'));
			}
			consoleState.add({ command, at: Date.now(), account, result: 'ok', lines });
			value = '';
			ack = false;
		} else if (result.error === 'instance.not_running') {
			last = { ok: false, text: tm('console.input.notRunning') };
			consoleState.add({ command, at: Date.now(), account, result: 'error', lines: 0 });
			toast.error(tm('console.input.notRunning'));
		} else {
			last = { ok: false, text: tm('console.input.refused', { command: name || command, error: t(`common.errors.${result.error}`) }) };
			consoleState.add({ command, at: Date.now(), account, result: 'refused', lines: 0 });
		}
		cursor = null;
		suggestions = [];
		inputEl?.focus();
	}

	function browse(direction: -1 | 1) {
		const list = consoleState.commands;
		if (!list.length) return;
		if (cursor === null) {
			if (direction > 0) return;
			draft = value;
			cursor = list.length - 1;
		} else {
			cursor += direction;
			if (cursor < 0) cursor = 0;
			if (cursor >= list.length) {
				cursor = null;
				value = draft;
				return;
			}
		}
		value = list[cursor];
	}

	function commonPrefix(words: string[]): string {
		let prefix = words[0] ?? '';
		for (const w of words) while (!w.toLowerCase().startsWith(prefix.toLowerCase())) prefix = prefix.slice(0, -1);
		return prefix;
	}

	function split(): { prefix: string; word: string } {
		const match = /^(.*?)(\S*)$/.exec(value);
		return { prefix: match?.[1] ?? '', word: match?.[2] ?? '' };
	}

	function complete() {
		const { prefix, word } = split();
		let pool: string[];
		if (!prefix.trim() && word.startsWith('/')) {
			pool = COMMANDS.filter((c) => canAll || c.access === 'moderator').flatMap((c) => [c.name, ...(c.aliases ?? [])]);
		} else if (prefix.trimStart().startsWith('/')) {
			pool = [...new Set([...server.online.map((p) => p.username), ...KNOWN_PLAYERS.map((p) => p.username)])];
		} else {
			return;
		}
		const matches = pool.filter((n) => n.toLowerCase().startsWith(word.toLowerCase()));
		if (matches.length === 0) {
			suggestions = [];
		} else if (matches.length === 1) {
			value = `${prefix}${matches[0]} `;
			suggestions = [];
		} else {
			const shared = commonPrefix(matches);
			if (shared.length > word.length) value = prefix + shared;
			suggestions = matches.slice(0, 10);
		}
	}

	function applySuggestion(word: string) {
		const { prefix } = split();
		value = `${prefix}${word} `;
		suggestions = [];
		inputEl?.focus();
	}

	function onKey(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			void send();
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			browse(-1);
		} else if (event.key === 'ArrowDown') {
			event.preventDefault();
			browse(1);
		} else if (event.key === 'Tab' && value.trim()) {
			event.preventDefault();
			complete();
		} else if (event.key === 'Escape') {
			suggestions = [];
		}
	}
</script>

<div class="command">
	<div class="line">
		<span class="prompt mono" aria-hidden="true">&gt;</span>
		<label class="sr-only" for="console-input">{tm('console.input.label')}</label>
		<div class="field">
			<TextInput
				id="console-input"
				bind:value
				bind:inputEl
				mono
				autocomplete="off"
				maxlength={COMMAND_MAX_LENGTH + 1}
				disabled={!running}
				placeholder={running ? tm('console.input.placeholder') : tm('console.input.placeholderOff')}
				oninput={() => {
					cursor = null;
					suggestions = [];
				}}
				onkeydown={onKey}
			/>
		</div>
		<Button variant={breaking ? 'danger' : 'primary'} icon={Send} loading={sending} disabled={blocked} onclick={send}>
			{breaking ? tm('console.input.sendBreaking') : tm('console.input.send')}
		</Button>
	</div>

	{#if suggestions.length}
		<div class="suggestions" role="listbox" aria-label={tm('console.input.suggestions')}>
			<span class="dim small">{tm('console.input.suggestions')}</span>
			{#each suggestions as word (word)}
				<button type="button" class="chip mono" role="option" aria-selected="false" onclick={() => applySuggestion(word)}>{word}</button>
			{/each}
		</div>
	{/if}

	{#if breaking && analysis.kind === 'command'}
		<Alert kind="error" icon={TriangleAlert} title={tm('console.achievements.title')}>
			<p>{tm('console.achievements.text', { command: analysis.name, save: server.activeSave?.name ?? '' })}</p>
			<p class="small">{tm('console.achievements.audited')}</p>
			<div class="ack"><Checkbox bind:checked={ack} label={tm('console.achievements.ack')} /></div>
		</Alert>
	{/if}

	<div class="status">
		{#if !running}
			<span class="dim"><Info size={13} aria-hidden="true" />{tm('console.input.placeholderOff')}</span>
		{:else if analysis.kind === 'invalid'}
			<span class="error">
				<CircleX size={13} aria-hidden="true" />
				{analysis.reason === 'control' ? tm('console.input.invalid.control') : tm('console.input.invalid.tooLong', { max: COMMAND_MAX_LENGTH })}
			</span>
		{:else if analysis.kind === 'command' && forbidden}
			<span class="error" role="alert">
				<ShieldX size={13} aria-hidden="true" />
				{tm('console.input.forbidden', { command: analysis.name, role: roleLabel })}
				<span class="dim">{tm('console.input.forbiddenHint')}</span>
			</span>
		{:else if analysis.kind === 'command' && info}
			<span class="hint">
				<Info size={13} aria-hidden="true" />
				<span class="mono">{tm(`console.help.commands.${info.id}.syntax`)}</span>
				<span class="dim">— {tm(`console.help.commands.${info.id}.text`)}</span>
			</span>
		{:else if analysis.kind === 'command'}
			<span class="warn"><Info size={13} aria-hidden="true" />{tm('console.input.unknown')}</span>
		{:else if analysis.kind === 'chat'}
			<span class="hint"><MessageSquare size={13} aria-hidden="true" />{tm('console.input.chat')}</span>
		{:else if last}
			<span class={last.ok ? 'ok' : 'error'}>
				{#if last.ok}<CircleCheck size={13} aria-hidden="true" />{:else}<CircleX size={13} aria-hidden="true" />{/if}
				{last.text}
			</span>
		{/if}
		<span class="spacer"></span>
		<span class="keys dim"><Keyboard size={13} aria-hidden="true" />{tm('console.input.keys')}</span>
	</div>
</div>

<style>
	.command {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}

	.line {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
	}

	.prompt {
		font-weight: 700;
		color: var(--c-orange);
	}

	.field {
		flex: 1;
		min-width: 0;
	}

	.suggestions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}

	.chip {
		height: var(--control-h-sm);
		padding: 0 var(--sp-3);
		font-size: var(--fs-sm);
		color: var(--c-text);
		background: var(--c-deep);
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.chip:hover,
	.chip:focus-visible {
		color: var(--c-orange-hi);
	}

	.ack {
		margin-top: var(--sp-3);
	}

	.status {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		flex-wrap: wrap;
		min-height: var(--control-h-sm);
		font-size: var(--fs-sm);
	}

	.status > span {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}

	.error {
		color: var(--c-error);
	}

	.warn {
		color: var(--c-warn);
	}

	.ok {
		color: var(--c-ok);
	}

	.hint {
		color: var(--c-text-muted);
	}

	.keys {
		font-size: var(--fs-xs);
	}

	.small {
		font-size: var(--fs-sm);
	}
</style>
