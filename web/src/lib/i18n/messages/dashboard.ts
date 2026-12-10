import type { MessageModule } from '../types.ts';

/** Écran 2 : tableau de bord. */
export default {
	fr: {
		title: 'Tableau de bord',
		description: 'Vue d’ensemble du serveur « {name} »',
		status: {
			title: 'État du serveur',
			state: 'État',
			activeSave: 'Partie en cours',
			noActiveSave: 'Aucune partie active',
			changeSave: 'Changer de partie',
			branch: 'Branche',
			installVersion: 'Headless',
			playersVersion: 'Version requise pour les joueurs',
			playersVersionHint: 'Les joueurs doivent avoir exactement cette version de Factorio pour rejoindre.',
			uptime: 'Durée de fonctionnement',
			startedAt: 'Démarré le {date}',
			lastExit: 'Dernier code de sortie',
			dlc: 'DLC de la save',
			noDlc: 'Aucun DLC',
			mods: 'Modpack',
			modsCount: '{pack} · {count} mods actifs',
			distribution: 'Distribution des mods',
			distributedYes: 'Mods proposés aux joueurs',
			distributedNo: 'Aucun mod distribué (partie arrêtée)',
			stopTimeout: 'Arrêt propre',
			stopTimeoutValue: '{seconds} s avant SIGKILL',
			hostGrace: 'Délai accordé par l’hôte',
			hostGraceValue: '{seconds} s ({source})',
			hostGraceWarn: 'Le délai de l’hôte est plus court que l’arrêt propre : en cas d’arrêt du conteneur, la sauvegarde peut être coupée.',
			crashed: 'Le serveur s’est arrêté de façon inattendue (code {code}). Redémarrage automatique : 3 essais en 10 minutes.',
			newVersionNotice: 'Nouvelle version {version} en attente : les joueurs devront mettre leur jeu à jour après la bascule.'
		},
		control: {
			start: 'Démarrer',
			stop: 'Arrêter',
			restart: 'Redémarrer',
			saveNow: 'Sauvegarder',
			saveNowHint: 'Sauvegarde immédiate de la partie (/server-save)',
			busy: 'Occupé : {job}',
			countdown: 'Arrêt dans {seconds} s',
			stopTitle: 'Arrêter le serveur',
			restartTitle: 'Redémarrer le serveur',
			delay: 'Délai avant l’arrêt',
			delayNow: 'Immédiat',
			delayHint: 'Pendant ce délai, la partie continue et les joueurs voient le message.',
			notify: 'Prévenir les joueurs dans le chat',
			message: 'Message aux joueurs',
			messageHint: '200 caractères au plus. Les commandes (« / ») ne sont pas envoyées.',
			playersOnline: '{count} joueurs connectés seront déconnectés.',
			stopWarning: 'La partie est sauvegardée puis le processus s’arrête. Ses mods ne sont plus distribués aux joueurs tant qu’elle ne tourne pas.',
			restartWarning: 'La partie est sauvegardée, arrêtée puis relancée avec la même configuration après le contrôle avant lancement.',
			confirmStop: 'Arrêter le serveur',
			confirmRestart: 'Redémarrer',
			started: 'Serveur démarré',
			stopped: 'Serveur arrêté',
			restarted: 'Serveur redémarré',
			saved: 'Partie sauvegardée',
			notAllowed: 'Votre rôle ne permet pas cette action.',
			simulateCrash: 'Simuler un plantage (démo)'
		},
		tiles: {
			players: 'Joueurs connectés',
			playersOf: 'sur {max}',
			cpu: 'CPU système',
			cpuGame: 'Factorio : {value}',
			ram: 'RAM de factorio',
			ramOf: 'sur {total}',
			ups: 'UPS',
			upsEstimate: 'estimation à ±1',
			upsPaused: 'en pause',
			upsUnavailable: 'indisponible',
			diskData: 'Disque des données',
			diskBackups: 'Disque des sauvegardes',
			diskFree: '{free} libres sur {total}'
		},
		charts: {
			title: 'Ressources',
			range: 'Période',
			live: 'Direct (10 min)',
			day: '24 h',
			week: '7 jours',
			cpu: 'CPU (%)',
			ram: 'RAM de factorio',
			ups: 'UPS (estimation)',
			disk: 'Espace disque libre',
			system: 'Système',
			game: 'Factorio',
			data: 'Données',
			backups: 'Sauvegardes',
			target: '60 UPS',
			stopped: 'Serveur arrêté : pas de mesures du jeu',
			upsUnavailable: 'UPS non mesurés par le serveur'
		},
		players: {
			title: 'Joueurs connectés',
			empty: 'Personne n’est connecté pour le moment.',
			stopped: 'Le serveur est arrêté.',
			connectedFor: 'depuis {duration}',
			admin: 'Admin',
			actions: 'Actions pour {player}',
			kick: 'Expulser',
			ban: 'Bannir',
			kickTitle: 'Expulser {player}',
			banTitle: 'Bannir {player}',
			kickText: 'Le joueur est déconnecté mais peut revenir.',
			banText: 'Le joueur est déconnecté et ne pourra plus rejoindre ce serveur, quelle que soit la partie.',
			reason: 'Raison',
			reasonPlaceholder: 'Visible par le joueur',
			kicked: '{player} a été expulsé',
			banned: '{player} a été banni',
			manage: 'Gérer les joueurs'
		},
		alerts: {
			title: 'Alertes',
			none: 'Aucune alerte : tout fonctionne.',
			open: 'Voir',
			dismissed: '{count} alertes masquées',
			showDismissed: 'Réafficher',
			updates: {
				title: '{count} mises à jour de mods proposées',
				text: 'Vérification nocturne : {packs}. Rien n’est appliqué sans votre accord.'
			},
			modVanished: {
				title: 'Mods absents du portail',
				text: '{mods} : ils sont servis aux joueurs par le serveur.'
			},
			needsMods: {
				title: 'Save en attente de mods',
				text: '« {save} » : des mods sont introuvables ou à vérifier.'
			},
			headlessPending: {
				title: 'Headless {version} prêt',
				text: 'Bascule au prochain démarrage voulu par un admin, après une sauvegarde de la partie. Les joueurs devront mettre leur jeu à jour.'
			},
			diskLow: {
				title: 'Disque presque plein',
				text: '{disk} : {free} libres ({percent}).'
			},
			landlock: {
				title: 'Landlock indisponible',
				text: 'Le noyau ne prend pas en charge Landlock (5.13 minimum) : le jeu n’est pas isolé du reste des données.'
			},
			publicUrlHttp: {
				title: 'URL publique en HTTP',
				text: '{url} : les joueurs téléchargent les mods sans chiffrement. Activez HTTPS dans les paramètres.'
			},
			upsUnavailable: {
				title: 'UPS indisponibles',
				text: 'Le format de la commande /time n’a pas pu être lu.'
			},
			crashed: {
				title: 'Le serveur a planté',
				text: 'Code de sortie {code}. Consultez la console.'
			}
		},
		events: {
			title: 'Derniers événements',
			viewAudit: 'Journal des actions',
			empty: 'Aucun événement récent.',
			scheduledSave: 'Sauvegarde planifiée terminée ({size})'
		}
	},
	en: {
		title: 'Dashboard',
		description: 'Overview of the “{name}” server',
		status: {
			title: 'Server status',
			state: 'State',
			activeSave: 'Current game',
			noActiveSave: 'No active game',
			changeSave: 'Change game',
			branch: 'Branch',
			installVersion: 'Headless',
			playersVersion: 'Version players need',
			playersVersionHint: 'Players must run exactly this Factorio version to join.',
			uptime: 'Uptime',
			startedAt: 'Started {date}',
			lastExit: 'Last exit code',
			dlc: 'Save DLCs',
			noDlc: 'No DLC',
			mods: 'Modpack',
			modsCount: '{pack} · {count} enabled mods',
			distribution: 'Mod distribution',
			distributedYes: 'Mods offered to players',
			distributedNo: 'No mods distributed (game stopped)',
			stopTimeout: 'Graceful stop',
			stopTimeoutValue: '{seconds} s before SIGKILL',
			hostGrace: 'Host stop grace period',
			hostGraceValue: '{seconds} s ({source})',
			hostGraceWarn: 'The host grace period is shorter than the graceful stop: if the container stops, the save may be cut short.',
			crashed: 'The server stopped unexpectedly (code {code}). Automatic restart: 3 attempts within 10 minutes.',
			newVersionNotice: 'New version {version} pending: players will have to update their game after the switch.'
		},
		control: {
			start: 'Start',
			stop: 'Stop',
			restart: 'Restart',
			saveNow: 'Save',
			saveNowHint: 'Save the game now (/server-save)',
			busy: 'Busy: {job}',
			countdown: 'Stopping in {seconds} s',
			stopTitle: 'Stop the server',
			restartTitle: 'Restart the server',
			delay: 'Delay before stopping',
			delayNow: 'Now',
			delayHint: 'During this delay the game keeps running and players see the message.',
			notify: 'Warn players in the chat',
			message: 'Message to players',
			messageHint: '200 characters at most. Commands (“/”) are not sent.',
			playersOnline: '{count} connected players will be disconnected.',
			stopWarning: 'The game is saved, then the process stops. Its mods are no longer distributed to players while it is not running.',
			restartWarning: 'The game is saved, stopped and started again with the same configuration after the pre-launch check.',
			confirmStop: 'Stop the server',
			confirmRestart: 'Restart',
			started: 'Server started',
			stopped: 'Server stopped',
			restarted: 'Server restarted',
			saved: 'Game saved',
			notAllowed: 'Your role does not allow this action.',
			simulateCrash: 'Simulate a crash (demo)'
		},
		tiles: {
			players: 'Connected players',
			playersOf: 'of {max}',
			cpu: 'System CPU',
			cpuGame: 'Factorio: {value}',
			ram: 'Factorio RAM',
			ramOf: 'of {total}',
			ups: 'UPS',
			upsEstimate: '±1 estimate',
			upsPaused: 'paused',
			upsUnavailable: 'unavailable',
			diskData: 'Data disk',
			diskBackups: 'Saves disk',
			diskFree: '{free} free of {total}'
		},
		charts: {
			title: 'Resources',
			range: 'Period',
			live: 'Live (10 min)',
			day: '24 h',
			week: '7 days',
			cpu: 'CPU (%)',
			ram: 'Factorio RAM',
			ups: 'UPS (estimate)',
			disk: 'Free disk space',
			system: 'System',
			game: 'Factorio',
			data: 'Data',
			backups: 'Saves',
			target: '60 UPS',
			stopped: 'Server stopped: no game measurements',
			upsUnavailable: 'UPS are not measured by the server'
		},
		players: {
			title: 'Connected players',
			empty: 'Nobody is connected right now.',
			stopped: 'The server is stopped.',
			connectedFor: 'for {duration}',
			admin: 'Admin',
			actions: 'Actions for {player}',
			kick: 'Kick',
			ban: 'Ban',
			kickTitle: 'Kick {player}',
			banTitle: 'Ban {player}',
			kickText: 'The player is disconnected but can come back.',
			banText: 'The player is disconnected and can no longer join this server, whatever the game.',
			reason: 'Reason',
			reasonPlaceholder: 'Visible to the player',
			kicked: '{player} was kicked',
			banned: '{player} was banned',
			manage: 'Manage players'
		},
		alerts: {
			title: 'Alerts',
			none: 'No alerts: everything works.',
			open: 'View',
			dismissed: '{count} alerts hidden',
			showDismissed: 'Show again',
			updates: {
				title: '{count} mod updates proposed',
				text: 'Nightly check: {packs}. Nothing is applied without your approval.'
			},
			modVanished: {
				title: 'Mods missing from the portal',
				text: '{mods}: they are served to players by the server.'
			},
			needsMods: {
				title: 'Save waiting for mods',
				text: '“{save}”: some mods are missing or need checking.'
			},
			headlessPending: {
				title: 'Headless {version} ready',
				text: 'Switch at the next start requested by an admin, after saving the game. Players will have to update their game.'
			},
			diskLow: {
				title: 'Disk almost full',
				text: '{disk}: {free} free ({percent}).'
			},
			landlock: {
				title: 'Landlock unavailable',
				text: 'The kernel does not support Landlock (5.13 minimum): the game is not isolated from the rest of the data.'
			},
			publicUrlHttp: {
				title: 'Public URL over HTTP',
				text: '{url}: players download mods without encryption. Enable HTTPS in the settings.'
			},
			upsUnavailable: {
				title: 'UPS unavailable',
				text: 'The output of the /time command could not be read.'
			},
			crashed: {
				title: 'The server crashed',
				text: 'Exit code {code}. Check the console.'
			}
		},
		events: {
			title: 'Recent events',
			viewAudit: 'Audit log',
			empty: 'No recent events.',
			scheduledSave: 'Scheduled save completed ({size})'
		}
	}
} satisfies MessageModule;
