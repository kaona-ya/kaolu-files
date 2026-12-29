import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { missingNotices } from './web-notices.mjs';
import { firefoxManifest } from './firefox-manifest.mjs';
import { APP_NAME } from './brand.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const extSrcDir = path.join(root, 'extension');
const releaseDir = path.join(root, 'release');
const extOutDir = path.join(releaseDir, 'chrome-extension');

const LOCALES_DATA = {
  en: {
    extName: `${APP_NAME} — PDF Reader, Editor, Sign & File Studio`,
    extDescription:
      'Read, annotate, sign, watermark, compress and organize PDFs & EPUBs directly in your browser. 100% local, zero cloud.',
    ctxOpenLink: `Open link in ${APP_NAME}`,
    ctxOpenPage: `Open current document in ${APP_NAME}`,
    ctxOpenStudio: `Open ${APP_NAME} Studio`,
  },
  fr: {
    extName: `${APP_NAME} — Lecteur, Éditeur, Signature & Studio Fichiers`,
    extDescription:
      'Lisez, annotez, signez, filigranez, compressez et organisez vos PDF & EPUB directement dans le navigateur. 100 % local, zéro cloud.',
    ctxOpenLink: `Ouvrir le lien dans ${APP_NAME}`,
    ctxOpenPage: `Ouvrir ce document dans ${APP_NAME}`,
    ctxOpenStudio: `Ouvrir ${APP_NAME} Studio`,
  },
  es: {
    extName: `${APP_NAME} — Lector, Editor y Firma de Documentos`,
    extDescription:
      'Lee, anota, firma, aplica marcas de agua, comprime y organiza PDF y EPUB directamente en el navegador. 100 % local.',
    ctxOpenLink: `Abrir enlace en ${APP_NAME}`,
    ctxOpenPage: `Abrir documento en ${APP_NAME}`,
    ctxOpenStudio: `Abrir ${APP_NAME} Studio`,
  },
  de: {
    extName: `${APP_NAME} — PDF-Reader, Editor & Dokumenten-Studio`,
    extDescription:
      'PDFs & EPUBs direkt im Browser lesen, kommentieren, signieren, komprimieren und organisieren. 100 % lokal.',
    ctxOpenLink: `Link in ${APP_NAME} öffnen`,
    ctxOpenPage: `Dokument in ${APP_NAME} öffnen`,
    ctxOpenStudio: `${APP_NAME} Studio öffnen`,
  },
  it: {
    extName: `${APP_NAME} — Lettore, Editor e Studio Documenti`,
    extDescription:
      'Leggi, annota, firma, applica filigrane, comprimi e organizza PDF ed EPUB direttamente nel browser. 100% locale.',
    ctxOpenLink: `Apri link in ${APP_NAME}`,
    ctxOpenPage: `Apri documento in ${APP_NAME}`,
    ctxOpenStudio: `Apri ${APP_NAME} Studio`,
  },
  pt_BR: {
    extName: `${APP_NAME} — Leitor, Editor e Assinatura de Documentos`,
    extDescription:
      'Leia, anote, assine, adicione marca d’água, comprima e organize PDFs e EPUBs diretamente no navegador. 100% local.',
    ctxOpenLink: `Abrir link no ${APP_NAME}`,
    ctxOpenPage: `Abrir documento no ${APP_NAME}`,
    ctxOpenStudio: `Abrir ${APP_NAME} Studio`,
  },
  nl: {
    extName: `${APP_NAME} — PDF-lezer, Editor & Bestanden-Studio`,
    extDescription:
      'Lees, annoteer, onderteken, watermerk, comprimeer en beheer PDF’s en EPUB’s direct in uw browser. 100% lokaal.',
    ctxOpenLink: `Link openen in ${APP_NAME}`,
    ctxOpenPage: `Document openen in ${APP_NAME}`,
    ctxOpenStudio: `${APP_NAME} Studio openen`,
  },
  pl: {
    extName: `${APP_NAME} — Czytnik, Edytor i Studio Dokumentów`,
    extDescription:
      'Czytaj, edytuj, podpisuj, dodawaj znaki wodne, kompresuj i porządkuj pliki PDF oraz EPUB w przeglądarce. 100% lokalnie.',
    ctxOpenLink: `Otwórz link w ${APP_NAME}`,
    ctxOpenPage: `Otwórz dokument w ${APP_NAME}`,
    ctxOpenStudio: `Otwórz ${APP_NAME} Studio`,
  },
  tr: {
    extName: `${APP_NAME} — PDF Okuyucu, Düzenleyici ve Dosya Stüdyosu`,
    extDescription:
      'PDF ve EPUB dosyalarını doğrudan tarayıcıda okuyun, düzenleyin, imzalayın, sıkıştırın ve düzenleyin. %100 yerel.',
    ctxOpenLink: `Bağlantıyı ${APP_NAME} ile aç`,
    ctxOpenPage: `Belgeyi ${APP_NAME} ile aç`,
    ctxOpenStudio: `${APP_NAME} Studio’yu aç`,
  },
  ru: {
    extName: `${APP_NAME} — Чтение, Редактор и Студия Документов`,
    extDescription:
      'Читайте, комментируйте, подписывайте, сжимайте и систематизируйте PDF и EPUB прямо в браузере. 100% локально.',
    ctxOpenLink: `Открыть ссылку в ${APP_NAME}`,
    ctxOpenPage: `Открыть документ в ${APP_NAME}`,
    ctxOpenStudio: `Открыть ${APP_NAME} Studio`,
  },
  ar: {
    extName: `${APP_NAME} — قارئ ومحرر واستوديو ملفات PDF والمستندات`,
    extDescription:
      'اقرأ وعلّق ووقّع واضغط ونظّم ملفات PDF وEPUB مباشرة داخل المتصفح. محلي 100% بدون سحابة.',
    ctxOpenLink: `فتح الرابط في ${APP_NAME}`,
    ctxOpenPage: `فتح المستند في ${APP_NAME}`,
    ctxOpenStudio: `فتح استوديو ${APP_NAME}`,
  },
  sv: {
    extName: `${APP_NAME} — PDF-läsare, Redigerare & Filstudio`,
    extDescription:
      'Läs, kommentera, signera, komprimera och organisera PDF- och EPUB-filer direkt i webbläsaren. 100 % lokalt.',
    ctxOpenLink: `Öppna länk i ${APP_NAME}`,
    ctxOpenPage: `Öppna dokument i ${APP_NAME}`,
    ctxOpenStudio: `Öppna ${APP_NAME} Studio`,
  },
  ja: {
    extName: `${APP_NAME} — PDFリーダー・編集・電子署名・ファイルスタジオ`,
    extDescription:
      'ブラウザ内でPDFやEPUBを直接閲覧・注釈・電子署名・圧縮・整理。100%ローカル処理。',
    ctxOpenLink: `リンクを ${APP_NAME} で開く`,
    ctxOpenPage: `この文書を ${APP_NAME} で開く`,
    ctxOpenStudio: `${APP_NAME} Studio を開く`,
  },
  ko: {
    extName: `${APP_NAME} — PDF 리더, 편집기 및 파일 스튜디오`,
    extDescription:
      '브라우저에서 바로 PDF 및 EPUB 읽기, 주석, 전자서명, 압축 및 정리. 100% 로컬 처리.',
    ctxOpenLink: `링크를 ${APP_NAME}로 열기`,
    ctxOpenPage: `현재 문서를 ${APP_NAME}로 열기`,
    ctxOpenStudio: `${APP_NAME} Studio 열기`,
  },
  zh_CN: {
    extName: `${APP_NAME} — PDF 阅读、编辑与多功能文件工作室`,
    extDescription:
      '在浏览器中直接阅读、批注、签名、防盗水印、压缩与整理 PDF 与 EPUB。100% 本地运行，零云端上传。',
    ctxOpenLink: `在 ${APP_NAME} 中打开链接`,
    ctxOpenPage: `在 ${APP_NAME} 中打开当前文档`,
    ctxOpenStudio: `打开 ${APP_NAME} 工作室`,
  },
};

