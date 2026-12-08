/**
 * Mode de l'interface : `live` quand un fmm-server répond sur /api, sinon maquette (données
 * fictives). Les simulations de la maquette (métriques, chat, téléchargements) se coupent en live.
 */
import type { Save } from '#lib/mock/types.ts';

export const mode: { live: boolean; saveLookup: (id: string | null) => Save | undefined } = {
	live: false,
	saveLookup: () => undefined
};
