# Interface web du serveur manager (maquette cliquable)

Maquette de l'interface d'administration de `fmm-server` (voir `docs/server-manager/PLAN.md` §6).
Aucun backend : toutes les données sont fictives, les actions simulent leur effet (état local,
toasts, faux délais, fausse progression) et **rien n'appelle le réseau**. Elle deviendra la base
de l'étape 20 (branchement sur l'API `/api/v1`).

Pile : SvelteKit 3 + `@sveltejs/adapter-static` (SPA, repli `index.html`), Svelte 5 (runes),
TypeScript strict, Vite 8. Police Titillium Web (`@fontsource/titillium-web`), icônes Lucide
(`@lucide/svelte`). Pas de framework CSS.

## Lancer

```sh
cd web
npm install
npm run dev        # http://localhost:5173
npm run check      # svelte-check (doit rester à 0 erreur)
npm run check:i18n # mêmes clés FR / EN dans chaque module (option --unused : clés sans référence)
npm run build      # sortie statique dans web/build
npm run preview    # sert le build
```

Connexion de démo : `margaux` (propriétaire), `theo` (administrateur), `lucie` (modératrice),
n'importe quel mot de passe. Le menu du compte (en haut à droite) permet de **changer de rôle**
pour voir l'interface de chacun. Jeton de setup de la maquette : `FMM-7Q2K-9XHD-4MPA`.
« Réinitialiser la démo » (bas de la barre latérale) efface la session simulée.

## Arborescence

```
src/
  app.html                 page hôte (lang, densité)
  routes/
    +layout.ts             ssr = false, prerender = false (SPA)
    +layout.svelte         thème, <Toasts />, langue et densité sur <html>
    (auth)/                écrans hors session : login/, setup/
    (app)/                 écrans connectés (barre supérieure + navigation, garde de session)
      +page.svelte         écran 2 : tableau de bord (référence de style)
      StatusPanel.svelte … composants propres au tableau de bord
      console/ saves/ saves/[id]/ saves/compare/ new-game/ modpacks/ modpacks/[id]/ mods/
      updates/ headless/ players/ tasks/ audit/ settings/ accounts/
  lib/
    theme/                 variables.css (jetons), reset.css, typography.css, index.ts
    ui/                    bibliothèque de composants + index.ts (exports) + types.ts
    i18n/                  t(), langue, formats ; messages/<module>.ts
    mock/                  données et simulations (voir plus bas)
    layout/                Sidebar, Topbar, nav.ts, ServerControlDialog, prefs
    api/                   branchement facultatif sur un vrai fmm-server (live.svelte.ts)
scripts/
  check-i18n.mjs           vérification FR / EN des messages
    clock.svelte.ts        horloge réactive (clock.now) pour les durées relatives
```

Imports : alias `#lib` (subpath imports de `package.json`), **toujours avec l'extension** :
`import { Button } from '#lib/ui/index.ts'`, `import { t } from '#lib/i18n/index.ts'`,
`import { server } from '#lib/mock/instance.svelte.ts'`.

## Conventions

### Composants (`src/lib/ui`)
- Toujours réutiliser `#lib/ui/index.ts` avant d'écrire du HTML stylé à la main.
- Svelte 5 uniquement : `$props()`, `$state`, `$derived`, `$effect`, snippets (`{#snippet}` /
  `{@render}`), événements en attributs (`onclick`). Pas de `export let`, pas de slots, pas de
  `createEventDispatcher`, pas de stores `writable` (utiliser des classes `.svelte.ts`).
- Couleurs, espacements, reliefs : uniquement les variables de `theme/variables.css`
  (`--c-*`, `--sp-*`, `--fs-*`, `--sh-*`, `--control-h`, `--row-h`). Le mode compact modifie
  ces variables : n'utilisez pas de tailles en pixels figées pour les contrôles.
- Boutons : `primary` (orange) = action principale de l'écran, `confirm` (vert) = valider /
  démarrer, `danger` (rouge) = destructif, `default` (gris) = secondaire, `ghost` = discret.
- Aucune ressource graphique de Wube/Factorio. Icônes : Lucide uniquement.
- Utilitaires CSS globaux disponibles : `.stack`, `.row`, `.spacer`, `.grid-2/3/4`, `.muted`,
  `.dim`, `.mono`, `.num`, `.nowrap`, `.sr-only`.

### Textes (`src/lib/i18n`)
- **Aucun texte en dur** dans les composants : tout passe par `t('module.cle', params)`.
- Un fichier par module : `src/lib/i18n/messages/<module>.ts` exportant
  `export default { fr: {...}, en: {...} } satisfies MessageModule;`. Il est chargé
  automatiquement (`import.meta.glob`) : rien d'autre à enregistrer. Les clés deviennent
  `<module>.<chemin>` (ex. `saves.list.title`).
- FR et EN complets et symétriques : `npm run check:i18n` échoue sur une clé absente d'une
  langue ou des paramètres `{x}` différents (en dev, la console liste aussi les clés
  manquantes). Français correct, avec accents et apostrophes typographiques (’).