// Never an extension without its licence texts and notices (scripts/web-notices.mjs).
function assertNotices(outDir) {
  const missing = missingNotices(outDir);
  if (missing.length) {
    throw new Error(`Notices absentes de ${path.relative(root, outDir)} : ${missing.join(', ')}. Relancez \`npm run build\`.`);
  }
}

function addFolderToZip(zipFolder, dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      addFolderToZip(zipFolder.folder(entry.name), fullPath);
    } else {
      zipFolder.file(entry.name, fs.readFileSync(fullPath));
    }
  }
}

async function main() {
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html introuvable. Lancez `npm run build` avant ce script.');
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const version = pkg.version || '0.0.0';

  console.log(`1. Préparation de l’extension Chromium Manifest V3 (v${version})...`);
  fs.rmSync(extOutDir, { recursive: true, force: true });
  fs.mkdirSync(extOutDir, { recursive: true });

  // Copy compiled Vite web studio bundle into extension root
  fs.cpSync(distDir, extOutDir, { recursive: true });

  // Remove PWA webmanifest from extension bundle to avoid confusion with MV3 manifest.json
  const pwaManifest = path.join(extOutDir, 'manifest.webmanifest');
  if (fs.existsSync(pwaManifest)) {
    fs.rmSync(pwaManifest, { force: true });
  }

  // Ensure index.html uses relative paths & no webmanifest link
  const indexHtmlPath = path.join(extOutDir, 'index.html');
  let indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
  indexHtml = indexHtml
    .replace(/<link[^>]+rel=["']manifest["'][^>]*>\s*/gi, '')
    .replace(/href="\/favicon\.png"/g, 'href="./favicon.png"')
    .replace(/href="\/app-icon\.png"/g, 'href="./app-icon.png"');

  // The viewer must fetch the web/local document it was opened on (?kaona_src=…): the desktop
  // CSP only lists a few hosts, so the extension build widens connect-src (scripts stay 'self').
  const cspConnectRegex = /connect-src 'self'/;
  if (!cspConnectRegex.test(indexHtml)) {
    throw new Error("CSP connect-src introuvable dans dist/index.html : l'extension ne pourrait charger aucun PDF web.");
  }
  indexHtml = indexHtml.replace(cspConnectRegex, "connect-src 'self' https: http: file: blob:");
  fs.writeFileSync(indexHtmlPath, indexHtml, 'utf8');

  // Ensure _locales exist in extension source & copy extension overlay files
  for (const [localeCode, strings] of Object.entries(LOCALES_DATA)) {
    const localeDir = path.join(extSrcDir, '_locales', localeCode);
    fs.mkdirSync(localeDir, { recursive: true });
    const formatted = {};
    for (const [k, v] of Object.entries(strings)) {
      formatted[k] = { message: v };
    }
    fs.writeFileSync(
      path.join(localeDir, 'messages.json'),
      JSON.stringify(formatted, null, 2) + '\n',
      'utf8'
    );
  }

  fs.cpSync(extSrcDir, extOutDir, { recursive: true });

  // Copy unmodified Kaona Kit 1.3.0 into extension output for popup/options pages (never service worker)
  const kitSrcDir = path.join(root, 'vendor', 'kaona-kit', '1.3.0');
  if (fs.existsSync(kitSrcDir)) {
    const kitDestDir = path.join(extOutDir, 'vendor', 'kaona-kit', '1.3.0');
    fs.mkdirSync(kitDestDir, { recursive: true });
    fs.cpSync(kitSrcDir, kitDestDir, { recursive: true });
  }

  // Stamp exact package.json version into manifest.json
  const manifestPath = path.join(extOutDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.version = version;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  assertNotices(extOutDir);

  // Create Chrome Web Store / archival .zip
  fs.mkdirSync(releaseDir, { recursive: true });
  const zipPath = path.join(releaseDir, `${APP_NAME}_${version}_Chrome-Extension.zip`);
  const zip = new JSZip();
  addFolderToZip(zip, extOutDir);
  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  fs.writeFileSync(zipPath, zipBuffer);

  // Prepare Firefox Add-ons build with browser_specific_settings.gecko
  const firefoxOutDir = path.join(releaseDir, 'firefox-extension');
  fs.rmSync(firefoxOutDir, { recursive: true, force: true });
  fs.cpSync(extOutDir, firefoxOutDir, { recursive: true });
  const ffManifestPath = path.join(firefoxOutDir, 'manifest.json');
  const ffManifest = firefoxManifest(JSON.parse(fs.readFileSync(ffManifestPath, 'utf8')));
  fs.writeFileSync(ffManifestPath, JSON.stringify(ffManifest, null, 2) + '\n', 'utf8');

  assertNotices(firefoxOutDir);

  const ffZipPath = path.join(releaseDir, `${APP_NAME}_${version}_Firefox-Extension.zip`);
  const ffZip = new JSZip();
  addFolderToZip(ffZip, firefoxOutDir);
  const ffZipBuffer = await ffZip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  fs.writeFileSync(ffZipPath, ffZipBuffer);

  console.log(`✓ Dossier non empaqueté prêt (Chrome / Brave / Edge) : ${extOutDir}`);
  console.log(`✓ Dossier non empaqueté prêt (Firefox) : ${firefoxOutDir}`);
  console.log(`✓ Archive Chrome Web Store créée : ${zipPath}`);
  console.log(`✓ Archive Firefox Add-ons créée : ${ffZipPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
