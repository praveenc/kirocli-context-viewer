<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-dark.webp">
    <img src=".github/images/hero-light.webp" width="640" alt="Un gentil fantôme regarde à la loupe un panneau de blocs colorés">
  </picture>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · Français · <a href="README.de.md">Deutsch</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a>
</p>

# kirocli-context-viewer

[![verify](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml)
[![Release](https://img.shields.io/github/v/release/praveenc/kirocli-context-viewer)](https://github.com/praveenc/kirocli-context-viewer/releases/latest)
[![Node.js 22.12+](https://img.shields.io/badge/node-%E2%89%A522.12-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

*Ce document est une traduction. En cas de différence avec le [README en anglais](README.md), la version anglaise fait foi. L'interface et le guide d'utilisation sont en anglais.*

Voyez ce qui remplit la fenêtre de contexte d'une session Kiro CLI, et ce que cela coûte, pendant que la session tourne.

La visionneuse lit les fichiers de session que Kiro CLI écrit sur votre machine. Elle affiche chaque partie de la fenêtre sous forme de bloc : les instructions système, les fichiers de steering, les schémas d'outils, les skills, les prompts, les réponses, les appels d'outils et leurs résultats. Pour chaque bloc, vous voyez sa taille et la part de la fenêtre qu'il occupe. La page s'ouvre sur cinq chiffres et une liste de points à corriger. Un clic ouvre le tour, la requête ou le bloc à l'origine de chacun d'eux.

Utilisez-la quand vous modifiez un agent. Lancez une session avec la modification, puis comparez le contexte et les crédits consommés avant de la pousser.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/session-view-dark.png">
  <img src="docs/images/session-view.png" alt="Le tableau de bord d'une session : cinq chiffres, What to fix, un graphique du contexte après chaque requête et ce que chaque tour a ajouté">
</picture>

Ouvrez un bloc pour voir pourquoi il est là, comment le réduire et ce qu'il contient :

![L'inspecteur par-dessus le tableau de bord : une exécution de tests qui occupe 55 % de la fenêtre utilisée, avec la raison et une solution](docs/images/inspector.png)

Les captures d'écran montrent des données de test. Tous les noms et tous les nombres y sont inventés.

## Avant de commencer

Il vous faut :

- **Node.js 22.12 ou version ultérieure**, avec npm. Pour vérifier, exécutez `node --version`.
- **Kiro CLI 3.14** ou une version proche. La visionneuse lit les sessions stockées dans `~/.kiro/sessions/`. Elle ne lit pas l'ancien emplacement `~/.kiro/sessions/cli/`.
- **Linux ou macOS**, et un navigateur récent : Chrome 123, Firefox 120, Safari 17.5 ou version ultérieure.
- **Une machine que vous êtes seul à utiliser.** La visionneuse n'a pas d'authentification. Voir [Confidentialité et sécurité](docs/guide.md#privacy-and-security).

## Installation

1. Récupérez le code :

   ```sh
   git clone https://github.com/praveenc/kirocli-context-viewer.git
   cd kirocli-context-viewer
   ```

2. Installez les dépendances. Cette étape compile aussi la visionneuse.

   ```sh
   npm install
   ```

Pour mettre à jour plus tard, exécutez `git pull` puis `npm install` dans le même dossier.

## Démarrage

1. Dans le dossier du dépôt, démarrez la visionneuse :

   ```sh
   npm start
   ```

   La commande affiche l'adresse d'écoute et une URL :

   ```text
   kcv listening on 127.0.0.1:4680
   http://127.0.0.1:4680/
   ```

2. Ouvrez l'URL dans un navigateur.
3. Choisissez une session dans la liste. La dernière session démarrée est en haut.
   - Pour trouver une session, tapez dans le champ de recherche. Appuyez sur `/` pour aller au champ, et sur Entrée pour ouvrir l'unique résultat.
   - Pour réduire la liste, choisissez un agent, un dossier, une période ou un état. Cliquez sur le nom d'un agent dans la liste pour n'afficher que ses sessions.
   - Cliquez sur un en-tête de colonne pour trier selon cette colonne.
4. Utilisez Kiro CLI comme d'habitude. La vue se met à jour à mesure que Kiro CLI écrit dans la session. Inutile de recharger la page.
5. Pour revenir à la liste des sessions, cliquez sur **Kiro context viewer** en haut à gauche.
6. Pour arrêter la visionneuse, appuyez sur Ctrl+C.

Pour passer une option à `npm start`, placez `--` devant, par exemple `npm start -- --port 4600`.

Pour ouvrir une autre session sans revenir à la liste, cliquez sur **Sessions** dans la barre du haut. La liste s'ouvre par-dessus la vue et conserve vos filtres. Appuyez sur Échap pour la fermer.

![La liste des sessions avec son champ de recherche et ses filtres](docs/images/session-list.png)

Les sessions qui n'ont encore aucune requête au modèle sont masquées. Sélectionnez *Show sessions with no model request* pour les voir.

### Facultatif : lancer `kcv` depuis n'importe quel dossier

`npm start` ne fonctionne que dans le dossier du dépôt. Pour démarrer la visionneuse depuis n'importe quel dossier avec la commande courte `kcv` :

1. Dans le dossier du dépôt, exécutez :

   ```sh
   npm link
   ```

   La commande peut se terminer sans rien afficher. C'est normal.

2. Ouvrez une nouvelle fenêtre de terminal.
3. Exécutez `kcv --version`. La commande affiche la version, par exemple `0.3.0`.

Si l'étape 3 affiche `command not found`, le dossier où npm place les commandes n'est pas dans votre `PATH` :

1. Exécutez `npm prefix -g`. La commande affiche un dossier, par exemple `/opt/homebrew` ou `~/.nvm/versions/node/v22.12.0`.
2. Si vous avez installé Node.js avec mise, exécutez `mise reshim`. Si vous l'avez installé avec asdf, exécutez `asdf reshim nodejs`. Refaites ensuite l'étape 3.
3. Sinon, ajoutez à votre `PATH` le sous-dossier `bin` de ce dossier. Pour zsh, le shell par défaut de macOS, exécutez cette commande et ouvrez une nouvelle fenêtre de terminal :

   ```sh
   echo 'export PATH="$(npm prefix -g)/bin:$PATH"' >> ~/.zshrc
   ```

Vous pouvez toujours utiliser `npm start --` à la place de `kcv`. Dans la suite de ce README, `kcv` et `npm start --` font la même chose.

### Options

| Option | Utilité |
|---|---|
| `--port 4680` | Écouter sur un autre port. `--port 0` choisit un port libre. |
| `--session sess_<id>` | Afficher une URL qui ouvre cette session. |
| `--open` | Ouvrir l'URL dans votre navigateur par défaut. |
| `--kiro-home ~/.kiro` | Lire un répertoire Kiro CLI situé dans un autre dossier. |
| `--help` | Afficher toutes les commandes et options. |

### Consulter depuis un autre ordinateur

La visionneuse écoute uniquement sur 127.0.0.1. Pour la consulter depuis votre portable alors qu'elle tourne sur une machine distante, redirigez le port via SSH. N'ouvrez pas le port au réseau.

1. Sur votre portable, exécutez :

   ```sh
   ssh -L 4680:127.0.0.1:4680 you@devbox
   ```

2. Sur la machine distante, dans cette session SSH, allez dans le dossier du dépôt et exécutez `npm start`.
3. Sur votre portable, ouvrez `http://127.0.0.1:4680/`.

### En cas de problème

| Message ou symptôme | Que faire |
|---|---|
| `kcv: port 4680 is in use` | Un autre programme utilise le port. Exécutez `npm start -- --port 4700`, ou `npm start -- --port 0` pour prendre n'importe quel port libre. |
| `kcv: no session store at …/sessions` | Kiro CLI n'a pas encore écrit de session. Exécutez `kiro-cli` une fois. Si votre répertoire Kiro CLI est dans un autre dossier, passez `--kiro-home`. |
| `kcv: command not found` | Utilisez `npm start --` dans le dossier du dépôt, ou voir [Facultatif : lancer `kcv` depuis n'importe quel dossier](#facultatif--lancer-kcv-depuis-nimporte-quel-dossier). |
| La liste des sessions est vide | La visionneuse n'affiche que les sessions V3. Vérifiez que `~/.kiro/sessions/` contient des fichiers. |
| La page indique « This session does not exist » | Le lien est incorrect ou les fichiers de la session n'existent plus. Cliquez sur *Show all sessions*. |
| Les nombres semblent faux après une mise à jour de Kiro CLI | Exécutez `kcv doctor`. Voir [Après une mise à jour de Kiro CLI](docs/guide.md#after-a-kiro-cli-upgrade). |

## En savoir plus

Le [guide d'utilisation](docs/guide.md) (en anglais) contient le reste :

- [Lire la vue](docs/guide.md#read-the-view) : chaque panneau, et l'origine de chaque nombre.
- [Après une mise à jour de Kiro CLI](docs/guide.md#after-a-kiro-cli-upgrade) : vérifier la visionneuse avec `kcv doctor`.
- [Ajouter un type de bloc](docs/guide.md#add-a-block-type) : ajouter ou renommer des types de blocs sans modifier le code.
- [Limites](docs/guide.md#limits) : ce que Kiro CLI n'enregistre pas, et ce que la visionneuse ne peut pas montrer.
- [Confidentialité et sécurité](docs/guide.md#privacy-and-security) : ce que la visionneuse lit, stocke et masque.
- [Développer](docs/guide.md#develop) : lancer les tests et la vérification complète.

## Contribuer

Les rapports de bugs et les pull requests sont les bienvenus. Lisez d'abord [CONTRIBUTING.md](CONTRIBUTING.md). Ne publiez jamais le contenu d'une vraie session : il peut contenir des secrets.

## Licence

MIT. Voir [LICENSE](LICENSE). La page utilise les polices Inter et JetBrains Mono, sous [SIL Open Font License](src/web/fonts/).
