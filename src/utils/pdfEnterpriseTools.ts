import { APP_NAME } from '../config/brand.ts';
import {
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFTextField,
  StandardFonts,
  rgb,
  type PDFField,
} from 'pdf-lib';
import QRCode from 'qrcode';
import type {
  CryptoSealConfig,
  DigitalSignatureEntry,
  DocumentSignatureVerification,
  LegalHeaderFooterConfig,
  LoadedSourceDoc,
  PageAnnotation,
  PageDescriptor,
  PdfBookmarkItem,
  PdfFormFieldItem,
  SearchMatchItem,
} from '../types/pdf';
import { FormValueError } from './formValueError';
import { getPdfjsProxy } from './pdfEngine';
import { shownTextContent } from './shownPages';
import { scanAndVerifyPdfSignatures } from './pdfSignatureVerify';
import { loadWritablePdf } from './pdfProtection';
import { embedTextFonts } from './pdfText';
import { SEAL_STRINGS, sealTexts } from '../i18n/sealStrings';
import type { AppLanguageCode } from '../i18n/translations';
import { LINE_HEIGHT, fitText } from './fitText';
import { CANVAS_FONT, deviceHasAll, drawAnyScript, fontHasAll, plainLine } from './anyScriptText';
import { mentionString } from '../i18n/mentionStrings';
import type { FileFingerprint } from './fileFingerprint';

// ─── Helper: Convert Uint8Array to Hex String ───
function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ─── Compute SHA-256 Hex of a Uint8Array ───
export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const hashBuffer = await crypto.subtle.digest('SHA-256', copy.buffer);
  return bytesToHex(new Uint8Array(hashBuffer));
}

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x00-\xFF]/g, '');
}

// ─── 1. Vérification réelle des signatures PDF (CMS détachée) + repérage des champs de formulaire ───
// La vérification cryptographique vit dans ./pdfSignatureVerify : condensat du /ByteRange, attribut
// messageDigest, signature RSA du SignerInfo. Aucune « autorité » n'est devinée d'après le texte.
export async function verifyPdfDigitalSignaturesAndForms(
  bytes: Uint8Array,
  sourceDocId: string
): Promise<{
  verification: DocumentSignatureVerification;
  formFields: PdfFormFieldItem[];
}> {
  const sha256Hex = await computeSha256Hex(bytes);
  let signatures: DigitalSignatureEntry[] = [];
  const formFields: PdfFormFieldItem[] = [];

  // 1A. Signatures (/ByteRange + /Contents) et marqueur texte du sceau Kaolu
  try {
    signatures = await scanAndVerifyPdfSignatures(bytes);
  } catch (err) {
    console.warn('Signature scan warning:', err);
  }

  // 1B. Inspect AcroForm interactive fields via pdf-lib
  try {
    const pdfDoc = await loadWritablePdf(bytes);
    listLooseFields(pdfDoc);
    const form = pdfDoc.getForm();
    // Un champ recopié page par page y figure plusieurs fois : un seul par nom.
    const allFields = form.getFields();
    const rawFields = [...new Map(allFields.map((f) => [f.getName(), f])).values()];

    for (const f of rawFields) {
      const name = f.getName();
      if (!name) continue;
      const cleanLabel = name
        .replace(/[_.-]+/g, ' ')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .trim();

      if (f instanceof PDFTextField) {
        formFields.push({
          name,
          label: cleanLabel || name,
          type: 'text',
          value: f.getText() || '',
          sourceDocId,
        });
      } else if (f instanceof PDFCheckBox) {
        formFields.push({
          name,
          label: cleanLabel || name,
          type: 'checkbox',
          value: f.isChecked(),
          sourceDocId,
        });
      } else if (f instanceof PDFDropdown) {
        const selected = f.getSelected();
        formFields.push({
          name,
          label: cleanLabel || name,
          type: 'dropdown',
          value: selected[0] || '',
          options: f.getOptions(),
          sourceDocId,
        });
      } else if (f instanceof PDFOptionList) {
        const selected = f.getSelected();
        formFields.push({
          name,
          label: cleanLabel || name,
          type: 'dropdown',
          value: selected[0] || '',
          options: f.getOptions(),
          sourceDocId,
        });
      } else if (f instanceof PDFRadioGroup) {
        const copies = allFields.filter((c): c is PDFRadioGroup => c instanceof PDFRadioGroup && c.getName() === name);
        formFields.push({
          name,
          label: cleanLabel || name,
          type: 'radio',
          value: copies.map((c) => c.getSelected()).find(Boolean) || '',
          options: [...new Set(copies.flatMap((c) => c.getOptions()))],
          sourceDocId,
        });
      }
    }
  } catch {
    // Document has no AcroForm or non-standard form structure
  }

  return {
    verification: {
      isSigned: signatures.some((sig) => sig.kind === 'pdf-signature'),
      sha256Hex,
      fileSizeBytes: bytes.byteLength,
      signatures,
      hasAcroFormFields: formFields.length > 0,
      acroFormFieldCount: formFields.length,
      verifiedAt: new Date().toLocaleTimeString('fr-FR'),
    },
    formFields,
  };
}

