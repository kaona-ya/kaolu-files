import { APP_NAME, EARLIER_APP_NAMES } from '../config/brand.ts';
import { tx } from '../i18n/phrases.ts';

// Chromium / Brave / Edge / Vivaldi Manifest V3 Extension Bridge for Kaolu Files

export interface ExtensionSourceRequest {
  sourceUrl: string;
  explicitFileName?: string;
  /** Per-install key proving the viewer URL was built by the extension itself */
  navKey?: string;
}

export interface FetchedExtensionDocument {
  ok: true;
  bytes: Uint8Array;
  fileName: string;
  ext: string;
  sourceUrl: string;
  contentType: string;
}

export interface FetchedExtensionError {
  ok: false;
  errorCode:
    | 'FILE_SCHEME_NOT_ALLOWED'
    | 'AUTH_OR_HTML_RESPONSE'
    | 'NETWORK_ERROR'
    /** The person answered no to a redirect leading to another site */
    | 'REDIRECT_DECLINED'
    /** The redirect does not say where it leads, or leads out of the web */
    | 'REDIRECT_BLOCKED'
    /** The background relay cannot hand over a document this large */
    | 'TOO_LARGE'
    /** The server answered with no bytes */
    | 'EMPTY_FILE';
  message: string;
  sourceUrl: string;
}

type ChromeRuntimeLike = {
  id?: string;
  getManifest?: () => { version?: string };
  /** Firefox only */
  getBrowserInfo?: unknown;
  sendMessage?: (
    message: Record<string, unknown>,
    callback?: (response: Record<string, unknown> | undefined) => void
  ) => void;
};

type ChromeStorageLike = {
  local?: { get?: (key: string) => Promise<Record<string, unknown>> };
};

type RequestDetails = {
  url: string;
  tabId: number;
  redirectUrl?: string;
  initiator?: string;
  originUrl?: string;
  statusCode?: number;
  responseHeaders?: { name: string; value?: string }[];
  error?: string;
};
type RequestEvent = {
  addListener: (
    listener: (details: RequestDetails) => void,
    filter: { urls: string[] },
    extra?: string[]
  ) => void;
  removeListener: (listener: (details: RequestDetails) => void) => void;
};
type ChromeWebRequestLike = {
  onBeforeRedirect?: RequestEvent;
  onHeadersReceived?: RequestEvent;
  onErrorOccurred?: RequestEvent;
};

type ChromeTabsLike = {
  create?: (props: { url: string }) => void;
  getCurrent?: (callback: (tab?: { id?: number }) => void) => void;
  update?: (tabId: number, props: { url: string }) => void;
};

function getChromeApi(): {
  runtime?: ChromeRuntimeLike;
  tabs?: ChromeTabsLike;
  storage?: ChromeStorageLike;
  webRequest?: ChromeWebRequestLike;
} | null {
  const g = globalThis as unknown as {
    chrome?: {
      runtime?: ChromeRuntimeLike;
      tabs?: ChromeTabsLike;
      storage?: ChromeStorageLike;
      webRequest?: ChromeWebRequestLike;
    };
  };
  return g.chrome || null;
}

export function isBrowserExtensionRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if (
    window.location.protocol === 'chrome-extension:' ||
    window.location.protocol === 'moz-extension:'
  ) {
    return true;
  }
  const c = getChromeApi();
  return Boolean(c?.runtime?.id && !window.kaonaDesktop);
}

export function getExtensionManifestVersion(): string | null {
  try {
    const c = getChromeApi();
    return c?.runtime?.getManifest?.()?.version || null;
  } catch {
    return null;
  }
}

/**
 * Parses either:
 * 1) `?kaona_src=<encodeURIComponent(url)>&kaona_name=<encodeURIComponent(name)>&kaona_k=<key>`
 * 2) `#kaona_k=<key>&kaona_raw_src=<unencoded full URL from declarativeNetRequest regexSubstitution \0>`
 *    (legacy: `#kaona_raw_src=<url>` without key)
 */
