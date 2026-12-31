import { useEffect, useRef, useState } from 'react';
import { BLOOM_MS, BLOOM_READY_MS, createBloom } from '../utils/scanBloom';
import { isKaonaMotionReduced } from '../utils/kaonaKit';
import { readScanEffect, type ScanEffect } from '../utils/scanEffect';
import { ScanCaptureFx } from './ScanCaptureFx';

interface Props {
  /** First scanned page, JPEG as base64 (no data: prefix). */
  base64: string;
  width: number;
  height: number;
  effect?: ScanEffect;
  /** What the paper opens on can be put in place: nothing underneath shows yet. */
  onCovered: () => void;
  onDone: () => void;
}

/** A colour of the theme, as numbers between 0 and 1. */
function colour(css: string): [number, number, number] {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const x = c.getContext('2d')!;
  x.fillStyle = css;
  x.fillRect(0, 0, 1, 1);
  const [r, g, b] = x.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

/** The arrival of a scan, as chosen in the settings: Bloom, Classic, or nothing when motion is off. */
export function ScanBloomFx({ base64, width, height, effect, onCovered, onDone }: Props) {
  const [choice] = useState(() => effect ?? readScanEffect());
  const [classic, setClassic] = useState(choice.effect === 'classic');
  const still = !choice.on || isKaonaMotionReduced();
  const canvas = useRef<HTMLCanvasElement>(null);
  const calls = useRef({ onCovered, onDone });
  calls.current = { onCovered, onDone };

  useEffect(() => {
    if (still) {
      calls.current.onCovered();
      calls.current.onDone();
      return;
    }
    if (classic) return;
    let raf = 0;
    let over = false;
    let bloom: ReturnType<typeof createBloom> = null;
    const image = new Image();
    const end = () => {
      if (over) return;
      over = true;
      calls.current.onCovered();
      calls.current.onDone();
    };
    image.onerror = end;
    image.onload = () => {
      if (over || !canvas.current) return;
      const style = getComputedStyle(document.documentElement);
      bloom = createBloom(canvas.current, image, {
        background: colour(style.getPropertyValue('--k-bg').trim() || '#0d0d09'),
        tone: colour(`rgb(${style.getPropertyValue('--k-accent-rgb').trim() || '233, 217, 143'})`),
        mono: choice.light === 'theme',
      });
      if (!bloom) return setClassic(true);
      let t = 0;
      let last = 0;
      let images = 0;
      let covered = false;
      const step = (now: number) => {
        // A pause (call, other app) does not jump over the effect.
        if (last) t += Math.min(100, now - last);
        last = now;
        images += 1;
        if (images === 14 && t / images > 28) bloom?.lighter();
        bloom?.draw(t);
        if (!covered && t > 260) {
          covered = true;
          calls.current.onCovered();
        }
        if (canvas.current) canvas.current.style.pointerEvents = t > BLOOM_READY_MS ? 'none' : 'auto';
        if (t < BLOOM_MS) raf = requestAnimationFrame(step);
        else end();
      };
      raf = requestAnimationFrame(step);
    };
    image.src = `data:image/jpeg;base64,${base64}`;
    return () => {
      over = true;
      cancelAnimationFrame(raf);
      bloom?.end();
    };
  }, [base64, choice, classic, still]);

  if (still) return null;
  if (classic) {
    return (
      <ScanCaptureFx
        base64={base64}
        width={width}
        height={height}
        onDone={() => {
          onCovered();
          onDone();
        }}
      />
    );
  }
  // A touch skips to the result.
  return (
    <canvas
      ref={canvas}
      className="k-scanbloom"
      role="status"
      aria-label="Scan"
      onClick={() => {
        onCovered();
        onDone();
      }}
    />
  );
}
