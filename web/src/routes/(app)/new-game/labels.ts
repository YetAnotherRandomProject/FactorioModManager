/** Libellés partagés par les étapes de l'assistant Nouvelle partie. */
import { t } from '#lib/i18n/index.ts';
import { modFile } from '#lib/mock/core.ts';
import { portalMod, type VersionChoice } from '#lib/mock/new-game.ts';
import { MAP_PRESETS } from '#lib/mock/partie-headless-copies.ts';
import type { SelectOption } from '#lib/ui/types.ts';

/** Titre lisible d'un mod (portail, sinon dépôt, sinon nom technique). */
export function modTitle(name: string): string {
	return portalMod(name)?.title ?? modFile(name)?.title ?? name;
}

export function isBasePreset(id: string): boolean {
	return (MAP_PRESETS as readonly string[]).includes(id);
}

/** Nom d'un preset du jeu ou d'un preset fourni par un mod. */
export function presetLabel(id: string): string {
	return isBasePreset(id) ? t(`partie-headless-copies.newGame.map.presets.${id}`) : t(`new-game.map.modPresets.${id}`);
}

/** Options du choix de version d'un mod (dépôt et portail ; incompatibles grisées). */
export function versionOptions(choices: readonly VersionChoice[], portalConnected: boolean, current?: string): SelectOption[] {
	const latest = choices.find((c) => c.compatible && c.onPortal)?.version;
	const opts: SelectOption[] = choices.map((c) => {
		const src = c.inRepo && c.onPortal ? 'both' : c.inRepo ? 'repo' : 'portal';
		const base = c.compatible
			? t(`new-game.search.versionOption.${src}`, { version: c.version })
			: t('new-game.search.versionOption.incompatible', { version: c.version, api: c.factorioVersion });
		return {
			value: c.version,
			label: c.version === latest ? `${base} ${t('new-game.search.latestMark')}` : base,
			disabled: c.version !== current && !(c.compatible && (c.inRepo || portalConnected))
		};
	});
	if (current && !choices.some((c) => c.version === current)) {
		opts.unshift({ value: current, label: t('new-game.search.versionOption.unknown', { version: current }) });
	}
	return opts;
}
