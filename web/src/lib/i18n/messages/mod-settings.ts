import type { MessageModule } from '../types.ts';

/** Réglages des mods lus par le jeu (src/lib/modsettings, src/lib/api/modsettings.ts). */
export default {
	fr: {
		search: 'Filtrer les réglages…',
		none: 'Aucun réglage dans ces mods',
		noMatch: 'Aucun réglage ne correspond.',
		unknownMod: 'Mod non identifié',
		count: { one: '{count} réglage', other: '{count} réglages' },
		edited: 'Modifié',
		undo: 'Annuler la modification',
		custom: 'Personnalisé',
		reset: 'Revenir au défaut du mod ({value})',
		scopes: {
			startup: 'Démarrage',
			'runtime-global': 'Carte',
			'runtime-per-user': 'Par joueur'
		},
		scopeHints: {
			startup: 'Lus au chargement des mods : changent les recettes, entités, ressources… Pris en compte au prochain démarrage de la partie.',
			'runtime-global': 'Réglages de la carte : appliqués tout de suite si la partie tourne, sinon à son prochain démarrage.',
			'runtime-per-user': 'Valeurs par défaut pour les joueurs : chacun les règle dans son jeu. Utilisées par le serveur et distribuées avec le modpack.'
		},
		editor: {
			open: 'Modifier les réglages',
			title: 'Réglages des mods',
			analyzing: 'Factorio lit les mods de la save…',
			analyzeIntro: 'Les réglages sont lus par Factorio lui-même (--dump-data) : types, bornes, valeurs permises et libellés exacts. La première lecture prend de quelques secondes à quelques minutes selon le modpack, puis elle est gardée en cache.',
			analyze: 'Lire les réglages',
			failed: 'Lecture impossible : {error}',
			retry: 'Réessayer',
			save: 'Enregistrer',
			noChanges: 'Aucune modification',
			pending: { one: '{count} modification', other: '{count} modifications' },
			saved: { zero: 'Aucun changement', one: '{count} réglage enregistré', other: '{count} réglages enregistrés' },
			savedLive: 'Réglages de la carte appliqués à la partie en cours',
			queued: 'Réglages de la carte appliqués au prochain démarrage',
			restart: 'Réglages de démarrage modifiés : redémarrez la partie pour les appliquer.',
			liveErrors: 'Le jeu a refusé : {errors}',
			liveValue: 'Valeur dans la partie en cours : {value}',
			pendingValue: 'En attente du prochain démarrage : {value}',
			sourceUpload: 'Valeurs du mod-settings.dat fourni pour cette save.',
			sourceSave: 'Valeurs reprises de la save au dernier lancement.',
			sourceNone: 'Valeurs par défaut des mods (la save n’a pas encore été lancée).'
		},
		exchange: {
			reading: 'Factorio lit la chaîne…',
			hint: 'La chaîne est décodée par Factorio lui-même avec les mods du pack : carte, ressources (y compris celles des mods), ennemis, pollution, évolution, seed… sont repris exactement. Elle ne contient ni la liste des mods ni leurs réglages : choisissez-les dans le pack et ci-dessous.',
			unknown: 'Contrôles absents des mods du pack (ignorés par le jeu) : {controls}. Ajoutez les mods qui les déclarent.'
		},
		newGame: {
			title: 'Réglages des mods',
			subtitle: 'Lus par Factorio avec les mods du pack',
			hint: 'Réglages de démarrage et de la carte écrits dans le mod-settings.dat de la nouvelle partie.',
			inspecting: 'Factorio lit les mods du pack…',
			failed: 'Lecture des mods impossible : {error}',
			retry: 'Réessayer',
			reinspect: 'Recalculer la carte avec ces réglages',
			reinspectHint: 'Des réglages de démarrage ont changé : ils peuvent ajouter ou retirer des ressources et des planètes.',
			planets: 'Planètes et surfaces',
			otherControls: 'Autres contrôles'
		}
	},
	en: {
		search: 'Filter settings…',
		none: 'These mods have no settings',
		noMatch: 'No setting matches.',
		unknownMod: 'Unidentified mod',
		count: { one: '{count} setting', other: '{count} settings' },
		edited: 'Edited',
		undo: 'Undo change',
		custom: 'Custom',
		reset: 'Back to the mod default ({value})',
		scopes: {
			startup: 'Startup',
			'runtime-global': 'Map',
			'runtime-per-user': 'Per player'
		},
		scopeHints: {
			startup: 'Read when mods load: they change recipes, entities, resources… Applied at the next start of the game.',
			'runtime-global': 'Map settings: applied right away if the game is running, otherwise at its next start.',
			'runtime-per-user': 'Defaults for players: each one sets them in their own game. Used by the server and shipped with the modpack.'
		},
		editor: {
			open: 'Edit settings',
			title: 'Mod settings',
			analyzing: 'Factorio is reading the save’s mods…',
			analyzeIntro: 'Settings are read by Factorio itself (--dump-data): types, bounds, allowed values and exact labels. The first read takes a few seconds to a few minutes depending on the modpack, then it is cached.',
			analyze: 'Read settings',
			failed: 'Could not read settings: {error}',
			retry: 'Retry',
			save: 'Save',
			noChanges: 'No changes',
			pending: { one: '{count} change', other: '{count} changes' },
			saved: { zero: 'Nothing changed', one: '{count} setting saved', other: '{count} settings saved' },
			savedLive: 'Map settings applied to the running game',
			queued: 'Map settings will be applied at the next start',
			restart: 'Startup settings changed: restart the game to apply them.',
			liveErrors: 'The game refused: {errors}',
			liveValue: 'Value in the running game: {value}',
			pendingValue: 'Pending until next start: {value}',
			sourceUpload: 'Values from the mod-settings.dat provided for this save.',
			sourceSave: 'Values taken from the save at its last start.',
			sourceNone: 'Mod defaults (the save has not been started yet).'
		},
		exchange: {
			reading: 'Factorio is reading the string…',
			hint: 'The string is decoded by Factorio itself with the pack’s mods: map, resources (modded ones included), enemies, pollution, evolution, seed… are kept exactly. It holds neither the mod list nor their settings: pick them in the pack and below.',
			unknown: 'Controls missing from the pack’s mods (ignored by the game): {controls}. Add the mods that declare them.'
		},
		newGame: {
			title: 'Mod settings',
			subtitle: 'Read by Factorio with the pack’s mods',
			hint: 'Startup and map settings written to the new game’s mod-settings.dat.',
			inspecting: 'Factorio is reading the pack’s mods…',
			failed: 'Could not read the mods: {error}',
			retry: 'Retry',
			reinspect: 'Recompute the map with these settings',
			reinspectHint: 'Startup settings changed: they may add or remove resources and planets.',
			planets: 'Planets and surfaces',
			otherControls: 'Other controls'
		}
	}
} satisfies MessageModule;
