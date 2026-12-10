import type { MessageModule } from '../types.ts';

/** Textes du branchement sur un vrai fmm-server (src/lib/api/live.svelte.ts). */
export default {
	fr: {
		raw: '{text}',
		connected: 'Connecté au serveur',
		previewOnly: 'Aperçu : écran pas encore branché sur le serveur',
		appliedLive: 'Appliqué à la partie en cours (RCON).',
		restartWhenEmpty: 'Certains réglages ne s’appliquent qu’au lancement : la partie redémarrera dès que le serveur sera vide.',
		errors: {
			request: 'Le serveur a refusé : {error}',
			offline: 'Serveur injoignable'
		}
	},
	en: {
		raw: '{text}',
		connected: 'Connected to the server',
		previewOnly: 'Preview: this screen is not wired to the server yet',
		appliedLive: 'Applied to the running game (RCON).',
		restartWhenEmpty: 'Some settings only apply at launch: the game will restart as soon as the server is empty.',
		errors: {
			request: 'The server refused: {error}',
			offline: 'Server unreachable'
		}
	}
} satisfies MessageModule;
