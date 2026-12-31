import { FolderOpen } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import type { DeskEntry } from './deskModel';
import { deskText } from './deskStrings';
import { DeskPage } from './parts';

interface Props {
  language: AppLanguageCode;
  tool: DeskEntry;
  onBack: () => void;
  onPick: () => void;
}

/** A tool that works on a document, opened without one. */
export function StartPage({ language, tool, onBack, onPick }: Props) {
  const Icon = tool.icon;
  return (
    <DeskPage testId="desk-start" title={tool.name} note={tool.note} back={{ label: deskText(language, 'back'), onClick: onBack }}>
      <div className="desk-start">
        <Icon size={34} strokeWidth={1.4} />
        <p>{deskText(language, 'startDoc')}</p>
        <button type="button" className="ku-btn ku-btn--accent" onClick={onPick}>
          <FolderOpen size={16} />
          {deskText(language, 'tOpen')}
        </button>
      </div>
    </DeskPage>
  );
}