// ─── 2. Apply Filled AcroForm Values to Source PDF Bytes ───
const isChoice = (field: unknown): field is PDFDropdown | PDFOptionList =>
  field instanceof PDFDropdown || field instanceof PDFOptionList;

/** L'option demandée, telle qu'elle est écrite dans le document (espaces de fin comprises). */
function matchingOption(options: string[], value: string): string {
  return options.find((o) => o === value) ?? options.find((o) => o.trim() === value.trim()) ?? value;
}

/**
 * Inscrit au formulaire du document les champs posés sur ses pages qui n'y figurent pas : c'est le
 * cas des pages recopiées dans un nouveau PDF.
 */
function listLooseFields(doc: PDFDocument): void {
  const widgets: PDFRef[] = [];
  for (const page of doc.getPages()) {
    const annots = page.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    annots.asArray().forEach((value, i) => {
      const dict = doc.context.lookup(value);
      if (!(dict instanceof PDFDict) || dict.get(PDFName.of('Subtype')) !== PDFName.of('Widget')) return;
      const ref = value instanceof PDFRef ? value : doc.context.register(dict);
      annots.set(i, ref);
      widgets.push(ref);
    });
  }
  if (widgets.length === 0) return;
  const acroForm = doc.catalog.getOrCreateAcroForm();
  const listed = new Set(acroForm.getAllFields().map(([field]) => field.dict));
  const added: PDFDict[] = [];
  for (const widget of widgets) {
    const chain = [widget];
    const dictOf = (ref: PDFRef) => doc.context.lookup(ref, PDFDict);
    for (;;) {
      const parent = dictOf(chain[0]).get(PDFName.of('Parent'));
      if (!(parent instanceof PDFRef) || chain.includes(parent) || !(doc.context.lookup(parent) instanceof PDFDict)) break;
      chain.unshift(parent);
    }
    const root = dictOf(chain[0]);
    if (chain.some((ref) => listed.has(dictOf(ref))) || !root.has(PDFName.of('T'))) continue;
    // Chaque parent doit aussi mener à ses enfants : la recopie a pu ne garder que l'autre sens.
    chain.slice(1).forEach((child, i) => {
      const parent = dictOf(chain[i]);
      const kids = parent.lookup(PDFName.of('Kids'));
      if (!(kids instanceof PDFArray)) parent.set(PDFName.of('Kids'), doc.context.obj([child]));
      else if (!kids.asArray().includes(child)) kids.push(child);
    });
    if (added.includes(root)) continue;
    added.push(root);
    acroForm.addField(chain[0]);
  }
  for (const root of added) {
    // /Opt suit l'ordre des boutons : il ne garde que les libellés de ceux qui sont encore là.
    const kids = root.lookup(PDFName.of('Kids'));
    const labels = root.lookup(PDFName.of('Opt'));
    if (root.get(PDFName.of('FT')) !== PDFName.of('Btn') || !(kids instanceof PDFArray) || !(labels instanceof PDFArray)) continue;
    if (labels.size() <= kids.size()) continue;
    const states = kids.asArray().map((kid) => {
      const drawings = doc.context.lookup(kid, PDFDict).lookupMaybe(PDFName.of('AP'), PDFDict)?.lookup(PDFName.of('N'));
      const on = drawings instanceof PDFDict ? drawings.keys().find((key) => key !== PDFName.of('Off')) : undefined;
      return Number(on?.decodeText() || NaN);
    });
    if (states.every((i) => Number.isInteger(i) && i < labels.size())) {
      root.set(PDFName.of('Opt'), doc.context.obj(states.map((i) => labels.get(i))));
    }
  }
}