export function parseExtensionSourceRequest(): ExtensionSourceRequest | null {
  if (typeof window === 'undefined') return null;

  try {
    const searchParams = new URLSearchParams(window.location.search);
    const querySrc = searchParams.get('kaona_src');
    if (querySrc && /^(https?|file|blob):/i.test(querySrc.trim())) {
      const explicitFileName = searchParams.get('kaona_name') || undefined;
      return {
        sourceUrl: querySrc.trim(),
        explicitFileName: explicitFileName ? explicitFileName.trim() : undefined,
        navKey: searchParams.get('kaona_k') || undefined,
      };
    }

    const hash = window.location.hash || '';
    // The raw URL is unencoded and may itself contain `&` or `#`: only the fixed prefix is parsed
    const keyedRaw = hash.match(/^#kaona_k=([a-f0-9]{1,64})&kaona_raw_src=([\s\S]+)$/i);
    if (keyedRaw) {
      const rawUrl = keyedRaw[2].trim();
      if (rawUrl && /^(https?|file):/i.test(rawUrl)) {
        return { sourceUrl: rawUrl, navKey: keyedRaw[1] };
      }
    }
    if (hash.startsWith('#kaona_raw_src=')) {
      const rawUrl = hash.slice('#kaona_raw_src='.length).trim();
      if (rawUrl && /^(https?|file):/i.test(rawUrl)) {
        return { sourceUrl: rawUrl };
      }
    }

    if (hash.startsWith('#kaona_src=')) {
      const hashParams = new URLSearchParams(hash.slice(1));
      const encodedSrc = hashParams.get('kaona_src');
      if (encodedSrc && /^(https?|file|blob):/i.test(encodedSrc.trim())) {
        return {
          sourceUrl: encodedSrc.trim(),
          explicitFileName: hashParams.get('kaona_name') || undefined,
          navKey: hashParams.get('kaona_k') || undefined,
        };
      }
    }
  } catch {
    // Ignore malformed URL parameters
  }

  return null;
}

/**
 * True when the viewer URL carries this install's navigation key, i.e. it was built by the
 * extension (redirect rule, context menu, popup). A web page that crafts the viewer URL cannot
 * know the key; the caller must then ask the user before fetching with their session.
 * Outside the extension there is no ambient cross-site session to protect: always true.
 */
export async function isTrustedExtensionNavigation(req: ExtensionSourceRequest): Promise<boolean> {
  if (!isBrowserExtensionRuntime()) return true;
  if (/^blob:/i.test(req.sourceUrl)) return true;
  if (!req.navKey) return false;
  try {
    const stored = await getChromeApi()?.storage?.local?.get?.('kaona_ext_nav_key');
    const expected = stored ? stored['kaona_ext_nav_key'] : null;
    return typeof expected === 'string' && expected.length >= 32 && expected === req.navKey;
  } catch {
    return false;
  }
}

export function formatCompactWebSourceLabel(url: string): {
  host: string;
  shortPath: string;
  isLocalFile: boolean;
} {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'file:') {
      const segments = decodeURIComponent(parsed.pathname).split('/').filter(Boolean);
      const last = segments[segments.length - 1] || 'document.pdf';
      return {
        host: tx`Fichier local`,
        shortPath: last,
        isLocalFile: true,
      };
    }
    const host = parsed.hostname.replace(/^www\./i, '');
    const segments = decodeURIComponent(parsed.pathname).split('/').filter(Boolean);
    const lastSeg = segments[segments.length - 1] || 'document.pdf';
    return {
      host,
      shortPath: lastSeg.length > 34 ? `${lastSeg.slice(0, 31)}…` : lastSeg,
      isLocalFile: false,
    };
  } catch {
    return {
      host: 'Web',
      shortPath: 'document.pdf',
      isLocalFile: false,
    };
  }
}

function parseContentDispositionFileName(headerVal: string | null): string | null {
  if (!headerVal) return null;
  // RFC 5987 filename*=UTF-8''...
  const utf8Match = headerVal.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^"+|"+$/g, ''));
      if (decoded) return sanitizeFileName(decoded);
    } catch {
      // Fallback to standard filename=
    }
  }

  const quotedMatch = headerVal.match(/filename\s*=\s*"([^"]+)"/i);
  if (quotedMatch?.[1]) {
    return sanitizeFileName(quotedMatch[1]);
  }

  const plainMatch = headerVal.match(/filename\s*=\s*([^;\s\r\n]+)/i);
  if (plainMatch?.[1]) {
    return sanitizeFileName(plainMatch[1].replace(/^"+|"+$/g, ''));
  }

  return null;
}

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Document.pdf';
}

