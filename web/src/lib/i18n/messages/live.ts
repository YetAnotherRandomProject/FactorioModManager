import type { MessageModule } from '../types.ts';

/** Textes du branchement sur un vrai fmm-server (src/lib/api/live.svelte.ts). */
export default {
	fr: {
		raw: '{text}',
		connected: 'Connecté au serveur',
		previewOnly: 'Aperçu : écran pas encore branché sur le serveur',
		errors: {
			request: 'Le serveur a refusé : {error}',
			offline: 'Serveur injoignable'
		}
	},
	en: {
		raw: '{text}',
		connected: 'Connected to the server',
		previewOnly: 'Preview: this screen is not wired to the server yet',
		errors: {
			request: 'The server refused: {error}',
			offline: 'Server unreachable'
		}
	}
} satisfies MessageModule;
