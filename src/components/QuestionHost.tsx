import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { questionKey, registerQuestionHost, type Question } from '../utils/askQuestion';
import { DialogOverlay } from './DialogOverlay';

/** Affiche les questions de askQuestion. Échap et le clic dehors répondent non. */
export const QuestionHost: React.FC<{ onOpenChange?: (open: boolean) => void }> = ({ onOpenChange }) => {
  const { t } = useI18n();
  const [question, setQuestion] = useState<Question | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const reply = useRef<((yes: boolean) => void) | null>(null);

  const answer = (yes: boolean) => {
    const done = reply.current;
    reply.current = null;
    setQuestion(null);
    done?.(yes);
  };

  useEffect(() => {
    const unregister = registerQuestionHost((next, done) => {
      reply.current = done;
      setQuestion(next);
    });
    return () => {
      unregister();
      reply.current?.(false);
      reply.current = null;
    };
  }, []);

  const open = question !== null;
  useEffect(() => {
    onOpenChange?.(open);
    // Sur un Mac, le menu du système a ses propres raccourcis.
    void window.kaonaDesktop?.holdMenuShortcuts?.(open);
  }, [open, onOpenChange]);

  // Le document attend la réponse : toutes les touches s'arrêtent à la question.
  useEffect(() => {
    if (!open) return;
    const hold = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      const buttons = [...(box.current?.querySelectorAll('button') ?? [])];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const does = questionKey(e);
      if (does === 'press' && at >= 0) return;
      e.preventDefault();
      if (does === 'cancel') answer(false);
      else if (does === 'next' || does === 'previous') {
        const step = does === 'next' ? 1 : -1;
        buttons[at < 0 ? 0 : (at + step + buttons.length) % buttons.length]?.focus();
      }
    };
    window.addEventListener('keydown', hold, true);
    return () => window.removeEventListener('keydown', hold, true);
  }, [open]);

  if (!question) return null;
  return (
    <DialogOverlay
      onDismiss={() => answer(false)}
      onClick={() => answer(false)}
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4"
    >
      <div
        ref={box}
        onClick={(e) => e.stopPropagation()}
        className="k-glass-modal w-full max-w-md p-5 space-y-4 border border-white/15 shadow-2xl text-start"
      >
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-white">{question.title}</h3>
          <p className="text-xs text-[var(--k-muted)] leading-relaxed whitespace-pre-line">{question.body}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={() => answer(false)} className="k-btn py-1.5 px-3 text-xs">
            {t('common.cancel')}
          </button>
          <button type="button" autoFocus onClick={() => answer(true)} className="k-btn k-btn--primary py-1.5 px-3 text-xs">
            {question.confirm}
          </button>
        </div>
      </div>
    </DialogOverlay>
  );
};
