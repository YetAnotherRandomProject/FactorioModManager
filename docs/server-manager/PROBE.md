# Sonde native (`fmm-probe`)

Bibliothèque chargée dans le headless Factorio Linux x86_64 par `LD_PRELOAD`. Elle relaie les
events du jeu au manager **sans mod ni script dans la save** : les succès Steam restent actifs.

## Principe

Le moteur émet chaque event des mods par une fonction `GameEvents::send*`. Le test « un script
est-il abonné à cet event ? » est fait **dans** cette fonction : le moteur l'appelle donc toujours.
La sonde détourne l'entrée de ces fonctions (saut vers un détour, puis retour à la fonction
d'origine par un trampoline), lit quelques champs et met l'event dans une file. Un thread à part
l'envoie en JSON sur un socket Unix. Elle ne modifie aucun état du jeu : pas de désynchronisation.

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

- Les 68 fonctions `GameEvents::send*` du binaire (`sendPlayerColorChanged` exclue : arguments
  flottants), nommées comme l'event Lua sans `on_` : `chunk_generated`, `console_chat`,
  `player_built_entity`, `post_entity_died`, `player_changed_position`… Données : `player` quand
  le premier argument est un `Player*`, `message` pour `console_chat`.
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

`player` est l'index Lua (à partir de 1). « Vérifié » : déclenché sur un serveur de test
(commandes Lua et console) et données contrôlées. Les events joueur demandent un vrai client
connecté. Un hook d'entrée signale un appel de la fonction : les sorties anticipées connues sont
reproduites dans le détour (entité déjà morte, force inchangée, joueur déjà retiré, silo sans
fusée), d'autres peuvent subsister.

Ce qui reste à ajouter : [PROBE-EVENTS.md](PROBE-EVENTS.md).

## Protocole

Une ligne JSON par event sur le socket `fmm-probe.sock` du dossier de la partie :

```json
{"ev":"probe_hello","pid":123,"build_id":"e93d…","layout":true,"hooks":["…"],"missing":[]}
{"ev":"console_chat","t":12007,"tick":2140,"player":null,"message":"bonjour"}
{"ev":"entity_died","t":9995,"tick":2259,"entity":"iron-chest","x":20.5,"y":-3.5,"cause":"gun-turret","cause_force_id":2}
{"ev":"player_position","t":15230,"tick":2600,"player":1,"x":12.5,"y":-3.25}
{"ev":"probe_dropped","count":42}
```

Le manager publie chaque event (hors `probe_hello` et `probe_dropped`, journalisés) sur
`Game::events` (`tokio::sync::broadcast`).

## Configuration

| Variable | Rôle |
|---|---|
| `FMM_PROBE=off` | Coupe la sonde. |
| `FMM_PROBE_LIB` | Chemin de la bibliothèque (défaut `/usr/local/lib/fmm/libfmm_probe.so`). |
| `FMM_PROBE_EXCLUDE` | Events à ne pas détourner, séparés par des virgules (passée au jeu). |
| `FMM_PROBE_POSITION_MS` | Intervalle des positions (passée au jeu). |

## Nouvelle version de Factorio

1. Les events par nom continuent de fonctionner si les symboles existent toujours (sinon ils sont
   listés dans `missing`).
2. Pour réactiver les hooks spécifiques : revérifier chaque offset de `Layout` dans la fonction
   du jeu citée en commentaire (les getters Lua `LuaEntity::luaReadName`,
   `LuaGameScript::luaReadTick`… montrent directement les chaînes d'accès), puis mettre à jour
   `LAYOUT_BUILD` et les offsets.
