import type { MessageModule } from '../types.ts';

/** Écrans 6 (Nouvelle partie) et 11 (Headless). */
export default {
	fr: {
		units: { s: 's', min: 'min', h: 'h' },

		/* ============================================================ Headless */
		headless: {
			title: 'Headless',
			description: 'Versions du serveur Factorio : version courante par branche, mises à jour et bascule, épinglage, et toutes les versions publiées, des plus récentes aux plus anciennes.',
			readOnly: 'Lecture seule : la gestion du headless est réservée aux administrateurs.',
			empty: {
				title: 'Aucun headless installé',
				text: 'Choisissez une version dans le catalogue ci-dessous pour pouvoir créer ou lancer une partie.'
			},
			role: {
				current: 'Courante',
				pending: 'En attente',
				unused: 'Installée',
				retired: 'Retirée',
				downloading: 'Téléchargement…',
				pinned: 'Épinglée'
			},
			usage: {
				current: 'Fait tourner la branche',
				pending: 'Prête pour la bascule',
				downloading: 'En cours d’installation',
				keptSaves: { one: 'Seule à pouvoir charger {count} save', other: 'Seule à pouvoir charger {count} saves' },
				free: 'Plus requise, peut être supprimée'
			},
			pending: {
				title: 'Branche {branch} : headless {version} prêt (actuellement {current})',
				adminStart: 'La bascule se fait quand un administrateur la lance. Les fichiers de save ne sont pas modifiés par la bascule.',
				whenEmpty: 'La bascule se fera automatiquement dès que le serveur sera vide, ou maintenant si vous la lancez.',
				scheduled: 'Bascule programmée : elle aura lieu dès que le dernier joueur aura quitté la partie.',
				cancel: 'Annuler la programmation',
				cancelled: 'Bascule programmée de la branche {branch} annulée.',
				switch: 'Basculer vers {version}'
			},
			orphans: {
				title: { one: '{count} save sans headless capable de la charger', other: '{count} saves sans headless capable de les charger' },
				item: '« {save} » ({version}) : aucune installation de la branche {branch} n’est assez récente.',
				install: 'Installer {version}',
				unknown: '{version} n’est pas publiée sur factorio.com.'
			},
			branches: {
				title: 'Versions courantes par branche',
				subtitle: 'Chaque save tourne sur la version courante de sa branche',
				current: 'Version courante',
				pending: 'En attente',
				pinned: 'Épinglage',
				latest: 'Dernière publiée',
				saves: 'Saves',
				noSaves: 'Aucune save',
				activeGame: 'Partie en cours',
				scheduled: 'Programmée',
				notPinned: 'Suit les mises à jour',
				pinnedHint: 'Branche épinglée : les mises à jour ne sont plus proposées ni téléchargées.',
				runningOther: 'La partie tourne en {version}',
				runningOtherHint: 'La partie en cours utilise encore l’ancienne version : elle passera sur la nouvelle au prochain démarrage.',
				noHash: '{version} annoncée',
				noHashHint: 'Version annoncée sur factorio.com mais absente de sha256sums : elle sera installée quand son empreinte sera publiée (jamais sans hash).',
				actions: 'Actions de la branche {branch}',
				switch: 'Basculer vers {version}',
				pin: 'Épingler une version',
				changePin: 'Changer l’épinglage',
				unpin: 'Désépingler',
				toExperimental: 'Passer en expérimental',
				toStable: 'Revenir au canal stable',
				browse: 'Voir les versions publiées de {branch}',
				channelStable: 'Branche {branch} : canal stable.',
				channelExperimental: 'Branche {branch} : canal expérimental activé ({version} disponible).',
				unpinned: 'Branche {branch} désépinglée : les mises à jour seront de nouveau proposées.'
			},
			experimental: {
				title: 'Passer la branche {branch} en expérimental ?',
				alertTitle: 'Canal expérimental : à vos risques',
				sameVersion: 'Les joueurs devront avoir exactement la même version expérimentale (Steam : bêta « experimental »).',
				unstable: 'Les versions expérimentales peuvent planter ou corrompre une partie.',
				noReturn: 'Une save ouverte en expérimental ne peut plus être chargée par une version stable plus ancienne.',
				steam: 'Les joueurs restés en stable ne pourront plus se connecter après la bascule.',
				effect: 'La vérification nocturne proposera désormais les versions expérimentales de cette branche ; rien n’est installé tant que vous ne basculez pas.',
				checkbox: 'J’ai compris les risques du canal expérimental',
				confirm: 'Passer en expérimental'
			},
			catalog: {
				title: 'Versions publiées',
				subtitle: 'Toutes les versions du headless Linux publiées sur factorio.com, de 0.13 à aujourd’hui',
				search: 'Rechercher une version',
				searchPlaceholder: 'ex. 1.1.110, 0.17, 2.1',
				channel: 'Canal',
				all: 'Tous',
				branches: 'Branches',
				allBranches: 'Toutes les branches',
				major: 'Branches {major}.x',
				currentIs: 'courante : {version}',
				latestIs: 'dernière : {version}',
				branchTitle: 'Branche {branch}',
				branchInstalled: 'Installée',
				branchRange: { one: '{count} version publiée le {from}', other: '{count} versions publiées du {from} au {to}' },
				installLatest: 'Installer la dernière ({version})',
				released: 'Publiée le',
				archive: 'Archive',
				state: {
					current: 'Courante',
					pending: 'En attente',
					installed: 'Installée',
					retired: 'Retirée',
					downloading: 'Téléchargement…',
					noHash: 'Empreinte manquante',
					available: 'Disponible'
				},
				install: 'Installer',
				pin: 'Épingler la branche {branch} sur {version}',
				unknownExact: 'La version {version} n’est pas publiée sur factorio.com.',
				empty: 'Aucune version ne correspond',
				emptyText: 'Modifiez la recherche ou le filtre de canal.'
			},
			install: {
				open: 'Installer une version',
				title: 'Installer le headless {version}',
				channel: 'Canal',
				released: 'Publiée le',
				builtins: 'Mods intégrés',
				builtinsNone: 'aucun (avant 2.0)',
				archive: 'Archive',
				space: 'Espace disque',
				spaceValue: '{needed} nécessaires, {free} libres sur /data',
				verification: 'Vérification',
				verificationValue: 'SHA-256 obligatoire (sha256sums de factorio.com)',
				target: 'Dossier',
				outcome: {
					newBranch: 'Nouvelle branche {branch} : cette version en deviendra la version courante.',
					pinned: 'Branche épinglée en {pinned} : la version sera installée à côté, sans devenir courante.',
					pending: 'Plus récente que la courante ({current}) : elle sera mise en attente de bascule.',
					older: 'Plus ancienne que la courante ({current}) : installée à côté, pour les saves qui en ont besoin ou un épinglage.'
				},
				pinAfter: 'Épingler la branche {branch} sur {version} après l’installation',
				pinAfterHint: 'Elle devient la version courante et les mises à jour de la branche ne sont plus proposées.',
				pinRefused: { one: 'Impossible : {count} save de la branche est plus récente que cette version.', other: 'Impossible : {count} saves de la branche sont plus récentes que cette version.' },
				noSpace: 'Espace disque insuffisant sur /data : libérez de la place avant d’installer.',
				experimentalText: 'La version {version} est expérimentale. Les joueurs devront avoir exactement la même version.',
				submit: 'Installer {version}',
				started: 'Téléchargement du headless {version}…',
				done: 'Headless {version} installé et vérifié.',
				donePinned: 'Headless {version} installé ; branche {branch} épinglée sur cette version.',
				cancelled: 'Installation de {version} annulée.',
				errors: {
					format: 'Format invalide : attendu X.Y.Z (ex. 2.1.24).',
					unknown: 'Version {version} inconnue sur factorio.com.',
					no_hash: 'Version {version} absente de sha256sums : réessayez plus tard (on n’installe jamais sans empreinte).',
					installed: 'La version {version} est déjà installée.',
					arm64: 'Pas de headless ARM64 avant la branche 2.1.'
				}
			},
			switchDialog: {
				title: 'Basculer la branche {branch}',
				from: 'Version actuelle',
				to: 'Nouvelle version',
				saves: 'Saves de la branche',
				savesValue: { zero: 'aucune', one: '{count} save', other: '{count} saves' },
				savesHint: 'Les fichiers de save ne sont pas modifiés par la bascule. Une save réenregistrée par la nouvelle version ne pourra plus être chargée par l’ancienne : l’ancienne installation est conservée (retirée) jusqu’à ce que vous la supprimiez.',
				game: 'Partie en cours',
				gameRunning: { zero: '« {save} » tourne, aucun joueur', one: '« {save} » tourne, {count} joueur connecté', other: '« {save} » tourne, {count} joueurs connectés' },
				gameIdle: 'Aucune partie de cette branche ne tourne',
				busy: 'Instance occupée ({job}) : attendez la fin de la tâche.',
				when: 'Moment de la bascule',
				now: 'Maintenant',
				whenEmpty: 'Dès que le serveur est vide',
				restartWarn: { zero: 'La partie sera arrêtée puis relancée sur la nouvelle version.', one: 'La partie sera arrêtée puis relancée : {count} joueur sera déconnecté.', other: 'La partie sera arrêtée puis relancée : {count} joueurs seront déconnectés.' },
				delayHint: 'Compte à rebours annoncé dans le chat avant l’arrêt.',
				notify: 'Prévenir les joueurs dans le chat',
				whenEmptyText: 'La bascule attendra que le dernier joueur quitte la partie, puis le serveur redémarrera sur la nouvelle version.',
				idleText: 'Aucune partie de cette branche ne tourne : la bascule est immédiate.',
				submit: 'Basculer vers {version}',
				submitLater: 'Programmer la bascule',
				scheduled: 'Bascule vers {version} programmée dès que le serveur sera vide.',
				stopping: 'Arrêt de la partie dans {seconds} s…',
				done: 'Branche basculée sur {version}.'
			},
			pinDialog: {
				title: 'Épingler la branche {branch}',
				intro: 'Une branche épinglée reste sur une version exacte, ancienne ou récente : les mises à jour ne sont plus proposées ni téléchargées.',
				optionInstalled: '{version} (installée)',
				optionInstalledExperimental: '{version} (installée, expérimentale)',
				optionDownload: '{version} (à télécharger)',
				optionDownloadExperimental: '{version} (à télécharger, expérimentale)',
				installed: 'Déjà installée',
				willDownload: 'Téléchargement de {size}',
				replaces: 'Remplace {version} comme version courante',
				refusedTitle: 'Épinglage refusé',
				refusedText: 'Ces saves ont été enregistrées avec une version plus récente que {version} et ne pourraient plus être chargées :',
				refused: { one: 'Épinglage refusé : {count} save est plus récente.', other: 'Épinglage refusé : {count} saves sont plus récentes.' },
				effect: '{version} devient la version courante de la branche. L’ancienne installation est conservée (retirée) et peut être supprimée ensuite.',
				experimental: '{version} est une version expérimentale : les joueurs devront avoir exactement la même.',
				nextStart: 'La partie en cours garde sa version jusqu’à son prochain démarrage.',
				downloading: 'Téléchargement du headless {version} pour l’épinglage…',
				submit: 'Épingler en {version}',
				done: 'Branche {branch} épinglée en {version}.',
				doneNextStart: 'Branche {branch} épinglée en {version} : appliqué au prochain démarrage de la partie.'
			},
			installs: {
				title: 'Versions installées',
				subtitle: 'Dossiers en lecture seule dans /data/headless',
				installedAt: 'Installée le',
				usage: 'Utilisation',
				empty: 'Aucune installation',
				actions: 'Actions sur {version}',
				makePending: 'Proposer en bascule',
				madePending: '{version} en attente de bascule sur la branche {branch}.',
				pinHere: 'Épingler la branche {branch} sur cette version',
				showInCatalog: 'Voir dans le catalogue',
				delete: 'Supprimer {version}',
				cannotDelete: 'Suppression impossible : encore requise par une save',
				deleteTitle: 'Supprimer le headless {version} ?',
				deleteText: 'Le dossier sera effacé ({size} libérés). La version pourra être réinstallée depuis le catalogue.',
				deleted: 'Headless {version} supprimé.',
				deleteRefused: 'Le headless {version} est encore utilisé.'
			},
			check: {
				button: 'Vérifier maintenant',
				title: 'Résultat de la vérification',
				upToDate: 'Toutes les branches sont à jour.',
				downloading: { one: '{count} nouvelle version en cours de téléchargement.', other: '{count} nouvelles versions en cours de téléchargement.' },
				noHash: '{version} annoncée, pas encore dans sha256sums',
				result: {
					pinned: 'épinglée en {version}, ignorée',
					up_to_date: 'à jour ({version})',
					pending: '{version} déjà en attente de bascule',
					downloaded: '{version} téléchargée, en attente de bascule'
				}
			},
			policy: {
				title: 'Politique de bascule',
				intro: 'Quand une nouvelle version d’une branche est téléchargée, elle reste en attente jusqu’à la bascule.',
				admin_start: 'Quand un admin la lance',
				when_empty: 'Dès que le serveur est vide',
				hint: {
					admin_start: 'Rien ne change sans action : un bouton « Basculer » apparaît en haut de cet écran et une alerte au tableau de bord.',
					when_empty: 'La bascule se fait seule quand aucun joueur n’est connecté (redémarrage de la partie sur la nouvelle version).'
				},
				saved: {
					admin_start: 'Les bascules se feront à la demande.',
					when_empty: 'Les bascules se feront dès que le serveur sera vide.'
				}
			},
			host: {
				title: 'Hôte',
				arch: 'Architecture',
				dir: 'Dossier',
				used: 'Espace utilisé',
				free: 'Libre sur /data',
				catalog: 'Catalogue',
				catalogValue: '{count} versions publiées, {branches} branches',
				lastCheck: 'Dernière vérification',
				nightly: 'chaque nuit à {time}',
				security: 'Téléchargement gratuit et sans compte depuis factorio.com, empreinte SHA-256 vérifiée, extraction contrôlée (pas de liens sortants, de fichiers spéciaux ni de bits setuid), puis installation passée en lecture seule.'
			},
			steps: {
				space: 'Vérification de l’espace disque',
				sha256: 'Vérification SHA-256 ({size} Mio)',
				extract: 'Extraction de l’archive',
				builtins: 'Lecture des mods intégrés et de la version',
				readonly: 'Passage en lecture seule',
				checkSaves: 'Vérification des saves de la branche',
				switching: 'Bascule vers {version}',
				latest: 'Lecture de latest-releases',
				sums: 'Lecture de sha256sums'
			},
			events: {
				switched: 'Headless basculé sur {version}'
			}
		},

		/* ============================================================ Nouvelle partie */
		newGame: {
			title: 'Nouvelle partie',
			back: 'Saves',
			forbidden: {
				title: 'Réservé aux administrateurs',
				text: 'Votre rôle ne permet pas de créer une partie.'
			},
			steps: {
				game: 'Branche',
				gameHint: 'Nom et installation',
				pack: 'Pack et DLC',
				packHint: 'Mods de la partie',
				map: 'Carte',
				mapHint: 'Génération et règles',
				server: 'Réglages serveur',
				serverHint: 'Surcharge et récapitulatif',
				creating: 'Création de la carte avec le headless {version}'
			},
			blocked: {
				game: 'Donnez un nom à la partie et choisissez une installation prête.',
				pack: 'Réglez les mods bloquants (introuvables, version voisine, DLC, licence) avant de continuer.',
				map: 'Corrigez la seed, la chaîne d’échange ou le JSON brut (à valider) avant de continuer.',
				server: 'Des réglages sont incomplets.'
			},
			game: {
				nameTitle: 'Nom de la partie',
				namePlaceholder: 'ex. Mégabase Vulcanus',
				nameTooLong: '{max} caractères au plus.',
				slug: 'Identifiant',
				slugAdjusted: 'déjà pris, suffixe ajouté',
				slugHint: 'Dérivé du nom, unique et immuable : il sert dans les chemins et les liens.',
				installHint: 'La save sera créée avec cette version ; les joueurs devront l’avoir.',
				pinned: 'Branche épinglée en {version}.',
				experimental: 'Version expérimentale : les joueurs devront avoir exactement la même.',
				pendingWarn: 'La version {version} n’est pas encore courante : la partie ne pourra être lancée qu’après la bascule de la branche.',
				manageHeadless: 'Gérer les installations du headless'
			},
			pack: {
				title: 'Modpack',
				mode: 'Type de pack',
				modeNew: 'Nouveau pack figé',
				modeShared: 'Pack partagé existant',
				newHint: 'Un pack figé n’appartient qu’à cette partie : ses mods ne changent que si vous le décidez.',
				packName: 'Nom du pack',
				source: 'Point de départ',
				sourceEmpty: 'Pack vide (jeu de base)',
				sourceCopy: { one: 'Copie de « {name} » ({count} mod)', other: 'Copie de « {name} » ({count} mods)' },
				shared: 'Pack partagé',
				sharedOption: '{name} (rév. {revision})',
				sharedHint: { zero: 'Aucune autre save n’utilise encore ce pack.', one: 'Pack déjà utilisé par {count} save ({saves}) : tout changement les touchera toutes.', other: 'Pack déjà utilisé par {count} saves ({saves}) : tout changement les touchera toutes.' },
				noShared: 'Aucun pack partagé en {branch}',
				noSharedText: 'Créez un pack figé ; il pourra être partagé plus tard depuis l’écran Modpacks.',
				dlcTitle: 'DLC de la save',
				dlcHint: {
					'space-age': 'Active aussi Quality et Elevated Rails (et Recycler en 2.1).',
					quality: 'Qualité des objets et des machines.',
					'elevated-rails': 'Rails surélevés.',
					recycler: 'Recycleur (2.1) : requis par Quality et Space Age.'
				},
				dlcNote: 'Les joueurs devront posséder les DLC activés. Ce choix est enregistré dans la save.',
				dlcOn: '{dlc} activé.',
				dlcOff: '{dlc} désactivé.',
				added: '{mod} ajouté au pack.',
				exists: '{mod} est déjà dans le pack.',
			},
			checks: {
				title: 'Contrôle des mods',
				subtitle: { zero: 'aucun mod', one: '{count} mod', other: '{count} mods' },
				blocking: { one: '{count} bloquant', other: '{count} bloquants' },
				warnings: { one: '{count} avertissement', other: '{count} avertissements' },
				ok: { zero: 'aucun OK', one: '{count} OK', other: '{count} OK' },
				vanilla: 'Partie sans mod',
				disabled: 'Désactivé dans le pack',
				kind: {
					ok: 'OK',
					patched: 'Patché',
					hash_mismatch: 'Hash différent',
					license_ack: 'Licence confirmée',
					license_needed: 'Licence restrictive',
					private: 'Non distribué',
					portal_gone: 'Hors portail',
					missing: 'Introuvable',
					nearest: 'Version voisine',
					needs_dlc: 'DLC requis',
					conflicts_dlc: 'DLC incompatible'
				},
				text: {
					ok: '',
					patched: 'Version patchée sur le serveur (d’origine {from}), hors portail : servie par le serveur.',
					hash_mismatch: 'Le zip du dépôt diffère de celui du portail pour la même version : c’est celui du dépôt qui sera servi.',
					license_ack: 'Licence « {license} » : distribution déjà confirmée par un administrateur.',
					license_needed: 'Licence « {license} » : la redistribution n’est pas garantie, confirmez avant de le servir aux joueurs.',
					private: 'Jamais servi publiquement : les joueurs devront se le procurer eux-mêmes.',
					portal_gone: '{status} : le fichier du dépôt sera servi tel quel.',
					missing: 'Introuvable sur le portail et dans le dépôt : téléversez le zip ou retirez le mod.',
					nearest: 'Version {version} absente ; une version voisine existe. Accepter peut changer le comportement du mod.',
					nearestAccepted: 'Version voisine {version} acceptée.',
					needs_dlc: 'Requiert {dlc}, désactivé pour cette save.',
					conflicts_dlc: 'Incompatible avec {dlc}, activé pour cette save.'
				},
				acceptNearest: 'Accepter {version}',
				upload: 'Téléverser le zip',
				enableDlc: 'Activer {dlc}',
				disableDlc: 'Désactiver {dlc}',
				toggle: 'Activer ou désactiver {mod}',
				remove: 'Retirer {mod}',
				licenseTitle: 'Licences restrictives',
				licenseText: 'Certains mods ont une licence qui ne garantit pas la redistribution. Le serveur les servira aux joueurs de la partie en cours seulement si vous confirmez en avoir le droit.',
				licenseConfirm: 'Je confirme pouvoir distribuer ces mods aux joueurs',
				sharedBlocking: 'Un pack partagé ne se modifie pas ici.',
				openPack: 'Ouvrir « {name} »'
			},
			map: {
				loadingDefaults: 'Lecture des valeurs par défaut du headless {version}…',
				sourceTitle: 'Origine de la carte',
				source: {
					preset: 'Preset et seed',
					exchange: 'Chaîne d’échange'
				},
				preset: 'Preset',
				presetHint: 'Remplace les réglages ci-dessous par ceux du preset.',
				presetApplied: 'Preset « {preset} » appliqué.',
				presets: {
					default: 'Par défaut',
					'rich-resources': 'Ressources riches',
					marathon: 'Marathon',
					dangerous: 'Dangereux',
					'death-world': 'Monde de la mort',
					'death-world-marathon': 'Monde de la mort marathon',
					'rail-world': 'Monde ferroviaire',
					'ribbon-world': 'Monde ruban',
					island: 'Île'
				},
				seed: 'Seed',
				seedRandom: 'aléatoire',
				seedHint: 'Entier de 0 à 4 294 967 295 ; vide pour une seed aléatoire.',
				seedError: 'La seed doit être un entier entre 0 et 4 294 967 295.',
				seedDice: 'Tirer',
				exchange: {
					label: 'Chaîne d’échange de carte',
					hint: 'Copiée depuis le jeu (Nouvelle partie › Importer une chaîne d’échange).',
					readButton: 'Lire la chaîne',
					sample: 'Coller un exemple',
					invalid: 'Chaîne d’échange illisible : elle doit commencer par >>> et finir par <<<.',
					read: 'Chaîne lue : seed {seed}, réglages importés.',
					ok: 'Lue · seed {seed}'
				},
				settingsTitle: 'Réglages de la carte',
				defaultsFrom: 'Pré-remplis depuis le headless {version}',
				tabs: {
					form: 'Formulaire',
					json: 'JSON brut'
				},
				none: 'Aucun',
				gen: {
					title: 'Terrain',
					width: 'Largeur',
					height: 'Hauteur',
					startingArea: 'Zone de départ',
					water: 'Eau',
					cliffs: 'Falaises'
				},
				enemies: {
					title: 'Ennemis',
					peaceful: 'Mode pacifique',
					peacefulHint: 'Les ennemis n’attaquent que s’ils sont provoqués.',
					none: 'Aucun ennemi',
					noneHint: 'Pas de bases ennemies sur la carte.',
					frequency: 'Fréquence des bases',
					size: 'Taille des bases'
				},
				resources: {
					title: 'Ressources',
					frequency: 'Fréquence',
					size: 'Taille',
					richness: 'Richesse',
					names: {
						'iron-ore': 'Minerai de fer',
						'copper-ore': 'Minerai de cuivre',
						stone: 'Pierre',
						coal: 'Charbon',
						'uranium-ore': 'Minerai d’uranium',
						'crude-oil': 'Pétrole brut'
					}
				},
				rules: {
					title: 'Règles',
					pollution: 'Pollution',
					techPrice: 'Coût des technologies',
					evolution: 'Évolution des ennemis',
					evoTime: 'Facteur temps',
					evoDestroy: 'Facteur destruction',
					evoPollution: 'Facteur pollution',
					expansion: 'Expansion des ennemis',
					cooldownMin: 'Délai minimal',
					cooldownMax: 'Délai maximal'
				},
				json: {
					intro: 'Le JSON brut remplace le formulaire. Il est validé par le serveur ({max} au plus) avant la création.',
					validate: 'Valider',
					validBadge: 'Validé',
					toValidate: 'À valider',
					valid: 'JSON valide ({size}).',
					inUse: 'JSON brut utilisé',
					discard: 'Revenir au formulaire',
					discarded: 'JSON brut abandonné : le formulaire s’applique de nouveau.',
					errors: {
						syntax: 'JSON invalide : {detail}',
						too_large: 'Fichier trop gros (1 Mio au plus).',
						not_object: 'Le JSON doit être un objet.',
						bad_field: 'Valeur invalide pour « {detail} ».'
					}
				}
			},
			server: {
				title: 'server-settings de cette save',
				subtitle: 'Hérités des paramètres globaux, sauf surcharge',
				inherited: 'Hérité : {value}',
				override: 'Surcharger',
				inherit: 'Hériter',
				unlimited: 'illimité',
				never: 'jamais',
				footer: 'La surcharge ne vaut que pour cette save.',
				globalLink: 'Paramètres globaux',
				allowCommands: {
					'admins-only': 'Admins seulement',
					true: 'Tout le monde',
					false: 'Personne'
				},
				keys: {
					max_players: 'Joueurs maximum',
					autosave_interval: 'Intervalle des sauvegardes automatiques',
					autosave_slots: 'Emplacements de sauvegarde automatique',
					auto_pause: 'Pause quand le serveur est vide',
					afk_autokick_interval: 'Expulsion des joueurs inactifs',
					allow_commands: 'Commandes autorisées',
					require_user_verification: 'Comptes factorio.com vérifiés'
				}
			},
			summary: {
				title: 'Récapitulatif',
				ready: 'Prêt',
				incomplete: { one: '{count} étape à corriger', other: '{count} étapes à corriger' },
				dlc: 'DLC',
				map: 'Carte',
				exchange: 'Chaîne d’échange',
				rawJson: 'JSON brut',
				overrides: 'Réglages serveur',
				inherit: 'Tous hérités',
				overrideCount: { one: '{count} réglage surchargé', other: '{count} réglages surchargés' },
				warnings: { one: '{count} avertissement', other: '{count} avertissements' },
				command: 'Commande lancée',
				after: 'Ensuite : lecture de l’en-tête, mesure des CRC des mods, statut « Prête ». La partie n’est distribuée aux joueurs que lorsqu’elle est activée et lancée.'
			},
			create: {
				submit: 'Créer la partie',
				started: 'Création de « {name} »…',
				progressTitle: 'Création de « {name} »',
				progressHint: 'Suivi aussi dans l’écran Tâches.',
				done: 'Partie « {name} » créée.',
				failed: 'La création a échoué : voir l’écran Tâches.',
				cancelled: 'Création annulée.'
			},
			result: {
				title: '« {name} » est prête',
				text: 'Créée avec le headless {version}. Activez-la pour la lancer et la distribuer aux joueurs.',
				activate: 'Activer (aperçu)',
				open: 'Voir la save',
				another: 'Créer une autre partie'
			}
		}
	},

	en: {
		units: { s: 's', min: 'min', h: 'h' },

		/* ============================================================ Headless */
		headless: {
			title: 'Headless',
			description: 'Factorio server versions: current version per branch, updates and switching, pinning, and every published version, from the newest to the oldest.',
			readOnly: 'Read-only: managing the headless server is reserved to administrators.',
			empty: {
				title: 'No headless installed',
				text: 'Pick a version in the catalog below to be able to create or start a game.'
			},
			role: {
				current: 'Current',
				pending: 'Pending',
				unused: 'Installed',
				retired: 'Retired',
				downloading: 'Downloading…',
				pinned: 'Pinned'
			},
			usage: {
				current: 'Runs the branch',
				pending: 'Ready to switch',
				downloading: 'Being installed',
				keptSaves: { one: 'Only one able to load {count} save', other: 'Only one able to load {count} saves' },
				free: 'No longer needed, can be deleted'
			},
			pending: {
				title: 'Branch {branch}: headless {version} ready (currently {current})',
				adminStart: 'The switch happens when an administrator starts it. Save files are not modified by the switch.',
				whenEmpty: 'The switch will happen automatically as soon as the server is empty, or now if you start it.',
				scheduled: 'Switch scheduled: it will happen as soon as the last player leaves the game.',
				cancel: 'Cancel scheduling',
				cancelled: 'Scheduled switch of branch {branch} cancelled.',
				switch: 'Switch to {version}'
			},
			orphans: {
				title: { one: '{count} save without a headless able to load it', other: '{count} saves without a headless able to load them' },
				item: '“{save}” ({version}): no installation of branch {branch} is recent enough.',
				install: 'Install {version}',
				unknown: '{version} is not published on factorio.com.'
			},
			branches: {
				title: 'Current version per branch',
				subtitle: 'Each save runs on the current version of its branch',
				current: 'Current version',
				pending: 'Pending',
				pinned: 'Pinning',
				latest: 'Latest published',
				saves: 'Saves',
				noSaves: 'No saves',
				activeGame: 'Running game',
				scheduled: 'Scheduled',
				notPinned: 'Follows updates',
				pinnedHint: 'Pinned branch: updates are no longer offered or downloaded.',
				runningOther: 'The game runs {version}',
				runningOtherHint: 'The running game still uses the old version: it will move to the new one on its next start.',
				noHash: '{version} announced',
				noHashHint: 'Version announced on factorio.com but missing from sha256sums: it will be installed once its checksum is published (never without a hash).',
				actions: 'Branch {branch} actions',
				switch: 'Switch to {version}',
				pin: 'Pin a version',
				changePin: 'Change pinning',
				unpin: 'Unpin',
				toExperimental: 'Switch to experimental',
				toStable: 'Back to the stable channel',
				browse: 'Show published versions of {branch}',
				channelStable: 'Branch {branch}: stable channel.',
				channelExperimental: 'Branch {branch}: experimental channel enabled ({version} available).',
				unpinned: 'Branch {branch} unpinned: updates will be offered again.'
			},
			experimental: {
				title: 'Switch branch {branch} to experimental?',
				alertTitle: 'Experimental channel: at your own risk',
				sameVersion: 'Players will need exactly the same experimental version (Steam: “experimental” beta).',
				unstable: 'Experimental versions can crash or corrupt a game.',
				noReturn: 'A save opened in experimental can no longer be loaded by an older stable version.',
				steam: 'Players who stay on stable will no longer be able to join after the switch.',
				effect: 'The nightly check will now offer this branch’s experimental versions; nothing is installed until you switch.',
				checkbox: 'I understand the risks of the experimental channel',
				confirm: 'Switch to experimental'
			},
			catalog: {
				title: 'Published versions',
				subtitle: 'Every headless Linux version published on factorio.com, from 0.13 to today',
				search: 'Search a version',
				searchPlaceholder: 'e.g. 1.1.110, 0.17, 2.1',
				channel: 'Channel',
				all: 'All',
				branches: 'Branches',
				allBranches: 'All branches',
				major: '{major}.x branches',
				currentIs: 'current: {version}',
				latestIs: 'latest: {version}',
				branchTitle: 'Branch {branch}',
				branchInstalled: 'Installed',
				branchRange: { one: '{count} version released on {from}', other: '{count} versions released from {from} to {to}' },
				installLatest: 'Install the latest ({version})',
				released: 'Released',
				archive: 'Archive',
				state: {
					current: 'Current',
					pending: 'Pending',
					installed: 'Installed',
					retired: 'Retired',
					downloading: 'Downloading…',
					noHash: 'Missing checksum',
					available: 'Available'
				},
				install: 'Install',
				pin: 'Pin branch {branch} to {version}',
				unknownExact: 'Version {version} is not published on factorio.com.',
				empty: 'No matching version',
				emptyText: 'Change the search or the channel filter.'
			},
			install: {
				open: 'Install a version',
				title: 'Install headless {version}',
				channel: 'Channel',
				released: 'Released',
				builtins: 'Built-in mods',
				builtinsNone: 'none (before 2.0)',
				archive: 'Archive',
				space: 'Disk space',
				spaceValue: '{needed} needed, {free} free on /data',
				verification: 'Verification',
				verificationValue: 'Mandatory SHA-256 (factorio.com sha256sums)',
				target: 'Folder',
				outcome: {
					newBranch: 'New branch {branch}: this version will become its current version.',
					pinned: 'Branch pinned to {pinned}: the version will be installed alongside, without becoming current.',
					pending: 'Newer than the current one ({current}): it will be pending a switch.',
					older: 'Older than the current one ({current}): installed alongside, for the saves that need it or for pinning.'
				},
				pinAfter: 'Pin branch {branch} to {version} after installing',
				pinAfterHint: 'It becomes the current version and the branch’s updates are no longer offered.',
				pinRefused: { one: 'Not possible: {count} save of the branch is newer than this version.', other: 'Not possible: {count} saves of the branch are newer than this version.' },
				noSpace: 'Not enough disk space on /data: free some space before installing.',
				experimentalText: 'Version {version} is experimental. Players will need exactly the same version.',
				submit: 'Install {version}',
				started: 'Downloading headless {version}…',
				done: 'Headless {version} installed and verified.',
				donePinned: 'Headless {version} installed; branch {branch} pinned to this version.',
				cancelled: 'Installation of {version} cancelled.',
				errors: {
					format: 'Invalid format: expected X.Y.Z (e.g. 2.1.24).',
					unknown: 'Version {version} unknown on factorio.com.',
					no_hash: 'Version {version} missing from sha256sums: try again later (we never install without a checksum).',
					installed: 'Version {version} is already installed.',
					arm64: 'No ARM64 headless before branch 2.1.'
				}
			},
			switchDialog: {
				title: 'Switch branch {branch}',
				from: 'Current version',
				to: 'New version',
				saves: 'Branch saves',
				savesValue: { zero: 'none', one: '{count} save', other: '{count} saves' },
				savesHint: 'Save files are not modified by the switch. A save re-saved by the new version can no longer be loaded by the old one: the old installation is kept (retired) until you delete it.',
				game: 'Running game',
				gameRunning: { zero: '“{save}” is running, no players', one: '“{save}” is running, {count} player online', other: '“{save}” is running, {count} players online' },
				gameIdle: 'No game of this branch is running',
				busy: 'Instance busy ({job}): wait for the task to finish.',
				when: 'When to switch',
				now: 'Now',
				whenEmpty: 'When the server is empty',
				restartWarn: { zero: 'The game will be stopped and restarted on the new version.', one: 'The game will be stopped and restarted: {count} player will be disconnected.', other: 'The game will be stopped and restarted: {count} players will be disconnected.' },
				delayHint: 'Countdown announced in the chat before stopping.',
				notify: 'Warn players in the chat',
				whenEmptyText: 'The switch will wait for the last player to leave, then the server will restart on the new version.',
				idleText: 'No game of this branch is running: the switch is immediate.',
				submit: 'Switch to {version}',
				submitLater: 'Schedule the switch',
				scheduled: 'Switch to {version} scheduled for when the server is empty.',
				stopping: 'Stopping the game in {seconds} s…',
				done: 'Branch switched to {version}.'
			},
			pinDialog: {
				title: 'Pin branch {branch}',
				intro: 'A pinned branch stays on an exact version, old or recent: updates are no longer offered or downloaded.',
				optionInstalled: '{version} (installed)',
				optionInstalledExperimental: '{version} (installed, experimental)',
				optionDownload: '{version} (to download)',
				optionDownloadExperimental: '{version} (to download, experimental)',
				installed: 'Already installed',
				willDownload: 'Download of {size}',
				replaces: 'Replaces {version} as the current version',
				refusedTitle: 'Pinning refused',
				refusedText: 'These saves were made with a version newer than {version} and could no longer be loaded:',
				refused: { one: 'Pinning refused: {count} save is newer.', other: 'Pinning refused: {count} saves are newer.' },
				effect: '{version} becomes the branch’s current version. The old installation is kept (retired) and can be deleted afterwards.',
				experimental: '{version} is an experimental version: players will need exactly the same one.',
				nextStart: 'The running game keeps its version until its next start.',
				downloading: 'Downloading headless {version} for pinning…',
				submit: 'Pin to {version}',
				done: 'Branch {branch} pinned to {version}.',
				doneNextStart: 'Branch {branch} pinned to {version}: applied on the game’s next start.'
			},
			installs: {
				title: 'Installed versions',
				subtitle: 'Read-only folders in /data/headless',
				installedAt: 'Installed on',
				usage: 'Usage',
				empty: 'No installations',
				actions: 'Actions on {version}',
				makePending: 'Offer as a switch',
				madePending: '{version} pending a switch on branch {branch}.',
				pinHere: 'Pin branch {branch} to this version',
				showInCatalog: 'Show in the catalog',
				delete: 'Delete {version}',
				cannotDelete: 'Cannot delete: still needed by a save',
				deleteTitle: 'Delete headless {version}?',
				deleteText: 'The folder will be erased ({size} freed). The version can be reinstalled from the catalog.',
				deleted: 'Headless {version} deleted.',
				deleteRefused: 'Headless {version} is still in use.'
			},
			check: {
				button: 'Check now',
				title: 'Check result',
				upToDate: 'All branches are up to date.',
				downloading: { one: '{count} new version being downloaded.', other: '{count} new versions being downloaded.' },
				noHash: '{version} announced, not yet in sha256sums',
				result: {
					pinned: 'pinned to {version}, skipped',
					up_to_date: 'up to date ({version})',
					pending: '{version} already pending a switch',
					downloaded: '{version} downloaded, pending a switch'
				}
			},
			policy: {
				title: 'Switch policy',
				intro: 'When a new version of a branch is downloaded, it stays pending until the switch.',
				admin_start: 'When an admin starts it',
				when_empty: 'When the server is empty',
				hint: {
					admin_start: 'Nothing changes without action: a “Switch” button appears at the top of this screen and an alert on the dashboard.',
					when_empty: 'The switch happens on its own when no player is online (the game restarts on the new version).'
				},
				saved: {
					admin_start: 'Switches will happen on demand.',
					when_empty: 'Switches will happen as soon as the server is empty.'
				}
			},
			host: {
				title: 'Host',
				arch: 'Architecture',
				dir: 'Folder',
				used: 'Space used',
				free: 'Free on /data',
				catalog: 'Catalog',
				catalogValue: '{count} published versions, {branches} branches',
				lastCheck: 'Last check',
				nightly: 'every night at {time}',
				security: 'Free download from factorio.com without an account, SHA-256 checksum verified, checked extraction (no escaping links, special files or setuid bits), then the installation is made read-only.'
			},
			steps: {
				space: 'Checking disk space',
				sha256: 'Verifying SHA-256 ({size} MiB)',
				extract: 'Extracting the archive',
				builtins: 'Reading built-in mods and version',
				readonly: 'Making it read-only',
				checkSaves: 'Checking the branch saves',
				switching: 'Switching to {version}',
				latest: 'Reading latest-releases',
				sums: 'Reading sha256sums'
			},
			events: {
				switched: 'Headless switched to {version}'
			}
		},

		/* ============================================================ New game */
		newGame: {
			title: 'New game',
			back: 'Saves',
			forbidden: {
				title: 'Reserved to administrators',
				text: 'Your role does not allow creating a game.'
			},
			steps: {
				game: 'Branch',
				gameHint: 'Name and installation',
				pack: 'Pack and DLC',
				packHint: 'Game mods',
				map: 'Map',
				mapHint: 'Generation and rules',
				server: 'Server settings',
				serverHint: 'Overrides and summary',
				creating: 'Creating the map with headless {version}'
			},
			blocked: {
				game: 'Name the game and choose a ready installation.',
				pack: 'Fix the blocking mods (not found, nearby version, DLC, licence) before continuing.',
				map: 'Fix the seed, the exchange string or the raw JSON (to validate) before continuing.',
				server: 'Some settings are incomplete.'
			},
			game: {
				nameTitle: 'Game name',
				namePlaceholder: 'e.g. Vulcanus megabase',
				nameTooLong: '{max} characters at most.',
				slug: 'Identifier',
				slugAdjusted: 'already taken, suffix added',
				slugHint: 'Derived from the name, unique and immutable: used in paths and links.',
				installHint: 'The save will be created with this version; players will need it.',
				pinned: 'Branch pinned on {version}.',
				experimental: 'Experimental version: players will need exactly the same one.',
				pendingWarn: 'Version {version} is not current yet: the game can only be started after the branch switch.',
				manageHeadless: 'Manage headless installations'
			},
			pack: {
				title: 'Modpack',
				mode: 'Pack type',
				modeNew: 'New frozen pack',
				modeShared: 'Existing shared pack',
				newHint: 'A frozen pack belongs to this game only: its mods change only when you decide.',
				packName: 'Pack name',
				source: 'Starting point',
				sourceEmpty: 'Empty pack (base game)',
				sourceCopy: { one: 'Copy of “{name}” ({count} mod)', other: 'Copy of “{name}” ({count} mods)' },
				shared: 'Shared pack',
				sharedOption: '{name} (rev. {revision})',
				sharedHint: { zero: 'No other save uses this pack yet.', one: 'Pack already used by {count} save ({saves}): any change will affect them all.', other: 'Pack already used by {count} saves ({saves}): any change will affect them all.' },
				noShared: 'No shared pack on {branch}',
				noSharedText: 'Create a frozen pack; it can be shared later from the Modpacks screen.',
				dlcTitle: 'Save DLC',
				dlcHint: {
					'space-age': 'Also enables Quality and Elevated Rails (and Recycler in 2.1).',
					quality: 'Quality of items and machines.',
					'elevated-rails': 'Elevated rails.',
					recycler: 'Recycler (2.1): required by Quality and Space Age.'
				},
				dlcNote: 'Players will need to own the enabled DLC. This choice is stored in the save.',
				dlcOn: '{dlc} enabled.',
				dlcOff: '{dlc} disabled.',
				added: '{mod} added to the pack.',
				exists: '{mod} is already in the pack.',
			},
			checks: {
				title: 'Mod check',
				subtitle: { zero: 'no mod', one: '{count} mod', other: '{count} mods' },
				blocking: { one: '{count} blocking', other: '{count} blocking' },
				warnings: { one: '{count} warning', other: '{count} warnings' },
				ok: { zero: 'none OK', one: '{count} OK', other: '{count} OK' },
				vanilla: 'Game without mods',
				disabled: 'Disabled in the pack',
				kind: {
					ok: 'OK',
					patched: 'Patched',
					hash_mismatch: 'Different hash',
					license_ack: 'Licence confirmed',
					license_needed: 'Restrictive licence',
					private: 'Not distributed',
					portal_gone: 'Off the portal',
					missing: 'Not found',
					nearest: 'Nearby version',
					needs_dlc: 'DLC required',
					conflicts_dlc: 'Incompatible DLC'
				},
				text: {
					ok: '',
					patched: 'Version patched on the server (originally {from}), off the portal: served by the server.',
					hash_mismatch: 'The repository zip differs from the portal one for the same version: the repository one will be served.',
					license_ack: '“{license}” licence: distribution already confirmed by an administrator.',
					license_needed: '“{license}” licence: redistribution is not guaranteed, confirm before serving it to players.',
					private: 'Never served publicly: players will have to get it themselves.',
					portal_gone: '{status}: the repository file will be served as is.',
					missing: 'Not found on the portal nor in the repository: upload the zip or remove the mod.',
					nearest: 'Version {version} missing; a nearby version exists. Accepting it may change how the mod behaves.',
					nearestAccepted: 'Nearby version {version} accepted.',
					needs_dlc: 'Requires {dlc}, disabled for this save.',
					conflicts_dlc: 'Incompatible with {dlc}, enabled for this save.'
				},
				acceptNearest: 'Accept {version}',
				upload: 'Upload the zip',
				enableDlc: 'Enable {dlc}',
				disableDlc: 'Disable {dlc}',
				toggle: 'Enable or disable {mod}',
				remove: 'Remove {mod}',
				licenseTitle: 'Restrictive licences',
				licenseText: 'Some mods have a licence that does not guarantee redistribution. The server will serve them to players of the current game only if you confirm you have the right to.',
				licenseConfirm: 'I confirm I may distribute these mods to players',
				sharedBlocking: 'A shared pack is not edited here.',
				openPack: 'Open “{name}”'
			},
			map: {
				loadingDefaults: 'Reading the defaults of headless {version}…',
				sourceTitle: 'Map origin',
				source: {
					preset: 'Preset and seed',
					exchange: 'Exchange string'
				},
				preset: 'Preset',
				presetHint: 'Replaces the settings below with the preset ones.',
				presetApplied: 'Preset “{preset}” applied.',
				presets: {
					default: 'Default',
					'rich-resources': 'Rich resources',
					marathon: 'Marathon',
					dangerous: 'Dangerous',
					'death-world': 'Death world',
					'death-world-marathon': 'Death world marathon',
					'rail-world': 'Rail world',
					'ribbon-world': 'Ribbon world',
					island: 'Island'
				},
				seed: 'Seed',
				seedRandom: 'random',
				seedHint: 'Integer from 0 to 4,294,967,295; empty for a random seed.',
				seedError: 'The seed must be an integer between 0 and 4,294,967,295.',
				seedDice: 'Roll',
				exchange: {
					label: 'Map exchange string',
					hint: 'Copied from the game (New game › Import map exchange string).',
					readButton: 'Read the string',
					sample: 'Paste a sample',
					invalid: 'Unreadable exchange string: it must start with >>> and end with <<<.',
					read: 'String read: seed {seed}, settings imported.',
					ok: 'Read · seed {seed}'
				},
				settingsTitle: 'Map settings',
				defaultsFrom: 'Prefilled from headless {version}',
				tabs: {
					form: 'Form',
					json: 'Raw JSON'
				},
				none: 'None',
				gen: {
					title: 'Terrain',
					width: 'Width',
					height: 'Height',
					startingArea: 'Starting area',
					water: 'Water',
					cliffs: 'Cliffs'
				},
				enemies: {
					title: 'Enemies',
					peaceful: 'Peaceful mode',
					peacefulHint: 'Enemies only attack when provoked.',
					none: 'No enemies',
					noneHint: 'No enemy bases on the map.',
					frequency: 'Base frequency',
					size: 'Base size'
				},
				resources: {
					title: 'Resources',
					frequency: 'Frequency',
					size: 'Size',
					richness: 'Richness',
					names: {
						'iron-ore': 'Iron ore',
						'copper-ore': 'Copper ore',
						stone: 'Stone',
						coal: 'Coal',
						'uranium-ore': 'Uranium ore',
						'crude-oil': 'Crude oil'
					}
				},
				rules: {
					title: 'Rules',
					pollution: 'Pollution',
					techPrice: 'Technology cost',
					evolution: 'Enemy evolution',
					evoTime: 'Time factor',
					evoDestroy: 'Destroy factor',
					evoPollution: 'Pollution factor',
					expansion: 'Enemy expansion',
					cooldownMin: 'Minimum cooldown',
					cooldownMax: 'Maximum cooldown'
				},
				json: {
					intro: 'Raw JSON replaces the form. It is validated by the server ({max} at most) before creation.',
					validate: 'Validate',
					validBadge: 'Validated',
					toValidate: 'To validate',
					valid: 'Valid JSON ({size}).',
					inUse: 'Raw JSON in use',
					discard: 'Back to the form',
					discarded: 'Raw JSON discarded: the form applies again.',
					errors: {
						syntax: 'Invalid JSON: {detail}',
						too_large: 'File too large (1 MiB at most).',
						not_object: 'The JSON must be an object.',
						bad_field: 'Invalid value for “{detail}”.'
					}
				}
			},
			server: {
				title: 'server-settings for this save',
				subtitle: 'Inherited from the global settings unless overridden',
				inherited: 'Inherited: {value}',
				override: 'Override',
				inherit: 'Inherit',
				unlimited: 'unlimited',
				never: 'never',
				footer: 'Overrides apply to this save only.',
				globalLink: 'Global settings',
				allowCommands: {
					'admins-only': 'Admins only',
					true: 'Everyone',
					false: 'Nobody'
				},
				keys: {
					max_players: 'Maximum players',
					autosave_interval: 'Autosave interval',
					autosave_slots: 'Autosave slots',
					auto_pause: 'Pause when the server is empty',
					afk_autokick_interval: 'Kick idle players',
					allow_commands: 'Allowed commands',
					require_user_verification: 'Verified factorio.com accounts'
				}
			},
			summary: {
				title: 'Summary',
				ready: 'Ready',
				incomplete: { one: '{count} step to fix', other: '{count} steps to fix' },
				dlc: 'DLC',
				map: 'Map',
				exchange: 'Exchange string',
				rawJson: 'Raw JSON',
				overrides: 'Server settings',
				inherit: 'All inherited',
				overrideCount: { one: '{count} setting overridden', other: '{count} settings overridden' },
				warnings: { one: '{count} warning', other: '{count} warnings' },
				command: 'Command run',
				after: 'Then: header reading, mod CRC measurement, “Ready” status. The game is only distributed to players once it is activated and running.'
			},
			create: {
				submit: 'Create the game',
				started: 'Creating “{name}”…',
				progressTitle: 'Creating “{name}”',
				progressHint: 'Also tracked in the Tasks screen.',
				done: 'Game “{name}” created.',
				failed: 'Creation failed: see the Tasks screen.',
				cancelled: 'Creation cancelled.'
			},
			result: {
				title: '“{name}” is ready',
				text: 'Created with headless {version}. Activate it to run it and distribute it to players.',
				activate: 'Activate (preview)',
				open: 'View the save',
				another: 'Create another game'
			}
		}
	}
} satisfies MessageModule;
