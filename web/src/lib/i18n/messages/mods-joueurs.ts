import type { MessageModule } from '../types.ts';

/** Textes des écrans 9 (Dépôt de mods, `mods.*`) et 12 (Joueurs, `players.*`). */
export default {
	fr: {
		mods: {
			title: 'Dépôt de mods',
			description: 'Fichiers zip stockés par le serveur, leurs références, leur licence et leur distribution aux joueurs.',
			readOnly: 'Lecture seule : la gestion du dépôt est réservée aux administrateurs.',
			refsCount: { zero: 'Non référencé', one: '{count} référence', other: '{count} références' },
			actions: {
				upload: 'Envoyer un zip',
				cleanup: { zero: 'Nettoyer', one: 'Nettoyer ({count})', other: 'Nettoyer ({count})' },
				convert: 'Convertir en mod patché',
				ackLicense: 'Confirmer le droit de redistribuer'
			},
			tiles: {
				files: 'Fichiers',
				filesHint: '{size} au total',
				served: 'Servis par le serveur',
				servedHint: { zero: 'aucun distribué en ce moment', one: '{count} distribué en ce moment', other: '{count} distribués en ce moment' },
				restricted: 'Licences restrictives',
				restrictedHint: { zero: 'toutes confirmées', one: '{count} à confirmer', other: '{count} à confirmer' },
				issues: 'À vérifier',
				issuesHint: 'portail, hash, CRC ou licence',
				unreferenced: 'Non référencés',
				unreferencedHint: '{size} récupérables'
			},
			filters: {
				label: 'Filtrer les fichiers',
				search: 'Nom, titre, auteur, version ou SHA1',
				all: 'Tous',
				served: 'Servis',
				restricted: 'Licence restrictive',
				issues: 'À vérifier',
				unreferenced: 'Non référencés'
			},
			columns: {
				portal: 'Portail',
				served: 'Servi',
				refs: 'Références'
			},
			list: {
				title: 'Fichiers du dépôt',
				count: { one: '{count} sur {total}', other: '{count} sur {total}' }
			},
			empty: {
				title: 'Aucun fichier ne correspond',
				text: 'Modifiez la recherche ou le filtre.'
			},
			served: {
				live: 'Distribué aux joueurs de la partie en cours',
				never: 'Jamais servi publiquement',
				server: 'Servi par le serveur quand une partie qui l’utilise est en cours',
				portal: 'Identique au portail : les joueurs le téléchargent sur le portail'
			},
			reasons: {
				patched: 'mod patché',
				hash_mismatch: 'zip différent de celui du portail',
				not_on_portal: 'absent du portail',
				version_deleted: 'version retirée du portail',
				mod_deleted: 'mod disparu du portail'
			},
			license: {
				title: 'Licence : {license}',
				unknown: 'Licence inconnue',
				restricted: 'Licence restrictive : la redistribution n’est pas garantie. Vérifiez que vous avez le droit de servir ce fichier aux joueurs.',
				patched: 'Mod modifié : vous redistribuez une version altérée du travail de son auteur.',
				acked: 'Redistribution confirmée par {account} {when}',
				ack: 'J’ai le droit de redistribuer ce fichier aux joueurs de ce serveur',
				ackRequired: 'Confirmez le droit de redistribuer, ou activez « Ne jamais servir publiquement ».'
			},
			requests: {
				title: 'Mods demandés par les saves',
				subtitle: 'Résultats de l’assistant d’analyse qui attendent une action',
				open: { zero: 'Tout est résolu', one: '{count} en attente', other: '{count} en attente' },
				empty: 'Aucune save n’attend de mod.',
				forSave: 'pour « {save} »',
				provide: 'Fournir le zip',
				showFile: 'Voir le fichier',
				openAnalysis: 'Ouvrir l’analyse',
				proposedSource: {
					portal: 'portail',
					repository: 'dépôt'
				},
				status: {
					downloading: 'Téléchargement depuis le portail…',
					downloaded: 'Téléchargé',
					provided: 'Fourni',
					mod_deleted: 'Mod introuvable sur le portail',
					version_deleted: 'Version introuvable sur le portail',
					hash_mismatch: 'Hash différent du portail',
					nearest_proposed: 'Version voisine proposée : {version} ({source})',
					crc_mismatch: 'CRC différent de l’en-tête'
				}
			},
			cleanup: {
				title: 'Supprimer les fichiers non référencés',
				text: 'Ces fichiers ne sont utilisés par aucun pack, aucune révision passée, aucun dernier lancement ni aucune sauvegarde de partie. Le ramasse-miettes les supprime de lui-même 24 h après leur ajout.',
				empty: 'Aucun fichier non référencé.',
				selected: { zero: 'Aucun fichier sélectionné', one: '{count} fichier, {size}', other: '{count} fichiers, {size}' },
				added: 'ajouté le {when}',
				grace: 'Délai de grâce : {duration}',
				graceWarn: {
					one: '{count} fichier est encore dans son délai de grâce : un envoi ou une analyse en cours peut l’attendre.',
					other: '{count} fichiers sont encore dans leur délai de grâce : un envoi ou une analyse en cours peut les attendre.'
				},
				refsHint: 'Un fichier référencé ne peut pas être supprimé ; il le devient quand plus rien ne l’utilise.',
				confirm: { zero: 'Supprimer', one: 'Supprimer {count} fichier', other: 'Supprimer {count} fichiers' },
				done: { one: '{count} fichier supprimé, {size} libérés', other: '{count} fichiers supprimés, {size} libérés' }
			},
			detail: {
				title: 'Fiche du fichier',
				empty: 'Sélectionnez un fichier pour voir sa fiche.',
				copySha1: 'Copier le SHA1',
				sha1Copied: 'SHA1 copié dans le presse-papiers',
				copyFailed: 'Impossible de copier dans le presse-papiers',
				download: 'Télécharger {file}',
				downloadStarted: 'Téléchargement de {file} (simulé)',
				sections: {
					distribution: 'Distribution et licence',
					file: 'Fichier',
					refs: 'Références',
					crc: 'CRC mesurés par save'
				},
				fields: {
					title: 'Titre',
					portalStatus: 'Portail',
					checked: 'vérifié {when}',
					factorioVersion: 'Version de Factorio',
					portalSha1: 'SHA1 du portail',
					added: 'Ajouté',
					addedBy: 'le {when} par {account}',
					addedAuto: 'le {when}, téléchargé automatiquement',
					dependencies: 'Dépendances',
					patchedFrom: 'à partir de {version}'
				},
				portalGone: {
					version_deleted: 'Cette version a été retirée du portail',
					mod_deleted: 'Ce mod a disparu du portail',
					text: 'Le serveur garde le zip et le sert lui-même aux joueurs : supprimer ce fichier rendrait les saves qui l’utilisent impossibles à lancer.'
				},
				hash: {
					title: 'Zip différent de celui du portail',
					text: 'Le portail publie la même version avec un autre SHA1. Les joueurs qui ont la version du portail auront un fichier différent. Si le contenu a été modifié, convertissez-le en mod patché.'
				},
				patched: {
					title: 'Mod patché à partir de la version {from}',
					note: '« {note} »',
					text: 'Même nom que l’original, version hors de la plage du portail : il n’est jamais confondu avec une version officielle.',
					replacedBy: 'La version {version} du portail est proposée et remplacerait ce patch de {from}.',
					viewUpdates: 'Voir les mises à jour'
				},
				dist: {
					live: 'Distribué en ce moment aux joueurs de « {save} ».',
					never: 'Jamais servi publiquement : les joueurs devront se procurer ce fichier eux-mêmes.',
					server: 'Servi par le serveur ({reason}) quand une partie qui l’utilise est en cours.',
					portal: 'Identique au portail : les joueurs le téléchargent sur le portail, le serveur ne le redistribue pas.'
				},
				neverPublic: 'Ne jamais servir publiquement',
				neverPublicHint: 'Le fichier reste utilisable par le serveur mais n’apparaît pas dans le manifeste des joueurs.',
				neverPublicLive: 'Les joueurs de la partie en cours ne pourront plus télécharger ce fichier.',
				neverPublicOn: '{name} ne sera plus servi publiquement',
				neverPublicOff: '{name} est de nouveau servi aux joueurs',
				ackTitle: 'Droit de redistribution',
				ackText: 'Cette confirmation est enregistrée dans le journal des actions avec votre compte.',
				ackDone: 'Redistribution de {name} confirmée',
				refs: {
					none: 'Aucune référence : ce fichier peut être supprimé.',
					grace: 'Ajouté récemment : le ramasse-miettes le garde encore {duration}.',
					pack: 'Pack',
					pastRevision: 'Révision passée',
					lastRun: 'Dernier lancement',
					backups: 'Sauvegardes',
					revision: 'révision {revision}',
					disabled: 'désactivé',
					pinned: 'épinglé',
					backupsCount: { one: '{count} sauvegarde de partie', other: '{count} sauvegardes de partie' }
				},
				crc: {
					none: 'Aucune save n’utilise ce fichier.',
					context: 'Contexte',
					header: 'En-tête',
					measured: 'Mesuré',
					noDlc: 'sans DLC',
					mismatch: 'différent',
					mismatchHint: 'Le CRC mesuré par le headless ne correspond pas à celui enregistré dans la save : la partie peut refuser de se charger.'
				},
				deleteTitle: 'Supprimer {name} {version} ?',
				deleteText: 'Le zip sera effacé du dépôt.',
				deleted: '{name} {version} supprimé',
				deleteBlocked: { one: 'Référencé {count} fois : suppression impossible', other: 'Référencé {count} fois : suppression impossible' }
			},
			upload: {
				title: 'Envoyer un zip de mod',
				titleConvert: 'Convertir en mod patché',
				expected: 'Fichier attendu : {file}',
				another: 'Envoyer un autre fichier',
				showExisting: 'Voir le fichier existant',
				showFile: 'Voir le fichier',
				licenseOk: 'Licence libre : la redistribution est autorisée.',
				presetMismatch: 'Ce zip n’est pas celui attendu ({file}).',
				requestedBy: 'Ce fichier répond à une demande de la save « {save} ».',
				steps: {
					file: 'Fichier',
					analysis: 'Analyse',
					decide: 'Décision',
					done: 'Terminé'
				},
				drop: {
					title: 'Déposez le zip du mod',
					hint: 'Nom attendu : <nom>_<version>.zip, avec un info.json valide.'
				},
				samples: {
					title: 'Exemples de la maquette',
					hint: 'La maquette ne lit pas réellement les zips : choisissez un cas à simuler.',
					requested: 'Version retirée du portail, demandée par une save',
					hash: 'Même version que le portail, hash différent',
					restricted: 'Licence restrictive et CRC différent',
					private: 'Mod privé, absent du portail',
					identical: 'Déjà présent dans le dépôt',
					portal: 'Identique au portail',
					invalid: 'Archive sans info.json'
				},
				analysis: {
					uploading: 'Envoi de {file} ({size})',
					reading: 'Lecture de info.json',
					hashing: 'Calcul du SHA1',
					portal: 'Comparaison avec le portail'
				},
				fields: {
					file: 'Fichier'
				},
				outcome: {
					portal_identical: {
						title: 'Identique au portail',
						text: '{name} {version} est identique à la version du portail : il sera enregistré comme téléchargé du portail et jamais redistribué par le serveur.'
					},
					already_present: {
						title: 'Déjà dans le dépôt',
						text: 'Un fichier au même SHA1 ({name} {version}) est déjà stocké : rien à faire.'
					},
					hash_mismatch: {
						title: 'Hash différent du portail',
						text: 'Le portail publie {name} {version} avec un autre SHA1. Choisissez comment traiter ce fichier.'
					},
					version_absent: {
						title: 'Version absente du portail',
						text: '{name} {version} n’est pas (ou plus) sur le portail : le serveur servira ce zip lui-même.'
					},
					not_on_portal: {
						title: 'Mod absent du portail',
						text: '{name} est inconnu du portail : le serveur servira ce zip lui-même.'
					},
					invalid: {
						title: 'Fichier refusé'
					}
				},
				errors: {
					choose: 'Choisissez « Servir tel quel » ou « Patcher ».',
					'mod.info_json_missing': '{file} ne contient pas de info.json valide : ce n’est pas un mod Factorio.',
					'mod.bad_name': '« {file} » ne suit pas le format <nom>_<version>.zip.'
				},
				choice: {
					label: 'Que faire de ce fichier ?',
					asIs: 'Servir tel quel',
					asIsText: 'Même nom, même version : les joueurs qui ont la version du portail devront la remplacer par celle-ci.',
					patch: 'Patcher',
					patchText: 'Enregistré sous la version {version}, distincte du portail : aucune confusion possible.',
					recommended: 'Recommandé'
				},
				crc: {
					button: 'Mesurer le CRC',
					hint: 'Compare le CRC de ce zip à celui enregistré dans la save qui l’utilise.',
					match: 'CRC identique à l’en-tête de « {save} » : le contenu utile est le même.',
					mismatch: 'CRC différent de l’en-tête de « {save} » : le contenu a été modifié.',
					noSave: 'Aucune save n’utilise ce mod : rien à comparer.'
				},
				patch: {
					toggle: 'Enregistrer comme mod patché',
					toggleHint: 'À cocher si vous avez modifié le contenu du mod.',
					version: 'Version patchée :',
					versionHint: 'Le patch prend la forme majeure.mineure.65000 et plus, une plage jamais utilisée par le portail.',
					note: 'Note de patch',
					notePlaceholder: 'Ce qui a été modifié et pourquoi',
					noteRequired: 'Décrivez la modification dans la note de patch.',
					players: 'Les joueurs recevront ce zip du serveur, sous ce nom et cette version.',
					full: 'Toutes les versions patchées de {version} sont déjà prises.',
					strict: '{mods} exige exactement {name} {version} : un patch casserait cette dépendance.'
				},
				replace: {
					label: 'Remplacer dans les packs',
					entry: 'actuellement {version}, révision {revision}',
					saves: 'Saves concernées : {saves}',
					noSaves: 'aucune',
					hint: 'Chaque pack reçoit une nouvelle révision ; l’ancien fichier reste référencé par la révision précédente.'
				},
				working: {
					patching: 'Réécriture de info.json : {from} → {to}',
					storing: 'Enregistrement dans le dépôt'
				},
				submit: {
					add: 'Ajouter au dépôt',
					patch: 'Créer le mod patché'
				},
				done: {
					addedTitle: 'Fichier ajouté',
					patchedTitle: 'Mod patché créé',
					added: '{name} {version} ajouté au dépôt',
					patched: '{name} {version} créé',
					replacing: { one: 'Remplacement en cours dans {count} pack', other: 'Remplacement en cours dans {count} packs' },
					replaced: { one: 'Remplacé dans {count} pack', other: 'Remplacé dans {count} packs' },
					provided: 'Demande de la save « {save} » résolue'
				}
			}
		},
		players: {
			title: 'Joueurs',
			description: 'Admins en jeu, whitelist, bannis et historique des connexions. Les listes sont communes à toutes les saves.',
			adminsReserved: 'La liste des admins en jeu est réservée aux administrateurs.',
			search: 'Rechercher un joueur',
			noMatch: 'Aucun joueur ne correspond à « {query} »',
			addedBy: 'par {account}',
			selected: { one: '{count} sélectionné', other: '{count} sélectionnés' },
			tabs: {
				admin: 'Admins',
				whitelist: 'Whitelist',
				ban: 'Bannis',
				history: 'Historique'
			},
			kinds: {
				admin: 'admins',
				whitelist: 'whitelist',
				ban: 'bannis'
			},
			tiles: {
				online: 'Connectés',
				onlineOf: 'sur {max}',
				known: 'Joueurs connus',
				knownHint: { one: '{count} session enregistrée', other: '{count} sessions enregistrées' },
				whitelist: 'Whitelist',
				whitelistOn: 'active',
				whitelistOff: 'inactive : tout le monde peut rejoindre',
				bans: 'Bannis',
				bansHint: 'refusés sur toutes les saves',
				admins: 'Admins en jeu',
				adminsHint: 'commandes et outils d’admin en jeu'
			},
			mode: {
				running: 'Partie « {save} » en cours : les changements sont appliqués aussitôt par commande RCON.',
				stopped: 'Serveur arrêté : les changements seront écrits dans les fichiers de liste au prochain démarrage.'
			},
			applied: {
				rcon: 'Appliqué aussitôt dans la partie en cours (RCON).',
				next_start: 'Sera appliqué au prochain démarrage.'
			},
			reconciliation: {
				title: 'Réconciliation à l’arrêt {when}',
				conflict: '{player} : modifié à la fois en jeu et dans l’interface ({list}). La valeur de l’interface a été gardée ({kept}).',
				kept: {
					removed: 'retiré',
					added: 'ajouté'
				},
				audit: 'Voir le journal'
			},
			intro: {
				admin: 'Les admins en jeu peuvent utiliser les commandes d’admin et l’éditeur. Ce ne sont pas des comptes de cette interface.',
				ban: 'Un joueur banni est refusé sur toutes les saves. Un joueur connecté est expulsé aussitôt.'
			},
			columns: {
				lastSeen: 'Vu pour la dernière fois',
				added: 'Ajouté le'
			},
			badges: {
				admin: 'Admin',
				banned: 'Banni',
				whitelisted: 'Whitelist',
				neverSeen: 'Jamais vu',
				notWhitelisted: 'Hors whitelist'
			},
			actions: {
				preview: 'Aperçu du fichier',
				add: {
					admin: 'Promouvoir un joueur',
					whitelist: 'Ajouter à la whitelist',
					ban: 'Bannir un joueur'
				},
				addNamed: {
					admin: 'Promouvoir {player}',
					whitelist: 'Ajouter {player}',
					ban: 'Bannir {player}'
				},
				removeMany: {
					admin: { one: 'Rétrograder {count} joueur', other: 'Rétrograder {count} joueurs' },
					whitelist: { one: 'Retirer {count} joueur', other: 'Retirer {count} joueurs' },
					ban: { one: 'Débannir {count} joueur', other: 'Débannir {count} joueurs' }
				}
			},
			removeOne: {
				admin: 'Rétrograder {player}',
				whitelist: 'Retirer {player} de la whitelist',
				ban: 'Débannir {player}'
			},
			removed: {
				admin: { one: '{count} admin rétrogradé', other: '{count} admins rétrogradés' },
				whitelist: { one: '{count} joueur retiré de la whitelist', other: '{count} joueurs retirés de la whitelist' },
				ban: { one: '{count} joueur débanni', other: '{count} joueurs débannis' }
			},
			added: {
				admin: '{player} est admin en jeu',
				whitelist: '{player} ajouté à la whitelist',
				ban: '{player} banni'
			},
			empty: {
				admin: { title: 'Aucun admin en jeu', text: 'Personne n’a accès aux commandes d’admin en jeu.' },
				whitelist: { title: 'Whitelist vide', text: 'Si la whitelist est activée, personne ne pourra rejoindre.' },
				ban: { title: 'Aucun joueur banni', text: 'Les bannissements faits en jeu apparaissent ici après l’arrêt.' }
			},
			confirmRemove: {
				admin: {
					title: { one: 'Rétrograder {count} admin ?', other: 'Rétrograder {count} admins ?' },
					confirm: 'Rétrograder',
					text: 'Ces joueurs perdent les commandes d’admin en jeu.'
				},
				whitelist: {
					title: { one: 'Retirer {count} joueur de la whitelist ?', other: 'Retirer {count} joueurs de la whitelist ?' },
					confirm: 'Retirer',
					text: 'Si la whitelist est active, ces joueurs ne pourront plus rejoindre la partie.'
				},
				ban: {
					title: { one: 'Débannir {count} joueur ?', other: 'Débannir {count} joueurs ?' },
					confirm: 'Débannir',
					text: 'Ces joueurs pourront de nouveau rejoindre le serveur.'
				}
			},
			preview: {
				title: 'Aperçu de {file}',
				text: 'Contenu écrit au démarrage du jeu (avec une copie .base qui sert à la réconciliation à l’arrêt).',
				whitelistOff: 'La whitelist est inactive : le fichier est écrit, mais le jeu ne la vérifie pas.'
			},
			whitelist: {
				toggle: 'Whitelist active',
				toggleHint: 'Seuls les joueurs de la liste peuvent rejoindre. Option de lancement : effective au prochain démarrage.',
				pending: 'Effectif au prochain démarrage',
				restart: 'Redémarrer pour appliquer',
				runningOn: 'Active dans la partie en cours',
				runningOff: 'Inactive dans la partie en cours',
				atNextStart: 'Pris en compte au prochain démarrage',
				offHint: 'La liste reste tenue à jour : vous pouvez la préparer avant de l’activer.',
				emptyWarn: 'La whitelist est vide : plus personne ne pourra rejoindre la partie.',
				confirmTitle: 'Activer la whitelist ?',
				confirmText: { zero: 'La whitelist ne contient aucun joueur.', one: 'Seul {count} joueur pourra rejoindre la partie.', other: 'Seuls les {count} joueurs de la liste pourront rejoindre la partie.' },
				refusedTitle: { one: '{count} joueur connecté sera refusé au prochain démarrage', other: '{count} joueurs connectés seront refusés au prochain démarrage' },
				confirmNote: 'Le réglage s’applique au prochain démarrage du serveur.',
				enabled: 'Whitelist activée',
				disabled: 'Whitelist désactivée',
				nextStart: 'Effectif au prochain démarrage.',
				effective: 'La partie en cours tourne déjà avec ce réglage.'
			},
			form: {
				name: 'Nom du joueur (factorio.com)',
				nameHint: 'Lettres, chiffres, « _ », « - » et « . », 60 caractères au plus.',
				suggestions: 'Joueurs connus :',
				known: { one: 'Vu {when}, {count} session sur ce serveur.', other: 'Vu {when}, {count} sessions sur ce serveur.' },
				unknown: '{player} ne s’est jamais connecté à ce serveur : vérifiez l’orthographe.',
				reasonPlaceholder: 'Raison affichée au joueur',
				reasonHint: 'Une seule ligne ; les retours à la ligne sont retirés.',
				banOnline: '{player} est connecté : il sera expulsé aussitôt.',
				banAdmin: '{player} est admin en jeu : pensez à le rétrograder.',
				whitelistBanned: '{player} est banni : la whitelist ne lève pas un bannissement.',
				adminWarn: 'Un admin en jeu peut tout faire dans la partie, y compris bannir d’autres joueurs.',
				submit: {
					admin: 'Promouvoir',
					whitelist: 'Ajouter',
					ban: 'Bannir'
				}
			},
			errors: {
				name_empty: 'Saisissez un nom de joueur.',
				name_invalid: 'Nom invalide : lettres, chiffres, « _ », « - » et « . » seulement.',
				already_listed: '{player} est déjà dans la liste ({list}).',
				reason_too_long: 'La raison est trop longue.',
				forbidden: 'Votre rôle ne permet pas de modifier cette liste.'
			},
			import: {
				title: 'Importer dans la liste ({list})',
				text: 'Choisissez un fichier {file} (ou une liste JSON de noms). Il est lu dans le navigateur, rien n’est envoyé avant confirmation.',
				sample: 'Utiliser un exemple',
				invalidTitle: '{file} est illisible',
				invalidText: 'Le fichier doit contenir un tableau JSON de noms, ou d’objets { "username", "reason" }.',
				toAdd: { zero: 'Aucun ajout', one: '{count} à ajouter', other: '{count} à ajouter' },
				skipped: { one: '{count} déjà présent', other: '{count} déjà présents' },
				invalid: { one: '{count} nom refusé', other: '{count} noms refusés' },
				confirm: { zero: 'Importer', one: 'Importer {count} joueur', other: 'Importer {count} joueurs' },
				done: { one: '{count} joueur importé ({list})', other: '{count} joueurs importés ({list})' }
			},
			online: {
				title: 'Connectés',
				stopped: 'Serveur arrêté',
				stoppedText: 'Démarrez une partie pour voir les joueurs connectés.',
				empty: 'Personne n’est connecté.',
				actions: 'Actions pour {player}',
				kick: 'Expulser',
				ban: 'Bannir…',
				whitelist: 'Ajouter à la whitelist',
				promote: 'Promouvoir admin',
				demote: 'Rétrograder',
				kicked: '{player} expulsé',
				kickTitle: 'Expulser {player}',
				kickText: 'Le joueur est déconnecté mais peut revenir aussitôt.',
				footer: 'Durée depuis la connexion.'
			},
			history: {
				sessions: 'Connexions',
				known: 'Joueurs connus',
				allSaves: 'Toutes les saves',
				joined: 'Connexion',
				left: 'Déconnexion',
				leftUnknown: 'inconnue',
				leftUnknownHint: 'Le serveur s’est arrêté sans ligne de déconnexion.',
				firstSeen: 'Première venue',
				playTime: 'Temps de jeu',
				sessionCount: 'Sessions',
				empty: 'Aucune connexion',
				note: 'Historique alimenté par les lignes JOIN et LEAVE du journal du jeu.'
			}
		}
	},
	en: {
		mods: {
			title: 'Mod repository',
			description: 'Zip files stored by the server, their references, their licence and their distribution to players.',
			readOnly: 'Read-only: managing the repository is reserved for administrators.',
			refsCount: { zero: 'Unreferenced', one: '{count} reference', other: '{count} references' },
			actions: {
				upload: 'Upload a zip',
				cleanup: { zero: 'Clean up', one: 'Clean up ({count})', other: 'Clean up ({count})' },
				convert: 'Convert to patched mod',
				ackLicense: 'Confirm redistribution right'
			},
			tiles: {
				files: 'Files',
				filesHint: '{size} in total',
				served: 'Served by the server',
				servedHint: { zero: 'none distributed right now', one: '{count} distributed right now', other: '{count} distributed right now' },
				restricted: 'Restrictive licences',
				restrictedHint: { zero: 'all confirmed', one: '{count} to confirm', other: '{count} to confirm' },
				issues: 'To check',
				issuesHint: 'portal, hash, CRC or licence',
				unreferenced: 'Unreferenced',
				unreferencedHint: '{size} reclaimable'
			},
			filters: {
				label: 'Filter files',
				search: 'Name, title, author, version or SHA1',
				all: 'All',
				served: 'Served',
				restricted: 'Restrictive licence',
				issues: 'To check',
				unreferenced: 'Unreferenced'
			},
			columns: {
				portal: 'Portal',
				served: 'Served',
				refs: 'References'
			},
			list: {
				title: 'Repository files',
				count: { one: '{count} of {total}', other: '{count} of {total}' }
			},
			empty: {
				title: 'No file matches',
				text: 'Change the search or the filter.'
			},
			served: {
				live: 'Distributed to the players of the running game',
				never: 'Never served publicly',
				server: 'Served by the server while a game using it is running',
				portal: 'Identical to the portal: players download it from the portal'
			},
			reasons: {
				patched: 'patched mod',
				hash_mismatch: 'zip differs from the portal’s',
				not_on_portal: 'not on the portal',
				version_deleted: 'version removed from the portal',
				mod_deleted: 'mod gone from the portal'
			},
			license: {
				title: 'Licence: {license}',
				unknown: 'Unknown licence',
				restricted: 'Restrictive licence: redistribution is not guaranteed. Make sure you have the right to serve this file to players.',
				patched: 'Modified mod: you are redistributing an altered version of its author’s work.',
				acked: 'Redistribution confirmed by {account} {when}',
				ack: 'I have the right to redistribute this file to the players of this server',
				ackRequired: 'Confirm the redistribution right, or turn on “Never serve publicly”.'
			},
			requests: {
				title: 'Mods requested by saves',
				subtitle: 'Save analysis results waiting for an action',
				open: { zero: 'All resolved', one: '{count} pending', other: '{count} pending' },
				empty: 'No save is waiting for a mod.',
				forSave: 'for “{save}”',
				provide: 'Provide the zip',
				showFile: 'Show file',
				openAnalysis: 'Open analysis',
				proposedSource: {
					portal: 'portal',
					repository: 'repository'
				},
				status: {
					downloading: 'Downloading from the portal…',
					downloaded: 'Downloaded',
					provided: 'Provided',
					mod_deleted: 'Mod not found on the portal',
					version_deleted: 'Version not found on the portal',
					hash_mismatch: 'Hash differs from the portal',
					nearest_proposed: 'Nearby version proposed: {version} ({source})',
					crc_mismatch: 'CRC differs from the header'
				}
			},
			cleanup: {
				title: 'Delete unreferenced files',
				text: 'These files are used by no pack, no past revision, no last run and no game save. The garbage collector deletes them on its own 24 h after they were added.',
				empty: 'No unreferenced file.',
				selected: { zero: 'No file selected', one: '{count} file, {size}', other: '{count} files, {size}' },
				added: 'added on {when}',
				grace: 'Grace period: {duration}',
				graceWarn: {
					one: '{count} file is still in its grace period: an upload or analysis in progress may be waiting for it.',
					other: '{count} files are still in their grace period: an upload or analysis in progress may be waiting for them.'
				},
				refsHint: 'A referenced file cannot be deleted; it becomes deletable once nothing uses it any more.',
				confirm: { zero: 'Delete', one: 'Delete {count} file', other: 'Delete {count} files' },
				done: { one: '{count} file deleted, {size} freed', other: '{count} files deleted, {size} freed' }
			},
			detail: {
				title: 'File details',
				empty: 'Select a file to see its details.',
				copySha1: 'Copy SHA1',
				sha1Copied: 'SHA1 copied to the clipboard',
				copyFailed: 'Could not copy to the clipboard',
				download: 'Download {file}',
				downloadStarted: 'Downloading {file} (simulated)',
				sections: {
					distribution: 'Distribution and licence',
					file: 'File',
					refs: 'References',
					crc: 'CRCs measured per save'
				},
				fields: {
					title: 'Title',
					portalStatus: 'Portal',
					checked: 'checked {when}',
					factorioVersion: 'Factorio version',
					portalSha1: 'Portal SHA1',
					added: 'Added',
					addedBy: 'on {when} by {account}',
					addedAuto: 'on {when}, downloaded automatically',
					dependencies: 'Dependencies',
					patchedFrom: 'from {version}'
				},
				portalGone: {
					version_deleted: 'This version was removed from the portal',
					mod_deleted: 'This mod is gone from the portal',
					text: 'The server keeps the zip and serves it to players itself: deleting this file would make the saves using it impossible to start.'
				},
				hash: {
					title: 'Zip differs from the portal’s',
					text: 'The portal publishes the same version with another SHA1. Players with the portal version will have a different file. If the content was modified, convert it to a patched mod.'
				},
				patched: {
					title: 'Mod patched from version {from}',
					note: '“{note}”',
					text: 'Same name as the original, version outside the portal’s range: it is never mistaken for an official release.',
					replacedBy: 'Portal version {version} is proposed and would replace this patch of {from}.',
					viewUpdates: 'View updates'
				},
				dist: {
					live: 'Distributed right now to the players of “{save}”.',
					never: 'Never served publicly: players will have to get this file themselves.',
					server: 'Served by the server ({reason}) while a game using it is running.',
					portal: 'Identical to the portal: players download it from the portal, the server does not redistribute it.'
				},
				neverPublic: 'Never serve publicly',
				neverPublicHint: 'The server can still use the file, but it does not appear in the players’ manifest.',
				neverPublicLive: 'Players of the running game will no longer be able to download this file.',
				neverPublicOn: '{name} will no longer be served publicly',
				neverPublicOff: '{name} is served to players again',
				ackTitle: 'Redistribution right',
				ackText: 'This confirmation is recorded in the audit log with your account.',
				ackDone: 'Redistribution of {name} confirmed',
				refs: {
					none: 'No references: this file can be deleted.',
					grace: 'Recently added: the garbage collector keeps it for another {duration}.',
					pack: 'Pack',
					pastRevision: 'Past revision',
					lastRun: 'Last run',
					backups: 'Saves',
					revision: 'revision {revision}',
					disabled: 'disabled',
					pinned: 'pinned',
					backupsCount: { one: '{count} save file', other: '{count} save files' }
				},
				crc: {
					none: 'No save uses this file.',
					context: 'Context',
					header: 'Header',
					measured: 'Measured',
					noDlc: 'no DLC',
					mismatch: 'different',
					mismatchHint: 'The CRC measured by the headless does not match the one recorded in the save: the game may refuse to load.'
				},
				deleteTitle: 'Delete {name} {version}?',
				deleteText: 'The zip will be erased from the repository.',
				deleted: '{name} {version} deleted',
				deleteBlocked: { one: 'Referenced {count} time: cannot be deleted', other: 'Referenced {count} times: cannot be deleted' }
			},
			upload: {
				title: 'Upload a mod zip',
				titleConvert: 'Convert to patched mod',
				expected: 'Expected file: {file}',
				another: 'Upload another file',
				showExisting: 'Show existing file',
				showFile: 'Show file',
				licenseOk: 'Free licence: redistribution is allowed.',
				presetMismatch: 'This zip is not the expected one ({file}).',
				requestedBy: 'This file answers a request from the save “{save}”.',
				steps: {
					file: 'File',
					analysis: 'Analysis',
					decide: 'Decision',
					done: 'Done'
				},
				drop: {
					title: 'Drop the mod zip',
					hint: 'Expected name: <name>_<version>.zip, with a valid info.json.'
				},
				samples: {
					title: 'Mockup samples',
					hint: 'The mockup does not actually read zips: pick a case to simulate.',
					requested: 'Version removed from the portal, requested by a save',
					hash: 'Same version as the portal, different hash',
					restricted: 'Restrictive licence and different CRC',
					private: 'Private mod, not on the portal',
					identical: 'Already in the repository',
					portal: 'Identical to the portal',
					invalid: 'Archive without info.json'
				},
				analysis: {
					uploading: 'Uploading {file} ({size})',
					reading: 'Reading info.json',
					hashing: 'Computing the SHA1',
					portal: 'Comparing with the portal'
				},
				fields: {
					file: 'File'
				},
				outcome: {
					portal_identical: {
						title: 'Identical to the portal',
						text: '{name} {version} is identical to the portal version: it will be recorded as downloaded from the portal and never redistributed by the server.'
					},
					already_present: {
						title: 'Already in the repository',
						text: 'A file with the same SHA1 ({name} {version}) is already stored: nothing to do.'
					},
					hash_mismatch: {
						title: 'Hash differs from the portal',
						text: 'The portal publishes {name} {version} with another SHA1. Choose how to handle this file.'
					},
					version_absent: {
						title: 'Version not on the portal',
						text: '{name} {version} is not (or no longer) on the portal: the server will serve this zip itself.'
					},
					not_on_portal: {
						title: 'Mod not on the portal',
						text: '{name} is unknown to the portal: the server will serve this zip itself.'
					},
					invalid: {
						title: 'File rejected'
					}
				},
				errors: {
					choose: 'Choose “Serve as is” or “Patch”.',
					'mod.info_json_missing': '{file} has no valid info.json: it is not a Factorio mod.',
					'mod.bad_name': '“{file}” does not follow the <name>_<version>.zip format.'
				},
				choice: {
					label: 'What to do with this file?',
					asIs: 'Serve as is',
					asIsText: 'Same name, same version: players with the portal version will have to replace it with this one.',
					patch: 'Patch',
					patchText: 'Stored as version {version}, distinct from the portal: no possible confusion.',
					recommended: 'Recommended'
				},
				crc: {
					button: 'Measure the CRC',
					hint: 'Compares this zip’s CRC with the one recorded in the save that uses it.',
					match: 'CRC identical to the header of “{save}”: the meaningful content is the same.',
					mismatch: 'CRC differs from the header of “{save}”: the content was modified.',
					noSave: 'No save uses this mod: nothing to compare.'
				},
				patch: {
					toggle: 'Store as a patched mod',
					toggleHint: 'Tick this if you modified the mod’s content.',
					version: 'Patched version:',
					versionHint: 'The patch takes the form major.minor.65000 and above, a range the portal never uses.',
					note: 'Patch note',
					notePlaceholder: 'What was changed and why',
					noteRequired: 'Describe the change in the patch note.',
					players: 'Players will receive this zip from the server, under this name and version.',
					full: 'All patched versions of {version} are already taken.',
					strict: '{mods} requires exactly {name} {version}: a patch would break this dependency.'
				},
				replace: {
					label: 'Replace in packs',
					entry: 'currently {version}, revision {revision}',
					saves: 'Affected saves: {saves}',
					noSaves: 'none',
					hint: 'Each pack gets a new revision; the old file stays referenced by the previous revision.'
				},
				working: {
					patching: 'Rewriting info.json: {from} → {to}',
					storing: 'Storing in the repository'
				},
				submit: {
					add: 'Add to repository',
					patch: 'Create patched mod'
				},
				done: {
					addedTitle: 'File added',
					patchedTitle: 'Patched mod created',
					added: '{name} {version} added to the repository',
					patched: '{name} {version} created',
					replacing: { one: 'Replacing in {count} pack', other: 'Replacing in {count} packs' },
					replaced: { one: 'Replaced in {count} pack', other: 'Replaced in {count} packs' },
					provided: 'Request from the save “{save}” resolved'
				}
			}
		},
		players: {
			title: 'Players',
			description: 'In-game admins, whitelist, bans and connection history. The lists are shared by all saves.',
			adminsReserved: 'The in-game admin list is reserved for administrators.',
			search: 'Search a player',
			noMatch: 'No player matches “{query}”',
			addedBy: 'by {account}',
			selected: { one: '{count} selected', other: '{count} selected' },
			tabs: {
				admin: 'Admins',
				whitelist: 'Whitelist',
				ban: 'Banned',
				history: 'History'
			},
			kinds: {
				admin: 'admins',
				whitelist: 'whitelist',
				ban: 'banned'
			},
			tiles: {
				online: 'Online',
				onlineOf: 'of {max}',
				known: 'Known players',
				knownHint: { one: '{count} session recorded', other: '{count} sessions recorded' },
				whitelist: 'Whitelist',
				whitelistOn: 'enabled',
				whitelistOff: 'disabled: anyone can join',
				bans: 'Banned',
				bansHint: 'refused on every save',
				admins: 'In-game admins',
				adminsHint: 'in-game admin commands and tools'
			},
			mode: {
				running: 'Game “{save}” is running: changes are applied immediately through RCON commands.',
				stopped: 'Server stopped: changes will be written to the list files at the next start.'
			},
			applied: {
				rcon: 'Applied immediately in the running game (RCON).',
				next_start: 'Will be applied at the next start.'
			},
			reconciliation: {
				title: 'Reconciliation at stop {when}',
				conflict: '{player}: changed both in game and in the interface ({list}). The interface value was kept ({kept}).',
				kept: {
					removed: 'removed',
					added: 'added'
				},
				audit: 'View the log'
			},
			intro: {
				admin: 'In-game admins can use admin commands and the editor. They are not accounts of this interface.',
				ban: 'A banned player is refused on every save. A connected player is kicked immediately.'
			},
			columns: {
				lastSeen: 'Last seen',
				added: 'Added'
			},
			badges: {
				admin: 'Admin',
				banned: 'Banned',
				whitelisted: 'Whitelist',
				neverSeen: 'Never seen',
				notWhitelisted: 'Not whitelisted'
			},
			actions: {
				preview: 'File preview',
				add: {
					admin: 'Promote a player',
					whitelist: 'Add to whitelist',
					ban: 'Ban a player'
				},
				addNamed: {
					admin: 'Promote {player}',
					whitelist: 'Add {player}',
					ban: 'Ban {player}'
				},
				removeMany: {
					admin: { one: 'Demote {count} player', other: 'Demote {count} players' },
					whitelist: { one: 'Remove {count} player', other: 'Remove {count} players' },
					ban: { one: 'Unban {count} player', other: 'Unban {count} players' }
				}
			},
			removeOne: {
				admin: 'Demote {player}',
				whitelist: 'Remove {player} from the whitelist',
				ban: 'Unban {player}'
			},
			removed: {
				admin: { one: '{count} admin demoted', other: '{count} admins demoted' },
				whitelist: { one: '{count} player removed from the whitelist', other: '{count} players removed from the whitelist' },
				ban: { one: '{count} player unbanned', other: '{count} players unbanned' }
			},
			added: {
				admin: '{player} is an in-game admin',
				whitelist: '{player} added to the whitelist',
				ban: '{player} banned'
			},
			empty: {
				admin: { title: 'No in-game admin', text: 'Nobody has access to in-game admin commands.' },
				whitelist: { title: 'Empty whitelist', text: 'If the whitelist is enabled, nobody will be able to join.' },
				ban: { title: 'No banned player', text: 'Bans made in game appear here after the stop.' }
			},
			confirmRemove: {
				admin: {
					title: { one: 'Demote {count} admin?', other: 'Demote {count} admins?' },
					confirm: 'Demote',
					text: 'These players lose the in-game admin commands.'
				},
				whitelist: {
					title: { one: 'Remove {count} player from the whitelist?', other: 'Remove {count} players from the whitelist?' },
					confirm: 'Remove',
					text: 'If the whitelist is enabled, these players will no longer be able to join.'
				},
				ban: {
					title: { one: 'Unban {count} player?', other: 'Unban {count} players?' },
					confirm: 'Unban',
					text: 'These players will be able to join the server again.'
				}
			},
			preview: {
				title: 'Preview of {file}',
				text: 'Content written when the game starts (with a .base copy used for the reconciliation at stop).',
				whitelistOff: 'The whitelist is disabled: the file is written, but the game does not check it.'
			},
			whitelist: {
				toggle: 'Whitelist enabled',
				toggleHint: 'Only players on the list can join. Launch option: effective at the next start.',
				pending: 'Effective at the next start',
				restart: 'Restart to apply',
				runningOn: 'Enabled in the running game',
				runningOff: 'Disabled in the running game',
				atNextStart: 'Applied at the next start',
				offHint: 'The list is still kept up to date: you can prepare it before enabling it.',
				emptyWarn: 'The whitelist is empty: nobody will be able to join the game.',
				confirmTitle: 'Enable the whitelist?',
				confirmText: { zero: 'The whitelist contains no player.', one: 'Only {count} player will be able to join the game.', other: 'Only the {count} players on the list will be able to join the game.' },
				refusedTitle: { one: '{count} connected player will be refused at the next start', other: '{count} connected players will be refused at the next start' },
				confirmNote: 'The setting applies at the next server start.',
				enabled: 'Whitelist enabled',
				disabled: 'Whitelist disabled',
				nextStart: 'Effective at the next start.',
				effective: 'The running game already uses this setting.'
			},
			form: {
				name: 'Player name (factorio.com)',
				nameHint: 'Letters, digits, “_”, “-” and “.”, 60 characters at most.',
				suggestions: 'Known players:',
				known: { one: 'Seen {when}, {count} session on this server.', other: 'Seen {when}, {count} sessions on this server.' },
				unknown: '{player} has never joined this server: check the spelling.',
				reasonPlaceholder: 'Reason shown to the player',
				reasonHint: 'A single line; line breaks are removed.',
				banOnline: '{player} is online: they will be kicked immediately.',
				banAdmin: '{player} is an in-game admin: consider demoting them.',
				whitelistBanned: '{player} is banned: the whitelist does not lift a ban.',
				adminWarn: 'An in-game admin can do anything in the game, including banning other players.',
				submit: {
					admin: 'Promote',
					whitelist: 'Add',
					ban: 'Ban'
				}
			},
			errors: {
				name_empty: 'Enter a player name.',
				name_invalid: 'Invalid name: letters, digits, “_”, “-” and “.” only.',
				already_listed: '{player} is already on the list ({list}).',
				reason_too_long: 'The reason is too long.',
				forbidden: 'Your role does not allow changing this list.'
			},
			import: {
				title: 'Import into the list ({list})',
				text: 'Choose a {file} file (or a JSON list of names). It is read in the browser; nothing is sent before you confirm.',
				sample: 'Use a sample',
				invalidTitle: '{file} cannot be read',
				invalidText: 'The file must contain a JSON array of names, or of { "username", "reason" } objects.',
				toAdd: { zero: 'Nothing to add', one: '{count} to add', other: '{count} to add' },
				skipped: { one: '{count} already present', other: '{count} already present' },
				invalid: { one: '{count} name rejected', other: '{count} names rejected' },
				confirm: { zero: 'Import', one: 'Import {count} player', other: 'Import {count} players' },
				done: { one: '{count} player imported ({list})', other: '{count} players imported ({list})' }
			},
			online: {
				title: 'Online',
				stopped: 'Server stopped',
				stoppedText: 'Start a game to see the connected players.',
				empty: 'Nobody is online.',
				actions: 'Actions for {player}',
				kick: 'Kick',
				ban: 'Ban…',
				whitelist: 'Add to whitelist',
				promote: 'Promote to admin',
				demote: 'Demote',
				kicked: '{player} kicked',
				kickTitle: 'Kick {player}',
				kickText: 'The player is disconnected but can come back right away.',
				footer: 'Time since connection.'
			},
			history: {
				sessions: 'Connections',
				known: 'Known players',
				allSaves: 'All saves',
				joined: 'Joined',
				left: 'Left',
				leftUnknown: 'unknown',
				leftUnknownHint: 'The server stopped without a leave line.',
				firstSeen: 'First seen',
				playTime: 'Play time',
				sessionCount: 'Sessions',
				empty: 'No connections',
				note: 'History fed by the JOIN and LEAVE lines of the game log.'
			}
		}
	}
} satisfies MessageModule;
