import type { MessageModule } from '../types.ts';

/**
 * Textes partagés par tous les écrans : actions, statuts, unités, durées, dates relatives,
 * libellés de domaine (rôles, DLC, sources, raisons de sauvegarde, types de tâche) et textes
 * internes des composants de `src/lib/ui`.
 */
export default {
	fr: {
		app: {
			name: 'FMM Server',
			fullName: 'Factorio Mod Manager — Serveur',
			mockBanner: 'Maquette : données fictives, aucune action réelle'
		},
		actions: {
			save: 'Enregistrer',
			cancel: 'Annuler',
			confirm: 'Confirmer',
			close: 'Fermer',
			delete: 'Supprimer',
			edit: 'Modifier',
			add: 'Ajouter',
			remove: 'Retirer',
			apply: 'Appliquer',
			back: 'Retour',
			next: 'Suivant',
			previous: 'Précédent',
			finish: 'Terminer',
			start: 'Démarrer',
			stop: 'Arrêter',
			restart: 'Redémarrer',
			retry: 'Réessayer',
			refresh: 'Actualiser',
			download: 'Télécharger',
			upload: 'Téléverser',
			browse: 'Parcourir',
			copy: 'Copier',
			copied: 'Copié',
			search: 'Rechercher',
			filter: 'Filtrer',
			reset: 'Réinitialiser',
			details: 'Détails',
			open: 'Ouvrir',
			show: 'Afficher',
			hide: 'Masquer',
			more: 'Plus',
			select: 'Sélectionner',
			selectAll: 'Tout sélectionner',
			clear: 'Effacer',
			export: 'Exporter',
			import: 'Importer',
			preview: 'Aperçu',
			restore: 'Restaurer',
			pin: 'Épingler',
			unpin: 'Désépingler',
			dismiss: 'Ignorer',
			enable: 'Activer',
			disable: 'Désactiver',
			create: 'Créer',
			rename: 'Renommer',
			test: 'Tester',
			continue: 'Continuer',
			login: 'Se connecter',
			logout: 'Se déconnecter',
			activate: 'Activer',
			cancelJob: 'Annuler la tâche',
			viewAll: 'Tout voir',
			yes: 'Oui',
			no: 'Non'
		},
		status: {
			ok: 'OK',
			warn: 'Attention',
			error: 'Erreur',
			info: 'Info',
			running: 'En marche',
			stopped: 'Arrêté',
			starting: 'Démarrage…',
			stopping: 'Arrêt…',
			saving: 'Sauvegarde…',
			crashed: 'Planté',
			busy: 'Occupé',
			online: 'En ligne',
			offline: 'Hors ligne',
			ready: 'Prête',
			analyzing: 'Analyse…',
			needs_mods: 'Mods manquants',
			migrating: 'Migration…',
			pending: 'En attente',
			queued: 'En file',
			done: 'Terminée',
			failed: 'Échec',
			interrupted: 'Interrompue',
			cancelled: 'Annulée',
			enabled: 'Activé',
			disabled: 'Désactivé',
			unknown: 'Inconnu',
			active: 'Active',
			inactive: 'Inactive',
			installed: 'Installé',
			downloading: 'Téléchargement…',
			retired: 'Retiré'
		},
		portalStatus: {
			unknown: 'Non vérifié',
			available: 'Sur le portail',
			version_deleted: 'Version retirée du portail',
			mod_deleted: 'Disparu du portail',
			deprecated: 'Déprécié'
		},
		source: {
			portal: 'Portail',
			upload: 'Envoyé',
			patched: 'Patché',
			server: 'Serveur'
		},
		packKind: {
			frozen: 'Figé',
			shared: 'Partagé'
		},
		roles: {
			owner: 'Propriétaire',
			admin: 'Administrateur',
			moderator: 'Modérateur'
		},
		roleHint: {
			owner: 'Tous les droits, dont les comptes et les secrets',
			admin: 'Tout sauf les comptes et les secrets',
			moderator: 'Démarrer, arrêter, console limitée, whitelist, bannissements'
		},
		dlc: {
			'space-age': 'Space Age',
			quality: 'Quality',
			'elevated-rails': 'Elevated Rails',
			recycler: 'Recycler',
			base: 'Jeu de base'
		},
		channel: {
			stable: 'Stable',
			experimental: 'Expérimental'
		},
		backupReason: {
			scheduled: 'Planifiée',
			manual: 'Manuelle',
			pre_mods: 'Avant changement de mods',
			pre_migration: 'Avant migration',
			pre_replace: 'Avant remplacement',
			pre_restore: 'Avant restauration'
		},
		jobKind: {
			start: 'Démarrage du serveur',
			stop: 'Arrêt du serveur',
			restart: 'Redémarrage du serveur',
			activate: 'Activation d’une save',
			analyze_save: 'Analyse d’une save',
			measure_crc: 'Mesure des CRC',
			download_mods: 'Téléchargement de mods',
			install_headless: 'Installation du headless',
			backup: 'Sauvegarde de la partie',
			restore: 'Restauration d’une sauvegarde',
			migrate: 'Migration de branche',
			new_game: 'Création d’une partie',
			apply_changes: 'Application de changements de mods',
			update_check: 'Vérification des mises à jour',
			nightly: 'Vérification nocturne'
		},
		jobSteps: {
			queued: 'En attente d’exécution',
			downloading: 'Téléchargement de {name} {version}',
			preflight: 'Contrôle avant lancement',
			buildingMods: 'Préparation du dossier mods',
			launching: 'Lancement du headless {version}',
			waitingHosting: 'Attente de « Hosting game »',
			waitingRcon: 'Attente de l’interface RCON',
			countdown: 'Compte à rebours avant arrêt : {seconds} s',
			chatMessage: 'Envoi du message aux joueurs',
			saving: 'Sauvegarde de la partie',
			stopping: 'Arrêt du processus (SIGINT)',
			readingHeader: 'Lecture de l’en-tête de la save',
			copying: 'Copie de la save',
			verifying: 'Vérification de l’archive',
			measuringCrc: 'Mesure des CRC'
		},
		errors: {
			unknown: 'Erreur inattendue',
			'backup.disk_full': 'Espace disque insuffisant ({free} libres, {needed} nécessaires)',
			'job.interrupted': 'Tâche interrompue par un redémarrage du manager',
			'save.unsupported_version': 'Version {version} : aucun headless n’a été publié pour cette version (0.13 minimum)',
			'save.headless_missing': 'Aucun headless installé ne peut charger cette save ({version}) : installez-en un depuis l’écran Headless, puis relancez l’analyse',
			'instance.busy': 'L’instance est occupée par une autre tâche',
			'instance.preflight_failed': 'Le contrôle avant lancement a échoué',
			'console.forbidden': 'Commande non autorisée pour votre rôle',
			'auth.invalid_credentials': 'Identifiant ou mot de passe incorrect',
			'auth.account_disabled': 'Ce compte est désactivé',
			'setup.invalid_token': 'Jeton de setup invalide ou expiré',
			'preview.stale': 'L’état a changé depuis l’aperçu : recommencez'
		},
		chat: {
			stopIn: 'Le serveur s’arrête dans {seconds} s, pensez à vous mettre à l’abri.',
			restartIn: 'Redémarrage du serveur dans {seconds} s, à tout de suite !'
		},
		events: {
			serverStarted: 'Serveur démarré sur « {save} »',
			serverStopped: 'Serveur arrêté',
			serverRestarted: 'Serveur redémarré',
			serverCrashed: 'Le serveur a planté (code {code})',
			playerJoined: '{player} a rejoint la partie',
			playerLeft: '{player} a quitté la partie',
			backupDone: 'Sauvegarde « {reason} » terminée ({size})',
			backupFailed: 'Sauvegarde « {reason} » en échec : {error}',
			updatesProposed: '{count} mises à jour proposées',
			headlessPending: 'Headless {version} téléchargé, en attente de bascule',
			modVanished: 'Le mod {mod} a disparu du portail',
			saveActivated: 'Save « {save} » activée',
			autosave: 'Sauvegarde automatique',
			chatMessage: '{player} : {text}',
			adminAction: '{account} : {action}'
		},
		units: {
			B: 'o',
			KiB: 'Kio',
			MiB: 'Mio',
			GiB: 'Gio',
			TiB: 'Tio',
			ups: 'UPS',
			percent: '%',
			cores: { one: '{count} cœur', other: '{count} cœurs' },
			players: { zero: 'aucun joueur', one: '{count} joueur', other: '{count} joueurs' },
			mods: { zero: 'aucun mod', one: '{count} mod', other: '{count} mods' },
			saves: { zero: 'aucune save', one: '{count} save', other: '{count} saves' },
			items: { zero: 'aucun élément', one: '{count} élément', other: '{count} éléments' },
			seconds: { one: '{count} seconde', other: '{count} secondes' },
			minutes: { one: '{count} minute', other: '{count} minutes' }
		},
		duration: {
			d: '{n} j',
			h: '{n} h',
			min: '{n} min',
			s: '{n} s'
		},
		relative: {
			now: 'à l’instant',
			minutesAgo: { one: 'il y a {count} min', other: 'il y a {count} min' },
			hoursAgo: { one: 'il y a {count} h', other: 'il y a {count} h' },
			daysAgo: { one: 'il y a {count} jour', other: 'il y a {count} jours' },
			inMinutes: { one: 'dans {count} min', other: 'dans {count} min' },
			inHours: { one: 'dans {count} h', other: 'dans {count} h' },
			inDays: { one: 'dans {count} jour', other: 'dans {count} jours' },
			yesterday: 'hier',
			tomorrow: 'demain'
		},
		fields: {
			name: 'Nom',
			version: 'Version',
			branch: 'Branche',
			status: 'Statut',
			size: 'Taille',
			date: 'Date',
			createdAt: 'Créé le',
			updatedAt: 'Modifié le',
			author: 'Auteur',
			license: 'Licence',
			source: 'Source',
			description: 'Description',
			actions: 'Actions',
			player: 'Joueur',
			account: 'Compte',
			role: 'Rôle',
			reason: 'Raison',
			progress: 'Progression',
			duration: 'Durée',
			username: 'Identifiant',
			password: 'Mot de passe',
			message: 'Message',
			delay: 'Délai',
			modpack: 'Modpack',
			save: 'Save',
			sha1: 'SHA1',
			crc: 'CRC'
		},
		ui: {
			loading: 'Chargement…',
			noData: 'Aucune donnée',
			none: 'Aucun',
			notAvailable: 'Indisponible',
			required: 'Obligatoire',
			optional: 'facultatif',
			unsavedChanges: 'Modifications non enregistrées',
			copyToClipboard: 'Copier dans le presse-papiers',
			estimate: 'estimation',
			table: {
				empty: 'Aucune ligne',
				sortAsc: 'Tri croissant',
				sortDesc: 'Tri décroissant'
			},
			pagination: {
				label: 'Pagination',
				previous: 'Page précédente',
				next: 'Page suivante',
				range: '{from}–{to} sur {total}',
				perPage: 'Par page'
			},
			fileDrop: {
				prompt: 'Glissez-déposez un fichier ici ou',
				promptMultiple: 'Glissez-déposez des fichiers ici ou',
				browse: 'parcourez',
				release: 'Relâchez pour déposer',
				accept: 'Formats acceptés : {accept}',
				maxSize: 'Taille maximale : {size}',
				tooLarge: '« {name} » dépasse la taille maximale ({size})',
				wrongType: '« {name} » n’est pas d’un format accepté'
			},
			modal: {
				close: 'Fermer la fenêtre'
			},
			toast: {
				dismiss: 'Fermer la notification'
			},
			confirm: {
				typeToConfirm: 'Tapez « {text} » pour confirmer',
				irreversible: 'Cette action est irréversible.'
			},
			log: {
				follow: 'Suivre',
				paused: 'Défilement en pause',
				empty: 'Aucune ligne',
				levels: {
					debug: 'Débogage',
					info: 'Info',
					warn: 'Avertissement',
					error: 'Erreur',
					chat: 'Chat',
					join: 'Connexion',
					leave: 'Déconnexion',
					command: 'Commande',
					system: 'Système'
				}
			},
			diff: {
				added: 'Ajouté',
				removed: 'Retiré',
				changed: 'Modifié',
				same: 'Inchangé',
				summary: '{added} ajoutés, {removed} retirés, {changed} modifiés',
				empty: 'Aucune différence'
			},
			stepper: {
				step: 'Étape {n} sur {total}'
			},
			password: {
				show: 'Afficher le mot de passe',
				hide: 'Masquer le mot de passe'
			},
			number: {
				increment: 'Augmenter',
				decrement: 'Diminuer'
			},
			chart: {
				noData: 'Pas encore de mesures'
			},
			select: {
				placeholder: 'Choisir…'
			}
		}
	},
	en: {
		app: {
			name: 'FMM Server',
			fullName: 'Factorio Mod Manager — Server',
			mockBanner: 'Mockup: fake data, no real action'
		},
		actions: {
			save: 'Save',
			cancel: 'Cancel',
			confirm: 'Confirm',
			close: 'Close',
			delete: 'Delete',
			edit: 'Edit',
			add: 'Add',
			remove: 'Remove',
			apply: 'Apply',
			back: 'Back',
			next: 'Next',
			previous: 'Previous',
			finish: 'Finish',
			start: 'Start',
			stop: 'Stop',
			restart: 'Restart',
			retry: 'Retry',
			refresh: 'Refresh',
			download: 'Download',
			upload: 'Upload',
			browse: 'Browse',
			copy: 'Copy',
			copied: 'Copied',
			search: 'Search',
			filter: 'Filter',
			reset: 'Reset',
			details: 'Details',
			open: 'Open',
			show: 'Show',
			hide: 'Hide',
			more: 'More',
			select: 'Select',
			selectAll: 'Select all',
			clear: 'Clear',
			export: 'Export',
			import: 'Import',
			preview: 'Preview',
			restore: 'Restore',
			pin: 'Pin',
			unpin: 'Unpin',
			dismiss: 'Dismiss',
			enable: 'Enable',
			disable: 'Disable',
			create: 'Create',
			rename: 'Rename',
			test: 'Test',
			continue: 'Continue',
			login: 'Sign in',
			logout: 'Sign out',
			activate: 'Activate',
			cancelJob: 'Cancel task',
			viewAll: 'View all',
			yes: 'Yes',
			no: 'No'
		},
		status: {
			ok: 'OK',
			warn: 'Warning',
			error: 'Error',
			info: 'Info',
			running: 'Running',
			stopped: 'Stopped',
			starting: 'Starting…',
			stopping: 'Stopping…',
			saving: 'Saving…',
			crashed: 'Crashed',
			busy: 'Busy',
			online: 'Online',
			offline: 'Offline',
			ready: 'Ready',
			analyzing: 'Analysing…',
			needs_mods: 'Missing mods',
			migrating: 'Migrating…',
			pending: 'Pending',
			queued: 'Queued',
			done: 'Done',
			failed: 'Failed',
			interrupted: 'Interrupted',
			cancelled: 'Cancelled',
			enabled: 'Enabled',
			disabled: 'Disabled',
			unknown: 'Unknown',
			active: 'Active',
			inactive: 'Inactive',
			installed: 'Installed',
			downloading: 'Downloading…',
			retired: 'Retired'
		},
		portalStatus: {
			unknown: 'Not checked',
			available: 'On the portal',
			version_deleted: 'Version removed from portal',
			mod_deleted: 'Gone from portal',
			deprecated: 'Deprecated'
		},
		source: {
			portal: 'Portal',
			upload: 'Uploaded',
			patched: 'Patched',
			server: 'Server'
		},
		packKind: {
			frozen: 'Frozen',
			shared: 'Shared'
		},
		roles: {
			owner: 'Owner',
			admin: 'Administrator',
			moderator: 'Moderator'
		},
		roleHint: {
			owner: 'Full access, including accounts and secrets',
			admin: 'Everything except accounts and secrets',
			moderator: 'Start, stop, limited console, whitelist, bans'
		},
		dlc: {
			'space-age': 'Space Age',
			quality: 'Quality',
			'elevated-rails': 'Elevated Rails',
			recycler: 'Recycler',
			base: 'Base game'
		},
		channel: {
			stable: 'Stable',
			experimental: 'Experimental'
		},
		backupReason: {
			scheduled: 'Scheduled',
			manual: 'Manual',
			pre_mods: 'Before mod change',
			pre_migration: 'Before migration',
			pre_replace: 'Before replacement',
			pre_restore: 'Before restore'
		},
		jobKind: {
			start: 'Server start',
			stop: 'Server stop',
			restart: 'Server restart',
			activate: 'Save activation',
			analyze_save: 'Save analysis',
			measure_crc: 'CRC measurement',
			download_mods: 'Mod download',
			install_headless: 'Headless installation',
			backup: 'Game save',
			restore: 'Save restore',
			migrate: 'Branch migration',
			new_game: 'New game creation',
			apply_changes: 'Applying mod changes',
			update_check: 'Update check',
			nightly: 'Nightly check'
		},
		jobSteps: {
			queued: 'Waiting to run',
			downloading: 'Downloading {name} {version}',
			preflight: 'Pre-launch check',
			buildingMods: 'Preparing the mods folder',
			launching: 'Launching headless {version}',
			waitingHosting: 'Waiting for “Hosting game”',
			waitingRcon: 'Waiting for the RCON interface',
			countdown: 'Countdown before stop: {seconds} s',
			chatMessage: 'Sending the message to players',
			saving: 'Saving the game',
			stopping: 'Stopping the process (SIGINT)',
			readingHeader: 'Reading the save header',
			copying: 'Copying the save',
			verifying: 'Verifying the archive',
			measuringCrc: 'Measuring CRCs'
		},
		errors: {
			unknown: 'Unexpected error',
			'backup.disk_full': 'Not enough disk space ({free} free, {needed} needed)',
			'job.interrupted': 'Task interrupted by a manager restart',
			'save.unsupported_version': 'Version {version}: no headless was ever published for this version (0.13 minimum)',
			'save.headless_missing': 'No installed headless can load this save ({version}): install one from the Headless screen, then run the analysis again',
			'instance.busy': 'The instance is busy with another task',
			'instance.preflight_failed': 'The pre-launch check failed',
			'console.forbidden': 'Command not allowed for your role',
			'auth.invalid_credentials': 'Wrong username or password',
			'auth.account_disabled': 'This account is disabled',
			'setup.invalid_token': 'Invalid or expired setup token',
			'preview.stale': 'The state changed since the preview: start again'
		},
		chat: {
			stopIn: 'The server stops in {seconds} s, get to safety.',
			restartIn: 'Server restart in {seconds} s, see you soon!'
		},
		events: {
			serverStarted: 'Server started on “{save}”',
			serverStopped: 'Server stopped',
			serverRestarted: 'Server restarted',
			serverCrashed: 'The server crashed (code {code})',
			playerJoined: '{player} joined the game',
			playerLeft: '{player} left the game',
			backupDone: '“{reason}” save completed ({size})',
			backupFailed: '“{reason}” save failed: {error}',
			updatesProposed: '{count} updates proposed',
			headlessPending: 'Headless {version} downloaded, waiting to switch',
			modVanished: 'Mod {mod} is gone from the portal',
			saveActivated: 'Save “{save}” activated',
			autosave: 'Autosave',
			chatMessage: '{player}: {text}',
			adminAction: '{account}: {action}'
		},
		units: {
			B: 'B',
			KiB: 'KiB',
			MiB: 'MiB',
			GiB: 'GiB',
			TiB: 'TiB',
			ups: 'UPS',
			percent: '%',
			cores: { one: '{count} core', other: '{count} cores' },
			players: { zero: 'no players', one: '{count} player', other: '{count} players' },
			mods: { zero: 'no mods', one: '{count} mod', other: '{count} mods' },
			saves: { zero: 'no saves', one: '{count} save', other: '{count} saves' },
			items: { zero: 'no items', one: '{count} item', other: '{count} items' },
			seconds: { one: '{count} second', other: '{count} seconds' },
			minutes: { one: '{count} minute', other: '{count} minutes' }
		},
		duration: {
			d: '{n}d',
			h: '{n}h',
			min: '{n}min',
			s: '{n}s'
		},
		relative: {
			now: 'just now',
			minutesAgo: { one: '{count} min ago', other: '{count} min ago' },
			hoursAgo: { one: '{count} h ago', other: '{count} h ago' },
			daysAgo: { one: '{count} day ago', other: '{count} days ago' },
			inMinutes: { one: 'in {count} min', other: 'in {count} min' },
			inHours: { one: 'in {count} h', other: 'in {count} h' },
			inDays: { one: 'in {count} day', other: 'in {count} days' },
			yesterday: 'yesterday',
			tomorrow: 'tomorrow'
		},
		fields: {
			name: 'Name',
			version: 'Version',
			branch: 'Branch',
			status: 'Status',
			size: 'Size',
			date: 'Date',
			createdAt: 'Created',
			updatedAt: 'Updated',
			author: 'Author',
			license: 'Licence',
			source: 'Source',
			description: 'Description',
			actions: 'Actions',
			player: 'Player',
			account: 'Account',
			role: 'Role',
			reason: 'Reason',
			progress: 'Progress',
			duration: 'Duration',
			username: 'Username',
			password: 'Password',
			message: 'Message',
			delay: 'Delay',
			modpack: 'Modpack',
			save: 'Save',
			sha1: 'SHA1',
			crc: 'CRC'
		},
		ui: {
			loading: 'Loading…',
			noData: 'No data',
			none: 'None',
			notAvailable: 'Unavailable',
			required: 'Required',
			optional: 'optional',
			unsavedChanges: 'Unsaved changes',
			copyToClipboard: 'Copy to clipboard',
			estimate: 'estimate',
			table: {
				empty: 'No rows',
				sortAsc: 'Sort ascending',
				sortDesc: 'Sort descending'
			},
			pagination: {
				label: 'Pagination',
				previous: 'Previous page',
				next: 'Next page',
				range: '{from}–{to} of {total}',
				perPage: 'Per page'
			},
			fileDrop: {
				prompt: 'Drag and drop a file here or',
				promptMultiple: 'Drag and drop files here or',
				browse: 'browse',
				release: 'Release to drop',
				accept: 'Accepted formats: {accept}',
				maxSize: 'Maximum size: {size}',
				tooLarge: '“{name}” exceeds the maximum size ({size})',
				wrongType: '“{name}” is not an accepted format'
			},
			modal: {
				close: 'Close dialog'
			},
			toast: {
				dismiss: 'Dismiss notification'
			},
			confirm: {
				typeToConfirm: 'Type “{text}” to confirm',
				irreversible: 'This action cannot be undone.'
			},
			log: {
				follow: 'Follow',
				paused: 'Scrolling paused',
				empty: 'No lines',
				levels: {
					debug: 'Debug',
					info: 'Info',
					warn: 'Warning',
					error: 'Error',
					chat: 'Chat',
					join: 'Join',
					leave: 'Leave',
					command: 'Command',
					system: 'System'
				}
			},
			diff: {
				added: 'Added',
				removed: 'Removed',
				changed: 'Changed',
				same: 'Unchanged',
				summary: '{added} added, {removed} removed, {changed} changed',
				empty: 'No differences'
			},
			stepper: {
				step: 'Step {n} of {total}'
			},
			password: {
				show: 'Show password',
				hide: 'Hide password'
			},
			number: {
				increment: 'Increase',
				decrement: 'Decrease'
			},
			chart: {
				noData: 'No measurements yet'
			},
			select: {
				placeholder: 'Choose…'
			}
		}
	}
} satisfies MessageModule;