export async function applyFilledFormFieldsToSourceDoc(
  sourceBytes: Uint8Array,
  fields: Array<Pick<PdfFormFieldItem, 'name' | 'value'>>,
  flattenAfterFill: boolean,
  /** Vrai : une valeur impossible à écrire est une erreur, pas un oubli. */
  strict = false
): Promise<Uint8Array> {
  const pdfDoc = await loadWritablePdf(sourceBytes);
  listLooseFields(pdfDoc);
  const form = pdfDoc.getForm();
  // Tout ce qui sera redessiné : la saisie, mais aussi les options et les champs sans apparence.
  const drawn = fields.map((f) => (typeof f.value === 'string' ? f.value : ''));
  for (const field of form.getFields()) {
    try {
      if (isChoice(field)) drawn.push(...field.getOptions(), ...field.getSelected());
      else if (field instanceof PDFTextField && field.needsAppearancesUpdate()) drawn.push(field.getText() || '');
    } catch {
      // Texte enrichi : ce champ n'est pas redessiné.
    }
  }
  const fonts = await embedTextFonts(pdfDoc, drawn.join('\n'));
  const writable = new Set(fonts.regular.getCharacterSet());
  const textFor = (value: string) =>
    Array.from(value).every((ch) => ch === '\n' || writable.has(ch.codePointAt(0)!)) ? value : fonts.fit(value);

  const fieldsByName = new Map<string, PDFField[]>();
  for (const field of form.getFields()) {
    fieldsByName.set(field.getName(), [...(fieldsByName.get(field.getName()) ?? []), field]);
  }
  for (const item of fields) {
    try {
      // Un champ présent sur plusieurs pages peut y être recopié : chaque copie reçoit la valeur.
      const copies = fieldsByName.get(item.name) ?? [form.getField(item.name)];
      for (const field of copies) {
        if (field instanceof PDFTextField && typeof item.value === 'string') {
          field.setText(textFor(item.value));
          field.updateAppearances(fonts.regular);
        } else if (field instanceof PDFCheckBox && typeof item.value === 'boolean') {
          if (item.value) field.check();
          else field.uncheck();
        } else if (
          (field instanceof PDFDropdown || field instanceof PDFOptionList || field instanceof PDFRadioGroup) &&
          typeof item.value === 'string'
        ) {
          const options = field.getOptions();
          const option = matchingOption(options, item.value);
          // Des boutons répartis sur plusieurs pages : l'option choisie est peut-être sur une autre.
          const elsewhere =
            field instanceof PDFRadioGroup &&
            !options.includes(option) &&
            copies.some((f) => f instanceof PDFRadioGroup && f.getOptions().includes(option));
          if (item.value && !elsewhere) field.select(option);
          else if (field.getSelected()?.length) field.clear();
          if (isChoice(field)) field.updateAppearances(fonts.regular);
        }
      }
    } catch (err) {
      if (strict) throw new FormValueError(item.name, err instanceof Error ? err.message : String(err));
    }
  }

  // Fait ici plutôt qu'à l'enregistrement : pdf-lib n'y connaît que l'alphabet latin, et un seul
  // champ impossible à dessiner arrêterait tout. Un champ saisi, lui, doit pouvoir l'être.
  const typedNames = new Set(fields.map((f) => f.name));
  for (const field of form.getFields()) {
    try {
      if (field.needsAppearancesUpdate()) field.defaultUpdateAppearances(fonts.regular);
    } catch (err) {
      if (strict && typedNames.has(field.getName())) {
        throw new FormValueError(field.getName(), err instanceof Error ? err.message : String(err));
      }
      // Sa valeur reste dans le champ, le lecteur PDF la dessinera.
    }
  }

  if (flattenAfterFill) {
    try {
      form.flatten({ updateFieldAppearances: false });
    } catch {
      // ignore flatten warning
    }
  }

  return await pdfDoc.save({ updateFieldAppearances: false });
}

/** Un nom de fichier sur une ligne : le milieu d'un nom long est remplacé par des points. */
function lineName(name: string, max = 48): string {
  const letters = Array.from(plainLine(name));
  return letters.length <= max ? letters.join('') : `${letters.slice(0, max - 17).join('')}…${letters.slice(-16).join('')}`;
}

