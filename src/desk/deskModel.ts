import type { LucideIcon } from 'lucide-react';
import type { DeskKey } from './deskStrings';

/** Pages that the window draws itself. A tool that keeps its own component opens as a page over them. */
export const DESK_BASE_PAGES = ['home', 'files', 'merge', 'convert', 'send', 'all', 'disk', 'dup', 'free', 'library', 'filetool', 'start', 'compress', 'protect', 'ocr'] as const;
export type DeskBasePage = (typeof DESK_BASE_PAGES)[number];

export type DeskFamily = 'famRead' | 'famPages' | 'famSign' | 'famCreate' | 'famMany';
export const DESK_FAMILIES: DeskFamily[] = ['famRead', 'famPages', 'famSign', 'famCreate', 'famMany'];

export interface DeskToolDef {
  id: string;
  family: DeskFamily;
  name: DeskKey;
  note: DeskKey;
  /** Entry of the tool catalogue of the app that it runs. */
  catalog?: string;
  /** Works on the document shown: without one, the file picker opens first. */
  needsDoc?: boolean;
  /** Works on files of this computer (desktop app only). */
  files?: boolean;
}

const tool = (id: string, family: DeskFamily, extra: Partial<DeskToolDef> = {}): DeskToolDef => ({
  id,
  family,
  name: `t.${id}` as DeskKey,
  note: `d.${id}` as DeskKey,
  ...extra,
});

/** Every tool of the app apart from the pages of the sidebar, by family. */
export const DESK_TOOLS: DeskToolDef[] = [
  tool('ocr', 'famRead', { name: 'scanText', catalog: 'searchable-ocr' }),
  tool('pageText', 'famRead', { catalog: 'ocr', needsDoc: true }),
  tool('tables', 'famRead', { catalog: 'tables-csv', needsDoc: true }),
  tool('translate', 'famRead', { catalog: 'translate-page', needsDoc: true }),
  tool('check', 'famRead', { catalog: 'ai-audit', needsDoc: true }),
  tool('compare', 'famRead', { catalog: 'compare', needsDoc: true }),
  tool('copyArea', 'famRead', { catalog: 'snippet-pin', needsDoc: true }),
  tool('fonts', 'famRead', { catalog: 'fonts-colors', needsDoc: true }),
  tool('attachments', 'famRead', { catalog: 'facturx', needsDoc: true }),
  tool('properties', 'famRead', { needsDoc: true }),

  tool('organize', 'famPages', { needsDoc: true }),
  tool('split', 'famPages', { catalog: 'smart-split', needsDoc: true }),
  tool('booklet', 'famPages', { catalog: 'nup-booklet', needsDoc: true }),
  tool('straighten', 'famPages', { catalog: 'scan-a4' }),
  tool('clean', 'famPages', { catalog: 'magic-clean', needsDoc: true }),
  tool('idCard', 'famPages', { catalog: 'id-card' }),
  tool('numbers', 'famPages', { catalog: 'bates', needsDoc: true }),
  tool('watermark', 'famPages', { catalog: 'watermark', needsDoc: true }),
  tool('splitView', 'famPages', { catalog: 'split-view', needsDoc: true }),
  tool('print', 'famPages', { catalog: 'print-preview', needsDoc: true }),

  tool('initials', 'famSign', { catalog: 'auto-parapheur', needsDoc: true }),
  tool('signers', 'famSign', { catalog: 'multi-signer', needsDoc: true }),
  tool('certificate', 'famSign', { catalog: 'pades-pkcs12', needsDoc: true }),
  tool('hide', 'famSign', { catalog: 'smart-auto-redact', needsDoc: true }),
  tool('strip', 'famSign', { catalog: 'sanitize-repair', needsDoc: true }),
  tool('password', 'famSign', { catalog: 'password-encrypt', needsDoc: true }),
  tool('fingerprint', 'famSign', { files: true }),
  tool('stamps', 'famSign', { needsDoc: true }),
  tool('seal', 'famSign', { catalog: 'crypto-seal', needsDoc: true }),

  tool('templates', 'famCreate', { name: 'tTemplates', note: 'nTemplates', catalog: 'template-gallery' }),
  tool('markdown', 'famCreate', { catalog: 'markdown-studio' }),
  tool('form', 'famCreate', { catalog: 'acroform-builder', needsDoc: true }),
  tool('fill', 'famCreate', { catalog: 'forms', needsDoc: true }),
  tool('slides', 'famCreate', { catalog: 'keynote-decor' }),
  tool('present', 'famCreate', { catalog: 'presentation-stage', needsDoc: true }),
  tool('slidesOut', 'famCreate', { catalog: 'pptx-video-export', needsDoc: true }),
  tool('qr', 'famCreate', { catalog: 'qrcode', needsDoc: true }),
  tool('images', 'famCreate', { catalog: 'images-to-pdf' }),
  tool('word', 'famCreate', { catalog: 'office-export', needsDoc: true }),

  tool('invoices', 'famMany', { catalog: 'invoice-accounting' }),
  tool('batch', 'famMany', { catalog: 'batch-studio' }),
  tool('einvoice', 'famMany', { catalog: 'facturx', needsDoc: true }),
  tool('rename', 'famMany', { name: 'rename', files: true }),
  tool('tags', 'famMany', { files: true }),
  tool('books', 'famMany', { files: true }),
  tool('photo', 'famMany', { files: true }),
  tool('zip', 'famMany', { files: true }),
];

/** Catalogue entries that are pages of the sidebar. */
export const DESK_NAV_CATALOG: Record<string, string> = {
  'anti-usurpation': 'protect',
  'media-compressor': 'compress',
  'lan-transfer': 'send',
  'qr-bridge': 'send',
};

export type DeskIcon = LucideIcon;

/** One entry the sidebar, the home and "All tools" can show. */
export interface DeskEntry {
  id: string;
  icon: DeskIcon;
  name: string;
  note: string;
  run: () => void;
}

// ── What the user keeps: pinned tools and the tiles of the home ──
export const DEFAULT_PINS = ['ocr', 'rename'];
export const DEFAULT_TILES = ['open', 'blank', 'templates', 'phone'];
const KEYS = { pins: 'kaona:desk:pins', tiles: 'kaona:desk:tiles', recent: 'kaona:desk:recent', view: 'kaona:desk:toolsView' } as const;

function readIds(key: string, usual: string[]): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (Array.isArray(saved)) return [...new Set(saved.filter((x): x is string => typeof x === 'string'))].slice(0, 40);
  } catch {
    // Unreadable: the usual list.
  }
  return usual;
}
export function keep(key: keyof typeof KEYS, value: unknown): void {
  try {
    localStorage.setItem(KEYS[key], JSON.stringify(value));
  } catch {
    // Preference only.
  }
}
export const readPins = () => readIds(KEYS.pins, DEFAULT_PINS);
export const readTiles = () => readIds(KEYS.tiles, DEFAULT_TILES);
export function readKept<T>(key: 'recent' | 'view', usual: T): T {
  try {
    const raw = localStorage.getItem(KEYS[key]);
    return raw === null ? usual : (JSON.parse(raw) as T);
  } catch {
    return usual;
  }
}

/** Moves one item of a list to another place. */
export function moved<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
