<p align="center">
  <img src="public/app-icon.png" alt="Kaolu Files" width="112" height="112">
</p>

<h1 align="center">Kaolu Files</h1>

<p align="center">
  Lire, signer, annoter, convertir et alléger vos PDF, EPUB et fichiers Markdown, sans rien envoyer en ligne.
</p>

<p align="center">
  <img alt="Windows | macOS | Linux" src="https://img.shields.io/badge/ordinateur-Windows%20%7C%20macOS%20%7C%20Linux-2b2b2b?style=flat-square">
  <img alt="iOS | Android" src="https://img.shields.io/badge/mobile-iOS%20%7C%20Android-2b2b2b?style=flat-square">
  <img alt="Chrome | Brave | Firefox" src="https://img.shields.io/badge/extension-Chrome%20%7C%20Brave%20%7C%20Firefox-2b2b2b?style=flat-square">
  <img alt="Electron + React" src="https://img.shields.io/badge/stack-Electron%20%2B%20React-2b2b2b?style=flat-square">
  <a href="LICENSE.md"><img alt="Licence FSL-1.1-ALv2" src="https://img.shields.io/badge/licence-FSL--1.1--ALv2-2b2b2b?style=flat-square"></a>
</p>

<p align="center">
  <img src="docs/screenshots/editor.webp" alt="Un contrat de démonstration ouvert dans l'éditeur, avec les pages à gauche et le panneau de signature à droite" width="100%">
</p>

| Accueil : ouvrir, créer, reprendre un fichier récent | Tous les outils |
| --- | --- |
| ![Écran d'accueil avec les fichiers récents](docs/screenshots/home.webp) | ![Page qui réunit tous les outils](docs/screenshots/tools.webp) |
| **Compression des PDF, photos et vidéos** | |
| ![Compresseur de PDF, photos et vidéos](docs/screenshots/compress.webp) | |

<sub>Captures prises avec des données de démonstration.</sub>

---

## Fonctions

- **Lire** des PDF, des livres EPUB et des fichiers Markdown, en continu, page à page ou en livre ouvert.
- **Signer** à la main, au clavier ou depuis une photo, et signer un PDF avec un certificat (PAdES).
- **Annoter et éditer** : texte, tampons, surlignage, caviardage, pages à cloner, tourner, fusionner ou découper.
- **Reconnaître le texte** d'un scan (OCR en français et en anglais) et l'exporter en Markdown, texte ou JSON.
- **Alléger** les PDF, les photos et les vidéos, en retirant la position GPS et les métadonnées.
- **Ranger ses fichiers** sur ordinateur : explorateur, recherche par nom, doublons, renommage par lot, place occupée sur le disque.
- **Envoyer** sur le réseau local, vers une autre copie de l'application ou un téléphone par QR code, et poser des fichiers de côté dans la petite fenêtre Drop Shelf.
- **Tout garder sur l'appareil** : aucun document n'est envoyé à un serveur du développeur.

## Installer

Les versions publiées sont sur **[kaolu.lucasmoreau.fr/kaolu-files](https://kaolu.lucasmoreau.fr/kaolu-files)**.

### Compiler depuis le code

1. Installez [Node.js](https://nodejs.org) 22 ou plus récent, puis récupérez le code :
   ```bash
   git clone https://github.com/kaona-ya/kaolu-files.git
   cd kaolu-files
   ```
2. Installez les dépendances : `npm ci`
3. Lancez l'appli de bureau : `npm run electron:dev`

## Développement

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Version web, rechargée à chaque modification |
| `npm run electron:dev` | Appli de bureau en développement |
| `npm test` | Tests |
| `npm run build` | Vérification des types et build de production |
| `npm run dist:win` · `dist:mac` · `dist:linux` | Installeurs de bureau |
| `npm run dist:extension` | Extension de navigateur |
| `npm run mobile:sync` | Projets iOS et Android (Capacitor) |

Avant de commiter, un crochet facultatif lance gitleaks sur ce qui est indexé : `sh scripts/gitleaks-pre-commit.sh --install` (la CI fait le même contrôle de toute façon).

## Licence

Kaolu Files est publié sous la **Functional Source License 1.1, avec Apache 2.0 comme licence future** (`FSL-1.1-ALv2`, voir [LICENSE.md](LICENSE.md)). Vous pouvez lire, compiler, modifier et utiliser le code, chez vous comme au travail, mais pas pour un produit ou un service concurrent. Deux ans après sa publication, chaque version passe sous Apache 2.0.
Le code d'autrui inclus dans le dépôt garde sa licence : voir [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
Les noms et logos « Kaolu » et « Kaona » ne sont pas couverts par cette licence.

Signaler une faille : [SECURITY.md](SECURITY.md). Contribuer : [CONTRIBUTING.md](CONTRIBUTING.md).

---

## English

**Kaolu Files** reads, signs, annotates, converts and compresses PDF, EPUB and Markdown files, entirely on your device. It runs on Windows, macOS, Linux, iOS, Android and as a browser extension (Chrome, Brave, Firefox).

- Read PDF, EPUB and Markdown; sign by hand, by keyboard or with a certificate (PAdES).
- Annotate, redact, and reorder, merge or split pages.
- OCR scans (French and English) and export to Markdown, text or JSON.
- Compress PDFs, photos and videos, and strip location and metadata.
- Manage files on desktop: explorer, name search, duplicates, batch rename, disk usage.
- Send files over the local network, to another copy of the app or to a phone with a QR code, and set files aside in the small Drop Shelf window.

Downloads: [kaolu.lucasmoreau.fr/kaolu-files](https://kaolu.lucasmoreau.fr/kaolu-files). To build from source: `npm ci`, then `npm run electron:dev`.

Licensed under the Functional Source License 1.1, Apache 2.0 Future License (`FSL-1.1-ALv2`). Third-party files keep their own licenses ([THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)). The Kaolu and Kaona names and logos are not licensed.
