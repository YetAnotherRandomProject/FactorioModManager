# Mods locaux du spike

Petits mods fabriqués pour `tools/spike/saves.sh` (aucun mod du portail, aucun compte).
`savetool.py modzip` en fait des zips `<nom>_<version>.zip` (dossier racine `<nom>_<version>/`).

| Mod | Rôle |
|---|---|
| `fmm-spike-settings` 1.0.0 | réglages startup (int, string, bool) + un runtime-global ; `data.lua` dépend des réglages startup |
| `fmm-spike-dep` 1.0.0 | dépend de `fmm-spike-settings >= 1.0.0` et, en option, de `? space-age` ; ajoute un item |
| `fmm-spike-plain` 1.0.0 | aucun réglage ; sert aux essais « fichier modifié » et « version différente » |

Les sources déclarent `factorio_version: "2.0"`. `saves.sh` réécrit ce champ selon la branche
testée (`modzip --factorio-version 2.1`) : **Factorio 2.1 refuse un mod déclaré "2.0"**
(« Incompatible Factorio version (current: 2.1, required: 2.0) ») et 2.0 refuse "2.1".
