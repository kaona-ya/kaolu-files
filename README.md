<p align="center">
  <img src="docs/images/icon.png" alt="" width="104" height="104">
</p>

<h1 align="center">Kaolu Files</h1>

<p align="center">
  Read, sign, edit, convert and compress your documents, on your own device.
</p>

<p align="center">
  <img alt="platform: Windows | macOS | Linux | Android" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20Android-2b2b2b?style=flat-square">
  <a href="LICENSE.md"><img alt="license: FSL-1.1-ALv2" src="https://img.shields.io/badge/license-FSL--1.1--ALv2-2b2b2b?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://kaolu.lucasmoreau.fr/files"><b>Download and demo</b></a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="#français">Français</a>
</p>

![A PDF open in the editor, ready to sign](docs/images/sign.webp)

| Merge files into one PDF | All tools on one page |
| --- | --- |
| ![Merge files into one PDF](docs/images/merge.webp) | ![All tools on one page](docs/images/tools.webp) |

<sub>Images with sample data.</sub>

## What it does

- **Read** PDF, EPUB and Markdown files.
- **Sign** by hand, with the keyboard, from a picture, or with a certificate (PAdES).
- **Edit pages:** text, highlights, redaction and forms; merge, split, rotate and reorder.
- **Turn a scan into text** (OCR in French and English) and export it as Markdown, text or JSON.
- **Compress** PDFs, photos and videos, and remove location and metadata.
- **Send a file to a phone** with a QR code, on your local network. No document goes to a server of ours.

## Install

Everything is on **[kaolu.lucasmoreau.fr/files](https://kaolu.lucasmoreau.fr/files)**.

| System | Where |
| --- | --- |
| Windows | Microsoft Store |
| macOS (Apple silicon), Linux | Download |
| Android | Beta |
| Chrome, Brave, Firefox | Extension, to download |

## Build from source

You need Node.js 22 or later.

```bash
git clone https://github.com/kaona-ya/kaolu-files.git
cd kaolu-files
npm ci
npm run electron:dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Web version, reloaded on each change |
| `npm test` | Tests |
| `npm run dist:win` · `dist:mac` · `dist:linux` | Packages for each system |
| `npm run dist:extension` | Browser extension |
| `npm run mobile:sync` | Phone projects (Capacitor) |

## License

[Functional Source License 1.1, Apache 2.0 Future License](LICENSE.md) (`FSL-1.1-ALv2`). You may read, build, change and use the code,
at home or at work, but not to make a competing product. Each version becomes Apache 2.0 two years after its
release. The Kaolu name and logo are not covered by this license. Other authors' code: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Security issues: [SECURITY.md](SECURITY.md). Bug reports and ideas: [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Français

**Kaolu Files** : lire, signer, modifier, convertir et alléger vos documents, sur votre appareil.

- Lire des PDF, des EPUB et des fichiers Markdown.
- Signer à la main, au clavier, depuis une image ou avec un certificat (PAdES).
- Modifier : texte, surlignage, caviardage, formulaires ; fusionner, découper, tourner et ranger les pages.
- Rendre son texte à un scan (OCR en français et en anglais), exporté en Markdown, texte ou JSON.
- Alléger PDF, photos et vidéos, et retirer la position et les métadonnées.
- Envoyer un fichier au téléphone par QR code, sur le réseau local. Aucun document ne passe par un serveur à nous.

Téléchargement et démo : **[kaolu.lucasmoreau.fr/files](https://kaolu.lucasmoreau.fr/files)**. 
Licence [FSL-1.1-ALv2](LICENSE.md) : vous pouvez lire, compiler, modifier et utiliser le code, mais pas pour en faire
un produit concurrent. Chaque version passe sous Apache 2.0 deux ans après sa sortie.
