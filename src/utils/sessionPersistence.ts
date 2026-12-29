import type {
  DocumentMetadata,
  LoadedSourceDoc,
  MarkdownSourceState,
  PageAnnotation,
  PageDescriptor,
  PdfBookmarkItem,
  PresentationDeckState,
  WatermarkConfig,
} from '../types/pdf';
import { PDFDocument } from 'pdf-lib';
import { isUnlockedProducer } from './unlockedPdf';
import { withoutValues, type WrittenFile } from './writtenZones';
import type { SavedTypedValues } from './typedFormValues';

const DB_NAME = 'kaona_pdf_session_db_v1';
const STORE_NAME = 'workspace_sessions';
const SESSION_KEY = 'active_session';

/** Les états d'un onglet qui font le contenu du fichier écrit. */
type WrittenState = Pick<
  PersistedWorkspaceTab,
  'pages' | 'annotations' | 'metadata' | 'watermark' | 'markdownSource' | 'presentationDeck' | 'customBookmarks'
>;

/** Le fichier caviardé qu'un onglet vient d'écrire. */
export interface WrittenCopy {
  /** Les états de l'onglet au moment de l'écriture. */
  state: WrittenState;
  /** Le fichier relu ; absent s'il s'ouvre avec un mot de passe. */
  file?: Pick<PersistedWorkspaceTab, 'pages' | 'metadata'> & { sourceDoc: LoadedSourceDoc };
  /** La session du disque l'a déjà. */
  stored?: boolean;
}

export interface PersistedWorkspaceTab {
  id: string;
  title: string;
  sourceDocs: LoadedSourceDoc[];
  pages: PageDescriptor[];
  annotations: PageAnnotation[];
  activePageIndex: number;
  metadata: DocumentMetadata;
  watermark: WatermarkConfig;
  markdownSource?: MarkdownSourceState | null;
  presentationDeck?: PresentationDeckState | null;
  customBookmarks?: PdfBookmarkItem[];
  originFilePath?: string;
  isDirty?: boolean;
  /** Ce que l'appli a écrit dans `originFilePath`. */
  writtenFile?: WrittenFile;
  /** Saisie en cours dans les champs de formulaire. */
  typedValues?: SavedTypedValues;
  /** Jamais écrit tel quel : `sessionForDisk` en fait l'onglet à garder. */
  writtenCopy?: WrittenCopy;
}

export interface PersistedWorkspaceSession {
  activeTabId: string;
  tabs: PersistedWorkspaceTab[];
  savedAt: number;
  /** Ses documents déverrouillés sont signalés par `openedWithPassword` ; absent d'une ancienne session. */
  marksUnlocked?: boolean;
}

function openSessionDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Vrai si l'onglet n'a pas changé depuis l'écriture de sa copie caviardée. */
const isAsWritten = (tab: PersistedWorkspaceTab, { state }: WrittenCopy): boolean =>
  !tab.isDirty && (Object.keys(state) as Array<keyof WrittenState>).every((key) => tab[key] === state[key]);

/**
 * L'onglet à garder. Tel qu'il a été écrit : le fichier caviardé, sans le document ouvert. Modifié
 * depuis : tout l'onglet, car ses modifications sont posées sur le document ouvert.
 */
function tabForDisk({ writtenCopy, ...tab }: PersistedWorkspaceTab): PersistedWorkspaceTab[] {
  if (!writtenCopy || !isAsWritten(tab, writtenCopy)) {
    return [tab.writtenFile ? { ...tab, writtenFile: withoutValues(tab.writtenFile) } : tab];
  }
  if (!writtenCopy.file) return [];
  const { sourceDoc, pages, metadata } = writtenCopy.file;
  return [
    {
      id: tab.id,
      title: metadata.title || sourceDoc.name,
      sourceDocs: [sourceDoc],
      pages,
      annotations: [],
      activePageIndex: Math.min(tab.activePageIndex, pages.length - 1),
      metadata,
      // Le filigrane est déjà dans le fichier.
      watermark: { ...tab.watermark, enabled: false },
      originFilePath: tab.originFilePath,
      isDirty: false,
    },
  ];
}

/**
 * Ce qui s'écrit sur le disque : ni les valeurs caviardées, ni un onglet dont un document a été
 * ouvert avec un mot de passe, ni le document d'origine d'une copie caviardée enregistrée.
 */
export function sessionForDisk(session: PersistedWorkspaceSession): PersistedWorkspaceSession {
  return {
    ...session,
    marksUnlocked: true,
    tabs: session.tabs.filter((tab) => !tab.sourceDocs.some((doc) => doc.openedWithPassword)).flatMap(tabForDisk),
  };
}

/** Signale les documents déverrouillés d'une ancienne session, reconnus à la marque que leur met l'appli. */
async function markUnlocked(session: PersistedWorkspaceSession): Promise<PersistedWorkspaceSession> {
  const checked = async (doc: LoadedSourceDoc): Promise<LoadedSourceDoc> => {
    try {
      const pdf = await PDFDocument.load(doc.bytes, { updateMetadata: false });
      return isUnlockedProducer(pdf.getProducer()) ? { ...doc, openedWithPassword: true } : doc;
    } catch {
      // Un PDF abîmé, ou dont les informations sont mal écrites, n'a pas été fait par l'appli.
      return doc;
    }
  };
  const tabs = await Promise.all(session.tabs.map(async (tab) => ({ ...tab, sourceDocs: await Promise.all(tab.sourceDocs.map(checked)) })));
  return { ...session, tabs };
}

/** `read` : la session lue que celle-ci remplace ; une autre, écrite entre-temps, est laissée. */
export async function saveWorkspaceSessionToIndexedDb(
  open: PersistedWorkspaceSession,
  read?: PersistedWorkspaceSession
): Promise<void> {
  const session = sessionForDisk(open);
  try {
    const db = await openSessionDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const write = () => {
        if (!session.tabs || session.tabs.length === 0) store.delete(SESSION_KEY);
        else store.put(session, SESSION_KEY);
      };
      if (read) {
        const now = store.get(SESSION_KEY);
        now.onsuccess = () => {
          const current = now.result as PersistedWorkspaceSession | undefined;
          if (current && !current.marksUnlocked && current.savedAt === read.savedAt) write();
        };
      } else write();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // IndexedDB unavailable in private sandbox; ignore gracefully
  }
}

export async function loadWorkspaceSessionFromIndexedDb(): Promise<PersistedWorkspaceSession | null> {
  try {
    const db = await openSessionDb();
    const stored = await new Promise<PersistedWorkspaceSession | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SESSION_KEY);
      req.onsuccess = () => {
        const res = req.result as PersistedWorkspaceSession | undefined;
        db.close();
        if (res && Array.isArray(res.tabs) && res.tabs.length > 0) {
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
    if (!stored || stored.marksUnlocked) return stored;
    // Une session écrite par une version précédente est remise à cette forme ; ses onglets se reprennent une fois.
    const marked = await markUnlocked(stored);
    await saveWorkspaceSessionToIndexedDb(marked, stored);
    return marked;
  } catch {
    return null;
  }
}

export async function clearWorkspaceSessionInIndexedDb(): Promise<void> {
  try {
    const db = await openSessionDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(SESSION_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore
  }
}
