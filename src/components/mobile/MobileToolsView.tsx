import React from 'react';
import {
  ChevronRight,
  FileCode2,
  FilePlus2,
  Files,
  FileUp,
  Fingerprint,
  Layers,
  LayoutTemplate,
  MapPinOff,
  Minimize2,
  Presentation,
  Receipt,
  ScanLine,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { mobileString, type MobileStringKey } from '../../i18n/mobileStrings';

interface ToolItem {
  id: string;
  title: string;
  desc: string;
  Icon: typeof FileUp;
  onClick: () => void;
}

interface MobileToolsViewProps {
  onOpenFile: () => void;
  onCreateBlankPdf: () => void;
  onMergeFiles: () => void;
  onScanDocument?: () => void;
  onOpenTemplateGallery: () => void;
  onOpenMarkdownStudio: () => void;
  onOpenKeynoteFile: () => void;
  onOpenCompress: () => void;
  /** Native only (ImageIO / ExifInterface): hidden in the web build. */
  onOpenPhotoLocation?: () => void;
  onOpenFileHash: () => void;
  onOpenAntiUsurpation: () => void;
  onOpenInvoiceAccounting: () => void;
  onOpenBatchStudio: () => void;
  onLoadDemoContract: () => void;
}

/** Tools tab: every tool of the phone in one place, grouped by family. */
export const MobileToolsView: React.FC<MobileToolsViewProps> = (p) => {
  const { t, language } = useI18n();
  const m = (key: MobileStringKey) => mobileString(language, key);

  const groups: Array<{ title: string; items: ToolItem[] }> = [
    {
      title: m('groupDocuments'),
      items: [
        ...(p.onScanDocument
          ? [{ id: 'scan', title: t('scan.button'), desc: t('scan.hint'), Icon: ScanLine, onClick: p.onScanDocument }]
          : []),
        { id: 'open', title: t('welcome.openFile'), desc: 'PDF, EPUB, DOCX, MD, Images', Icon: FileUp, onClick: p.onOpenFile },
        { id: 'blank', title: t('welcome.blankShort'), desc: t('welcome.newBlankDesc'), Icon: FilePlus2, onClick: p.onCreateBlankPdf },
        { id: 'merge', title: t('welcome.mergeShort'), desc: t('welcome.mergeDesc'), Icon: Files, onClick: p.onMergeFiles },
        { id: 'templates', title: t('welcome.templatesShort'), desc: t('welcome.templateGalleryDesc'), Icon: LayoutTemplate, onClick: p.onOpenTemplateGallery },
        { id: 'markdown', title: 'Markdown .MD', desc: t('welcome.markdownDesc'), Icon: FileCode2, onClick: p.onOpenMarkdownStudio },
        { id: 'keynote', title: 'Slides .key / .pptx', desc: t('welcome.keynoteDecorDesc'), Icon: Presentation, onClick: p.onOpenKeynoteFile },
      ],
    },
    {
      title: m('groupMedia'),
      items: [
        { id: 'compress', title: t('mediaComp.shortTitle'), desc: t('mediaComp.desc'), Icon: Minimize2, onClick: p.onOpenCompress },
        ...(p.onOpenPhotoLocation
          ? [{ id: 'location', title: m('locTitle'), desc: m('locSub'), Icon: MapPinOff, onClick: p.onOpenPhotoLocation }]
          : []),
      ],
    },
    {
      title: m('groupPrivacy'),
      items: [
        { id: 'hash', title: m('hashTitle'), desc: m('hashSub'), Icon: Fingerprint, onClick: p.onOpenFileHash },
        { id: 'anti-usurpation', title: t('welcome.idWatermark'), desc: t('welcome.idWatermarkDesc'), Icon: ShieldAlert, onClick: p.onOpenAntiUsurpation },
      ],
    },
    {
      title: m('groupMore'),
      items: [
        { id: 'invoices', title: t('welcome.invoices'), desc: t('welcome.invoicesDesc'), Icon: Receipt, onClick: p.onOpenInvoiceAccounting },
        { id: 'batch', title: t('welcome.batchShort'), desc: t('welcome.batchStudioDesc'), Icon: Layers, onClick: p.onOpenBatchStudio },
        { id: 'demo', title: t('welcome.demoContract'), desc: t('welcome.demoContractDesc'), Icon: Sparkles, onClick: p.onLoadDemoContract },
      ],
    },
  ];

  return (
    <div className="w-full max-w-2xl mx-auto px-3.5 py-2 space-y-4 select-none">
      {/* The title lives in the header held at the top of the tab */}
      <p className="px-1 text-[12.5px] text-[var(--k-muted)] leading-snug">{m('toolsSub')}</p>

      {groups.map((g) => (
        <section key={g.title} className="space-y-1.5">
          <h2 className="px-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--k-dim)]">{g.title}</h2>
          {/* One column of slim rows: the glyph sits left of the title, the detail on one line under it */}
          <div className="k-glass-card k-toolrows">
            {g.items.map(({ id, title, desc, Icon, onClick }) => (
              <button key={id} type="button" onClick={onClick} data-kaona-son="click" className="k-toolrow">
                <span className="k-toolrow__icon" aria-hidden="true">
                  <Icon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                </span>
                <span className="k-toolrow__text">
                  <span className="k-toolrow__title">{title}</span>
                  <span className="k-toolrow__desc">{desc}</span>
                </span>
                <ChevronRight className="rtl-flip k-toolrow__chev" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};
