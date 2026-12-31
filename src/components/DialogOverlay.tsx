import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { guardPage, ToolPage, useDeskPage } from '../desk/pageHost';
import { leaveString } from '../i18n/leaveStrings';
import { createTypedText, dialogExit, isTypingField } from '../utils/typedText';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/** Fenêtres ouvertes, la dernière au-dessus : elle seule répond à Échap et à Tab. */
const openDialogs: HTMLElement[] = [];

function focusableIn(box: HTMLElement): HTMLElement[] {
  return [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
}

interface DialogOverlayProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Ferme la fenêtre avec Échap. Absent : le contenu est une page, pas une fenêtre. */
  onDismiss?: () => void;
  /**
   * Il y a quelque chose à perdre (tracé, opération en cours) : une question précède la fermeture
   * par Échap, le clic dehors ou la croix (`data-dialog-close`). Le texte tapé est repéré tout seul,
   * sauf dans un élément `data-kept` : recherche, ou réglage gardé au fil de la frappe.
   */
  unsaved?: boolean;
}

/**
 * Fond d'une fenêtre : annoncée comme dialogue, fermée par Échap (dans un champ, la première
 * pression quitte le champ), sans perdre un travail en cours. Tab reste à l'intérieur,
 * et le focus revient à l'élément de départ à la fermeture.
 * Dans la fenêtre d'un ordinateur, un outil est une page (voir `desk/pageHost`) : ni fond, ni Échap,
 * ni clic dehors ; la même question précède le départ vers une autre page.
 */
export const DialogOverlay: React.FC<DialogOverlayProps> = ({ onDismiss, unsaved = false, children, ...rest }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const dismiss = useRef(onDismiss);
  const place = useDeskPage();
  const page = Boolean(place && onDismiss);
  const modal = Boolean(onDismiss) && !page;
  const leaving = useRef<(() => void) | null>(null);
  const [typed] = useState(createTypedText);
  const [asking, setAsking] = useState(false);
  const atRisk = () => unsaved || (!ref.current?.hasAttribute('data-kept') && typed.any());
  const risk = useRef(atRisk);

  useEffect(() => {
    dismiss.current = onDismiss;
    risk.current = atRisk;
  });

  useEffect(() => {
    const box = ref.current;
    if (!modal || !box) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openDialogs.push(box);
    const heading = box.querySelector('h1, h2, h3');
    if (heading?.textContent) box.setAttribute('aria-label', heading.textContent.trim());
    if (!box.contains(document.activeElement)) box.focus({ preventScroll: true });

    const watch = (e: Event) => {
      const el = e.target as HTMLInputElement;
      if (!isTypingField(el) || el.closest('[data-kept]')) return;
      if (e.type === 'input') typed.after(el);
      else typed.before(el);
    };
    const watched = ['focusin', 'beforeinput', 'input'];
    watched.forEach((name) => box.addEventListener(name, watch, true));

    const onKey = (e: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== box || e.defaultPrevented || e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        const exit = dialogExit(risk.current(), isTypingField(e.target));
        if (exit === 'leave-field') box.focus({ preventScroll: true });
        else if (exit === 'ask') setAsking(true);
        else dismiss.current?.();
      } else if (e.key === 'Tab') {
        const items = focusableIn(box);
        const active = document.activeElement;
        const first = items[0];
        const last = items[items.length - 1];
        const inside = box.contains(active) && active !== box;
        if (!first) {
          e.preventDefault();
          box.focus();
        } else if (e.shiftKey ? !inside || active === first : !inside || active === last) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      watched.forEach((name) => box.removeEventListener(name, watch, true));
      openDialogs.splice(openDialogs.indexOf(box), 1);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [modal, typed]);

  useEffect(() => {
    const box = ref.current;
    if (!page || !box) return;
    const watch = (e: Event) => {
      const el = e.target as HTMLInputElement;
      if (!isTypingField(el) || el.closest('[data-kept]')) return;
      if (e.type === 'input') typed.after(el);
      else typed.before(el);
    };
    const watched = ['focusin', 'beforeinput', 'input'];
    watched.forEach((name) => box.addEventListener(name, watch, true));
    const off = guardPage({
      atRisk: () => risk.current(),
      ask: (then) => {
        leaving.current = then;
        setAsking(true);
      },
    });
    return () => {
      off();
      watched.forEach((name) => box.removeEventListener(name, watch, true));
    };
  }, [page, typed]);

  const stay = () => {
    leaving.current = null;
    setAsking(false);
    ref.current?.focus({ preventScroll: true });
  };

  const askFirst = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    const cross = el.closest('[data-dialog-close]');
    const going = cross ? cross.closest('[role="dialog"]') === ref.current : el === ref.current && rest.onClick;
    if (!going || dialogExit(atRisk()) !== 'ask') return;
    e.stopPropagation();
    setAsking(true);
  };

  if (page && place) {
    return (
      <ToolPage place={place} ref={ref as React.Ref<HTMLElement>}>
        {children}
        {asking && (
          <LeaveQuestion
            onStay={stay}
            onLeave={() => {
              const then = leaving.current;
              leaving.current = null;
              dismiss.current?.();
              then?.();
            }}
          />
        )}
      </ToolPage>
    );
  }

  return (
    <div
      ref={ref}
      {...rest}
      {...(modal ? { role: 'dialog', 'aria-modal': true, tabIndex: -1, onClickCapture: askFirst } : {})}
      style={{ ...rest.style, outline: 'none' }}
    >
      {children}
      {asking && <LeaveQuestion onStay={stay} onLeave={() => dismiss.current?.()} />}
    </div>
  );
};

const LeaveQuestion: React.FC<{ onStay: () => void; onLeave: () => void }> = ({ onStay, onLeave }) => {
  const { language } = useI18n();
  return (
    <DialogOverlay
      onDismiss={onStay}
      onClick={(e) => {
        e.stopPropagation();
        onStay();
      }}
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="k-glass-modal w-full max-w-sm p-5 space-y-4 border border-white/15 shadow-2xl text-start"
      >
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-white">{leaveString(language, 'title')}</h3>
          <p className="text-xs text-[var(--k-muted)] leading-relaxed">{leaveString(language, 'body')}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onLeave} className="k-btn py-1.5 px-3 text-xs text-rose-300">
            {leaveString(language, 'leave')}
          </button>
          <button type="button" autoFocus onClick={onStay} className="k-btn k-btn--primary py-1.5 px-3 text-xs">
            {leaveString(language, 'stay')}
          </button>
        </div>
      </div>
    </DialogOverlay>
  );
};
