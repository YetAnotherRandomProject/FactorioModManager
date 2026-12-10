//! Sonde native du serveur manager, chargée dans le headless Factorio par `LD_PRELOAD`.
//!
//! Elle détourne les fonctions du moteur qui émettent les events des mods (`GameEvents::send*`)
//! à leur entrée, avant le test « un script est-il abonné ? » : les events arrivent donc sans
//! aucun mod ni script dans la save, et les succès Steam restent actifs. Elle ne fait que lire
//! (aucun état du jeu n'est modifié, pas de désynchronisation) et envoie les events, une ligne
//! JSON chacun, sur le socket Unix que le manager écoute (`FMM_PROBE_SOCKET`).
//!
//! Sans `FMM_PROBE_SOCKET`, hors du binaire `factorio` ou si un symbole manque, elle ne fait rien
//! et le jeu démarre normalement. Voir docs/server-manager/PROBE.md.

#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
mod hook;
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
mod hooks;
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
mod probe;
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
mod sites;