// ─── 3. Cartouche d'empreinte (texte et QR code) ───
export async function renderCryptoSealCartoucheDataUrl(
  config: CryptoSealConfig,
  file: FileFingerprint | null,
  auditUuid: string,
  language: AppLanguageCode
): Promise<string> {
  const canvas = document.createElement('canvas');
  const [boxWidth, boxHeight] = [760, 250];
  // Deux points par unité : le QR code reste net une fois réduit au bas d'une page.
  canvas.width = boxWidth * 2;
  canvas.height = boxHeight * 2;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  const { lang, texts } = sealTexts(language, deviceHasAll);
  const rtl = lang === 'ar';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';

  const grad = ctx.createLinearGradient(0, 0, boxWidth, boxHeight);
  grad.addColorStop(0, '#f8fafc');
  grad.addColorStop(1, '#eef2ff');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(4, 4, boxWidth - 8, boxHeight - 8, 16);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1d4ed8';
  ctx.stroke();

  ctx.fillStyle = '#1e3a8a';
  ctx.beginPath();
  ctx.roundRect(4, 4, boxWidth - 8, 46, [14, 14, 0, 0]);
  ctx.fill();

  const qrPayload = JSON.stringify({
    v: 'KAONA-FINGERPRINT-1',
    id: auditUuid,
    name: config.signerFullName,
    org: config.signerOrganization,
    ...(file ? { sha256: file.sha256.toLowerCase() } : {}),
    date: new Date().toISOString(),
  });
  const qrDataUrl = await QRCode.toDataURL(qrPayload, {
    width: 330,
    margin: 1,
    errorCorrectionLevel: 'L',
    color: { dark: '#0f172a', light: '#ffffff' },
  });
  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = qrDataUrl;
  });
  // Le QR code est du côté où finissent les lignes, chaque texte est écrit en entier dans la place restante.
  ctx.drawImage(qrImg, rtl ? 20 : boxWidth - 185, 62, 165, 165);
  const textWidth = boxWidth - 185 - 22 - 14;
  const detail = (text: string, y: number, size: number, { weight = '', inset = 22, width = textWidth, height = 24 } = {}) => {
    const font = (at: number) => `${weight}${at}px ${CANVAS_FONT}`;
    const fitted = fitText(text, { width, height }, size, (part, at) => {
      ctx.font = font(at);
      return ctx.measureText(part).width;
    });
    ctx.font = font(fitted.size);
    const step = fitted.size * LINE_HEIGHT;
    fitted.lines.forEach((part, i) => ctx.fillText(part, rtl ? boxWidth - inset : inset, y + (i - (fitted.lines.length - 1) / 2) * step));
  };
  ctx.fillStyle = '#ffffff';
  detail(texts.title, 33, 16, { weight: 'bold ', width: boxWidth - 44 });

  const row = (label: string, value: string, y: number, size: number, weight?: string) =>
    detail(`${label}${lang === 'fr' ? ' :' : ':'} ${value || '—'}`, y, size, { weight });
  ctx.fillStyle = '#0f172a';
  row(texts.name, [config.signerFullName, config.signerOrganization && `(${config.signerOrganization})`].filter(Boolean).join(' '), 82, 18, 'bold ');

  ctx.fillStyle = '#334155';
  row(texts.reason, config.reason && !deviceHasAll(plainLine(config.reason)) ? mentionString('en', 'approved') : config.reason, 108, 14);
  const dateStr = new Date().toLocaleString(lang, { dateStyle: 'short', timeStyle: 'medium' });
  row(texts.date, [dateStr, config.location].filter(Boolean).join(' • '), 132, 14);
  detail(texts.reference.replace('{id}', auditUuid), 156, 14);

  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.roundRect(rtl ? 200 : 20, 174, boxWidth - 220, 54, 8);
  ctx.fill();
  ctx.fillStyle = '#1e40af';
  const line = { weight: 'bold ', inset: 30, width: boxWidth - 240, height: 16 };
  detail(file ? texts.fingerprint.replace('{file}', () => lineName(file.name)) : texts.noFingerprint, 190, 12, line);
  detail(texts.noValue, 222, 10, { ...line, weight: '', height: 14 });
  if (file) {
    ctx.fillStyle = '#0f172a';
    ctx.font = '12px monospace';
    ctx.direction = 'ltr';
    ctx.fillText(file.sha256.toUpperCase(), rtl ? boxWidth - 30 : 30, 207, boxWidth - 240);
  }

  return canvas.toDataURL('image/png');
}

