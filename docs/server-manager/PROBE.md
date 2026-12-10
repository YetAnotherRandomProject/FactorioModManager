# Sonde native (`fmm-probe`)

Bibliothèque chargée dans le headless Factorio Linux x86_64 par `LD_PRELOAD`. Elle relaie les
events du jeu au manager **sans mod ni script dans la save** : les succès Steam restent actifs.

## Principe

Le moteur émet les events des mods de deux façons, et le test « un script est-il abonné à cet
event ? » vient toujours **après** le point où la sonde se branche : les events arrivent donc
même quand aucun script ne les écoute.

- Par une fonction `GameEvents::send*` : la sonde détourne son entrée (saut vers un détour, puis
  retour à la fonction d'origine par un trampoline) et lit les arguments.
- Par un code d'envoi recopié (« inliné ») dans la fonction qui déclenche l'event : il commence
  toujours par ranger l'id de l'event (`mov dword [rbp-d], ID`) puis lire le script de la carte
  (`[… + 0x490]`). La sonde cherche ce motif dans le code du jeu au démarrage et y pose un hook
  au milieu de la fonction (`jmp rel32` vers un trampoline qui sauvegarde tout l'état, registres
  vectoriels compris, signale l'event, restaure l'état et reprend). Un point n'est retenu que s'il
  est une instruction du code et qu'aucun saut ne vise les octets remplacés.

La sonde met l'event dans une file ; un thread à part l'envoie en JSON sur un socket Unix. Elle
ne modifie aucun état du jeu : pas de désynchronisation.

- Fonctions trouvées par leur **nom** dans la table des symboles du binaire (le headless Linux
  n'est pas « strippé ») : pas de signature binaire à maintenir.
- Le DWARF du jeu ne contient pas ses types : les quelques offsets de champs utilisés ont été lus
  au désassemblage et ne sont activés que pour une build vérifiée (`LAYOUT_BUILD` dans
  `probe.rs`). Sur une autre version, les events arrivent sans numéro de joueur ni position.
- Sans `FMM_PROBE_SOCKET`, hors du binaire `factorio` ou si un symbole manque, la sonde ne fait
  rien et le jeu démarre normalement.

## Events

Tous les events portent `t` (ms depuis le chargement de la sonde) et `tick` (tick du jeu, lu à
chaque `Map::runUpdateTick`).

Sur 2.1.25, 217 des 227 events de `defines.events` sont couverts, plus `on_tick` (le champ
`tick`), `player_position` et `custom_input`. Noms : l'event Lua sans `on_`.

- Les 68 fonctions `GameEvents::send*` du binaire (`sendPlayerColorChanged` exclue : arguments
  flottants) : `chunk_generated`, `console_chat`, `built_entity`, `post_entity_died`,
  `player_changed_position`… Données : `player` quand le premier argument est un `Player*`,
  `message` pour `console_chat`.
- Les points d'émission inlinés (139 sur 2.1.25, build vérifiée seulement : la table des ids
  d'events en dépend) : `rocket_launched`, `player_mined_entity`, `surface_created`,
  `marked_for_deconstruction`, `cargo_pod_delivered_cargo`… Un point d'émission situé dans une
  fonction déjà détournée pour le même event, ou d'un event qui a un hook spécifique, est ignoré
  (doublon). Leurs données sont décrites ci-dessous.
- Hooks spécifiques (build vérifiée seulement, voir `SPECIALS` dans `probe.rs`) :

| Event | Fonction du jeu | Données | Vérifié |
|---|---|---|---|
| `player_position` | `Character::onChangePosition` | `player`, `x`, `y` | non (client requis) |
| `player_joined_game` | `InputActionHandler::playerJoinGame` | `player_name` | non (client requis) |
| `player_died` | `Player::onCharacterDied` | `player`, `player_name`, `cause` | non (client requis) |
| `player_respawned` | `Player::respawn` | `player`, `player_name` | non (client requis) |
| `player_removed` | `Map::removePlayer` | `player`, `player_name` | non (client requis) |
| `player_changed_force` | `Player::setForce` | `player`, `player_name`, `old_force_id`, `force_id` | non (client requis) |
| `player_kicked` | `CommandProcessor::kickPlayer` | `player`, `player_name`, `reason` | non (client requis) |
| `player_muted` | `CommandProcessor::mutePlayer` | `player`, `player_name` | non (client requis) |
| `player_banned` | `CommandProcessor::banPlayer` | `player_name`, `reason` | oui |
| `player_unbanned` | `CommandProcessor::unbanPlayer` | `player_name` | oui |
| `achievement_gained` | `InputActionHandler::achievementGained` | `achievement`, `player`, `player_name` | non (client requis) |
| `research_started` | `ResearchManager::startNewResearch` | `technology`, `force` | non |
| `research_finished` | `Technology::setResearchedAndApply` | `technology`, `force` | oui |
| `research_queued` | `ResearchManager::enqueueResearch` | `technology`, `player`, `player_name` | oui |
| `research_cancelled` | `ResearchManager::cancelResearch` | `technology`, `player`, `player_name` | non |
| `entity_died` | `EntityWithHealth::dieInternal` | `entity`, `x`, `y`, `cause`, `cause_force_id` | oui |
| `rocket_launch_ordered` | `RocketSilo::launchRocket` | `entity`, `x`, `y` | non |

### Données des points d'émission

Mêmes clés que l'event Lua : `player_index`, `entity`, `surface_index`, `force`, `quality`,
`position`… 103 des 134 events des points d'émission ont des données (liste dans
[PROBE-EVENTS.md](PROBE-EVENTS.md)).

- Les champs viennent du code du jeu lui-même : quand un script est abonné, le jeu construit la
  table Lua de l'event juste après le point d'émission. `tools/probe/site_data.py` analyse ce code
  et retrouve, pour chaque clé, le chemin de la valeur depuis l'état au point d'émission
  (registre ou case de pile, puis lectures mémoire). Résultat : la table générée
  `crates/fmm-probe/src/sites/data.rs`.
- À chaque passage, le trampoline donne les registres au handler, qui suit ces chemins par des
  lectures sûres (`process_vm_readv`) : une adresse invalide donne `null` au lieu d'un crash. Un
  champ absent dans le jeu (pas de joueur pour une action de script, par exemple) vaut aussi
  `null`.
- Formats : une entité donne son nom sous sa clé et sa position sous `<clé>_position` ; une force
  et un prototype (qualité, entité, objet, dégât) leur nom ; une position `{x, y}`.
- Non repris : les objets Lua sans équivalent simple (inventaires, surfaces ou technologies en
  objet, éléments de GUI). `research_reversed`, par exemple, arrive sans la technologie.

`player` est l'index Lua (à partir de 1). « Vérifié » : déclenché sur un serveur de test
(commandes Lua et console) et données contrôlées. Les events joueur demandent un vrai client
connecté. Un hook d'entrée signale un appel de la fonction : les sorties anticipées connues sont
reproduites dans le détour (entité déjà morte, force inchangée, joueur déjà retiré, silo sans
fusée), d'autres peuvent subsister.

Couverture event par event et ce qui reste : [PROBE-EVENTS.md](PROBE-EVENTS.md).

## Protocole

Une ligne JSON par event sur le socket `fmm-probe.sock` du dossier de la partie :

```json
{"ev":"probe_hello","pid":123,"build_id":"e93d…","layout":true,"hooks":["…"],"missing":[],"sites":139,"sites_refused":0}
{"ev":"console_chat","t":12007,"tick":2140,"player":null,"message":"bonjour"}
{"ev":"entity_died","t":9995,"tick":2259,"entity":"iron-chest","x":20.5,"y":-3.5,"cause":"gun-turret","cause_force_id":2}
{"ev":"player_position","t":15230,"tick":2600,"player":1,"x":12.5,"y":-3.25}
{"ev":"rocket_launched","t":68382,"tick":5755,"rocket":"rocket-silo-rocket","rocket_position":{"x":-39.5,"y":-285.7},"rocket_silo":"rocket-silo","rocket_silo_position":{"x":-39.5,"y":-39.5}}
{"ev":"forces_merged","t":17000,"tick":2672,"source_name":"bleu","destination":"player"}
{"ev":"probe_dropped","count":42}
```

Dans `probe_hello`, `hooks` liste les events écoutés et `sites` compte les points d'émission
posés (`sites_refused` : motifs trouvés mais écartés). Le manager publie chaque event (hors
`probe_hello` et `probe_dropped`, journalisés) sur `Game::events` (`tokio::sync::broadcast`).

## Configuration

| Variable | Rôle |
|---|---|
| `FMM_PROBE=off` | Coupe la sonde. |
| `FMM_PROBE_LIB` | Chemin de la bibliothèque (défaut `/usr/local/lib/fmm/libfmm_probe.so`). |
| `FMM_PROBE_EXCLUDE` | Events à ne pas détourner (fonctions et points d'émission), séparés par des virgules (passée au jeu). |
| `FMM_PROBE_POSITION_MS` | Intervalle des positions (passée au jeu). |

## Nouvelle version de Factorio

1. Les events par nom continuent de fonctionner si les symboles existent toujours (sinon ils sont
   listés dans `missing`).
2. Pour réactiver les points d'émission : mettre à jour `EVENT_NAMES` dans `sites/mod.rs` (ordre
   de `defines.events`, lu dans le jeu) et vérifier `SCRIPT_FIELD` (le `+0x490` lu juste après
   l'id), puis régénérer leurs données :
   `python3 tools/probe/site_data.py <factorio> crates/fmm-probe/src/sites/data.rs` (prérequis en
   tête du script). Vérifier aussi `map_forces` dans `Layout` (`LuaForce::LuaForce`).
3. Pour réactiver les hooks spécifiques : revérifier chaque offset de `Layout` dans la fonction
   du jeu citée en commentaire (les getters Lua `LuaEntity::luaReadName`,
   `LuaGameScript::luaReadTick`… montrent directement les chaînes d'accès), puis mettre à jour
   `LAYOUT_BUILD` et les offsets.
