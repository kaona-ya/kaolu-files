import React from 'react';
import { BookOpen, FileText, PenLine, Receipt, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { mobileString } from '../../i18n/mobileStrings';
import type { LibraryCollectionId } from '../../types/pdf';

export type LibraryMoveTarget = Exclude<LibraryCollectionId, 'all' | 'favorites'>;

interface SheetFrameProps {
  onClose: () => void;
  labelledBy: string;
  children: React.ReactNode;
}

/** Glass sheet rising from the bottom of the phone, over a dimmed page; a tap outside closes it. */
const SheetFrame: React.FC<SheetFrameProps> = ({ onClose, labelledBy, children }) => (
  <div className="k-msheet" role="presentation" onClick={onClose}>
    <div
      className="k-msheet__panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  </div>
);

interface MoveSheetProps {
  count: number;
  /** The collection shared by every selected entry, if they all are in the same one. */
  current: LibraryMoveTarget | null;
  onPick: (target: LibraryMoveTarget) => void;
  onClose: () => void;
}

/** « Move to »: the collections of the library, the current one ticked. */
export const LibraryMoveSheet: React.FC<MoveSheetProps> = ({ count, current, onPick, onClose }) => {
  const { t, language } = useI18n();
  const targets: Array<{ id: LibraryMoveTarget; label: string; Icon: typeof BookOpen }> = [
    { id: 'general', label: mobileString(language, 'moveGeneral'), Icon: FileText },
    { id: 'books', label: t('lib.books'), Icon: BookOpen },
    { id: 'to-sign', label: t('lib.toSign'), Icon: PenLine },
    { id: 'invoices', label: t('lib.invoices'), Icon: Receipt },
  ];
  return (
    <SheetFrame onClose={onClose} labelledBy="k-move-title">
      <div className="k-msheet__head">
        <h2 id="k-move-title">{mobileString(language, 'moveTitle')}</h2>
        <span className="k-msheet__count tabular-nums">{count}</span>
      </div>
      <div className="k-msheet__list">
        {targets.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className="k-msheet__row"
            aria-current={current === id ? 'true' : undefined}
            onClick={() => onPick(id)}
          >
            <Icon className="h-[18px] w-[18px] text-[var(--k-accent)]" strokeWidth={1.9} />
            <span className="k-msheet__label">{label}</span>
            {current === id && (
              <svg className="k-msheet__tick" viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
                <path d="M3.5 8.4l2.9 2.9 6.1-6.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        ))}
      </div>
      <button type="button" className="k-msheet__cancel" onClick={onClose}>
        {mobileString(language, 'selCancel')}
      </button>
    </SheetFrame>
  );
};

interface DeleteSheetProps {
  count: number;
  onConfirm: () => void;
  onClose: () => void;
}

/** Confirmation before entries leave the library (the original files are not touched). */
export const LibraryDeleteSheet: React.FC<DeleteSheetProps> = ({ count, onConfirm, onClose }) => {
  const { language } = useI18n();
  return (
    <SheetFrame onClose={onClose} labelledBy="k-del-title">
      <div className="k-msheet__body">
        <h2 id="k-del-title">{mobileString(language, 'deleteTitle', { count })}</h2>
        <p>{mobileString(language, 'deleteBody')}</p>
      </div>
      <button type="button" className="k-msheet__danger" onClick={onConfirm}>
        <Trash2 className="h-[17px] w-[17px]" strokeWidth={1.9} />
        <span>{mobileString(language, 'deleteConfirm')}</span>
      </button>
      <button type="button" className="k-msheet__cancel" onClick={onClose}>
        {mobileString(language, 'selCancel')}
      </button>
    </SheetFrame>
  );
};