// ─── 4. Empreinte SHA-256 du fichier de l'onglet : page récapitulative et cartouche ───
export async function sealPdfWithCryptographicProof(
  pdfBytes: Uint8Array,
  given: CryptoSealConfig,
  docTitle: string,
  itemsPlacedCount: number,
  language: AppLanguageCode,
  /** Le fichier que la personne peut comparer ; `null` s'il n'y en a pas un seul : aucune empreinte n'est donnée. */
  file: FileFingerprint | null
): Promise<{ sealedBytes: Uint8Array; auditUuid: string }> {
  const auditUuid = `KAOLU-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 8)
    .toUpperCase()}`;

  const pdfDoc = await loadWritablePdf(pdfBytes);
  const { regular: fontRegular, bold: fontBold } = await embedTextFonts(
    pdfDoc,
    [docTitle, file?.name ?? '', given.signerFullName, given.signerEmail, given.signerOrganization, given.reason, given.location, ...Object.values(SEAL_STRINGS[language])]
      .map((text) => plainLine(text || ''))
      .join(' ')
  );
  const fontMono = await pdfDoc.embedFont(StandardFonts.CourierBold);
  // Un motif dont aucune police n'a les lettres est remplacé par la mention anglaise complète.
  const config: CryptoSealConfig =
    given.reason && !fontHasAll(fontRegular, plainLine(given.reason)) && !deviceHasAll(plainLine(given.reason))
      ? { ...given, reason: mentionString('en', 'approved') }
      : given;

  const originalPageCount = pdfDoc.getPageCount();
  const now = new Date();

  // Cartouche en bas de la dernière page
  if (config.placeVisualSealBadgeOnLastPage && originalPageCount > 0) {
    const lastPage = pdfDoc.getPage(originalPageCount - 1);
    const { width } = lastPage.getSize();
    const badgePng = await pdfDoc.embedPng(await renderCryptoSealCartoucheDataUrl(config, file, auditUuid, language));
    const badgeW = Math.min(250, width * 0.42);
    const badgeH = badgeW * (250 / 760);
    lastPage.drawImage(badgePng, {
      x: width - badgeW - 28,
      y: 24,
      width: badgeW,
      height: badgeH,
    });
  }

  // Page récapitulative à la fin du document
  if (config.appendAuditCertificatePage) {
    const { lang, texts } = sealTexts(language, (text) => fontHasAll(fontRegular, text) || deviceHasAll(text));
    const pageW = 595.28;
    const pageH = 841.89;
    const page = pdfDoc.addPage([pageW, pageH]);
    const inner = pageW - 54 * 2;
    const rtl = lang === 'ar';

    const write = async (text: string, place: Omit<Parameters<typeof drawAnyScript>[4], 'color'>, color = rgb(0.08, 0.1, 0.15), font = fontRegular) => {
      // En arabe, la page est en miroir : libellés à droite, valeurs à leur gauche.
      const at = { ...place, x: rtl ? pageW - place.x - place.width : place.x, rtl, color };
      if (await drawAnyScript(pdfDoc, page, font, text, at)) return;
      const known = new Set(font.getCharacterSet());
      const shown = Array.from(plainLine(text), (ch) => (known.has(ch.codePointAt(0)!) ? ch : '?')).join('');
      await drawAnyScript(pdfDoc, page, font, shown, at);
    };

    page.drawRectangle({ x: 0, y: pageH - 95, width: pageW, height: 95, color: rgb(0.08, 0.16, 0.36) });
    await write(texts.title, { x: 54, y: pageH - 46, width: inner, height: 20, size: 15 }, rgb(1, 1, 1), fontBold);
    await write(texts.reference.replace('{id}', auditUuid), { x: 54, y: pageH - 67, width: inner, height: 14, size: 9.5 }, rgb(0.78, 0.85, 0.98));
    // Ce que la page est, et n'est pas, avant toute autre information
    const statement = file ? texts.statement.replace('{file}', () => plainLine(file.name)) : texts.noFile;
    await write(statement, { x: 54, y: pageH - 138, width: inner, height: 70, size: 10.5 }, undefined, fontBold);

    let y = pageH - 186;
    const section = async (title: string, height: number, rows: Array<[string, string]>) => {
      page.drawRectangle({
        x: 40,
        y: y - height,
        width: pageW - 80,
        height,
        color: rgb(0.97, 0.98, 1),
        borderColor: rgb(0.82, 0.87, 0.95),
        borderWidth: 1,
      });
      await write(title, { x: 54, y: y - 22, width: inner, height: 16, size: 10.5 }, rgb(0.12, 0.25, 0.68), fontBold);
      for (const [i, [label, value]] of rows.entries()) {
        const rowY = y - 44 - i * 16;
        await write(label, { x: 54, y: rowY, width: 152, height: 15, size: 9.5 }, rgb(0.25, 0.3, 0.4), fontBold);
        await write(value || '—', { x: 215, y: rowY, width: pageW - 54 - 215, height: 15, size: 9.5 });
      }
      y -= height + 20;
    };

    await section(texts.document, 126, [
      [texts.file, file?.name ?? ''],
      [texts.docTitle, docTitle],
      [texts.pages, String(originalPageCount)],
      [texts.items, String(itemsPlacedCount)],
      // En arabe, la date locale et la date ISO se mêleraient sur une même ligne
      [texts.date, lang === 'ar' ? now.toISOString() : `${now.toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'medium' })} (${now.toISOString()})`],
    ]);
    await section(texts.details, 110, [
      [texts.name, [config.signerFullName, config.signerEmail && `<${config.signerEmail}>`].filter(Boolean).join(' ')],
      [texts.organisation, config.signerOrganization],
      [texts.reason, config.reason],
      [texts.place, config.location],
    ]);
    if (file) {
      const hash = file.sha256.toUpperCase();
      const hashY = y - 44;
      await section(texts.fingerprint.replace('{file}', () => lineName(file.name)), 60, []);
      const hashX = rtl ? pageW - 54 - fontMono.widthOfTextAtSize(hash, 9) : 54;
      page.drawText(hash, { x: hashX, y: hashY, size: 9, font: fontMono, color: rgb(0.05, 0.25, 0.55) });
    }

    const cartouchePng = await pdfDoc.embedPng(await renderCryptoSealCartoucheDataUrl(config, file, auditUuid, language));
    page.drawImage(cartouchePng, { x: 40, y: y - 169, width: pageW - 80, height: (pageW - 80) * (250 / 760) });
  }

  // Référence de l'empreinte dans les propriétés du fichier : un texte, sans valeur de preuve
  const sealMarker = `KAONA_CRYPTO_SEAL_JSON:${JSON.stringify({
    id: auditUuid,
    signer: config.signerFullName,
    org: config.signerOrganization,
    reason: config.reason,
    location: config.location,
    date: now.toLocaleString('fr-FR'),
  })}`;
  pdfDoc.setProducer(`${APP_NAME} (${sealMarker})`);

  const sealedBytes = await pdfDoc.save();
  return { sealedBytes, auditUuid };
}

