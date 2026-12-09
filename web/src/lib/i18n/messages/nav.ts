import type { MessageModule } from '../types.ts';

/** Navigation, barre supérieure et cadre de l'application. */
export default {
	fr: {
		groups: {
			operate: 'Pilotage',
			games: 'Parties',
			mods: 'Mods',
			system: 'Système'
		},
		items: {
			dashboard: 'Tableau de bord',
			console: 'Console',
			players: 'Joueurs',
			saves: 'Saves',
			compare: 'Comparer deux saves',
			newGame: 'Nouvelle partie',
			modpacks: 'Modpacks',
			mods: 'Dépôt de mods',
			updates: 'Mises à jour',
			headless: 'Headless',
			tasks: 'Tâches',
			audit: 'Journal',
			settings: 'Paramètres',
			accounts: 'Comptes'
		},
		start: {
			title: 'Démarrer le serveur',
			save: 'Save à lancer',
			lastStarted: 'lancée le {date}',
			neverStarted: 'jamais lancée',
			notReady: 'mods manquants',
			notReadyText: 'Des mods de cette save manquent encore sur le serveur : téléchargez-les ou remplacez-les depuis l’écran de la save avant de la lancer.',
			noSave: 'Aucune save sur le serveur',
			noSaveText: 'Importez une save ou créez une nouvelle partie.',
			goSaves: 'Voir les saves'
		},
		topbar: {
			server: 'Serveur',
			activeSave: 'Partie en cours',
			noActiveSave: 'Aucune partie active',
			gameVersion: 'Version {version}',
			uptime: 'En marche depuis {duration}',
			distributed: 'Mods distribués aux joueurs',
			distributedHint: 'Les mods de la partie en cours sont proposés au mod manager de bureau des joueurs (manifeste public). La map, elle, est transmise par Factorio à la connexion.',
			busyJob: 'Tâche en cours : {job}',
			quickStart: 'Démarrer le serveur',
			quickStop: 'Arrêter le serveur',
			language: 'Langue',
			density: 'Mode compact',
			account: 'Compte',
			signedInAs: 'Connecté en tant que {name}',
			demoRole: 'Rôle simulé (maquette)',
			toggleMenu: 'Afficher ou masquer le menu',
			openNav: 'Ouvrir la navigation'
		},
		mock: {
			title: 'Maquette cliquable',
			resetData: 'Réinitialiser la démo',
			resetDone: 'Démo réinitialisée'
		}
	},
	en: {
		groups: {
			operate: 'Operate',
			games: 'Games',
			mods: 'Mods',
			system: 'System'
		},
		items: {
			dashboard: 'Dashboard',
			console: 'Console',
			players: 'Players',
			saves: 'Saves',
			compare: 'Compare two saves',
			newGame: 'New game',
			modpacks: 'Modpacks',
			mods: 'Mod repository',
			updates: 'Updates',
			headless: 'Headless',
			tasks: 'Tasks',
			audit: 'Audit log',
			settings: 'Settings',
			accounts: 'Accounts'
		},
		start: {
			title: 'Start the server',
			save: 'Save to start',
			lastStarted: 'started {date}',
			neverStarted: 'never started',
			notReady: 'missing mods',
			notReadyText: 'Some mods of this save are not on the server yet: download or replace them from the save screen before starting it.',
			noSave: 'No save on the server',
			noSaveText: 'Upload a save or create a new game.',
			goSaves: 'Open saves'
		},
		topbar: {
			server: 'Server',
			activeSave: 'Current game',
			noActiveSave: 'No active game',
			gameVersion: 'Version {version}',
			uptime: 'Running for {duration}',
			distributed: 'Mods distributed to players',
			distributedHint: 'The running game’s mods are offered to the players’ desktop mod manager (public manifest). The map itself is sent by Factorio when they connect.',
			busyJob: 'Running task: {job}',
			quickStart: 'Start the server',
			quickStop: 'Stop the server',
			language: 'Language',
			density: 'Compact mode',
			account: 'Account',
			signedInAs: 'Signed in as {name}',
			demoRole: 'Simulated role (mockup)',
			toggleMenu: 'Show or hide the menu',
			openNav: 'Open navigation'
		},
		mock: {
			title: 'Clickable mockup',
			resetData: 'Reset the demo',
			resetDone: 'Demo reset'
		}
	}
} satisfies MessageModule;
