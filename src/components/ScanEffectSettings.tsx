import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ScanLine } from 'lucide-react';
import type { AppLanguageCode } from '../i18n/translations';
import { scanString } from '../i18n/scanStrings';
import { isKaonaMotionReduced, KaonaToggle } from '../utils/kaonaKit';
import { readScanEffect, saveScanEffect, type ScanEffect } from '../utils/scanEffect';
import { ScanBloomFx } from './ScanBloomFx';

/** An invented receipt, to see the effect without scanning anything. */
function samplePage(): { base64: string; width: number; height: number } {
  const c = document.createElement('canvas');
  c.width = 560;
  c.height = 1180;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fdfcfa';
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#23211f';
  const line = (left: string, y: number, right = '', px = 26, weight = 500) => {
    x.font = `${weight} ${px}px ui-monospace, Menlo, Consolas, monospace`;
    x.textAlign = right ? 'left' : 'center';
    x.fillText(left, right ? 56 : c.width / 2, y);
    x.textAlign = 'right';
    if (right) x.fillText(right, c.width - 56, y);
  };
  const rule = (y: number) => {
    x.setLineDash([9, 7]);
    x.strokeStyle = '#8d8a86';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(44, y);
    x.lineTo(c.width - 44, y);
    x.stroke();
  };
  line('CAFÉ SOLSTICE', 100, '', 42, 700);
  line('29/12/2026', 170, '09:42');
  rule(210);
  [['Café crème', '3,20'], ['Cappuccino', '4,50'], ['Croissant', '3,60'], ['Eau pétillante', '2,80']].forEach(([a, b], i) => line(a, 270 + i * 54, b));
  rule(480);
  line('Total HT', 540, '12,82');
  line('TVA 10 %', 590, '1,28');
  line('TOTAL', 670, '14,10 €', 40, 700);
  rule(720);
  for (let bar = 70, s = 7; bar < c.width - 80; ) {
    s = (s * 37 + 11) % 101;
    const w = 3 + (s % 4) * 2;
    x.fillRect(bar, 900, w, 130);
    bar += w + 4 + (s % 3) * 2;
  }
  return { base64: c.toDataURL('image/jpeg', 0.92).split(',')[1], width: c.width, height: c.height };
}

export function ScanEffectSettings({ language }: { language: AppLanguageCode }) {
  const S = (key: Parameters<typeof scanString>[1]) => scanString(language, key);
  const [choice, setChoice] = useState<ScanEffect>(readScanEffect);
  const [sample, setSample] = useState<ReturnType<typeof samplePage> | null>(null);
  const calm = isKaonaMotionReduced();
  const off = calm || !choice.on;
  const set = (patch: Partial<ScanEffect>) => {
    const next = { ...choice, ...patch };
    saveScanEffect(next);
    setChoice(next);
  };
  const pick = <T extends string>(label: string, value: T, options: Array<{ id: T; name: string }>, onChange: (id: T) => void) => (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs font-medium text-white/90">{label}</span>
      <div role="radiogroup" aria-label={label} className="k-scanpick">
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={o.id === value} disabled={off} onClick={() => onChange(o.id)}>
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="border-t border-white/10 pt-5 space-y-3" data-testid="scan-effect-settings">
      <div className="flex items-center gap-2 text-sm font-semibold text-white">
        <ScanLine className="h-4 w-4 text-[var(--k-accent)]" />
        {S('effects')}
      </div>
      <div className="k-glass-card p-3.5 space-y-3.5">
        <label className="flex items-center justify-between gap-3 text-xs text-white/90 cursor-pointer">
          <span className="min-w-0">
            <span className="block font-medium">{S('animation')}</span>
            <span className="block text-[11px] text-[var(--k-dim)]">{S(calm ? 'calm' : 'animationNote')}</span>
          </span>
          <KaonaToggle checked={!off} disabled={calm} onChange={(on) => set({ on })} label={S('animation')} />
        </label>
        <div className={`space-y-3.5 transition-opacity ${off ? 'opacity-45' : ''}`}>
          {pick(S('effect'), choice.effect, [{ id: 'bloom', name: S('bloom') }, { id: 'classic', name: S('classic') }], (effect) => set({ effect }))}
          {choice.effect === 'bloom' && pick(S('light'), choice.light, [{ id: 'prism', name: S('prism') }, { id: 'theme', name: S('theme') }], (light) => set({ light }))}
          <button type="button" disabled={off} onClick={() => setSample(samplePage())} className="k-btn w-full rounded-xl py-2.5 text-xs font-medium flex items-center justify-center">
            {S('tryIt')}
          </button>
        </div>
      </div>
      {sample && createPortal(<ScanBloomFx {...sample} effect={choice} onCovered={() => undefined} onDone={() => setSample(null)} />, document.body)}
    </div>
  );
}