// ─── 5. Extract Bookmarks / Table of Contents (Native Outlines + Smart Heading Detection) ───
export async function extractBookmarksAndTocFromWorkspace(
  sourceDocs: LoadedSourceDoc[],
  pages: PageDescriptor[],
  annotations: PageAnnotation[]
): Promise<PdfBookmarkItem[]> {
  const bookmarks: PdfBookmarkItem[] = [];

  for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
    const pageDesc = pages[pageIdx];
    const srcDoc = sourceDocs.find((s) => s.id === pageDesc.sourceDocId);
    if (!srcDoc) continue;

    try {
      const pdfjsDoc = await getPdfjsProxy(srcDoc);
      const page = await pdfjsDoc.getPage(pageDesc.sourcePageIndex + 1);
      const textContent = await shownTextContent(page, pageDesc, annotations);
      const rawItems = textContent.items as Array<{
        str?: string;
        transform?: number[];
      }>;

      // Group items by Y coordinate to reconstruct lines and their font height
      const lineMap = new Map<number, { text: string; fontSize: number }>();
      for (const it of rawItems) {
        if (!it.str || !it.str.trim()) continue;
        const y = it.transform ? Math.round(it.transform[5] / 3) * 3 : 0;
        const fontSize = it.transform
          ? Math.round(Math.hypot(it.transform[0], it.transform[1]) * 10) / 10
          : 11;
        const prev = lineMap.get(y);
        if (prev) {
          prev.text += ' ' + it.str.trim();
          prev.fontSize = Math.max(prev.fontSize, fontSize);
        } else {
          lineMap.set(y, { text: it.str.trim(), fontSize });
        }
      }

      const sortedYs = Array.from(lineMap.keys()).sort((a, b) => b - a);
      for (const y of sortedYs) {
        const line = lineMap.get(y)!;
        const t = line.text.replace(/\s+/g, ' ').trim();
        if (t.length < 3 || t.length > 95) continue;

        const isNumberedSection =
          /^(ARTICLE\s+\d+|CHAPITRE\s+\d+|PARTIE\s+[IVX\d]+|TITRE\s+[IVX\d]+|\d+\.\s+[A-ZÉÈÊÀÂÎÔÛ]|\d+\.\d+\s+[A-ZÉÈÊÀÂÎÔÛ])/i.test(
            t
          );
        const isLargeHeading = line.fontSize >= 13.5 && /^[A-ZÉÈÊÀÂÎÔÛ0-9]/.test(t);

        if (isNumberedSection || isLargeHeading) {
          const level = line.fontSize >= 16 ? 0 : isNumberedSection ? 0 : 1;
          // Avoid duplicate consecutive headings on the same page
          if (
            !bookmarks.some(
              (b) => b.pageIndex === pageIdx && b.title.toLowerCase() === t.toLowerCase()
            )
          ) {
            bookmarks.push({
              id: `bm_${pageIdx}_${bookmarks.length}`,
              title: t,
              pageIndex: pageIdx,
              level,
            });
          }
        }
      }
    } catch {
      // ignore page error
    }
  }

  return bookmarks;
}