function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  // PDF spec allows "%PDF-" anywhere within the first 1024 bytes
  const limit = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

function hasZipMagicHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 && // P
    bytes[1] === 0x4b && // K
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function looksLikeHtmlLoginOrError(bytes: Uint8Array, contentType: string): boolean {
  if (/text\/html|application\/xhtml/i.test(contentType) && !hasPdfMagicHeader(bytes)) {
    return true;
  }
  if (bytes.length > 0 && !hasPdfMagicHeader(bytes) && !hasZipMagicHeader(bytes)) {
    const head = new TextDecoder('utf-8', { fatal: false })
      .decode(bytes.subarray(0, Math.min(bytes.length, 512)))
      .trimStart()
      .toLowerCase();
    if (head.startsWith('<!doctype html') || head.startsWith('<html')) {
      return true;
    }
  }
  return false;
}

function inferFileNameAndExt(
  sourceUrl: string,
  explicitName: string | undefined,
  contentDisposition: string | null,
  contentType: string,
  bytes: Uint8Array
): { fileName: string; ext: string } {
  const SUPPORTED =
    /\.(pdf|epub|fb2|cbz|md|markdown|mdx|txt|key|pptx|docx|odt|xlsx|csv)$/i;

  let candidate =
    parseContentDispositionFileName(contentDisposition) ||
    (explicitName ? sanitizeFileName(explicitName) : null);

  if (!candidate) {
    try {
      const u = new URL(sourceUrl);
      const segs = decodeURIComponent(u.pathname).split('/').filter(Boolean);
      const last = segs[segs.length - 1];
      if (last) {
        candidate = sanitizeFileName(last);
      }
    } catch {
      candidate = 'Document.pdf';
    }
  }

  if (!candidate) candidate = 'Document.pdf';

  let extMatch = candidate.match(SUPPORTED);
  if (!extMatch) {
    if (hasPdfMagicHeader(bytes) || /application\/(x-)?pdf/i.test(contentType)) {
      candidate = `${candidate}.pdf`;
    } else if (/epub/i.test(contentType)) {
      candidate = `${candidate}.epub`;
    } else if (/markdown/i.test(contentType)) {
      candidate = `${candidate}.md`;
    } else {
      candidate = `${candidate}.pdf`;
    }
    extMatch = candidate.match(SUPPORTED);
  }

  const ext = (extMatch ? extMatch[1] : 'pdf').toLowerCase();
  return { fileName: candidate, ext };
}

