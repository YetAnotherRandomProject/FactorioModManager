/**
 * Raccourcis de traduction et correspondances de statuts des écrans Modpacks et Mises à jour.
 * Les textes sont dans `src/lib/i18n/messages/modpacks-majs.ts` (clés `modpacks-majs.*`).
 */
import { t, type TParams } from '#lib/i18n/index.ts';
import type { ChangeKind, ModChange, ModSource } from '#lib/mock/modpacks-majs.ts';
import type { PackMod, PortalStatus } from '#lib/mock/types.ts';
import type { DiffItem, Status } from '#lib/ui/types.ts';

/** `t('modpacks-majs.<key>')`. */
export function tm(key: string, params?: TParams): string {
	return t(`modpacks-majs.${key}`, params);
}

export const SOURCE_STATUS: Record<ModSource, Status> = {
	portal: 'ok',
	server: 'info',
	patched: 'warn',
	missing: 'error'
};

export function sourceLabel(source: ModSource): string {
	return source === 'missing' ? tm('source.missing') : t(`common.source.${source}`);
}

export const PORTAL_STATUS: Record<PortalStatus, Status> = {
	available: 'ok',
	unknown: 'neutral',
	version_deleted: 'warn',
	mod_deleted: 'error',
	deprecated: 'warn'
};

export const CHANGE_STATUS: Record<ChangeKind, Status> = {
	added: 'ok',
	removed: 'error',
	changed: 'warn',
	same: 'neutral'
};

/** CRC 32 bits en hexadécimal (comme dans les logs du headless). */
export function formatCrc(crc: number | null | undefined): string {
	return crc === null || crc === undefined ? '—' : crc.toString(16).toUpperCase().padStart(8, '0');
}

function describe(m: PackMod): string {
	const flags = [!m.enabled ? tm('diff.disabled') : '', m.pinned ? tm('diff.pinned') : ''].filter(Boolean);
	return flags.length ? `${m.version} (${flags.join(', ')})` : m.version;
}

/** Changement de pack → ligne du composant Diff. */
export function toDiffItem(c: ModChange): DiffItem {
	if (!c.before && c.after) return { kind: 'added', label: c.name, to: describe(c.after) };
	if (c.before && !c.after) return { kind: 'removed', label: c.name, from: describe(c.before) };
	const b = c.before as PackMod;
	const a = c.after as PackMod;
	let note: string | undefined;
	if (b.version === a.version && b.sha1 !== a.sha1) note = tm('diff.otherFile');
	return { kind: 'changed', label: c.name, from: describe(b), to: describe(a), note };
}
