<!--
	Flux de journal monospace avec niveaux colorés. Défile automatiquement tant que `follow`
	est vrai ; remonter dans le flux met le suivi en pause, revenir en bas le relance.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { ArrowDownToLine } from '@lucide/svelte';
	import { formatDate, t } from '#lib/i18n/index.ts';
	import type { LogLevel, LogLine } from './types.ts';

	interface Props {
		lines: LogLine[];
		/** Défilement automatique (liable). */
		follow?: boolean;
		height?: string;
		showTime?: boolean;
		showLevel?: boolean;
		wrap?: boolean;
		/** Texte surligné (recherche). */
		highlight?: string;
		emptyText?: string;
	}

	let {
		lines,
		follow = $bindable(true),
		height = '360px',
		showTime = true,
		showLevel = true,
		wrap = true,
		highlight = '',
		emptyText
	}: Props = $props();

	let box: HTMLDivElement | undefined = $state();

	const levelTag: Record<LogLevel, string> = {
		debug: 'DBG',
		info: 'INF',
		warn: 'WRN',
		error: 'ERR',
		chat: 'CHT',
		join: 'JON',
		leave: 'LVE',
		command: 'CMD',
		system: 'SYS'
	};

	$effect(() => {
		void lines.length;
		if (follow && box) {
			const el = box;
			tick().then(() => (el.scrollTop = el.scrollHeight));
		}
	});

	function onScroll() {
		if (!box) return;
		const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 24;
		if (follow !== atBottom) follow = atBottom;
	}

	function resume() {
		follow = true;
		if (box) box.scrollTop = box.scrollHeight;
	}

	function parts(text: string): { text: string; hit: boolean }[] {
		if (!highlight) return [{ text, hit: false }];
		const out: { text: string; hit: boolean }[] = [];
		const needle = highlight.toLowerCase();
		let i = 0;
		const lower = text.toLowerCase();
		while (i < text.length) {
			const j = lower.indexOf(needle, i);
			if (j < 0) {
				out.push({ text: text.slice(i), hit: false });
				break;
			}
			if (j > i) out.push({ text: text.slice(i, j), hit: false });
			out.push({ text: text.slice(j, j + needle.length), hit: true });
			i = j + needle.length;
		}
		return out;
	}
</script>

<div class="log-wrap">
	<div class="log" class:wrap bind:this={box} onscroll={onScroll} style:height role="log" aria-live="off">
		{#each lines as line (line.id)}
			<div class="line lvl-{line.level}">
				{#if showTime}<span class="time">{formatDate(line.at, 'timeSeconds')}</span>{/if}
				{#if showLevel}<span class="lvl" title={t(`common.ui.log.levels.${line.level}`)}>{levelTag[line.level]}</span>{/if}
				{#if line.source}<span class="src">{line.source}</span>{/if}
				<span class="msg"
					>{#each parts(line.text) as part, i (i)}{#if part.hit}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</span
				>
			</div>
		{:else}
			<p class="empty">{emptyText ?? t('common.ui.log.empty')}</p>
		{/each}
	</div>
	{#if !follow}
		<button class="resume" onclick={resume}>
			<ArrowDownToLine size={13} />
			{t('common.ui.log.follow')}
		</button>
	{/if}
</div>

<style>
	.log-wrap {
		position: relative;
		min-width: 0;
	}

	.log {
		overflow: auto;
		padding: var(--sp-2) 0;
		font-family: var(--font-mono);
		font-size: var(--fs-sm);
		line-height: 1.5;
		background: #161516;
		box-shadow: var(--sh-inset);
		border-radius: var(--radius);
	}

	.line {
		display: flex;
		gap: var(--sp-3);
		padding: 0 var(--sp-3);
		white-space: pre;
	}

	.wrap .line {
		white-space: pre-wrap;
	}

	.line:hover {
		background: rgba(255, 255, 255, 0.04);
	}

	.time {
		flex-shrink: 0;
		color: var(--c-text-dim);
	}

	.lvl {
		flex-shrink: 0;
		width: 3ch;
		font-weight: 700;
		color: var(--c-text-dim);
	}

	.src {
		flex-shrink: 0;
		color: var(--c-ocre);
	}

	.msg {
		min-width: 0;
		overflow-wrap: anywhere;
		color: #d6d6d6;
	}

	.lvl-warn .lvl,
	.lvl-warn .msg {
		color: var(--c-warn);
	}

	.lvl-error .lvl,
	.lvl-error .msg {
		color: var(--c-error);
	}

	.lvl-chat .lvl,
	.lvl-chat .msg {
		color: #ffffff;
	}

	.lvl-chat .lvl {
		color: var(--c-info);
	}

	.lvl-join .lvl,
	.lvl-join .msg {
		color: var(--c-ok);
	}

	.lvl-leave .lvl,
	.lvl-leave .msg {
		color: #9fc4a1;
	}

	.lvl-command .lvl,
	.lvl-command .msg {
		color: var(--c-orange-hi);
	}

	.lvl-system .lvl {
		color: var(--c-ocre);
	}

	.lvl-debug .msg {
		color: var(--c-text-dim);
	}

	mark {
		color: var(--c-text-inverse);
		background: var(--c-orange);
	}

	.empty {
		padding: var(--sp-4);
		color: var(--c-text-dim);
		font-family: var(--font);
	}

	.resume {
		position: absolute;
		right: var(--sp-4);
		bottom: var(--sp-3);
		display: inline-flex;
		align-items: center;
		gap: 4px;
		height: var(--control-h-sm);
		padding: 0 var(--sp-3);
		font-weight: 700;
		font-size: var(--fs-sm);
		color: var(--c-text-inverse);
		background: var(--c-orange);
		box-shadow: var(--sh-btn);
		border-radius: var(--radius);
	}
</style>
