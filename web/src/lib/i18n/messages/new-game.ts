import type { MessageModule } from '../types.ts';

/**
 * Assistant Nouvelle partie (écran 6) : sélecteur de version du jeu (toutes les versions
 * publiées), recherche unique de mods (dépôt + portail), formulaire de carte adapté au modpack.
 * Les autres textes de l'assistant restent dans `partie-headless-copies.newGame.*`.
 */
export default {
	fr: {
		description: 'Créer une save sur le serveur : version du jeu, pack et DLC, génération de carte, réglages serveur.',
		steps: {
			game: 'Version',
			gameHint: 'Nom et version du jeu'
		},
		blocked: {
			game: 'Donnez un nom à la partie et choisissez une version disponible (publiée avec son SHA-256).'
		},
		jobSteps: {
			headlessDownload: 'Téléchargement du headless {version}',
			headlessVerify: 'Vérification SHA-256 et extraction du headless {version}',
			modSettings: { one: 'Écriture de mod-settings.dat ({count} réglage startup)', other: 'Écriture de mod-settings.dat ({count} réglages startup)' }
		},
		units: {
			min: 'min',
			tiles: 'tuiles'
		},
		version: {
			title: 'Version du jeu',
			subtitle: { one: '{count} version publiée', other: '{count} versions publiées' },
			installed: 'Installées sur le serveur',
			version: 'Version',
			branchOption: '{branch} (dernière : {latest})',
			branchOptionInstalled: { one: '{branch} (dernière : {latest}) · {count} installée', other: '{branch} (dernière : {latest}) · {count} installées' },
			branchOptionExperimental: '{branch} (expérimentale, dernière : {latest})',
			option: '{version} · {status}',
			optionExperimental: '{version} · expérimentale · {status}',
			showExperimental: 'Afficher les versions expérimentales',
			switched: 'Branche changée : version {version}. Vérifiez les mods à l’étape suivante.',
			status: {
				current: 'courante',
				pending: 'en attente de bascule',
				installed: 'installée',
				downloading: 'téléchargement…',
				download: 'à télécharger',
				no_hash: 'sans SHA-256, indisponible'
			},
			info: {
				channel: 'Canal',
				released: 'Publiée le',
				status: 'Sur le serveur',
				archive: 'Archive',
				installedAt: 'Installée le {date}',
				dlc: 'Mods intégrés',
				noDlc: 'Aucun (avant 2.0)',
				mods: 'Mods compatibles',
				modsValue: 'factorio_version {api}'
			},
			downloadHint: 'Le headless {version} n’est pas installé : il sera téléchargé ({size}), vérifié par SHA-256 et installé au début de la création.',
			noHash: 'La version {version} est annoncée mais son SHA-256 n’est pas encore publié : elle ne peut pas être installée.',
			legacy: 'Version antérieure à 2.0 : pas de DLC, et seules les versions de mods prévues pour Factorio {api} sont proposées.'
		},
		pack: {
			sourceHint: 'Packs de la branche {branch} ; leurs réglages startup et leur preset de carte sont repris.',
			noDlc: 'Le jeu {version} n’a pas de mods intégrés : les DLC n’existent qu’à partir de 2.0.',
			vanillaText: 'Seuls le jeu de base et les DLC cochés seront chargés. Ajoutez des mods avec la recherche ci-dessus.',
			requiredBy: 'dépendance de {mod}',
			versionChanged: '{mod} passe en {version}.',
			versionWithDeps: {
				one: '{mod} passe en {version} ; {count} dépendance ajoutée : {deps}.',
				other: '{mod} passe en {version} ; {count} dépendances ajoutées : {deps}.'
			},
			removed: '{mod} retiré du pack.',
			removedRequired: {
				one: '{mod} retiré, mais {mods} en dépend : ce mod ne se chargera pas sans lui.',
				other: '{mod} retiré, mais {count} mods en dépendent ({mods}) : ils ne se chargeront pas sans lui.'
			},
			footer: 'Les mods du dépôt sont servis tels quels aux joueurs de la partie en cours.',
			downloadsFooter: {
				one: '{count} mod sera téléchargé depuis le portail et ajouté au dépôt à la création.',
				other: '{count} mods seront téléchargés depuis le portail et ajoutés au dépôt à la création.'
			}
		},
		search: {
			title: 'Ajouter des mods',
			subtitle: 'Une seule recherche : dépôt du serveur et portail de mods',
			placeholder: 'Rechercher un mod par nom, titre ou auteur…',
			filter: 'Source',
			filters: {
				all: 'Tout',
				repo: 'Dépôt',
				portal: 'Portail'
			},
			source: {
				repo: 'Dépôt',
				portal: 'Portail'
			},
			portalOn: 'Portail connecté ({user})',
			portalOff: 'Portail non connecté',
			offlineTitle: 'Identifiants du portail non configurés',
			offlineText: 'Les mods du portail restent visibles mais ne peuvent pas être téléchargés : seules les versions présentes dans le dépôt peuvent être ajoutées.',
			offlineLink: 'Configurer les identifiants',
			credentials: 'Identifiants du portail',
			examples: 'Exemples :',
			searchingPortal: 'Recherche sur le portail…',
			none: 'Aucun mod pour « {query} »',
			noneText: 'Ni dans le dépôt du serveur, ni sur le portail.',
			downloads: '{count} téléchargements',
			inPack: 'Dans le pack',
			lockedHint: 'Absent du dépôt : téléchargement impossible sans identifiants du portail.',
			noCompatible: 'Aucune version pour Factorio {api}.',
			noVersion: 'Aucune version de {mod} utilisable avec Factorio {api}.',
			addedWithDeps: {
				one: '{mod} ajouté avec {count} dépendance : {deps}.',
				other: '{mod} ajouté avec {count} dépendances : {deps}.'
			},
			latestMark: '(dernière)',
			noVersionShort: 'Aucune version',
			versionOption: {
				both: '{version} · dépôt et portail',
				repo: '{version} · dépôt',
				portal: '{version} · portail',
				incompatible: '{version} · Factorio {api}',
				unknown: '{version} · introuvable'
			},
			footer: 'Versions filtrées pour Factorio {api} (partie en {version}) ; par défaut, la dernière du portail.',
			demo: {
				label: 'Maquette : simuler l’absence d’identifiants',
				on: 'Identifiants du portail rétablis (simulation).',
				off: 'Identifiants du portail retirés (simulation).'
			}
		},
		checks: {
			downloads: { one: '{count} à télécharger', other: '{count} à télécharger' },
			kind: {
				portal_download: 'À télécharger',
				portal_offline: 'Portail non connecté',
				incompatible: 'Incompatible'
			},
			text: {
				portal_download: 'Absent du dépôt : sera téléchargé depuis le portail à la création ({size}).',
				portal_offline: 'Absent du dépôt et identifiants du portail non configurés : impossible de le télécharger.',
				incompatible: 'Version prévue pour Factorio {api} ; la partie est en {game} (mods {expected} attendus).'
			},
			useCompatible: 'Passer à {version}'
		},
		map: {
			thisPack: 'ce pack',
			modPresetOption: '{preset} (modpack)',
			modPresetHint: 'Preset fourni par {mod} : il part des valeurs par défaut du jeu et applique les réglages du mod.',
			modPresets: {
				'kr-default': 'Krastorio 2',
				'se-default': 'Space Exploration'
			},
			auto: {
				pack: 'Preset « {preset} » appliqué automatiquement : demandé par le pack « {by} ».',
				mod: 'Preset « {preset} » appliqué automatiquement : recommandé par {by}.'
			},
			autoUndo: 'Revenir au preset par défaut',
			autoUndone: 'Preset par défaut rétabli.',
			legendMark: 'Modpack',
			legend: 'Les éléments marqués ainsi sont apportés par les mods du pack « {pack} ».',
			noContrib: 'Les mods du pack n’apportent aucun réglage de carte : formulaire du jeu de base.',
			counts: {
				resources: { one: '{count} ressource', other: '{count} ressources' },
				presets: { one: '{count} preset', other: '{count} presets' },
				startup: { one: '{count} réglage startup', other: '{count} réglages startup' }
			},
			sizeHint: 'Largeur et hauteur : 0 pour une carte infinie.',
			resource: 'Ressource',
			source: 'Origine',
			baseGame: 'Jeu de base',
			offworld: 'Hors de Nauvis (autres planètes du mod)',
			disabledBy: 'Désactivée par le réglage startup {setting}',
			surfacesTitle: 'Surfaces ajoutées par le modpack',
			surfacesHint: 'Ces surfaces sont générées par leur mod lui-même ; elles ne se règlent pas ici.'
		},
		startup: {
			title: 'Réglages startup du modpack',
			subtitle: 'Ceux qui influent sur la génération de la carte',
			setting: 'Réglage',
			value: 'Valeur',
			origin: 'Provenance',
			origins: {
				default: 'Défaut du mod',
				pack: 'Pack « {pack} »',
				custom: 'Modifié ici'
			},
			defaultWas: 'défaut : {value}',
			reset: 'Réglage {setting} rétabli.',
			resetLabel: 'Rétablir {setting}',
			resourceOn: 'Ressource ajoutée au tableau : {resource}.',
			resourceOff: 'Ressource retirée de la génération : {resource}.',
			note: 'Ces valeurs sont écrites dans le mod-settings.dat de la partie avant la création de la carte ; elles ne pourront plus changer la carte déjà générée.',
			jsonNote: 'Les réglages startup du modpack ne font pas partie de ces JSON : ils sont écrits dans mod-settings.dat.',
			values: {
				poor: 'Pauvre',
				normal: 'Normale',
				rich: 'Riche'
			},
			settings: {
				'kr-finite-oil': { label: 'Pétrole fini', effect: 'Les gisements de pétrole et d’eau minérale s’épuisent.' },
				'kr-rare-metals-richness': { label: 'Richesse des métaux rares', effect: 'Quantité par gisement de métaux rares.' },
				'alien-biomes-include-volcanic': { label: 'Biomes volcaniques', effect: 'Ajoute les terrains volcaniques à la génération.' },
				'alien-biomes-include-snow': { label: 'Biomes enneigés', effect: 'Ajoute la neige et la glace à la génération.' },
				'alien-biomes-disable-vegetation': { label: 'Sans végétation', effect: 'Ne génère ni arbres ni plantes décoratives.' },
				'se-meteor-interval': { label: 'Intervalle des météores', effect: 'Temps moyen entre deux chutes de météores.' },
				'bobmods-ores-enabletin': { label: 'Minerai d’étain', effect: 'Génère le minerai d’étain.' },
				'bobmods-ores-enablelead': { label: 'Minerai de plomb', effect: 'Génère le minerai de plomb.' },
				'bobmods-ores-enablequartz': { label: 'Quartz', effect: 'Génère le quartz.' },
				'bobmods-ores-enablesilver': { label: 'Minerai d’argent', effect: 'Génère le minerai d’argent.' },
				'bobmods-ores-enablezinc': { label: 'Minerai de zinc', effect: 'Génère le minerai de zinc.' },
				'bobmods-ores-enablebauxite': { label: 'Bauxite', effect: 'Génère la bauxite.' },
				'bobmods-ores-enablerutile': { label: 'Rutile', effect: 'Génère le rutile.' },
				'bobmods-ores-enablegem': { label: 'Minerai de gemmes', effect: 'Génère le minerai de gemmes.' },
				'bobmods-ores-unsortedgemore': { label: 'Gemmes non triées', effect: 'Un seul minerai de gemmes au lieu d’un par gemme.' }
			}
		},
		resources: {
			imersite: 'Imersite',
			'rare-metals': 'Métaux rares',
			'mineral-water': 'Eau minérale',
			'se-water-ice': 'Glace d’eau',
			'se-methane-ice': 'Glace de méthane',
			'se-beryllium-ore': 'Minerai de béryllium',
			'se-cryonite': 'Cryonite',
			'se-holmium-ore': 'Minerai d’holmium',
			'se-iridium-ore': 'Minerai d’iridium',
			'se-vulcanite': 'Vulcanite',
			'se-vitamelange': 'Vitamelange',
			'tin-ore': 'Minerai d’étain',
			'lead-ore': 'Minerai de plomb',
			quartz: 'Quartz',
			'silver-ore': 'Minerai d’argent',
			'zinc-ore': 'Minerai de zinc',
			'bauxite-ore': 'Bauxite',
			'rutile-ore': 'Rutile',
			'gem-ore': 'Minerai de gemmes'
		},
		surfaces: {
			'se-universe': 'Univers de Space Exploration',
			maraxsis: 'Maraxsis',
			cerys: 'Cerys',
			muria: 'Muria',
			moshine: 'Moshine'
		},
		summary: {
			version: 'Version du jeu',
			versionDownload: 'Téléchargée et installée pendant la création',
			downloads: 'Téléchargements du portail',
			downloadCount: { one: '{count} mod', other: '{count} mods' },
			noDownload: 'Aucun (tout est dans le dépôt)',
			startup: 'Réglages startup',
			startupCount: { zero: 'Valeurs par défaut des mods ({total} réglages)', one: '{count} modifié sur {total}', other: '{count} modifiés sur {total}' },
			startupNone: 'Aucun réglage de carte apporté par les mods',
			after: 'Ensuite : lecture de l’en-tête, mesure des CRC des mods, statut « Prête ». Une fois la partie lancée, c’est le jeu qui transmet la carte aux joueurs ; ses mods sont proposés au mod manager de bureau.'
		},
		result: {
			text: 'Créée avec le headless {version}. Activez-la pour lancer le serveur sur cette save.'
		}
	},
	en: {
		description: 'Create a save on the server: game version, pack and DLC, map generation, server settings.',
		steps: {
			game: 'Version',
			gameHint: 'Name and game version'
		},
		blocked: {
			game: 'Name the game and pick an available version (released with its SHA-256).'
		},
		jobSteps: {
			headlessDownload: 'Downloading headless {version}',
			headlessVerify: 'Verifying SHA-256 and extracting headless {version}',
			modSettings: { one: 'Writing mod-settings.dat ({count} startup setting)', other: 'Writing mod-settings.dat ({count} startup settings)' }
		},
		units: {
			min: 'min',
			tiles: 'tiles'
		},
		version: {
			title: 'Game version',
			subtitle: { one: '{count} released version', other: '{count} released versions' },
			installed: 'Installed on the server',
			version: 'Version',
			branchOption: '{branch} (latest: {latest})',
			branchOptionInstalled: { one: '{branch} (latest: {latest}) · {count} installed', other: '{branch} (latest: {latest}) · {count} installed' },
			branchOptionExperimental: '{branch} (experimental, latest: {latest})',
			option: '{version} · {status}',
			optionExperimental: '{version} · experimental · {status}',
			showExperimental: 'Show experimental versions',
			switched: 'Branch changed: version {version}. Check the mods in the next step.',
			status: {
				current: 'current',
				pending: 'pending switch',
				installed: 'installed',
				downloading: 'downloading…',
				download: 'to download',
				no_hash: 'no SHA-256, unavailable'
			},
			info: {
				channel: 'Channel',
				released: 'Released on',
				status: 'On the server',
				archive: 'Archive',
				installedAt: 'Installed on {date}',
				dlc: 'Built-in mods',
				noDlc: 'None (before 2.0)',
				mods: 'Compatible mods',
				modsValue: 'factorio_version {api}'
			},
			downloadHint: 'Headless {version} is not installed: it will be downloaded ({size}), verified against its SHA-256 and installed when the creation starts.',
			noHash: 'Version {version} is announced but its SHA-256 is not published yet: it cannot be installed.',
			legacy: 'Version older than 2.0: no DLC, and only mod versions made for Factorio {api} are offered.'
		},
		pack: {
			sourceHint: 'Packs of branch {branch}; their startup settings and map preset are carried over.',
			noDlc: 'Game {version} has no built-in mods: DLCs only exist from 2.0 on.',
			vanillaText: 'Only the base game and the checked DLCs will be loaded. Add mods with the search above.',
			requiredBy: 'dependency of {mod}',
			versionChanged: '{mod} switched to {version}.',
			versionWithDeps: {
				one: '{mod} switched to {version}; {count} dependency added: {deps}.',
				other: '{mod} switched to {version}; {count} dependencies added: {deps}.'
			},
			removed: '{mod} removed from the pack.',
			removedRequired: {
				one: '{mod} removed, but {mods} depends on it: that mod will not load without it.',
				other: '{mod} removed, but {count} mods depend on it ({mods}): they will not load without it.'
			},
			footer: 'Repository mods are served as is to the players of the running game.',
			downloadsFooter: {
				one: '{count} mod will be downloaded from the portal and added to the repository on creation.',
				other: '{count} mods will be downloaded from the portal and added to the repository on creation.'
			}
		},
		search: {
			title: 'Add mods',
			subtitle: 'A single search: server repository and mod portal',
			placeholder: 'Search a mod by name, title or author…',
			filter: 'Source',
			filters: {
				all: 'All',
				repo: 'Repository',
				portal: 'Portal'
			},
			source: {
				repo: 'Repository',
				portal: 'Portal'
			},
			portalOn: 'Portal connected ({user})',
			portalOff: 'Portal not connected',
			offlineTitle: 'Portal credentials not configured',
			offlineText: 'Portal mods are still listed but cannot be downloaded: only versions already in the repository can be added.',
			offlineLink: 'Configure credentials',
			credentials: 'Portal credentials',
			examples: 'Examples:',
			searchingPortal: 'Searching the portal…',
			none: 'No mod for “{query}”',
			noneText: 'Neither in the server repository nor on the portal.',
			downloads: '{count} downloads',
			inPack: 'In the pack',
			lockedHint: 'Not in the repository: cannot be downloaded without portal credentials.',
			noCompatible: 'No version for Factorio {api}.',
			noVersion: 'No version of {mod} usable with Factorio {api}.',
			addedWithDeps: {
				one: '{mod} added with {count} dependency: {deps}.',
				other: '{mod} added with {count} dependencies: {deps}.'
			},
			latestMark: '(latest)',
			noVersionShort: 'No version',
			versionOption: {
				both: '{version} · repository and portal',
				repo: '{version} · repository',
				portal: '{version} · portal',
				incompatible: '{version} · Factorio {api}',
				unknown: '{version} · not found'
			},
			footer: 'Versions filtered for Factorio {api} (game on {version}); defaults to the latest on the portal.',
			demo: {
				label: 'Mockup: simulate missing credentials',
				on: 'Portal credentials restored (simulation).',
				off: 'Portal credentials removed (simulation).'
			}
		},
		checks: {
			downloads: { one: '{count} to download', other: '{count} to download' },
			kind: {
				portal_download: 'To download',
				portal_offline: 'Portal not connected',
				incompatible: 'Incompatible'
			},
			text: {
				portal_download: 'Not in the repository: will be downloaded from the portal on creation ({size}).',
				portal_offline: 'Not in the repository and portal credentials not configured: it cannot be downloaded.',
				incompatible: 'Version made for Factorio {api}; the game is on {game} ({expected} mods expected).'
			},
			useCompatible: 'Switch to {version}'
		},
		map: {
			thisPack: 'this pack',
			modPresetOption: '{preset} (modpack)',
			modPresetHint: 'Preset provided by {mod}: it starts from the game defaults and applies the mod’s settings.',
			modPresets: {
				'kr-default': 'Krastorio 2',
				'se-default': 'Space Exploration'
			},
			auto: {
				pack: 'Preset “{preset}” applied automatically: requested by pack “{by}”.',
				mod: 'Preset “{preset}” applied automatically: recommended by {by}.'
			},
			autoUndo: 'Back to the default preset',
			autoUndone: 'Default preset restored.',
			legendMark: 'Modpack',
			legend: 'Items marked this way come from the mods of pack “{pack}”.',
			noContrib: 'The pack’s mods add no map settings: base game form.',
			counts: {
				resources: { one: '{count} resource', other: '{count} resources' },
				presets: { one: '{count} preset', other: '{count} presets' },
				startup: { one: '{count} startup setting', other: '{count} startup settings' }
			},
			sizeHint: 'Width and height: 0 for an infinite map.',
			resource: 'Resource',
			source: 'Origin',
			baseGame: 'Base game',
			offworld: 'Off Nauvis (the mod’s other planets)',
			disabledBy: 'Disabled by startup setting {setting}',
			surfacesTitle: 'Surfaces added by the modpack',
			surfacesHint: 'These surfaces are generated by their own mod; they are not configured here.'
		},
		startup: {
			title: 'Modpack startup settings',
			subtitle: 'Those that affect map generation',
			setting: 'Setting',
			value: 'Value',
			origin: 'Comes from',
			origins: {
				default: 'Mod default',
				pack: 'Pack “{pack}”',
				custom: 'Changed here'
			},
			defaultWas: 'default: {value}',
			reset: 'Setting {setting} restored.',
			resetLabel: 'Restore {setting}',
			resourceOn: 'Resource added to the table: {resource}.',
			resourceOff: 'Resource removed from generation: {resource}.',
			note: 'These values are written to the game’s mod-settings.dat before the map is created; they cannot change the map once generated.',
			jsonNote: 'The modpack’s startup settings are not part of these JSON files: they are written to mod-settings.dat.',
			values: {
				poor: 'Poor',
				normal: 'Normal',
				rich: 'Rich'
			},
			settings: {
				'kr-finite-oil': { label: 'Finite oil', effect: 'Oil and mineral water fields deplete.' },
				'kr-rare-metals-richness': { label: 'Rare metals richness', effect: 'Amount per rare metals field.' },
				'alien-biomes-include-volcanic': { label: 'Volcanic biomes', effect: 'Adds volcanic terrain to generation.' },
				'alien-biomes-include-snow': { label: 'Snow biomes', effect: 'Adds snow and ice to generation.' },
				'alien-biomes-disable-vegetation': { label: 'No vegetation', effect: 'Generates no trees or decorative plants.' },
				'se-meteor-interval': { label: 'Meteor interval', effect: 'Average time between two meteor showers.' },
				'bobmods-ores-enabletin': { label: 'Tin ore', effect: 'Generates tin ore.' },
				'bobmods-ores-enablelead': { label: 'Lead ore', effect: 'Generates lead ore.' },
				'bobmods-ores-enablequartz': { label: 'Quartz', effect: 'Generates quartz.' },
				'bobmods-ores-enablesilver': { label: 'Silver ore', effect: 'Generates silver ore.' },
				'bobmods-ores-enablezinc': { label: 'Zinc ore', effect: 'Generates zinc ore.' },
				'bobmods-ores-enablebauxite': { label: 'Bauxite', effect: 'Generates bauxite.' },
				'bobmods-ores-enablerutile': { label: 'Rutile', effect: 'Generates rutile.' },
				'bobmods-ores-enablegem': { label: 'Gem ore', effect: 'Generates gem ore.' },
				'bobmods-ores-unsortedgemore': { label: 'Unsorted gem ore', effect: 'A single gem ore instead of one per gem.' }
			}
		},
		resources: {
			imersite: 'Imersite',
			'rare-metals': 'Rare metals',
			'mineral-water': 'Mineral water',
			'se-water-ice': 'Water ice',
			'se-methane-ice': 'Methane ice',
			'se-beryllium-ore': 'Beryllium ore',
			'se-cryonite': 'Cryonite',
			'se-holmium-ore': 'Holmium ore',
			'se-iridium-ore': 'Iridium ore',
			'se-vulcanite': 'Vulcanite',
			'se-vitamelange': 'Vitamelange',
			'tin-ore': 'Tin ore',
			'lead-ore': 'Lead ore',
			quartz: 'Quartz',
			'silver-ore': 'Silver ore',
			'zinc-ore': 'Zinc ore',
			'bauxite-ore': 'Bauxite',
			'rutile-ore': 'Rutile',
			'gem-ore': 'Gem ore'
		},
		surfaces: {
			'se-universe': 'Space Exploration universe',
			maraxsis: 'Maraxsis',
			cerys: 'Cerys',
			muria: 'Muria',
			moshine: 'Moshine'
		},
		summary: {
			version: 'Game version',
			versionDownload: 'Downloaded and installed during creation',
			downloads: 'Portal downloads',
			downloadCount: { one: '{count} mod', other: '{count} mods' },
			noDownload: 'None (everything is in the repository)',
			startup: 'Startup settings',
			startupCount: { zero: 'Mod defaults ({total} settings)', one: '{count} changed out of {total}', other: '{count} changed out of {total}' },
			startupNone: 'No map settings added by the mods',
			after: 'Then: header reading, mod CRC measurement, “Ready” status. Once the game runs, the game itself sends the map to players; its mods are offered to the desktop mod manager.'
		},
		result: {
			text: 'Created with headless {version}. Activate it to start the server on this save.'
		}
	}
} satisfies MessageModule;