- Pluriel : `{ zero?, one, other }` + `t(key, { count })`. Interpolation : `{param}`.
- Formats : `formatBytes`, `formatDuration`, `formatClock`, `formatDate`, `formatRelative`
  (passer `clock.now` pour la réactivité), `formatNumber`, `formatPercent`, `shortHash`.
- Réutiliser `common.*` (actions, statuts, rôles, DLC, sources, raisons de sauvegarde, types
  de tâche, étapes de tâche, codes d'erreur) avant de créer une clé.

### Données fictives (`src/lib/mock`)
- `core.ts` : scénario partagé, **lecture seule** (ne pas modifier le fichier ni muter ses objets).
- Données propres à un écran : `src/lib/mock/<écran>.ts` (ou `.svelte.ts` s'il contient de
  l'état). Pour simuler des modifications, copier : `$state(structuredClone(SAVES))`.
- État partagé vivant (lecture et actions autorisées depuis tous les écrans) :
  `instance.svelte.ts` (serveur), `jobs.svelte.ts` (tâches), `audit.svelte.ts` (journal),
  `session.svelte.ts` (compte, rôle, permissions).
- Toute action longue passe par `jobs.simulate(...)` ; toute action d'admin appelle
  `audit.record(...)`. Les retours utilisateur passent par `toast.*`.
- Faux délais : `latency()` / `sleep()` de `mock/util.ts`. Jamais de `fetch`.

### Écrans
- Composants propres à un écran : dans le dossier de sa route (fichiers sans `+`).
- Structure type (voir `(app)/+page.svelte`) : `<svelte:head><title>`, `PageHeader`, puis
  `Panel`s dans des grilles. Titre de page : `{t('…')} · {t('common.app.name')}`.
- Respecter les rôles avec `session.can('permission')` (masquer ou désactiver, et expliquer).
- Désactiver les actions qui touchent l'instance quand `server.busyJob` est défini.

## Règles pour les agents d'écran

1. Ne modifiez **que** : votre (vos) route(s) dans `src/routes/(app)/…`, votre fichier
   `src/lib/i18n/messages/<écran>.ts` et votre fichier `src/lib/mock/<écran>.ts`.
2. Ne modifiez pas `src/lib/ui`, `src/lib/theme`, `src/lib/layout`, `src/lib/i18n/*.ts`,
   `messages/common.ts`, `messages/nav.ts`, `mock/core.ts`, `mock/types.ts` ni les stores
   partagés. S'il vous manque un composant, composez-le dans le dossier de votre route.
3. Chaque entrée de la navigation mène à un vrai écran : pas d'écran provisoire « à venir ».
4. Avant de rendre : `npm run check`, `npm run check:i18n` et `npm run build` sans erreur.

## Choix fonctionnels arrêtés (retours sur la maquette)

- **Headless (écran 11)** : catalogue de toutes les versions publiées du headless Linux
  (`RELEASES` dans `mock/partie-headless-copies.ts`, 0.13 à 2.2, stable et expérimental) avec
  recherche, filtre de canal et installation de n'importe quelle version dans sa branche ;
  tableau des branches installées (bascule, épinglage, canal). L'assistant Nouvelle partie
  lit le même catalogue (`GAME_RELEASES` dans `mock/new-game.ts`). Une save dont aucune
  installation ne peut charger la version est signalée (« Installer X »).
- **Pas de distribution des saves** : le serveur lance la partie, c'est Factorio qui
  transmet la carte aux joueurs. Seuls les **mods** de la partie en cours sont proposés au mod
  manager de bureau (lien `fmm://join`). La liste des saves sert à choisir laquelle lancer.
- **Recherche de mods unique** (Nouvelle partie, ajout à un modpack, changement de version) :
  une seule barre qui interroge le dépôt du serveur et le portail (si les identifiants du
  portail sont configurés), puis propose les versions disponibles, la dernière version du
  portail compatible par défaut.
- **Plus d'écran « Copies de sauvegarde »** : on s'appuie sur les autosaves natives de
  Factorio, rattachées à leur save (onglet « Sauvegardes » du détail d'une save : autosaves,
  sauvegardes manuelles, planifiées et de sécurité, restauration). Les sauvegardes
  supplémentaires se **planifient dans le menu de chaque save** ; leurs réglages par défaut
  sont dans Paramètres → Sauvegardes.
- **Générateur de carte** : le formulaire s'adapte au modpack choisi (ressources ajoutées
  par les mods, presets fournis par des mods, réglages startup qui influent sur la carte,
  surfaces ajoutées) et applique d'office ce que le pack demande ; grille régulière
  (libellés et champs de largeur fixe).
- **Paramètres → Sauvegardes** : intervalle et nombre d'autosaves, `autosave_only_on_server`
  et `non_blocking_saving` (expérimental, Linux uniquement) de `server-settings.json`, et
  réglages par défaut des sauvegardes planifiées.
