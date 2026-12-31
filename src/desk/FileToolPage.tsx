import { useState } from 'react';
import { FolderOpen } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import type { LibraryEntry } from '../types/pdf';
import { TAGGABLE_EXT } from '../utils/audioTagModel';
import { ArchiveModal } from '../components/ArchiveModal';
import { BookMetaModal } from '../components/BookMetaModal';
import { HashCheckModal } from '../components/HashCheckModal';
import { PhotoMetaModal } from '../components/PhotoMetaModal';
import { TagEditorModal } from '../components/TagEditorModal';
import type { DeskEntry } from './deskModel';
import { deskText } from './deskStrings';
import { AsPage } from './pageHost';
import { DeskPage } from './parts';

export type FileToolId = 'rename' | 'tags' | 'books' | 'photo' | 'zip' | 'fingerprint';

export interface FileToolRequest {
  id: FileToolId;
  /** Files chosen in the Files page; none when the tool is opened by itself. */
  entries: LibraryEntry[];
  /** Names already in each folder, to avoid a clash when renaming. */
  existingByDir?: Map<string, string[]>;
  nonce: number;
}

/** File types each tool reads; no list = every type. */
export const FILE_TOOL_EXT: Partial<Record<FileToolId, string[]>> = {
  tags: [...TAGGABLE_EXT],
  books: ['epub'],
  photo: ['jpg', 'jpeg', 'jpe', 'png', 'webp', 'heic', 'heif'],
};

interface Props {
  language: AppLanguageCode;
  request: FileToolRequest;
  tool: DeskEntry;
  onLeave: () => void;
  /** Files changed on the disk: the Files page reads its folder again. */
  onChanged: () => void;
  showToast?: (message: string) => void;
}

/** A tool that works on files in place, from Files or from "All tools". */
export function FileToolPage({ language, request, tool, onLeave, onChanged, showToast }: Props) {
  const [entries, setEntries] = useState(request.entries);
  const [round, setRound] = useState(0);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const pick = async () => {
    const res = await window.kaonaDesktop?.library?.pickFiles?.(FILE_TOOL_EXT[request.id]);
    if (!res || res.canceled || !res.entries?.length) return;
    setEntries(request.id === 'fingerprint' ? res.entries.slice(0, 1) : res.entries);
    setRound((n) => n + 1);
  };
  const paths = entries.map((e) => e.path);
  const common = { onClose: onLeave, showToast };
  const Icon = tool.icon;
  return (
    <DeskPage
      testId={`desk-${request.id}`}
      title={tool.name}
      note={tool.note}
      fill={entries.length > 0}
      end={
        entries.length > 0 && (
          <button type="button" className="ku-btn desk-small" onClick={pick}>
            <FolderOpen size={15} strokeWidth={1.7} />
            {deskText(language, 'chooseFiles')}
          </button>
        )
      }
    >
      {entries.length === 0 ? (
        <div className="desk-start">
          <Icon size={34} strokeWidth={1.4} />
          <p>{deskText(language, 'toolStart')}</p>
          <button type="button" className="ku-btn ku-btn--accent" onClick={pick}>
            <FolderOpen size={16} />
            {deskText(language, 'chooseFiles')}
          </button>
        </div>
      ) : (
        <>
          <div ref={setHost} className="desk-host" />
          {host && (
            <AsPage key={round} place={{ host }}>
              {request.id === 'tags' && <TagEditorModal paths={paths} onSaved={onChanged} {...common} />}
              {request.id === 'books' && <BookMetaModal paths={paths} onSaved={onChanged} {...common} />}
              {request.id === 'photo' && <PhotoMetaModal paths={paths} onDone={onChanged} {...common} />}
              {request.id === 'zip' && <ArchiveModal mode="create" paths={paths} onDone={onChanged} {...common} />}
              {request.id === 'fingerprint' && <HashCheckModal filePath={paths[0]} {...common} />}
            </AsPage>
          )}
        </>
      )}
    </DeskPage>
  );
}
