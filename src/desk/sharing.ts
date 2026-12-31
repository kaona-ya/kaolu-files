import { useEffect, useState } from 'react';

/** A file waiting on the Drop Shelf or in the list to send. Its place on the disk stays in the main process. */
export interface WaitingFile {
  id: string;
  name: string;
  size: number;
  folder: boolean;
}

export interface LinkStatus {
  active: boolean;
  url?: string;
  name?: string;
  expiresAt?: number;
  downloads?: number;
  maxDownloads?: number;
}

export interface SharingState {
  shelf: { open: boolean; folded: boolean; count: number };
  send: WaitingFile[];
  link: LinkStatus;
}

export type MenuAction = 'compress' | 'merge' | 'convert' | 'protect' | 'send' | 'shelf';
export interface FileMenuState {
  supported: boolean;
  all: MenuAction[];
  actions: MenuAction[];
}
interface Answer {
  ok: boolean;
  error?: string;
}
interface ReadAnswer extends Answer {
  name?: string;
  bytes?: Uint8Array;
}
export interface CloudFolder {
  id: number;
  name: string;
  free: number | null;
  copied: boolean;
}
export interface AskedTool {
  tool: MenuAction;
  files: Array<{ id: string; name: string; path: string; size: number }>;
}

/** One file made ready for a message: as it is on the disk (`id`), or remade here (`bytes`). */
export type ReadyFile = { name: string; id: string } | { name: string; bytes: Uint8Array };

export interface SharingApi {
  state: () => Promise<SharingState>;
  onState: (cb: (state: SharingState) => void) => () => void;
  takeTool: () => Promise<AskedTool | null>;
  onTool: (cb: () => void) => () => void;
  readHanded: (id: string) => Promise<ReadAnswer>;
  toggleShelf: () => Promise<void>;
  setShelfLook: (look: Record<string, string>) => Promise<void>;
  dragging: (on: boolean) => Promise<void>;
  addToShelf: (paths: string[]) => Promise<void>;
  dragOut: (paths: string[]) => Promise<void>;
  pick: (kind: 'files' | 'folder') => Promise<void>;
  drop: (files: File[]) => Promise<void>;
  sendFromFiles: (paths: string[]) => Promise<void>;
  useShelf: () => Promise<void>;
  remove: (id: string) => Promise<void>;
  clear: () => Promise<void>;
  read: (id: string) => Promise<ReadAnswer>;
  startLink: () => Promise<Answer & Partial<LinkStatus>>;
  stopLink: () => Promise<void>;
  copyLink: () => Promise<Answer>;
  clouds: () => Promise<CloudFolder[]>;
  addCloud: () => Promise<CloudFolder[]>;
  copyToCloud: (id: number) => Promise<Answer>;
  showInCloud: (id: number) => Promise<void>;
  shareReady: (payload: { files: ReadyFile[]; zip: boolean }) => Promise<Answer & { way?: 'system' | 'shelf' }>;
}

export interface FileMenuApi {
  get: () => Promise<FileMenuState>;
  set: (actions: MenuAction[]) => Promise<FileMenuState>;
}

const EMPTY: SharingState = { shelf: { open: false, folded: false, count: 0 }, send: [], link: { active: false } };

/** What waits on the shelf and in the list to send, kept up to date by the main process. */
export function useSharing(): SharingState {
  const [state, setState] = useState(EMPTY);
  useEffect(() => {
    const api = window.kaonaDesktop?.sharing;
    if (!api) return;
    let on = true;
    void api.state().then((s) => on && setState(s));
    const off = api.onState(setState);
    return () => {
      on = false;
      off();
    };
  }, []);
  return state;
}

/** A drag that left the window may be on its way to the shelf. */
export const SHELF_WAITS_MS = 12_000;
const DRAG_KEY = 'kaona:shelf-on-drag';
export const shelfOnDrag = () => localStorage.getItem(DRAG_KEY) !== 'off';
export const setShelfOnDrag = (on: boolean) => localStorage.setItem(DRAG_KEY, on ? 'on' : 'off');

const LOOK = ['--ku-fg', '--ku-muted', '--ku-dim', '--ku-line', '--ku-hover', '--ku-accent-ink'];
/** The colours of the window, for the shelf: it is a window of its own, with its own page. */
export function shelfLook(background: string): Record<string, string> {
  const probe = document.createElement('i');
  document.body.append(probe);
  const look: Record<string, string> = {};
  for (const name of LOOK) {
    probe.style.color = `var(${name})`;
    look[name] = getComputedStyle(probe).color;
  }
  probe.style.color = `color-mix(in srgb, ${background} 95%, transparent)`;
  look['--ku-float'] = getComputedStyle(probe).color;
  probe.remove();
  return look;
}

/** True while files leave this window: dropped back on it, they are not opened again. */
let leaving = false;
export const isOwnDrag = () => leaving;

export async function dragFilesOut(paths: string[]): Promise<void> {
  const api = window.kaonaDesktop?.sharing;
  if (!api) return;
  leaving = true;
  try {
    if (shelfOnDrag()) await api.dragging(true);
    await api.dragOut(paths);
  } finally {
    window.setTimeout(() => {
      leaving = false;
      void api.dragging(false);
    }, 600);
  }
}
