# Ombre Féline

Jeu de parkour urbain et de furtivité 2D au style graphique **Vector**, mettant en scène un chat noir articulé en cinématique inverse (4 pattes IK + queue physique de Verlet) à **60 images par seconde** sur HTML5 Canvas.

Parcourez **10 quartiers progressifs** mêlant toits crépusculaires, caves et conduits souterrains, ou lancez le **Mode Infini** généré dynamiquement à partir de blocs modulaires.

---

## Mécaniques de jeu

- **Parkour & Griffes** : saut à hauteur variable, *coyote time*, rétablissement automatique sur les rebords, glissade avec étincelles de griffes et bond mural (rebond entre deux parois ou escalade vers le haut).
- **Réception souple** : maintenez `S` / `↓` / `Shift` à l'atterrissage pour exécuter une roulade silencieuse ; une chute non amortie émet une onde sonore qui alerte les gardes proches.
- **Conduits souterrains & Lasers** : passez sous les plafonds bas et les lasers de sécurité en restant tapi (la posture tapie est maintenue automatiquement sous les conduits étroits).
- **Furtivité & Distraction** : dissimulez-vous dans les zones d'ombre, attirez les gardes avec un miaulement (`E`) ou poussez des pots et bouteilles depuis les hauteurs pour les distraire ou les étourdir.
- **Vision nocturne (`V`)** : révèle les cônes de vigilance, les lasers temporisés, les zones d'ombre et les objets interactifs. Les prises nocturnes (poissons dorés) rechargent votre jauge d'énergie.
- **Audio procédural & Sauvegarde locale** : effets sonores synthétisés via Web Audio API et records sauvegardés dans `localStorage`.

---

## Commandes & Paramètres (PC, Manette et Mobile)

Toutes les commandes sont configurables depuis le bouton **Paramètres** (écran titre et menu Pause) et sauvegardées localement :

| Action | Clavier (AZERTY) | Manette (Xbox / PS / Switch) | Mobile / Tactile |
| --- | --- | --- | --- |
| Courir / S'orienter sur un mur | `Q` / `D` (ou `←` / `→`) | Stick gauche ou `D-←` / `D-→` | Boutons `←` / `→` (multi-touch) |
| Sauter / Bond mural | `Espace` (ou `Z` / `↑`) | `A` / `✕` / `B` | Bouton `Saut` |
| Se tapir / Conduits bas / Amortir | `S` (ou `↓` / `Shift`) | `B` / `○` / `A` ou stick ↓ | Bouton `Tapir` (maintien ou bascule) |
| Miauler / Pousser un objet proche | `E` | `X` / `□` / `Y` | Bouton `Miaou / Pousser` |
| Vision nocturne | `V` | `Y` / `△` / `X` | Bouton `Vision` (en haut à droite) |
| Pause / Reprendre | `Échap` (ou `P`) | `Menu` / `Options` / `+` | Bouton `Pause` |

### Options disponibles dans Paramètres

- **Clavier PC** : préréglages rapides (**AZERTY**, **QWERTY**, **Flèches**), réattribution individuelle de chaque touche, activation/désactivation des flèches secondaires et mode de posture tapie (**Maintenir** ou **Basculer**).
- **Manette (PC & Mobile Bluetooth/USB)** : détection en temps réel des manettes compatibles Gamepad API (Xbox, PlayStation DualShock/DualSense, Nintendo Switch Pro, manettes Bluetooth Android/iOS), choix du style des symboles (**Auto**, **Xbox**, **PS**, **Switch**), préréglages (**Classique** ou **Gâchettes L2/R2**), réattribution de chaque bouton, réglage de la **zone morte du stick**, activation du stick/D-Pad, vibrations avec bouton de test, et masquage automatique des contrôles tactiles sur mobile quand une manette est connectée.
- **Mobile & Tactile** : affichage (**Automatique**, **Toujours**, **Désactivé**), disposition des pouces (**Standard** ou **Gaucher**), taille des boutons (**Compact**, **Normal**, **Grand**) et réglage d'opacité (`45 %` à `100 %`).
- **Audio & Confort** : volume principal des effets sonores (`0–100 %`), secousses d'impact, affichage des indices dans le décor et rétablissement automatique sur les rebords.

