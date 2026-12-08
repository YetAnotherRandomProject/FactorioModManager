import type { MessageModule } from '../types.ts';

/** Écrans 14 (Paramètres) et 15 (Comptes d'administration). */
export default {
	fr: {
		settings: {
			title: 'Paramètres',
			description: 'Réglages du serveur de jeu, sauvegardes, identifiants factorio.com, accès public, notifications Discord et arrêts.',
			readOnlyBadge: 'Lecture seule',
			readOnly: 'Votre rôle ({role}) permet de consulter les paramètres, pas de les modifier. L’onglet « Interface et compte » reste modifiable.',
			loadError: 'Impossible de charger les paramètres',
			ownerOnly: 'Réservé au propriétaire',
			updatedBy: '{when} par {by}',
			tagRemove: 'Retirer « {tag} »',
			tabs: {
				game: 'Partie',
				credentials: 'Identifiants',
				network: 'Accès et distribution',
				discord: 'Discord',
				shutdown: 'Arrêt et planification',
				saving: 'Sauvegardes',
				prefs: 'Interface et compte'
			},
			locales: {
				fr: 'Français',
				en: 'English'
			},
			units: {
				min: 'min',
				s: 's',
				kbps: 'Kio/s',
				seconds: '{n} s'
			},
			saveBar: {
				clean: 'Tout est enregistré',
				invalid: 'Corrigez les champs en erreur',
				nextStart: 'Prendra effet au prochain démarrage du serveur.'
			},
			game: {
				saved: 'Réglages de la partie enregistrés',
				name: 'Nom du serveur',
				descriptionField: 'Description',
				descriptionHint: 'Affichée dans le navigateur de parties publiques.',
				tags: 'Tags',
				tagsPlaceholder: 'Ajouter un tag…',
				tagsHint: 'Entrée ou virgule pour ajouter, 20 au maximum.',
				identity: {
					title: 'Identité',
					subtitle: 'Valeurs par défaut de server-settings.json, surchargées par save'
				},
				access: {
					title: 'Visibilité et accès',
					public: 'Partie publique',
					publicDesc: 'Visible dans le navigateur de parties de Factorio (demande un compte factorio.com).',
					publicAs: 'Publiée avec le compte factorio.com « {username} ».',
					credsLink: 'Configurer les identifiants',
					lan: 'Visible sur le réseau local',
					lanDesc: 'Les joueurs du même réseau voient la partie sans saisir d’adresse.',
					verification: 'Vérifier les comptes des joueurs',
					verificationDesc: 'Seuls les joueurs avec un compte factorio.com valide peuvent rejoindre.',
					maxPlayers: 'Joueurs au maximum',
					afk: 'Expulsion des inactifs',
					upload: 'Débit montant maximal',
					zeroUnlimited: '0 = illimité',
					zeroNever: '0 = jamais'
				},
				password: {
					label: 'Mot de passe de jeu',
					set: 'Défini',
					notSet: 'Aucun',
					define: 'Définir',
					change: 'Changer',
					dialogTitle: 'Mot de passe de jeu',
					dialogText: 'Les joueurs devront le saisir pour rejoindre la partie. Il n’est jamais réaffiché après l’enregistrement.',
					field: 'Nouveau mot de passe',
					saved: 'Mot de passe de jeu enregistré',
					removed: 'Mot de passe de jeu retiré',
					removeTitle: 'Retirer le mot de passe de jeu ?',
					removeText: 'N’importe quel joueur qui connaît l’adresse pourra rejoindre la partie (sauf si la whitelist est active).'
				},
				saving: {
					title: 'Pause',
					moved: 'Les autosaves et les sauvegardes planifiées se règlent dans l’onglet Sauvegardes.',
					movedLink: 'Onglet Sauvegardes',
					autoPause: 'Pause quand personne n’est connecté',
					autoPauseDesc: 'La partie ne tourne pas à vide (et les UPS affichent 0).',
					adminsPause: 'Seuls les admins peuvent mettre en pause',
					adminsPauseDesc: 'Les autres joueurs ne peuvent pas figer la partie.'
				},
				commands: {
					title: 'Commandes en jeu',
					allow: 'Commandes autorisées',
					options: {
						'admins-only': 'Admins seulement',
						true: 'Tous les joueurs',
						false: 'Personne'
					},
					hints: {
						'admins-only': 'Seuls les admins en jeu peuvent utiliser /c et les commandes d’administration.',
						true: 'Chaque joueur peut lancer du Lua avec /c.',
						false: 'Aucune commande Lua, même pour les admins en jeu.'
					},
					warnTrue: 'N’importe quel joueur pourra exécuter du Lua, modifier la partie et désactiver les succès.',
					note: 'La console du manager (RCON) n’est pas concernée : ses droits dépendent du rôle du compte.'
				},
				overrides: {
					title: 'Surcharges par save',
					subtitle: 'Ces saves remplacent certaines valeurs ci-dessus',
					none: 'Aucune save ne surcharge les réglages globaux.'
				},
				preview: {
					title: 'Aperçu de server-settings.json',
					subtitle: 'Fichier écrit au prochain démarrage (secrets masqués)'
				}
			},
			credentials: {
				introTitle: 'Comptes factorio.com',
				intro: 'Ces identifiants servent à télécharger les mods du portail et à publier la partie. Ils sont stockés chiffrés et ne sont jamais réaffichés : vous pouvez seulement les remplacer ou les effacer.',
				readOnly: 'Seul le propriétaire peut modifier les identifiants. Vous pouvez vérifier qu’ils fonctionnent.',
				envNote: 'Sous Docker, les variables FMM_FACTORIO__USERNAME et FMM_FACTORIO__TOKEN, si elles sont définies, remplacent les valeurs saisies ici.',
				saved: 'Identifiants de « {username} » enregistrés',
				verified: 'factorio.com a accepté les identifiants de « {username} »',
				verifyFailed: 'Vérification impossible',
				portal: {
					title: 'Portail des mods',
					subtitle: 'mods.factorio.com',
					usage: 'Téléchargement des mods des saves et des modpacks, vérification nocturne des mises à jour.',
					missing: 'Sans identifiants, le serveur ne peut télécharger aucun mod du portail : seuls les zips du dépôt sont utilisables.'
				},
				game: {
					title: 'Partie publique',
					subtitle: 'Matchmaking de factorio.com',
					usage: 'Nécessaire uniquement pour que la partie apparaisse dans le navigateur de parties publiques.',
					missing: 'Non configuré : la partie ne peut pas être publique (elle reste joignable par adresse).',
					same: 'Utiliser le compte du portail',
					sameDesc: 'Réutilise les identifiants de « {username} », sans les saisir deux fois.',
					sameNeedsPortal: 'Configurez d’abord les identifiants du portail.',
					sameActive: 'La partie publique utilise le compte du portail « {username} ».',
					sameOn: 'La partie publique utilise désormais le compte du portail',
					sameOff: 'La partie publique n’utilise plus le compte du portail'
				},
				status: {
					configured: 'Configuré',
					notConfigured: 'Non configuré',
					verifyError: 'Refusé par factorio.com',
					never: 'Jamais vérifié'
				},
				fields: {
					mode: 'Méthode',
					username: 'Identifiant factorio.com',
					secret: 'Secret',
					secretHint: 'stocké chiffré, jamais réaffiché',
					tokenObtained: 'Token obtenu',
					tokenObtainedHint: 'Renouvelé automatiquement avec le mot de passe enregistré.',
					lastCheck: 'Dernière vérification',
					updated: 'Modifié'
				},
				modes: {
					token: 'Token',
					password: 'Identifiant et mot de passe'
				},
				modeHint: {
					token: 'Le token se trouve sur factorio.com, page « Profil ». Le mot de passe du compte n’est jamais transmis au serveur.',
					password: 'Le serveur demande un token à factorio.com avec ce mot de passe, puis garde le mot de passe chiffré pour renouveler le token s’il expire.'
				},
				actions: {
					verify: 'Vérifier',
					configure: 'Configurer',
					edit: 'Remplacer',
					clear: 'Effacer'
				},
				form: {
					title: 'Identifiants : {target}',
					usernameHint: 'Nom d’utilisateur ou adresse e-mail du compte factorio.com.',
					token: 'Token',
					tokenHint: '30 caractères hexadécimaux.',
					passwordHint: 'Utilisé pour obtenir le token, puis stocké chiffré.',
					storage: 'Après l’enregistrement, le secret n’est plus lisible depuis l’interface ni depuis l’API.',
					demo: 'Maquette : l’identifiant « {username} » est refusé par factorio.com, pour voir le cas d’erreur.',
					submit: 'Vérifier et enregistrer',
					steps: {
						connecting: 'Connexion à factorio.com…',
						checking: 'Vérification des identifiants…',
						encrypting: 'Chiffrement et enregistrement…'
					}
				},
				clear: {
					title: 'Effacer les identifiants : {target} ?',
					portal: 'Le serveur ne pourra plus télécharger de mods du portail ni vérifier les mises à jour. Si la partie publique utilise ce compte, elle repassera en privé.',
					game: 'La partie ne pourra plus être publique ; elle restera joignable par adresse.',
					done: 'Identifiants effacés',
					publicDisabled: 'La partie n’est plus publique : aucun compte factorio.com n’est configuré.'
				}
			},
			network: {
				saved: 'Accès et distribution enregistrés',
				restartTitle: 'Redémarrage du manager nécessaire',
				restartRequired: 'Les écouteurs ou le HTTPS ont changé : ils seront appliqués au prochain redémarrage du manager (pas du serveur de jeu).',
				sources: {
					ui: 'Interface',
					config: 'config.toml',
					env: 'Variable d’env.'
				},
				url: {
					title: 'URL publique',
					publicUrl: 'URL publique du manager',
					publicUrlHint: 'Adresse donnée aux joueurs pour télécharger les mods (lien fmm://join). Sans chemin.',
					httpTitle: 'URL en HTTP',
					httpText: 'Les joueurs téléchargent les mods sans chiffrement et la connexion d’administration depuis l’extérieur est refusée. Activez le HTTPS ou placez le manager derrière un proxy HTTPS.',
					httpsOk: 'Les téléchargements des joueurs sont chiffrés.',
					gameHost: 'Adresse du serveur de jeu',
					gameHostHint: 'Nom ou IP que les joueurs saisissent dans Factorio.',
					gamePort: 'Port UDP',
					gamePortHint: 'Défini dans config.toml.'
				},
				tls: {
					title: 'HTTPS',
					modes: {
						off: 'Proxy ou aucun',
						acme: 'Let’s Encrypt',
						files: 'Certificat fourni'
					},
					hints: {
						off: 'Le manager parle HTTP. Recommandé : un proxy HTTPS (Caddy, nginx, Traefik) devant le port 8080.',
						acme: 'Le manager obtient et renouvelle lui-même un certificat Let’s Encrypt.',
						files: 'Le manager utilise vos fichiers PEM et les relit quand ils changent.'
					},
					domains: 'Domaines',
					domainsHint: 'Doivent pointer vers ce serveur.',
					email: 'Adresse de contact Let’s Encrypt',
					emailHint: 'Reçoit les avertissements d’expiration.',
					listen: 'Écoute HTTPS',
					listenHint: 'Adresse et port du port HTTPS.',
					acmePort: 'Le port 443 (ou celui indiqué) doit être joignable depuis Internet pour la validation.',
					cert: 'Certificat (chaîne complète)',
					key: 'Clé privée',
					reload: 'Les fichiers sont relus automatiquement à leur renouvellement, sans redémarrage.',
					trustedProxies: 'Proxys de confiance',
					trustedHint: 'Adresses ou réseaux CIDR dont l’en-tête X-Forwarded-For est pris en compte.'
				},
				listeners: {
					title: 'Écouteurs',
					subtitle: 'L’interface d’administration et le contenu public sont servis séparément',
					name: 'Écouteur',
					address: 'Adresse',
					serves: 'Sert',
					source: 'Défini par',
					kinds: {
						public: 'Public',
						admin: 'Administration',
						tls: 'HTTPS'
					},
					servesText: {
						public: 'Manifeste des mods, téléchargements, page /join, /.well-known',
						admin: 'Cette interface et l’API /api/v1',
						tls: 'Public et administration, chiffrés'
					},
					insecure: 'Administration en HTTP autorisée hors du réseau local',
					insecureDesc: 'Imposé par la configuration Docker (FMM_HTTP__ALLOW_INSECURE_ADMIN). Modifiable uniquement dans le fichier de déploiement.'
				},
				distribution: {
					title: 'Distribution des mods aux joueurs',
					distributedNow: 'Mods distribués : {save}',
					notDistributed: 'Aucun mod distribué',
					onlyRunning: 'Seuls les mods de la partie en cours sont proposés au mod manager de bureau des joueurs : quand le serveur est arrêté, le manifeste public est vide. La map, elle, est transmise par Factorio à la connexion.',
					publish: 'Publier le lien du manager dans le matchmaking',
					publishDesc: 'Ajoute un tag et une ligne à la description de la partie publique, pour que l’app de bureau trouve le manager.',
					toGame: 'Rendre la partie publique',
					adds: 'Ajouté à server-settings.json :',
					licenses: 'Les mods à licence restrictive ne sont servis qu’après votre confirmation.',
					licensesLink: 'Voir le dépôt de mods'
				},
				links: {
					title: 'Liens donnés aux joueurs',
					subtitle: 'À partager sur votre Discord ou votre site',
					full: 'Lien complet',
					fullHint: 'Ouvre l’app de bureau, qui installe les mods de la partie en cours.',
					short: 'Lien court',
					shortHint: 'L’app interroge le serveur de jeu pour trouver le manager.',
					page: 'Page web',
					pageHint: 'Instructions pour les joueurs sans l’app (liste des mods, version du jeu).',
					wellKnown: 'Découverte automatique',
					manifest: 'Liste des mods (JSON)',
					manifestHint: 'Mods de la partie en cours, avec SHA1 et liens de téléchargement.',
					game: 'Adresse du jeu',
					gameHint: 'À saisir dans Factorio : Multijoueur › Se connecter à une adresse.'
				},
				check: {
					title: 'Vérifier l’accès depuis Internet',
					subtitle: 'Sonde externe simulée',
					run: 'Lancer la vérification',
					running: 'Vérification en cours…',
					empty: 'Aucune vérification lancée. Elle teste les adresses enregistrées comme le ferait un joueur.',
					savedOnly: 'La vérification porte sur les valeurs enregistrées, pas sur vos modifications en cours.',
					allOk: 'Tout est joignable',
					done: { one: 'Vérification terminée : {count} point à revoir', other: 'Vérification terminée : {count} points à revoir' },
					items: {
						wellKnown: {
							ok: 'Découverte depuis l’adresse du jeu',
							warn: 'Découverte depuis l’adresse du jeu : réponse lente',
							error: 'Découverte depuis l’adresse du jeu impossible',
							skipped: 'Découverte depuis l’adresse du jeu non testée'
						},
						publicUrl: {
							ok: 'URL publique joignable',
							warn: 'URL publique joignable avec des avertissements',
							error: 'URL publique injoignable',
							skipped: 'URL publique non testée'
						},
						https: {
							ok: 'Téléchargements chiffrés (HTTPS)',
							warn: 'Téléchargements en clair (HTTP)',
							error: 'Certificat HTTPS invalide',
							skipped: 'HTTPS non testé'
						},
						gameUdp: {
							ok: 'Port de jeu UDP ouvert',
							warn: 'Port de jeu UDP : réponse partielle',
							error: 'Port de jeu UDP fermé',
							skipped: 'Port de jeu non testé (serveur arrêté)'
						},
						matchmaking: {
							ok: 'Partie visible dans le matchmaking avec le lien du manager',
							warn: 'Partie publique sans lien vers le manager',
							error: 'Partie introuvable dans le matchmaking',
							skipped: 'Matchmaking non testé (partie privée)'
						},
						adminExposure: {
							ok: 'Interface d’administration non exposée directement',
							warn: 'Interface d’administration exposée derrière un proxy',
							error: 'Interface d’administration joignable depuis Internet',
							skipped: 'Exposition de l’administration non testée'
						}
					}
				}
			},
			discord: {
				saved: 'Notifications Discord enregistrées',
				removed: 'Webhook Discord retiré',
				testOk: 'Message de test envoyé (en {locale})',
				testRetry: 'Discord limite les envois : nouvel essai dans {seconds} s',
				testRetryShort: 'Nouvel essai dans {seconds} s',
				webhook: {
					title: 'Webhook',
					configured: 'Configuré',
					none: 'Aucun webhook',
					url: 'URL du webhook',
					newUrl: 'Nouvelle URL du webhook',
					urlHint: 'Paramètres du salon Discord → Intégrations → Webhooks → Copier l’URL. Elle n’est plus réaffichée ensuite.',
					change: 'Remplacer l’URL',
					remove: 'Retirer le webhook',
					removeTitle: 'Retirer le webhook Discord ?',
					removeText: 'Plus aucune notification ne sera envoyée. Les événements cochés sont conservés.',
					rules: {
						https: 'Commence par https://',
						host: 'Hôte Discord (discord.com, discordapp.com…)',
						userinfo: 'Ni identifiants ni port dans l’URL',
						path: 'Chemin /api/webhooks/<id>/<jeton>'
					}
				},
				language: {
					title: 'Langue des notifications',
					hint: 'Les messages sont rédigés par le serveur dans cette langue, indépendamment de la langue de l’interface.'
				},
				test: {
					title: 'Test',
					text: 'Envoie un message de test dans le salon pour vérifier le webhook.',
					button: 'Envoyer un message de test',
					saveFirst: 'Enregistrez la nouvelle URL avant de la tester.',
					noWebhook: 'Configurez un webhook pour pouvoir tester.',
					lastOk: 'Dernier test réussi {when}',
					lastFailed: 'Dernier test en échec {when}'
				},
				events: {
					title: 'Événements notifiés',
					subtitle: 'Choisissez ce qui est envoyé dans le salon',
					start: { label: 'Démarrage', desc: 'Partie et version que les joueurs doivent avoir.' },
					stop: { label: 'Arrêt', desc: 'Arrêt propre, avec l’auteur.' },
					crash: { label: 'Plantage', desc: 'Code de sortie et redémarrage automatique.' },
					updates: { label: 'Mises à jour proposées', desc: 'Résultat de la vérification nocturne.' },
					headless: { label: 'Nouveau headless', desc: 'Version téléchargée, en attente de bascule.' },
					mod_vanished: { label: 'Mod disparu du portail', desc: 'Le serveur le distribue en secours.' },
					backup_failed: { label: 'Sauvegarde planifiée en échec', desc: 'Disque plein, écriture impossible…' },
					backup_ok: { label: 'Sauvegarde planifiée réussie', desc: 'Chaque sauvegarde planifiée terminée.' },
					migration_done: { label: 'Migration terminée', desc: 'Passage d’une save à une nouvelle branche.' },
					players: { label: 'Joueurs', desc: 'Arrivées et départs (peut être bavard).' }
				},
				preview: {
					title: 'Aperçu des messages',
					subtitle: 'Tels que le serveur les enverra, en {locale}',
					sample: 'Exemple d’événement',
					disabled: 'Cet événement n’est pas coché : il ne sera pas envoyé.',
					safety: 'Les noms de joueurs et de saves sont échappés : aucune mention @everyone ne peut être déclenchée.'
				}
			},
			shutdown: {
				saved: 'Réglages d’arrêt et de planification enregistrés',
				stop: {
					title: 'Arrêt propre',
					subtitle: 'Le manager envoie SIGINT, attend la sauvegarde, puis tue le processus si le délai est dépassé',
					timeout: 'Délai d’arrêt propre',
					timeoutHint: 'Temps laissé au headless pour sauvegarder et quitter.',
					margin: 'Marge de sécurité',
					marginHint: 'Retirée du délai de l’hôte.'
				},
				host: {
					label: 'Délai accordé par l’hôte',
					sources: {
						stop_grace_period: 'Lu depuis Docker (stop_grace_period)',
						TimeoutStopSec: 'Lu depuis systemd (TimeoutStopSec)'
					},
					okBadge: 'Délais cohérents',
					tooShortBadge: 'Délai de l’hôte trop court',
					okText: 'L’hôte accorde {host} s, le manager a besoin de {needed} s au plus : la partie a le temps d’être sauvegardée.',
					tooShortTitle: 'Risque de perte de progression',
					tooShortText: 'L’hôte n’accorde que {host} s alors que le manager peut avoir besoin de {needed} s : lors d’un arrêt du conteneur, la partie risque d’être tuée avant la fin de la sauvegarde.',
					fitTimeout: 'Ramener l’arrêt propre à {seconds} s',
					fixText: {
						stop_grace_period: 'Ou allongez le délai dans votre fichier Compose ({seconds} s recommandées), puis recréez le conteneur :',
						TimeoutStopSec: 'Ou allongez le délai du service systemd ({seconds} s recommandées), puis rechargez systemd :'
					}
				},
				timeline: {
					timeout: 'Arrêt propre',
					host: 'Délai de l’hôte',
					legend: 'Besoin du manager : {needed} · Accordé par l’hôte : {host}'
				},
				defaults: {
					title: 'Valeurs proposées',
					subtitle: 'Préremplies dans les fenêtres Arrêter et Redémarrer',
					delay: 'Compte à rebours par défaut',
					delayHint: '0 = arrêt immédiat.',
					message: 'Message aux joueurs',
					messageHint: 'Laissez vide pour le message automatique, traduit dans la langue du serveur.',
					slashWarn: 'Le message commence par « / » : ce caractère sera retiré pour qu’il ne soit pas exécuté comme une commande.'
				},
				crash: {
					title: 'Après un plantage',
					autoRestart: 'Redémarrer automatiquement',
					autoRestartDesc: 'Relance la partie si le headless s’arrête sans qu’on le lui demande.',
					max: 'Tentatives au maximum',
					window: 'Sur une période de',
					summary: 'Au plus {max} redémarrages en {minutes} min ; au-delà, le serveur reste arrêté et une alerte est envoyée.',
					off: 'Après un plantage, le serveur reste arrêté jusqu’à une action manuelle.'
				},
				schedule: {
					title: 'Planification',
					nightly: 'Vérification nocturne',
					nightlyHint: 'Heure locale du serveur.',
					timezone: 'Fuseau horaire',
					note: 'La vérification nocturne ne fait que proposer : aucune mise à jour n’est appliquée sans vous. Les sauvegardes planifiées se règlent dans l’onglet Sauvegardes.',
					updatesLink: 'Mises à jour',
					backupsLink: 'Sauvegardes planifiées'
				}
			},
			saving: {
				saved: 'Réglages des sauvegardes enregistrés',
				autosave: {
					title: 'Sauvegardes automatiques de Factorio',
					subtitle: 'Autosaves natives, rangées avec la save qui tourne (server-settings.json)',
					interval: 'Intervalle d’autosave',
					intervalHint: '5 min par défaut : limite la perte en cas d’arrêt brutal.',
					intervalWarn: 'Avec {minutes} min entre deux sauvegardes, un plantage peut faire perdre beaucoup de progression.',
					slots: 'Emplacements d’autosave',
					slotsHint: 'Fichiers _autosave conservés en rotation.',
					rotation: 'Rotation de _autosave1.zip à _autosave{slots}.zip : environ {span} d’historique dans le dossier de chaque save.',
					overrides: 'Certaines saves surchargent ces valeurs (onglet Partie, « Surcharges par save »).'
				},
				writing: {
					title: 'Écriture des sauvegardes',
					subtitle: 'Comportement du serveur pendant une sauvegarde',
					onlyServer: 'Sauvegardes uniquement côté serveur',
					onlyServerDesc: 'Seul le serveur écrit les autosaves ; les jeux des joueurs connectés n’en créent pas.',
					onlyServerOff: 'Désactivé : chaque joueur connecté écrit aussi une autosave sur son disque à chaque intervalle.',
					nonBlocking: 'Sauvegarde non bloquante pour les joueurs',
					nonBlockingDesc: 'Le serveur sauvegarde dans un processus séparé : la partie continue pendant l’écriture au lieu de se figer.',
					experimental: 'Expérimental',
					linuxOnly: 'Linux uniquement',
					host: 'Hôte : Linux ({deploy})',
					notLinux: 'Indisponible : l’hôte du serveur n’est pas sous Linux.',
					nonBlockingWarn: 'Option expérimentale de Factorio : pendant l’écriture, la mémoire du jeu peut presque doubler ({ram} utilisés actuellement sur {total}). Désactivez-la si des sauvegardes échouent.'
				},
				scheduled: {
					title: 'Sauvegardes planifiées : réglages par défaut',
					subtitle: 'En plus des autosaves ; chaque save peut les modifier depuis son menu',
					enabled: 'Activer sur les nouvelles saves',
					enabledDesc: 'Les saves importées et les nouvelles parties reçoivent ce planning.',
					interval: 'Intervalle',
					intervalOption: { one: 'Toutes les heures', other: 'Toutes les {count} h' },
					retention: 'Rétention',
					retentionUnit: 'saves',
					retentionHint: 'Au-delà, les plus anciennes sont supprimées.',
					from: 'De',
					to: 'À',
					hoursHint: 'Heure du serveur ({tz}).',
					allDayHint: 'Même heure de début et de fin : toute la journée.',
					onlyIfActivity: 'Seulement si des joueurs sont venus',
					onlyIfActivityDesc: 'Le créneau est sauté si personne ne s’est connecté depuis la sauvegarde planifiée précédente.',
					slots: 'Créneaux par jour',
					slotsNone: 'Aucun créneau : vérifiez la plage horaire.',
					perDay: { one: '{count} sauvegarde par jour', other: '{count} sauvegardes par jour' },
					coverage: 'Historique conservé : environ {duration}.',
					where: 'Chaque sauvegarde planifiée est rangée dans le dossier de sa save, à côté des autosaves, sous le nom _scheduled-AAAAMMJJ-HHMM.zip.',
					perSave: 'Pour le planning d’une save précise (activer, désactiver, autre intervalle), ouvrez son menu dans l’écran Saves.',
					savesLink: 'Voir les saves',
					disabledNote: 'Les nouvelles saves n’auront pas de sauvegardes planifiées : seules les autosaves de Factorio les protègent.'
				},
				preview: {
					title: 'Aperçu',
					subtitle: 'Clés de server-settings.json au prochain démarrage'
				}
			},
			prefs: {
				language: {
					title: 'Langue de l’interface',
					hint: 'Enregistrée sur votre compte et retrouvée sur tous vos appareils.',
					saved: 'Interface en {locale}'
				},
				display: {
					title: 'Affichage',
					compact: 'Mode compact',
					compactDesc: 'Réduit les marges et la hauteur des lignes (réglage propre à ce navigateur).'
				},
				account: {
					title: 'Mon compte',
					passwordChangedAt: 'Mot de passe modifié',
					changePassword: 'Changer mon mot de passe',
					current: 'Mot de passe actuel',
					new: 'Nouveau mot de passe',
					confirm: 'Confirmer le nouveau mot de passe',
					submit: 'Changer le mot de passe',
					sessionsNote: 'Vos autres sessions seront fermées ; celle-ci reste ouverte.',
					passwordChanged: {
						zero: 'Mot de passe changé',
						one: 'Mot de passe changé, {count} autre session fermée',
						other: 'Mot de passe changé, {count} autres sessions fermées'
					}
				},
				sessions: {
					title: 'Mes sessions',
					subtitle: 'Navigateurs connectés à votre compte (7 jours glissants, 30 jours au plus)',
					device: 'Navigateur',
					ip: 'Adresse IP',
					lastSeen: 'Dernière activité',
					expires: 'Expire',
					current: 'Cette session',
					revoke: 'Fermer',
					revokeOthers: 'Fermer les autres sessions',
					revoked: 'Session {ip} fermée',
					revokedOthers: {
						zero: 'Aucune autre session ouverte',
						one: '{count} session fermée',
						other: '{count} sessions fermées'
					},
					empty: 'Aucune session'
				}
			}
		},
		accounts: {
			title: 'Comptes d’administration',
			description: 'Personnes qui peuvent se connecter à cette interface. Les joueurs n’ont pas de compte ici.',
			new: 'Nouveau compte',
			count: { one: '{count} compte', other: '{count} comptes' },
			owners: { one: '{count} propriétaire actif', other: '{count} propriétaires actifs' },
			you: 'vous',
			never: 'jamais',
			loadError: 'Impossible de charger les comptes',
			lastOwnerTip: 'Dernier propriétaire actif : il ne peut être ni supprimé, ni désactivé, ni rétrogradé.',
			lastOwnerAlert: '« {username} » est le seul propriétaire actif. Créez un second propriétaire pour ne pas perdre l’accès aux comptes et aux secrets.',
			forbidden: {
				title: 'Réservé au propriétaire',
				text: 'Votre rôle ({role}) ne permet pas de gérer les comptes d’administration.',
				ownAccount: 'Gérer mon mot de passe et mes sessions'
			},
			list: {
				title: 'Comptes',
				empty: 'Aucun compte ne correspond',
				emptyHint: 'Modifiez la recherche ou le filtre.'
			},
			filters: {
				label: 'Filtrer par état',
				all: 'Tous',
				active: 'Actifs',
				disabled: 'Désactivés',
				search: 'Rechercher un compte…',
				clear: 'Effacer les filtres'
			},
			columns: {
				locale: 'Langue',
				lastLogin: 'Dernière connexion',
				password: 'Mot de passe',
				sessions: 'Sessions'
			},
			menu: {
				label: 'Actions pour {username}',
				edit: 'Modifier le rôle ou la langue',
				reset: 'Réinitialiser le mot de passe',
				disable: 'Désactiver',
				disableSelf: 'Désactiver (impossible sur votre compte)',
				disableLastOwner: 'Désactiver (dernier propriétaire)',
				enable: 'Réactiver',
				delete: 'Supprimer',
				deleteSelf: 'Supprimer (impossible sur votre compte)',
				deleteLastOwner: 'Supprimer (dernier propriétaire)'
			},
			form: {
				createTitle: 'Nouveau compte d’administration',
				editTitle: 'Modifier « {username} »',
				usernameHint: '3 à 32 caractères : lettres, chiffres, point, tiret, tiret bas.',
				locale: 'Langue',
				localeHint: 'Langue de l’interface à la première connexion.',
				ownerWarn: 'Un propriétaire a tous les droits, y compris sur les comptes et les secrets (identifiants factorio.com, webhook Discord).',
				selfDemote: 'Vous allez perdre l’accès à cet écran et aux secrets dès l’enregistrement.',
				generate: 'Générer',
				generatedNote: 'Le mot de passe généré sera affiché une seule fois après la création.',
				passwordNote: 'Transmettez-le à la personne par un canal sûr ; elle pourra le changer dans Paramètres.',
				create: 'Créer le compte'
			},
			confirm: {
				reset: {
					title: 'Réinitialiser le mot de passe de « {username} » ?',
					message: {
						zero: 'Un nouveau mot de passe sera généré et affiché une seule fois.',
						one: 'Un nouveau mot de passe sera généré et affiché une seule fois. Sa session ouverte sera fermée.',
						other: 'Un nouveau mot de passe sera généré et affiché une seule fois. Ses {count} sessions ouvertes seront fermées.'
					},
					button: 'Réinitialiser'
				},
				disable: {
					title: 'Désactiver « {username} » ?',
					message: {
						zero: 'Le compte ne pourra plus se connecter. Vous pourrez le réactiver à tout moment.',
						one: 'Le compte ne pourra plus se connecter et sa session ouverte sera fermée. Vous pourrez le réactiver à tout moment.',
						other: 'Le compte ne pourra plus se connecter et ses {count} sessions ouvertes seront fermées. Vous pourrez le réactiver à tout moment.'
					},
					button: 'Désactiver'
				},
				delete: {
					title: 'Supprimer « {username} » ?',
					message: 'Le compte et ses sessions seront supprimés. Le journal des actions garde son nom. Préférez la désactivation si la personne peut revenir.',
					button: 'Supprimer le compte'
				}
			},
			reveal: {
				title: 'Mot de passe de « {username} »',
				created: 'Le compte « {username} » est créé. Voici son mot de passe :',
				reset: 'Voici le nouveau mot de passe de « {username} » :',
				once: 'Il ne sera plus jamais affiché. Copiez-le maintenant et transmettez-le par un canal sûr.',
				revoked: {
					zero: 'Aucune session n’était ouverte.',
					one: '{count} session a été fermée.',
					other: '{count} sessions ont été fermées.'
				},
				done: 'J’ai noté le mot de passe'
			},
			toasts: {
				created: 'Compte « {username} » créé ({role})',
				updated: 'Compte « {username} » modifié',
				selfDemoted: 'Vous êtes désormais {role} : vous n’avez plus accès aux comptes.',
				disabled: {
					zero: 'Compte « {username} » désactivé',
					one: 'Compte « {username} » désactivé, {count} session fermée',
					other: 'Compte « {username} » désactivé, {count} sessions fermées'
				},
				enabled: 'Compte « {username} » réactivé',
				deleted: 'Compte « {username} » supprimé'
			},
			sessions: {
				title: 'Sessions ouvertes',
				subtitle: 'Tous les comptes ; fermer une session déconnecte ce navigateur',
				opened: 'Ouverte le',
				revoked: 'Session de {username} ({ip}) fermée',
				empty: 'Aucune session ouverte'
			},
			roles: {
				title: 'Rôles et droits',
				subtitle: 'Appliqués par le serveur à chaque requête',
				permission: 'Droit',
				permissions: {
					'server.control': 'Démarrer, arrêter, redémarrer',
					'console.basic': 'Console : commandes autorisées (chat, /players, /kick…)',
					'players.manage': 'Whitelist, bannissements, expulsions',
					'console.all': 'Console : toutes les commandes',
					'console.lua': 'Commandes Lua (désactivent les succès)',
					'players.admins': 'Admins en jeu (/promote, /demote)',
					'game.manage': 'Saves, modpacks, mods, headless, sauvegardes planifiées',
					'settings.manage': 'Paramètres (hors secrets)',
					secrets: 'Secrets : identifiants, webhook, mot de passe de jeu',
					accounts: 'Comptes d’administration'
				}
			},
			activity: {
				title: 'Activité des comptes',
				empty: 'Aucune activité récente',
				anonymous: 'inconnu',
				actions: {
					auth_login: '{account} s’est connecté',
					auth_login_failed: 'Échec de connexion pour « {username} »',
					auth_logout: '{account} s’est déconnecté',
					auth_revoke: '{account} a fermé une session de {target}',
					auth_password_changed: '{account} a changé son mot de passe',
					setup_completed: '{account} a terminé le setup initial',
					account_create: '{account} a créé le compte {target} ({role})',
					account_update: '{account} a modifié le compte {target}',
					account_disable: '{account} a désactivé le compte {target}',
					account_enable: '{account} a réactivé le compte {target}',
					account_delete: '{account} a supprimé le compte {target}',
					account_reset_password: '{account} a réinitialisé le mot de passe de {target}'
				}
			}
		},
		password: {
			rule: '{min} caractères au minimum.',
			missing: { one: 'encore {count} caractère', other: 'encore {count} caractères' },
			length: { one: '{count} caractère', other: '{count} caractères' },
			strength: {
				weak: 'Trop court',
				fair: 'Moyen',
				good: 'Bon',
				strong: 'Solide'
			}
		},
		errors: {
			auth: {
				forbidden: 'Votre rôle ne permet pas cette action',
				wrong_password: 'Mot de passe actuel incorrect'
			},
			settings: {
				name_required: 'Le nom du serveur est obligatoire',
				public_needs_credentials: 'Une partie publique demande des identifiants factorio.com'
			},
			credentials: {
				username_required: 'L’identifiant factorio.com est obligatoire',
				secret_required: 'Ce champ est obligatoire',
				token_format: 'Un token factorio.com compte 30 caractères hexadécimaux',
				token_rejected: 'factorio.com a refusé ce token pour « {username} »',
				rejected: 'factorio.com a refusé l’identifiant ou le mot de passe de « {username} »',
				not_configured: 'Aucun identifiant n’est configuré'
			},
			discord: {
				url_invalid: 'Ce n’est pas une URL valide',
				url_scheme: 'L’URL doit commencer par https://',
				url_userinfo: 'L’URL ne doit pas contenir d’identifiants',
				url_port: 'L’URL ne doit pas préciser de port',
				url_host: 'L’hôte doit être discord.com ou discordapp.com',
				url_path: 'Le chemin doit être /api/webhooks/<id>/<jeton>',
				not_configured: 'Aucun webhook Discord n’est configuré'
			},
			network: {
				url_invalid: 'URL invalide : http:// ou https:// suivi d’un nom de domaine',
				url_path: 'L’URL publique ne doit contenir ni chemin, ni paramètres, ni ancre',
				acme_needs_domain: 'Indiquez au moins un domaine',
				acme_needs_email: 'Adresse e-mail invalide',
				files_need_paths: 'Indiquez le chemin du fichier',
				matchmaking_needs_public: 'La publication dans le matchmaking demande une partie publique (onglet Partie).'
			},
			shutdown: {
				time_invalid: 'Heure invalide (HH:MM)'
			},
			saving: {
				non_blocking_linux: 'La sauvegarde non bloquante n’est disponible que sous Linux',
				time_invalid: 'Heure invalide (HH:MM)',
				interval_invalid: 'Intervalle non pris en charge',
				retention_invalid: 'Entre 1 et 100 sauvegardes conservées'
			},
			account: {
				not_found: 'Ce compte n’existe plus',
				username_invalid: '3 à 32 caractères : lettres, chiffres, point, tiret, tiret bas',
				username_taken: 'L’identifiant « {username} » est déjà pris',
				last_owner: 'Impossible : c’est le dernier propriétaire actif',
				self: 'Impossible sur votre propre compte'
			},
			password: {
				too_short: '{min} caractères au minimum',
				same: 'Le nouveau mot de passe doit être différent de l’actuel',
				mismatch: 'Les deux mots de passe ne correspondent pas'
			},
			session: {
				current: 'Impossible de fermer la session en cours : déconnectez-vous',
				not_found: 'Cette session est déjà fermée'
			}
		}
	},
	en: {
		settings: {
			title: 'Settings',
			description: 'Game server settings, saves, factorio.com credentials, public access, Discord notifications and shutdowns.',
			readOnlyBadge: 'Read only',
			readOnly: 'Your role ({role}) can view the settings but not change them. The “Interface and account” tab stays editable.',
			loadError: 'Could not load the settings',
			ownerOnly: 'Owner only',
			updatedBy: '{when} by {by}',
			tagRemove: 'Remove “{tag}”',
			tabs: {
				game: 'Game',
				credentials: 'Credentials',
				network: 'Access and distribution',
				discord: 'Discord',
				shutdown: 'Shutdown and schedule',
				saving: 'Saves',
				prefs: 'Interface and account'
			},
			locales: {
				fr: 'Français',
				en: 'English'
			},
			units: {
				min: 'min',
				s: 's',
				kbps: 'KiB/s',
				seconds: '{n} s'
			},
			saveBar: {
				clean: 'Everything is saved',
				invalid: 'Fix the fields in error',
				nextStart: 'Takes effect at the next server start.'
			},
			game: {
				saved: 'Game settings saved',
				name: 'Server name',
				descriptionField: 'Description',
				descriptionHint: 'Shown in the public game browser.',
				tags: 'Tags',
				tagsPlaceholder: 'Add a tag…',
				tagsHint: 'Enter or comma to add, 20 at most.',
				identity: {
					title: 'Identity',
					subtitle: 'Default server-settings.json values, overridden per save'
				},
				access: {
					title: 'Visibility and access',
					public: 'Public game',
					publicDesc: 'Listed in the Factorio game browser (needs a factorio.com account).',
					publicAs: 'Published with the factorio.com account “{username}”.',
					credsLink: 'Set up credentials',
					lan: 'Visible on the local network',
					lanDesc: 'Players on the same network see the game without typing an address.',
					verification: 'Verify player accounts',
					verificationDesc: 'Only players with a valid factorio.com account can join.',
					maxPlayers: 'Maximum players',
					afk: 'Kick idle players after',
					upload: 'Maximum upload rate',
					zeroUnlimited: '0 = unlimited',
					zeroNever: '0 = never'
				},
				password: {
					label: 'Game password',
					set: 'Set',
					notSet: 'None',
					define: 'Set',
					change: 'Change',
					dialogTitle: 'Game password',
					dialogText: 'Players will have to type it to join the game. It is never shown again once saved.',
					field: 'New password',
					saved: 'Game password saved',
					removed: 'Game password removed',
					removeTitle: 'Remove the game password?',
					removeText: 'Any player who knows the address will be able to join (unless the whitelist is on).'
				},
				saving: {
					title: 'Pause',
					moved: 'Autosaves and scheduled saves are set in the Saves tab.',
					movedLink: 'Saves tab',
					autoPause: 'Pause when nobody is online',
					autoPauseDesc: 'The game does not run empty (and UPS show 0).',
					adminsPause: 'Only admins can pause',
					adminsPauseDesc: 'Other players cannot freeze the game.'
				},
				commands: {
					title: 'In-game commands',
					allow: 'Allowed commands',
					options: {
						'admins-only': 'Admins only',
						true: 'All players',
						false: 'Nobody'
					},
					hints: {
						'admins-only': 'Only in-game admins can use /c and admin commands.',
						true: 'Any player can run Lua with /c.',
						false: 'No Lua commands, not even for in-game admins.'
					},
					warnTrue: 'Any player will be able to run Lua, change the game and disable achievements.',
					note: 'The manager console (RCON) is not affected: its rights depend on the account role.'
				},
				overrides: {
					title: 'Per-save overrides',
					subtitle: 'These saves replace some of the values above',
					none: 'No save overrides the global settings.'
				},
				preview: {
					title: 'server-settings.json preview',
					subtitle: 'File written at the next start (secrets masked)'
				}
			},
			credentials: {
				introTitle: 'factorio.com accounts',
				intro: 'These credentials are used to download mods from the portal and to publish the game. They are stored encrypted and never shown again: you can only replace or clear them.',
				readOnly: 'Only the owner can change credentials. You can check that they work.',
				envNote: 'Under Docker, the FMM_FACTORIO__USERNAME and FMM_FACTORIO__TOKEN variables, when set, override the values entered here.',
				saved: 'Credentials for “{username}” saved',
				verified: 'factorio.com accepted the credentials for “{username}”',
				verifyFailed: 'Check failed',
				portal: {
					title: 'Mod portal',
					subtitle: 'mods.factorio.com',
					usage: 'Downloading the mods of saves and modpacks, nightly update check.',
					missing: 'Without credentials the server cannot download any mod from the portal: only zips from the repository can be used.'
				},
				game: {
					title: 'Public game',
					subtitle: 'factorio.com matchmaking',
					usage: 'Only needed for the game to appear in the public game browser.',
					missing: 'Not set up: the game cannot be public (it can still be joined by address).',
					same: 'Use the portal account',
					sameDesc: 'Reuses the credentials of “{username}”, without typing them twice.',
					sameNeedsPortal: 'Set up the portal credentials first.',
					sameActive: 'The public game uses the portal account “{username}”.',
					sameOn: 'The public game now uses the portal account',
					sameOff: 'The public game no longer uses the portal account'
				},
				status: {
					configured: 'Set up',
					notConfigured: 'Not set up',
					verifyError: 'Rejected by factorio.com',
					never: 'Never checked'
				},
				fields: {
					mode: 'Method',
					username: 'factorio.com username',
					secret: 'Secret',
					secretHint: 'stored encrypted, never shown again',
					tokenObtained: 'Token obtained',
					tokenObtainedHint: 'Renewed automatically with the stored password.',
					lastCheck: 'Last check',
					updated: 'Updated'
				},
				modes: {
					token: 'Token',
					password: 'Username and password'
				},
				modeHint: {
					token: 'The token is on factorio.com, “Profile” page. The account password is never sent to the server.',
					password: 'The server asks factorio.com for a token with this password, then keeps the password encrypted to renew the token if it expires.'
				},
				actions: {
					verify: 'Check',
					configure: 'Set up',
					edit: 'Replace',
					clear: 'Clear'
				},
				form: {
					title: 'Credentials: {target}',
					usernameHint: 'Username or email address of the factorio.com account.',
					token: 'Token',
					tokenHint: '30 hexadecimal characters.',
					passwordHint: 'Used to obtain the token, then stored encrypted.',
					storage: 'Once saved, the secret can no longer be read from the interface or the API.',
					demo: 'Mockup: the username “{username}” is rejected by factorio.com, to show the error case.',
					submit: 'Check and save',
					steps: {
						connecting: 'Connecting to factorio.com…',
						checking: 'Checking the credentials…',
						encrypting: 'Encrypting and saving…'
					}
				},
				clear: {
					title: 'Clear the credentials: {target}?',
					portal: 'The server will no longer be able to download mods from the portal or check for updates. If the public game uses this account, it will become private again.',
					game: 'The game will no longer be able to be public; it can still be joined by address.',
					done: 'Credentials cleared',
					publicDisabled: 'The game is no longer public: no factorio.com account is set up.'
				}
			},
			network: {
				saved: 'Access and distribution saved',
				restartTitle: 'Manager restart required',
				restartRequired: 'Listeners or HTTPS changed: they will apply at the next restart of the manager (not of the game server).',
				sources: {
					ui: 'Interface',
					config: 'config.toml',
					env: 'Env. variable'
				},
				url: {
					title: 'Public URL',
					publicUrl: 'Manager public URL',
					publicUrlHint: 'Address given to players to download mods (fmm://join link). No path.',
					httpTitle: 'HTTP URL',
					httpText: 'Players download mods unencrypted and admin sign-in from outside is refused. Enable HTTPS or put the manager behind an HTTPS proxy.',
					httpsOk: 'Player downloads are encrypted.',
					gameHost: 'Game server address',
					gameHostHint: 'Name or IP players type in Factorio.',
					gamePort: 'UDP port',
					gamePortHint: 'Set in config.toml.'
				},
				tls: {
					title: 'HTTPS',
					modes: {
						off: 'Proxy or none',
						acme: 'Let’s Encrypt',
						files: 'Own certificate'
					},
					hints: {
						off: 'The manager speaks HTTP. Recommended: an HTTPS proxy (Caddy, nginx, Traefik) in front of port 8080.',
						acme: 'The manager obtains and renews a Let’s Encrypt certificate by itself.',
						files: 'The manager uses your PEM files and reloads them when they change.'
					},
					domains: 'Domains',
					domainsHint: 'Must point to this server.',
					email: 'Let’s Encrypt contact address',
					emailHint: 'Receives expiry warnings.',
					listen: 'HTTPS listener',
					listenHint: 'Address and port of the HTTPS port.',
					acmePort: 'Port 443 (or the one given) must be reachable from the Internet for validation.',
					cert: 'Certificate (full chain)',
					key: 'Private key',
					reload: 'Files are reloaded automatically when renewed, without a restart.',
					trustedProxies: 'Trusted proxies',
					trustedHint: 'Addresses or CIDR networks whose X-Forwarded-For header is honoured.'
				},
				listeners: {
					title: 'Listeners',
					subtitle: 'The admin interface and public content are served separately',
					name: 'Listener',
					address: 'Address',
					serves: 'Serves',
					source: 'Set by',
					kinds: {
						public: 'Public',
						admin: 'Administration',
						tls: 'HTTPS'
					},
					servesText: {
						public: 'Mod manifest, downloads, /join page, /.well-known',
						admin: 'This interface and the /api/v1 API',
						tls: 'Public and administration, encrypted'
					},
					insecure: 'HTTP administration allowed outside the local network',
					insecureDesc: 'Forced by the Docker configuration (FMM_HTTP__ALLOW_INSECURE_ADMIN). Can only be changed in the deployment file.'
				},
				distribution: {
					title: 'Mod distribution to players',
					distributedNow: 'Mods distributed: {save}',
					notDistributed: 'No mods distributed',
					onlyRunning: 'Only the running game’s mods are offered to the players’ desktop mod manager: when the server is stopped, the public manifest is empty. The map itself is sent by Factorio when players connect.',
					publish: 'Publish the manager link in matchmaking',
					publishDesc: 'Adds a tag and a description line to the public game, so the desktop app can find the manager.',
					toGame: 'Make the game public',
					adds: 'Added to server-settings.json:',
					licenses: 'Mods with a restrictive licence are only served after your confirmation.',
					licensesLink: 'See the mod repository'
				},
				links: {
					title: 'Links for players',
					subtitle: 'To share on your Discord or website',
					full: 'Full link',
					fullHint: 'Opens the desktop app, which installs the mods of the running game.',
					short: 'Short link',
					shortHint: 'The app asks the game server where the manager is.',
					page: 'Web page',
					pageHint: 'Instructions for players without the app (mod list, game version).',
					wellKnown: 'Automatic discovery',
					manifest: 'Mod list (JSON)',
					manifestHint: 'Mods of the running game, with SHA1 and download links.',
					game: 'Game address',
					gameHint: 'Enter it in Factorio: Multiplayer › Connect to address.'
				},
				check: {
					title: 'Check access from the Internet',
					subtitle: 'Simulated external probe',
					run: 'Run the check',
					running: 'Checking…',
					empty: 'No check run yet. It tests the saved addresses the way a player would.',
					savedOnly: 'The check uses the saved values, not your pending changes.',
					allOk: 'Everything is reachable',
					done: { one: 'Check finished: {count} item to review', other: 'Check finished: {count} items to review' },
					items: {
						wellKnown: {
							ok: 'Discovery from the game address',
							warn: 'Discovery from the game address: slow response',
							error: 'Discovery from the game address failed',
							skipped: 'Discovery from the game address not tested'
						},
						publicUrl: {
							ok: 'Public URL reachable',
							warn: 'Public URL reachable with warnings',
							error: 'Public URL unreachable',
							skipped: 'Public URL not tested'
						},
						https: {
							ok: 'Encrypted downloads (HTTPS)',
							warn: 'Unencrypted downloads (HTTP)',
							error: 'Invalid HTTPS certificate',
							skipped: 'HTTPS not tested'
						},
						gameUdp: {
							ok: 'UDP game port open',
							warn: 'UDP game port: partial response',
							error: 'UDP game port closed',
							skipped: 'Game port not tested (server stopped)'
						},
						matchmaking: {
							ok: 'Game listed in matchmaking with the manager link',
							warn: 'Public game without a link to the manager',
							error: 'Game not found in matchmaking',
							skipped: 'Matchmaking not tested (private game)'
						},
						adminExposure: {
							ok: 'Admin interface not directly exposed',
							warn: 'Admin interface exposed behind a proxy',
							error: 'Admin interface reachable from the Internet',
							skipped: 'Admin exposure not tested'
						}
					}
				}
			},
			discord: {
				saved: 'Discord notifications saved',
				removed: 'Discord webhook removed',
				testOk: 'Test message sent (in {locale})',
				testRetry: 'Discord is rate limiting: retrying in {seconds} s',
				testRetryShort: 'Retrying in {seconds} s',
				webhook: {
					title: 'Webhook',
					configured: 'Set up',
					none: 'No webhook',
					url: 'Webhook URL',
					newUrl: 'New webhook URL',
					urlHint: 'Discord channel settings → Integrations → Webhooks → Copy URL. It is not shown again afterwards.',
					change: 'Replace the URL',
					remove: 'Remove the webhook',
					removeTitle: 'Remove the Discord webhook?',
					removeText: 'No notification will be sent any more. The ticked events are kept.',
					rules: {
						https: 'Starts with https://',
						host: 'Discord host (discord.com, discordapp.com…)',
						userinfo: 'No credentials or port in the URL',
						path: 'Path /api/webhooks/<id>/<token>'
					}
				},
				language: {
					title: 'Notification language',
					hint: 'Messages are written by the server in this language, regardless of the interface language.'
				},
				test: {
					title: 'Test',
					text: 'Sends a test message to the channel to check the webhook.',
					button: 'Send a test message',
					saveFirst: 'Save the new URL before testing it.',
					noWebhook: 'Set up a webhook to be able to test.',
					lastOk: 'Last test succeeded {when}',
					lastFailed: 'Last test failed {when}'
				},
				events: {
					title: 'Notified events',
					subtitle: 'Choose what is sent to the channel',
					start: { label: 'Start', desc: 'Game and the version players need.' },
					stop: { label: 'Stop', desc: 'Clean stop, with who did it.' },
					crash: { label: 'Crash', desc: 'Exit code and automatic restart.' },
					updates: { label: 'Updates proposed', desc: 'Result of the nightly check.' },
					headless: { label: 'New headless', desc: 'Version downloaded, waiting to switch.' },
					mod_vanished: { label: 'Mod gone from the portal', desc: 'The server distributes it as a fallback.' },
					backup_failed: { label: 'Scheduled save failed', desc: 'Disk full, write error…' },
					backup_ok: { label: 'Scheduled save succeeded', desc: 'Every completed scheduled save.' },
					migration_done: { label: 'Migration completed', desc: 'A save moved to a new branch.' },
					players: { label: 'Players', desc: 'Joins and leaves (can be chatty).' }
				},
				preview: {
					title: 'Message preview',
					subtitle: 'As the server will send them, in {locale}',
					sample: 'Sample event',
					disabled: 'This event is not ticked: it will not be sent.',
					safety: 'Player and save names are escaped: no @everyone mention can be triggered.'
				}
			},
			shutdown: {
				saved: 'Shutdown and schedule settings saved',
				stop: {
					title: 'Clean shutdown',
					subtitle: 'The manager sends SIGINT, waits for the save, then kills the process if the timeout is exceeded',
					timeout: 'Clean shutdown timeout',
					timeoutHint: 'Time given to the headless to save and quit.',
					margin: 'Safety margin',
					marginHint: 'Subtracted from the host timeout.'
				},
				host: {
					label: 'Timeout granted by the host',
					sources: {
						stop_grace_period: 'Read from Docker (stop_grace_period)',
						TimeoutStopSec: 'Read from systemd (TimeoutStopSec)'
					},
					okBadge: 'Timeouts consistent',
					tooShortBadge: 'Host timeout too short',
					okText: 'The host grants {host} s, the manager needs {needed} s at most: the game has time to be saved.',
					tooShortTitle: 'Risk of losing progress',
					tooShortText: 'The host only grants {host} s while the manager may need {needed} s: when the container stops, the game may be killed before the save finishes.',
					fitTimeout: 'Lower the clean shutdown to {seconds} s',
					fixText: {
						stop_grace_period: 'Or raise the timeout in your Compose file ({seconds} s recommended), then recreate the container:',
						TimeoutStopSec: 'Or raise the systemd service timeout ({seconds} s recommended), then reload systemd:'
					}
				},
				timeline: {
					timeout: 'Clean shutdown',
					host: 'Host timeout',
					legend: 'Manager needs: {needed} · Granted by the host: {host}'
				},
				defaults: {
					title: 'Suggested values',
					subtitle: 'Prefilled in the Stop and Restart dialogs',
					delay: 'Default countdown',
					delayHint: '0 = stop immediately.',
					message: 'Message to players',
					messageHint: 'Leave empty for the automatic message, translated into the server language.',
					slashWarn: 'The message starts with “/”: this character will be removed so it is not run as a command.'
				},
				crash: {
					title: 'After a crash',
					autoRestart: 'Restart automatically',
					autoRestartDesc: 'Restarts the game if the headless stops without being asked to.',
					max: 'Maximum attempts',
					window: 'Within',
					summary: 'At most {max} restarts in {minutes} min; beyond that the server stays stopped and an alert is sent.',
					off: 'After a crash, the server stays stopped until someone acts.'
				},
				schedule: {
					title: 'Schedule',
					nightly: 'Nightly check',
					nightlyHint: 'Server local time.',
					timezone: 'Time zone',
					note: 'The nightly check only proposes: no update is applied without you. Scheduled saves are set in the Saves tab.',
					updatesLink: 'Updates',
					backupsLink: 'Scheduled saves'
				}
			},
			saving: {
				saved: 'Save settings saved',
				autosave: {
					title: 'Factorio autosaves',
					subtitle: 'Native autosaves, stored with the running save (server-settings.json)',
					interval: 'Autosave interval',
					intervalHint: '5 min by default: limits the loss after a hard stop.',
					intervalWarn: 'With {minutes} min between saves, a crash can lose a lot of progress.',
					slots: 'Autosave slots',
					slotsHint: '_autosave files kept in rotation.',
					rotation: 'Rotation from _autosave1.zip to _autosave{slots}.zip: about {span} of history in each save’s folder.',
					overrides: 'Some saves override these values (Game tab, “Per-save overrides”).'
				},
				writing: {
					title: 'Writing saves',
					subtitle: 'How the server behaves while saving',
					onlyServer: 'Autosave only on the server',
					onlyServerDesc: 'Only the server writes autosaves; the games of connected players do not create any.',
					onlyServerOff: 'Off: every connected player also writes an autosave to their own disk at each interval.',
					nonBlocking: 'Non-blocking saving for players',
					nonBlockingDesc: 'The server saves in a separate process: the game keeps running while the file is written instead of freezing.',
					experimental: 'Experimental',
					linuxOnly: 'Linux only',
					host: 'Host: Linux ({deploy})',
					notLinux: 'Unavailable: the server host does not run Linux.',
					nonBlockingWarn: 'Experimental Factorio option: while writing, the game’s memory can almost double ({ram} used now out of {total}). Turn it off if saves fail.'
				},
				scheduled: {
					title: 'Scheduled saves: defaults',
					subtitle: 'On top of autosaves; each save can change them from its menu',
					enabled: 'Enable on new saves',
					enabledDesc: 'Imported saves and new games get this schedule.',
					interval: 'Interval',
					intervalOption: { one: 'Every hour', other: 'Every {count} h' },
					retention: 'Retention',
					retentionUnit: 'saves',
					retentionHint: 'Older ones are deleted beyond that.',
					from: 'From',
					to: 'To',
					hoursHint: 'Server time ({tz}).',
					allDayHint: 'Same start and end time: all day.',
					onlyIfActivity: 'Only if players came by',
					onlyIfActivityDesc: 'The slot is skipped if nobody connected since the previous scheduled save.',
					slots: 'Slots per day',
					slotsNone: 'No slot: check the time range.',
					perDay: { one: '{count} save per day', other: '{count} saves per day' },
					coverage: 'History kept: about {duration}.',
					where: 'Each scheduled save is stored in its save’s folder, next to the autosaves, as _scheduled-YYYYMMDD-HHMM.zip.',
					perSave: 'For a specific save’s schedule (enable, disable, other interval), open its menu in the Saves screen.',
					savesLink: 'View saves',
					disabledNote: 'New saves will have no scheduled saves: only Factorio’s autosaves protect them.'
				},
				preview: {
					title: 'Preview',
					subtitle: 'server-settings.json keys at the next start'
				}
			},
			prefs: {
				language: {
					title: 'Interface language',
					hint: 'Saved on your account and used on all your devices.',
					saved: 'Interface in {locale}'
				},
				display: {
					title: 'Display',
					compact: 'Compact mode',
					compactDesc: 'Reduces margins and row height (stored in this browser only).'
				},
				account: {
					title: 'My account',
					passwordChangedAt: 'Password changed',
					changePassword: 'Change my password',
					current: 'Current password',
					new: 'New password',
					confirm: 'Confirm the new password',
					submit: 'Change the password',
					sessionsNote: 'Your other sessions will be closed; this one stays open.',
					passwordChanged: {
						zero: 'Password changed',
						one: 'Password changed, {count} other session closed',
						other: 'Password changed, {count} other sessions closed'
					}
				},
				sessions: {
					title: 'My sessions',
					subtitle: 'Browsers signed in to your account (7 days sliding, 30 days at most)',
					device: 'Browser',
					ip: 'IP address',
					lastSeen: 'Last activity',
					expires: 'Expires',
					current: 'This session',
					revoke: 'Close',
					revokeOthers: 'Close other sessions',
					revoked: 'Session {ip} closed',
					revokedOthers: {
						zero: 'No other session open',
						one: '{count} session closed',
						other: '{count} sessions closed'
					},
					empty: 'No sessions'
				}
			}
		},
		accounts: {
			title: 'Admin accounts',
			description: 'People who can sign in to this interface. Players have no account here.',
			new: 'New account',
			count: { one: '{count} account', other: '{count} accounts' },
			owners: { one: '{count} active owner', other: '{count} active owners' },
			you: 'you',
			never: 'never',
			loadError: 'Could not load the accounts',
			lastOwnerTip: 'Last active owner: cannot be deleted, disabled or demoted.',
			lastOwnerAlert: '“{username}” is the only active owner. Create a second owner so you do not lose access to accounts and secrets.',
			forbidden: {
				title: 'Owner only',
				text: 'Your role ({role}) cannot manage admin accounts.',
				ownAccount: 'Manage my password and sessions'
			},
			list: {
				title: 'Accounts',
				empty: 'No matching account',
				emptyHint: 'Change the search or the filter.'
			},
			filters: {
				label: 'Filter by state',
				all: 'All',
				active: 'Active',
				disabled: 'Disabled',
				search: 'Search an account…',
				clear: 'Clear filters'
			},
			columns: {
				locale: 'Language',
				lastLogin: 'Last sign-in',
				password: 'Password',
				sessions: 'Sessions'
			},
			menu: {
				label: 'Actions for {username}',
				edit: 'Change role or language',
				reset: 'Reset password',
				disable: 'Disable',
				disableSelf: 'Disable (not possible on your account)',
				disableLastOwner: 'Disable (last owner)',
				enable: 'Re-enable',
				delete: 'Delete',
				deleteSelf: 'Delete (not possible on your account)',
				deleteLastOwner: 'Delete (last owner)'
			},
			form: {
				createTitle: 'New admin account',
				editTitle: 'Edit “{username}”',
				usernameHint: '3 to 32 characters: letters, digits, dot, hyphen, underscore.',
				locale: 'Language',
				localeHint: 'Interface language at the first sign-in.',
				ownerWarn: 'An owner has every right, including over accounts and secrets (factorio.com credentials, Discord webhook).',
				selfDemote: 'You will lose access to this screen and to secrets as soon as you save.',
				generate: 'Generate',
				generatedNote: 'The generated password will be shown once after creation.',
				passwordNote: 'Send it to the person over a safe channel; they can change it in Settings.',
				create: 'Create the account'
			},
			confirm: {
				reset: {
					title: 'Reset the password of “{username}”?',
					message: {
						zero: 'A new password will be generated and shown once.',
						one: 'A new password will be generated and shown once. Their open session will be closed.',
						other: 'A new password will be generated and shown once. Their {count} open sessions will be closed.'
					},
					button: 'Reset'
				},
				disable: {
					title: 'Disable “{username}”?',
					message: {
						zero: 'The account will no longer be able to sign in. You can re-enable it at any time.',
						one: 'The account will no longer be able to sign in and its open session will be closed. You can re-enable it at any time.',
						other: 'The account will no longer be able to sign in and its {count} open sessions will be closed. You can re-enable it at any time.'
					},
					button: 'Disable'
				},
				delete: {
					title: 'Delete “{username}”?',
					message: 'The account and its sessions will be deleted. The audit log keeps its name. Prefer disabling if the person may come back.',
					button: 'Delete the account'
				}
			},
			reveal: {
				title: 'Password of “{username}”',
				created: 'The account “{username}” is created. Here is its password:',
				reset: 'Here is the new password of “{username}”:',
				once: 'It will never be shown again. Copy it now and send it over a safe channel.',
				revoked: {
					zero: 'No session was open.',
					one: '{count} session was closed.',
					other: '{count} sessions were closed.'
				},
				done: 'I have noted the password'
			},
			toasts: {
				created: 'Account “{username}” created ({role})',
				updated: 'Account “{username}” updated',
				selfDemoted: 'You are now {role}: you no longer have access to accounts.',
				disabled: {
					zero: 'Account “{username}” disabled',
					one: 'Account “{username}” disabled, {count} session closed',
					other: 'Account “{username}” disabled, {count} sessions closed'
				},
				enabled: 'Account “{username}” re-enabled',
				deleted: 'Account “{username}” deleted'
			},
			sessions: {
				title: 'Open sessions',
				subtitle: 'All accounts; closing a session signs that browser out',
				opened: 'Opened',
				revoked: 'Session of {username} ({ip}) closed',
				empty: 'No open session'
			},
			roles: {
				title: 'Roles and rights',
				subtitle: 'Enforced by the server on every request',
				permission: 'Right',
				permissions: {
					'server.control': 'Start, stop, restart',
					'console.basic': 'Console: allowed commands (chat, /players, /kick…)',
					'players.manage': 'Whitelist, bans, kicks',
					'console.all': 'Console: all commands',
					'console.lua': 'Lua commands (disable achievements)',
					'players.admins': 'In-game admins (/promote, /demote)',
					'game.manage': 'Saves, modpacks, mods, headless, scheduled saves',
					'settings.manage': 'Settings (except secrets)',
					secrets: 'Secrets: credentials, webhook, game password',
					accounts: 'Admin accounts'
				}
			},
			activity: {
				title: 'Account activity',
				empty: 'No recent activity',
				anonymous: 'unknown',
				actions: {
					auth_login: '{account} signed in',
					auth_login_failed: 'Failed sign-in for “{username}”',
					auth_logout: '{account} signed out',
					auth_revoke: '{account} closed a session of {target}',
					auth_password_changed: '{account} changed their password',
					setup_completed: '{account} completed the initial setup',
					account_create: '{account} created the account {target} ({role})',
					account_update: '{account} updated the account {target}',
					account_disable: '{account} disabled the account {target}',
					account_enable: '{account} re-enabled the account {target}',
					account_delete: '{account} deleted the account {target}',
					account_reset_password: '{account} reset the password of {target}'
				}
			}
		},
		password: {
			rule: '{min} characters minimum.',
			missing: { one: '{count} more character', other: '{count} more characters' },
			length: { one: '{count} character', other: '{count} characters' },
			strength: {
				weak: 'Too short',
				fair: 'Fair',
				good: 'Good',
				strong: 'Strong'
			}
		},
		errors: {
			auth: {
				forbidden: 'Your role does not allow this action',
				wrong_password: 'Current password is wrong'
			},
			settings: {
				name_required: 'The server name is required',
				public_needs_credentials: 'A public game needs factorio.com credentials'
			},
			credentials: {
				username_required: 'The factorio.com username is required',
				secret_required: 'This field is required',
				token_format: 'A factorio.com token has 30 hexadecimal characters',
				token_rejected: 'factorio.com rejected this token for “{username}”',
				rejected: 'factorio.com rejected the username or password of “{username}”',
				not_configured: 'No credentials are set up'
			},
			discord: {
				url_invalid: 'This is not a valid URL',
				url_scheme: 'The URL must start with https://',
				url_userinfo: 'The URL must not contain credentials',
				url_port: 'The URL must not specify a port',
				url_host: 'The host must be discord.com or discordapp.com',
				url_path: 'The path must be /api/webhooks/<id>/<token>',
				not_configured: 'No Discord webhook is set up'
			},
			network: {
				url_invalid: 'Invalid URL: http:// or https:// followed by a domain name',
				url_path: 'The public URL must have no path, parameters or anchor',
				acme_needs_domain: 'Enter at least one domain',
				acme_needs_email: 'Invalid email address',
				files_need_paths: 'Enter the file path',
				matchmaking_needs_public: 'Publishing in matchmaking needs a public game (Game tab).'
			},
			shutdown: {
				time_invalid: 'Invalid time (HH:MM)'
			},
			saving: {
				non_blocking_linux: 'Non-blocking saving is only available on Linux',
				time_invalid: 'Invalid time (HH:MM)',
				interval_invalid: 'Unsupported interval',
				retention_invalid: 'Keep between 1 and 100 saves'
			},
			account: {
				not_found: 'This account no longer exists',
				username_invalid: '3 to 32 characters: letters, digits, dot, hyphen, underscore',
				username_taken: 'The username “{username}” is already taken',
				last_owner: 'Not possible: this is the last active owner',
				self: 'Not possible on your own account'
			},
			password: {
				too_short: '{min} characters minimum',
				same: 'The new password must differ from the current one',
				mismatch: 'The two passwords do not match'
			},
			session: {
				current: 'Cannot close the current session: sign out instead',
				not_found: 'This session is already closed'
			}
		}
	}
} satisfies MessageModule;