// ─── 6. Full-Text Search (Ctrl+F) + RGPD Sensitive Pattern Detection with Exact Coordinates ───
export async function searchFullTextInWorkspace(
  sourceDocs: LoadedSourceDoc[],
  pages: PageDescriptor[],
  annotations: PageAnnotation[],
  query: string,
  mode: 'text' | 'rgpd-email' | 'rgpd-phone' | 'rgpd-iban' | 'rgpd-nir' = 'text'
): Promise<SearchMatchItem[]> {
  const matches: SearchMatchItem[] = [];
  if (mode === 'text' && !query.trim()) return matches;

  const regex =
    mode === 'rgpd-email'
      ? /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi
      : mode === 'rgpd-phone'
      ? /(?:(?:\+|00)33[\s.-]?|0)[1-9](?:[\s.-]?\d{2}){4}/g
      : mode === 'rgpd-iban'
      ? /\b[A-Z]{2}\d{2}[A-Z0-9\s]{12,30}\b/g
      : mode === 'rgpd-nir'
      ? /\b[12]\s?\d{2}\s?(?:0[1-9]|1[0-2])\s?\d{2}\s?\d{3}\s?\d{3}(?:\s?\d{2})?\b/g
      : new RegExp(query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');

  for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
    const pageDesc = pages[pageIdx];
    const srcDoc = sourceDocs.find((s) => s.id === pageDesc.sourceDocId);
    if (!srcDoc) continue;

    try {
      const pdfjsDoc = await getPdfjsProxy(srcDoc);
      const page = await pdfjsDoc.getPage(pageDesc.sourcePageIndex + 1);
      const viewport = page.getViewport({ scale: 1 });
      const pageW = viewport.width || pageDesc.width || 595;
      const pageH = viewport.height || pageDesc.height || 842;

      const textContent = await shownTextContent(page, pageDesc, annotations);
      const rawItems = textContent.items as Array<{
        str?: string;
        transform?: number[];
        width?: number;
        height?: number;
      }>;

      for (let i = 0; i < rawItems.length; i++) {
        const it = rawItems[i];
        if (!it.str) continue;
        regex.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(it.str)) !== null) {
          const tx = it.transform ? it.transform[4] : 50;
          const ty = it.transform ? it.transform[5] : pageH / 2;
          const fontH = it.transform
            ? Math.hypot(it.transform[0], it.transform[1])
            : it.height || 12;
          const itemW = it.width || it.str.length * (fontH * 0.55);

          // Estimate sub-box within the text item for the matched substring
          const startRatio = m.index / Math.max(1, it.str.length);
          const lenRatio = m[0].length / Math.max(1, it.str.length);

          const boxX = (tx + itemW * startRatio) / pageW;
          const boxW = Math.max(0.035, (itemW * lenRatio) / pageW + 0.01);
          // PDF coordinates have origin at bottom-left; convert to top-left 0..1
          const boxY = Math.max(0.01, Math.min(0.96, 1 - (ty + fontH * 1.1) / pageH));
          const boxH = Math.max(0.022, (fontH * 1.45) / pageH);

          matches.push({
            id: `match_${pageIdx}_${i}_${ m.index}`,
            pageIndex: pageIdx,
            pageId: pageDesc.id,
            matchedText: m[0],
            snippet: it.str.trim(),
            x: Math.max(0.01, Math.min(0.95, boxX)),
            y: boxY,
            width: Math.min(1 - boxX - 0.01, boxW),
            height: boxH,
          });
        }
      }
    } catch {
      // ignore page error
    }
  }

  return matches;
}

// ─── 7. Apply Customizable Legal Headers, Footers & Bates Numbering to Exported PDF ───
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