---

## Installation et utilisation en local

### Prérequis

- **Node.js** `20+` (ou `22+`)
- **npm** (inclus avec Node.js)

### Lancer le jeu en développement

```bash
# 1. Cloner le dépôt
git clone <URL_DU_DEPOT_GITHUB>
cd <NOM_DU_DOSSIER>

# 2. Installer les dépendances
npm install

# 3. Démarrer le serveur de développement (port 3000)
npm run dev
```

Ouvrez ensuite [http://localhost:3000](http://localhost:3000) dans votre navigateur.

### Vérification TypeScript

```bash
npm run lint
```

---

## Build pour le Web et autres plateformes

### 1. Build Web statique (production)

```bash
npm run build
```

Cette commande génère un bundle optimisé dans le dossier **`dist/`** (HTML, CSS, JS). Vous pouvez le prévisualiser localement avant mise en ligne :

```bash
npm run preview
```

Le contenu du dossier `dist/` peut être déployé directement sur n'importe quel hébergeur statique :
- **Vercel / Netlify / Cloudflare Pages** : commande de build `npm run build`, dossier de sortie `dist`.
- **GitHub Pages** : si le site est servi sous un sous-chemin (`https://<user>.github.io/<repo>/`), compilez avec le préfixe adapté :

```bash
npx vite build --base=/<NOM_DU_DEPOT>/
```

### 2. Packaging Desktop (Windows, macOS, Linux)

Le jeu fonctionnant 100 % côté client sans serveur requis, vous pouvez l'empaqueter en application native de bureau à partir du dossier `dist/` :

- **Avec Tauri** : pointez `frontendDist` vers `../dist` et `devUrl` vers `http://localhost:3000`, puis lancez `npx tauri build`.
- **Avec Electron** : chargez `dist/index.html` dans une `BrowserWindow` plein écran avec `electron-builder`.

### 3. Packaging Mobile (Android / iOS)

Les contrôles tactiles étant déjà intégrés sur les petits écrans, le build `dist/` peut être encapsulé dans une application mobile via **Capacitor** :

```bash
npm install @capacitor/core @capacitor/cli
npx cap init "Ombre Féline" com.ombrefeline.app --web-dir=dist
npm run build
npx cap add android   # ou ios
npx cap sync
```

---

## Architecture du projet

```text
src/
├── App.tsx                  # Coque plein écran, écran titre, sélecteur 10 parcours / Infini, HUD tactile et modales
├── index.css                # Styles globaux Tailwind v4, polices et verrouillage multi-touch
├── components/
│   └── SettingsModal.tsx    # Fenêtre Paramètres (clavier PC, mobile/tactile, audio et options)
└── game/
    ├── types.ts             # Types des entités, blocs modulaires, paramètres, HUD et sauvegarde
    ├── blocks.ts            # Bibliothèque des 14 blocs modulaires (toits, souterrains, transitions)
    ├── levels.ts            # Assemblage des 10 parcours + générateur du Mode Infini
    ├── engine.ts            # Moteur physique 60 FPS, clavier/tactile/manette, streaming infini et IA
    ├── gamepad.ts           # Gestion des manettes Bluetooth/USB (Gamepad API, profils, vibrations)
    ├── catAnimation.ts      # Squelette du chat (IK 4 pattes + queue Verlet + silhouette vectorielle)
    ├── renderer.ts          # Rendu crépusculaire, parallaxe, caves, lasers et vision nocturne
    ├── audio.ts             # Synthétiseur audio procédural (Web Audio API + volume maître)
    └── storage.ts           # Persistance locale des chronos, rangs Fantôme, records et paramètres
```

### Ajouter ou corriger un bloc de parcours

Chaque module de `src/game/blocks.ts` utilise des coordonnées locales relatives à son point d'entrée (`entryDeltaY`) et de sortie (`exitDeltaY`). Corriger ou enrichir un bloc dans `blocks.ts` met automatiquement à jour tous les parcours de la campagne qui l'utilisent ainsi que le Mode Infini.