function fetchFileUrlViaXhr(fileUrl: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', fileUrl, true);
    xhr.responseType = 'arraybuffer';
    xhr.onload = () => {
      if ((xhr.status === 0 || xhr.status === 200) && xhr.response) {
        const bytes = new Uint8Array(xhr.response as ArrayBuffer);
        if (bytes.byteLength > 0) {
          resolve(bytes);
          return;
        }
      }
      reject(new Error(`XHR file load failed (status ${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('XHR file:// access denied or file missing'));
    xhr.send();
  });
}

function sendExtensionMessage(
  payload: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    const c = getChromeApi();
    if (!c?.runtime?.sendMessage) {
      resolve(null);
      return;
    }
    try {
      c.runtime.sendMessage(payload, (res) => {
        resolve(res || null);
      });
    } catch {
      resolve(null);
    }
  });
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i) & 0xff;
  }
  return out;
}

/** Asked before following a redirect that leaves the site; `true` to follow it. */
export type AskRedirect = (from: string, to: string) => boolean | Promise<boolean>;

type Step<T> = { answer: T } | { redirectedTo: string | null };
const MAX_REDIRECTS = 10;

const REDIRECT_STATUSES = [301, 302, 303, 307, 308];

/** Destination of a 3xx answer, from its headers; null unless it is stated exactly once. */
function redirectTarget(details: RequestDetails, asked: string): string | null {
  const locations = (details.responseHeaders || []).filter((h) => h.name.toLowerCase() === 'location');
  if (locations.length !== 1 || !locations[0].value) return null;
  try {
    return new URL(locations[0].value, asked).href;
  } catch {
    return null;
  }
}

/** Id of the tab showing this page, or undefined when the browser does not give it. */
function currentTabId(): Promise<number | undefined> {
  return new Promise((resolve) => {
    const tabs = getChromeApi()?.tabs;
    if (!tabs?.getCurrent) resolve(undefined);
    else tabs.getCurrent((tab) => resolve(tab?.id));
  });
}

/**
 * Requests one address without following its redirect. The browser hides where a redirect leads
 * from `fetch`, so the destination is read from the extension's request events: a redirect event
 * in Chromium, the headers of the 3xx answer in Firefox.
 */
async function fetchOneAddress(url: string, init: RequestInit): Promise<Step<Response>> {
  const chromeApi = getChromeApi();
  const events = chromeApi?.webRequest;
  const firefox = typeof chromeApi?.runtime?.getBrowserInfo === 'function';
  const tabId = firefox ? await currentTabId() : undefined;
  const asked = new URL(url);
  asked.hash = '';
  let destination: string | null = null;
  let unsafe = false;
  let arrived = () => {};
  const seen = new Promise<void>((resolve) => (arrived = resolve));
  const soon = () => Promise.race([seen, new Promise((resolve) => setTimeout(resolve, 1000))]);
  const listeners: [RequestEvent, (details: RequestDetails) => void][] = [];
  const listen = (
    event: RequestEvent | undefined,
    listener: (details: RequestDetails) => void,
    extra?: string[]
  ) => {
    if (!event) return;
    const filter = { urls: ['http://*/*', 'https://*/*'] };
    if (extra) event.addListener(listener, filter, extra);
    else event.addListener(listener, filter);
    listeners.push([event, listener]);
  };
  if (firefox) {
    listen(
      events?.onHeadersReceived,
      (details) => {
        // This tab, and a request made by a page of the extension itself
        if (tabId === undefined || details.tabId !== tabId || details.url !== asked.href) return;
        if (!details.originUrl?.startsWith(`${window.location.origin}/`)) return;
        if (!REDIRECT_STATUSES.includes(details.statusCode ?? 0)) return;
        destination = redirectTarget(details, asked.href);
        arrived();
      },
      ['responseHeaders']
    );
  } else {
    const ours = (details: RequestDetails) =>
      details.tabId >= 0 &&
      details.url === asked.href &&
      (!details.initiator || details.initiator === window.location.origin);
    listen(events?.onBeforeRedirect, (details) => {
      if (!ours(details)) return;
      destination = details.redirectUrl ?? null;
      arrived();
    });
    // Chromium fails the request itself when the redirect leaves the web
    listen(events?.onErrorOccurred, (details) => {
      if (!ours(details)) return;
      unsafe = details.error === 'net::ERR_UNSAFE_REDIRECT';
      arrived();
    });
  }
  try {
    let answer: Response;
    try {
      answer = await fetch(url, { ...init, redirect: 'manual' });
    } catch (err) {
      if (!firefox && events?.onErrorOccurred) await soon();
      if (unsafe) return { redirectedTo: null };
      throw err;
    }
    if (answer.type !== 'opaqueredirect') return { answer };
    if (listeners.length) await soon();
    return { redirectedTo: destination };
  } finally {
    for (const [event, listener] of listeners) event.removeListener(listener);
  }
}

/** The same host and port once a leading « www. » is set aside, never leaving https for http. */
function isSameSite(from: URL, to: URL): boolean {
  const bare = (host: string) => host.replace(/^www\./, '');
  return (
    bare(from.hostname) === bare(to.hostname) &&
    from.port === to.port &&
    (from.protocol === to.protocol || to.protocol === 'https:')
  );
}

/** Follows redirects one address at a time: freely within an accepted site, after a yes towards another. */
async function followRedirects<T>(
  start: string,
  accepted: Set<string>,
  request: (url: string) => Promise<Step<T>>,
  ask: AskRedirect
): Promise<{ answer: T; url: string } | { refused: 'REDIRECT_DECLINED' | 'REDIRECT_BLOCKED' }> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const step = await request(url);
    if ('answer' in step) return { answer: step.answer, url };
    if (!step.redirectedTo || !/^https?:/i.test(step.redirectedTo)) break;
    const next = step.redirectedTo;
    const from = new URL(url);
    const to = new URL(next);
    if (!accepted.has(to.origin)) {
      // Once on https, going back to http is asked like any other site.
      if (isSameSite(from, to)) accepted.delete(from.origin);
      else if (!(await ask(url, next))) return { refused: 'REDIRECT_DECLINED' };
      accepted.add(to.origin);
    }
    url = next;
  }
  return { refused: 'REDIRECT_BLOCKED' };
}

export async function fetchExtensionSourceDocument(
  req: ExtensionSourceRequest,
  askRedirect: AskRedirect = () => false
): Promise<FetchedExtensionDocument | FetchedExtensionError> {
  const { sourceUrl, explicitFileName } = req;

  // 1. Local file:// URL handling
  if (/^file:/i.test(sourceUrl)) {
    try {
      let bytes: Uint8Array;
      try {
        const r = await fetch(sourceUrl);
        const buf = await r.arrayBuffer();
        bytes = new Uint8Array(buf);
        if (bytes.byteLength === 0) {
          throw new Error('Empty file response');
        }
      } catch {
        bytes = await fetchFileUrlViaXhr(sourceUrl);
      }

      const { fileName, ext } = inferFileNameAndExt(
        sourceUrl,
        explicitFileName,
        null,
        '',
        bytes
      );
      return {
        ok: true,
        bytes,
        fileName,
        ext,
        sourceUrl,
        contentType: ext === 'pdf' ? 'application/pdf' : 'application/octet-stream',
      };
    } catch {
      return {
        ok: false,
        errorCode: 'FILE_SCHEME_NOT_ALLOWED',
        message:
          tx`Activez « Autoriser l’accès aux URL de fichiers » dans les détails de l’extension {appName} pour ouvrir directement les fichiers locaux (file://).`,
        sourceUrl,
      };
    }
  }

  // 2. HTTP / HTTPS / Blob URL handling (with credentials + SameSite=Strict background fallback)
  try {
    const init: RequestInit = {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/pdf,application/epub+zip,application/octet-stream,*/*;q=0.9',
      },
    };
    const refusal = (errorCode: 'REDIRECT_DECLINED' | 'REDIRECT_BLOCKED'): FetchedExtensionError => ({
      ok: false,
      errorCode,
      message: '',
      sourceUrl,
    });
    // Outside the extension the browser itself keeps other sites' sessions out of the request
    const stepByStep = isBrowserExtensionRuntime() && /^https?:/i.test(sourceUrl);
    const accepted = new Set(stepByStep ? [new URL(sourceUrl).origin] : []);
    const first = stepByStep
      ? await followRedirects(sourceUrl, accepted, (url) => fetchOneAddress(url, init), askRedirect)
      : { answer: await fetch(sourceUrl, init), url: sourceUrl };
    if ('refused' in first) return refusal(first.refused);
    const res = first.answer;

    const contentType = res.headers.get('content-type') || '';
    const contentDisposition = res.headers.get('content-disposition');
    const bytes = res.ok ? new Uint8Array(await res.arrayBuffer()) : new Uint8Array(0);

    if (res.ok && bytes.byteLength > 0 && !looksLikeHtmlLoginOrError(bytes, contentType)) {
      const { fileName, ext } = inferFileNameAndExt(
        res.url || sourceUrl,
        explicitFileName,
        contentDisposition,
        contentType,
        bytes
      );
      return {
        ok: true,
        bytes,
        fileName,
        ext,
        sourceUrl,
        contentType,
      };
    }

    // Fallback: ask background Service Worker to attach SameSite=Strict cookies via scoped session rule
    const second = await followRedirects(
      sourceUrl,
      accepted,
      async (url) => {
        const answer = await sendExtensionMessage({ type: 'KAONA_FETCH_WITH_STRICT_COOKIES', url });
        return answer?.redirected
          ? { redirectedTo: typeof answer.redirectUrl === 'string' ? answer.redirectUrl : null }
          : { answer };
      },
      askRedirect
    );
    if ('refused' in second) return refusal(second.refused);
    const fallback = second.answer;

    if (fallback && fallback.ok === true && typeof fallback.base64 === 'string') {
      const strictBytes = decodeBase64ToBytes(fallback.base64);
      const strictType = String(fallback.contentType || '');
      const strictDisp =
        typeof fallback.contentDisposition === 'string'
          ? fallback.contentDisposition
          : null;

      if (
        strictBytes.byteLength > 0 &&
        !looksLikeHtmlLoginOrError(strictBytes, strictType)
      ) {
        const { fileName, ext } = inferFileNameAndExt(
          second.url,
          explicitFileName,
          strictDisp,
          strictType,
          strictBytes
        );
        return {
          ok: true,
          bytes: strictBytes,
          fileName,
          ext,
          sourceUrl,
          contentType: strictType,
        };
      }
    }

    if (fallback?.tooLarge) {
      return {
        ok: false,
        errorCode: 'TOO_LARGE',
        message:
          tx`Ce document est trop gros pour être transmis à la page de lecture. Téléchargez-le, puis ouvrez-le dans {appName}.`,
        sourceUrl,
      };
    }

    if (fallback?.ok ? fallback.base64 === '' : res.ok && bytes.byteLength === 0) {
      return { ok: false, errorCode: 'EMPTY_FILE', message: tx`Ce fichier est vide (0 octet).`, sourceUrl };
    }

    return {
      ok: false,
      errorCode: 'AUTH_OR_HTML_RESPONSE',
      message:
        tx`Ce lien nécessite une session active ou a renvoyé une page web au lieu d’un fichier PDF.`,
      sourceUrl,
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      message: tx`Impossible de récupérer ce document depuis le navigateur.`,
      sourceUrl,
    };
  }
}

export function openExtensionDetailsSettings(): void {
  const c = getChromeApi();
  const extId = c?.runtime?.id;
  if (extId && c?.tabs?.create) {
    c.tabs.create({ url: `chrome://extensions/?id=${extId}` });
  }
}

export async function openUrlInNativeBrowserViewer(url: string): Promise<void> {
  const c = getChromeApi();
  if (c?.runtime?.sendMessage) {
    const res = await sendExtensionMessage({
      type: 'KAONA_OPEN_NATIVE_VIEWER',
      url,
    });
    if (res && res.ok) return;
  }
  window.location.href = url;
}

const DESKTOP_LOOPBACK_ORIGIN = 'http://127.0.0.1:47832';
const DESKTOP_PAIR_TOKEN_KEY = 'kaona:desktop-pair-token';

export type DesktopLinkState = 'absent' | 'needs-pairing' | 'ready';

function readDesktopPairToken(): string | null {
  try {
    const v = localStorage.getItem(DESKTOP_PAIR_TOKEN_KEY);
    return v && /^[a-f0-9]{64}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

function writeDesktopPairToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(DESKTOP_PAIR_TOKEN_KEY, token);
    else localStorage.removeItem(DESKTOP_PAIR_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacSha256Hex(keyText: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(keyText),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

async function pairingCodeFromToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const hex = bytesToHex(new Uint8Array(digest));
  return String(parseInt(hex.slice(0, 8), 16) % 1000000).padStart(6, '0');
}

/**
 * Probes the desktop app. When this extension is already paired, the answer must carry a valid
 * HMAC proof over a fresh nonce: another program listening on the port cannot produce it.
 */
export async function probeDesktopApp(): Promise<DesktopLinkState> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 600);
  try {
    const nonce = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
    const r = await fetch(`${DESKTOP_LOOPBACK_ORIGIN}/kaona-extension-ping?nonce=${nonce}`, {
      method: 'GET',
      signal: ctrl.signal,
      cache: 'no-store',
    });
    if (!r.ok) return 'absent';
    const data = (await r.json().catch(() => null)) as {
      app?: string;
      paired?: boolean;
      proof?: string;
    } | null;
    // Installed desktop apps answer with the names of their time.
    if (!data || ![APP_NAME, ...EARLIER_APP_NAMES].includes(data.app ?? '')) return 'absent';

    const token = readDesktopPairToken();
    if (token && data.paired && typeof data.proof === 'string') {
      const expected = await hmacSha256Hex(token, nonce);
      if (expected === data.proof.toLowerCase()) return 'ready';
    }
    return 'needs-pairing';
  } catch {
    return 'absent';
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * One-time pairing: the desktop app asks the user to approve this extension and shows a
 * verification code; the user confirms here that both codes match before the token is kept.
 */
async function pairWithDesktopApp(): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await fetch(`${DESKTOP_LOOPBACK_ORIGIN}/kaona-extension-pair`, {
      method: 'POST',
      cache: 'no-store',
    });
    if (r.status === 403) {
      return { ok: false, error: tx`Association refusée dans l’application {appName} Bureau.` };
    }
    if (!r.ok) return { ok: false, error: tx`Association impossible (HTTP ${r.status}).` };
    const data = (await r.json().catch(() => null)) as { token?: string } | null;
    const token = data && typeof data.token === 'string' ? data.token : '';
    if (!/^[a-f0-9]{64}$/.test(token)) {
      return { ok: false, error: tx`Réponse d’association invalide.` };
    }
    const code = await pairingCodeFromToken(token);
    const confirmed = window.confirm(
      tx`Association avec {appName} Bureau\n\nCode de vérification : ${code.slice(0, 3)} ${code.slice(
        3
      )}\n\nL’application {appName} Bureau vient-elle d’afficher exactement ce code ?\nSi vous n’avez vu aucun code dans l’application, cliquez sur Annuler.`
    );
    if (!confirmed) {
      return { ok: false, error: tx`Association annulée : le code n’a pas été confirmé.` };
    }
    writeDesktopPairToken(token);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : tx`Échec de l’association locale`,
    };
  }
}

function triggerCustomProtocolWakeup(uri: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  iframe.src = uri;
  document.body.appendChild(iframe);
  window.setTimeout(() => {
    iframe.remove();
  }, 2500);
}

export async function handoffDocumentToDesktopApp(params: {
  bytes: Uint8Array;
  fileName: string;
  ext: string;
}): Promise<{ ok: boolean; error?: string }> {
  let state = await probeDesktopApp();

  if (state === 'absent') {
    // The scheme every desktop version registers (the current one only exists since the rename).
    triggerCustomProtocolWakeup('kaona-pdf://wakeup');
    for (let attempt = 0; attempt < 10; attempt++) {
      await new Promise((r) => window.setTimeout(r, 450));
      state = await probeDesktopApp();
      if (state !== 'absent') break;
    }
  }

  if (state === 'absent') {
    return {
      ok: false,
      error:
        tx`L’application {appName} Bureau n’a pas été trouvée sur cet ordinateur. Installez-la ou lancez-la.`,
    };
  }

  if (state === 'needs-pairing') {
    const paired = await pairWithDesktopApp();
    if (!paired.ok) return paired;
    // The document is only sent once the desktop app has proven it holds the new token
    state = await probeDesktopApp();
    if (state !== 'ready') {
      writeDesktopPairToken(null);
      return {
        ok: false,
        error: tx`L’application {appName} Bureau n’a pas pu être vérifiée. Transfert annulé.`,
      };
    }
  }

  try {
    const payload = new Uint8Array(params.bytes.byteLength);
    payload.set(params.bytes);
    const r = await fetch(`${DESKTOP_LOOPBACK_ORIGIN}/kaona-extension-handoff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Kaona-Auth-Token': readDesktopPairToken() || '',
        'X-Kaona-Filename': encodeURIComponent(params.fileName || 'Document.pdf'),
        'X-Kaona-Ext': encodeURIComponent(params.ext || 'pdf'),
      },
      body: payload,
    });
    if (r.status === 401) {
      // Pairing was removed on the desktop side: forget ours so the next attempt pairs again
      writeDesktopPairToken(null);
      return { ok: false, error: tx`Association expirée. Réessayez pour associer à nouveau.` };
    }
    if (!r.ok) {
      return { ok: false, error: `HTTP ${r.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : tx`Le transfert a échoué`,
    };
  }
}
