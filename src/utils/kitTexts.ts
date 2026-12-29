import { BRAND_NAME } from '../config/brand.ts';

type KitTexts = (language?: string) => Record<string, string>;

/**
 * One text of the vendored kit names the brand ("Only in Kaona {app}"). The kit's files stay as they
 * are; its texts are corrected on the way out.
 */
export function nameBrandInKitTexts(kit: { textes?: KitTexts } | null): void {
  const texts = kit?.textes;
  if (!kit || !texts) return;
  const named: KitTexts = (language) =>
    Object.fromEntries(Object.entries(texts(language)).map(([key, text]) => [key, text.replace(/\bKaona\b/g, BRAND_NAME)]));
  kit.textes = Object.assign(named, texts);
}