export async function applyLegalHeaderFooterAndBatesToPdfBytes(
  pdfBytes: Uint8Array,
  config: LegalHeaderFooterConfig,
  docTitle: string
): Promise<Uint8Array> {
  if (!config.enabled && !config.batesEnabled) return pdfBytes;

  const pdfDoc = await loadWritablePdf(pdfBytes);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const totalPages = pdfDoc.getPageCount();
  const dateStr = new Date().toLocaleDateString('fr-FR');
  const col = hexToRgb(config.color || '#334155');
  const fontSize = config.fontSize || 9;

  const replaceVars = (tpl: string, pageNum: number, batesStr: string): string => {
    return sanitizeWinAnsi(
      tpl
        .replace(/\{page\}/gi, String(pageNum))
        .replace(/\{total\}/gi, String(totalPages))
        .replace(/\{date\}/gi, dateStr)
        .replace(/\{title\}/gi, docTitle || 'Document')
        .replace(/\{bates\}/gi, batesStr)
    );
  };

  for (let i = 0; i < totalPages; i++) {
    const page = pdfDoc.getPage(i);
    const { width, height } = page.getSize();
    const pageNum = i + 1;
    const batesNum = String((config.batesStartNumber || 1) + i).padStart(
      config.batesDigits || 4,
      '0'
    );
    const batesStr = `${config.batesPrefix || 'PIÈCE N°'} ${batesNum}`;

    // Header
    if (config.enabled) {
      const hY = height - 22;
      if (config.headerLeft) {
        const txt = replaceVars(config.headerLeft, pageNum, batesStr);
        page.drawText(txt, {
          x: 32,
          y: hY,
          size: fontSize,
          font,
          color: rgb(col.r, col.g, col.b),
        });
      }
      if (config.headerCenter) {
        const txt = replaceVars(config.headerCenter, pageNum, batesStr);
        const w = font.widthOfTextAtSize(txt, fontSize);
        page.drawText(txt, {
          x: (width - w) / 2,
          y: hY,
          size: fontSize,
          font,
          color: rgb(col.r, col.g, col.b),
        });
      }
      if (config.headerRight) {
        const txt = replaceVars(config.headerRight, pageNum, batesStr);
        const w = font.widthOfTextAtSize(txt, fontSize);
        page.drawText(txt, {
          x: width - w - 32,
          y: hY,
          size: fontSize,
          font,
          color: rgb(col.r, col.g, col.b),
        });
      }
      if (config.showSeparatorLine && (config.headerLeft || config.headerCenter || config.headerRight)) {
        page.drawLine({
          start: { x: 32, y: height - 27 },
          end: { x: width - 32, y: height - 27 },
          thickness: 0.6,
          color: rgb(0.78, 0.82, 0.88),
        });
      }

      // Footer
      const fY = 16;
      if (config.showSeparatorLine && (config.footerLeft || config.footerCenter || config.footerRight)) {
        page.drawLine({
          start: { x: 32, y: 27 },
          end: { x: width - 32, y: 27 },
          thickness: 0.6,
          color: rgb(0.78, 0.82, 0.88),
        });
      }
      if (config.footerLeft) {
        const txt = replaceVars(config.footerLeft, pageNum, batesStr);
        page.drawText(txt, {
          x: 32,
          y: fY,
          size: fontSize,
          font,
          color: rgb(col.r, col.g, col.b),
        });
      }
      if (config.footerCenter) {
        const txt = replaceVars(config.footerCenter, pageNum, batesStr);
        const w = font.widthOfTextAtSize(txt, fontSize);
        page.drawText(txt, {
          x: (width - w) / 2,
          y: fY,
          size: fontSize,
          font,
          color: rgb(col.r, col.g, col.b),
        });
      }
      if (config.footerRight) {
        const txt = replaceVars(config.footerRight, pageNum, batesStr);
        const w = font.widthOfTextAtSize(txt, fontSize);
        page.drawText(txt, {
          x: width - w - 32,
          y: fY,
          size: fontSize,
          font,
          color: rgb(col.r, col.g, col.b),
        });
      }
    }

    // Bates stamp badge in top-right if batesEnabled
    if (config.batesEnabled) {
      const bTxt = sanitizeWinAnsi(`${batesStr}  |  P.${pageNum}/${totalPages}`);
      const bW = fontBold.widthOfTextAtSize(bTxt, 8.5) + 14;
      page.drawRectangle({
        x: width - bW - 24,
        y: height - 24,
        width: bW,
        height: 15,
        color: rgb(0.95, 0.97, 1),
        borderColor: rgb(0.2, 0.4, 0.8),
        borderWidth: 0.8,
      });
      page.drawText(bTxt, {
        x: width - bW - 17,
        y: height - 19.5,
        size: 8.5,
        font: fontBold,
        color: rgb(0.12, 0.25, 0.68),
      });
    }
  }

  return await pdfDoc.save();
}
