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

- Les 68 fonctions `GameEvents::send*` du binaire (`sendPlayerColorChanged` exclue : arguments
  flottants), nommées comme l'event Lua sans `on_` : `chunk_generated`, `console_chat`,
  `player_built_entity`, `post_entity_died`, `player_changed_position`…
- `player_position` : déplacement d'un personnage (`Character::onChangePosition`), au plus une
  fois par intervalle par joueur (`FMM_PROBE_POSITION_MS`, 100 ms par défaut, 0 = coupé).
- `research_finished` : `AchievementStats::onResearchFinished` (id numérique de la technologie).

Données extraites aujourd'hui : `player` (index Lua, à partir de 1) quand le premier argument est
un `Player*`, le texte de `console_chat`, la position de `player_position`. Les autres events
n'ont que leur nom et `t` (ms depuis le chargement de la sonde).

Les events de Factorio dont le code est recopié dans la fonction appelante (« inlinés » : joueur
mort, fusée lancée…) n'ont pas de fonction `send*` : il faut détourner la fonction qui les
déclenche, au cas par cas.

## Protocole

Une ligne JSON par event sur le socket `fmm-probe.sock` du dossier de la partie :

```json
{"ev":"probe_hello","pid":123,"build_id":"e93d…","layout":true,"hooks":["…"],"missing":[]}
{"ev":"console_chat","t":12007,"player":null,"message":"bonjour"}
{"ev":"player_position","t":15230,"player":1,"x":12.5,"y":-3.25}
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
2. Pour réactiver les données joueur : vérifier au désassemblage `player_index` (lu dans
   `GameEvents::sendPlayerChangedPosition`, `movzwl 0x28(…)`) et la chaîne
   `Character` → contrôleur → `Player` (`Character::onChangePosition`), puis mettre à jour
   `LAYOUT_BUILD` et les offsets.
