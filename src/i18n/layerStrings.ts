import type { AnnotationType } from '../types/pdf';
import type { AppLanguageCode, TranslationKey } from './translations';

/** Noms des éléments posés sur une page, quand le nom de l'outil est un verbe. */
const EN = {
  signature: 'Signature', redact: 'Redaction', highlight: 'Highlight', strikethrough: 'Strikethrough',
  underline: 'Underline', freehand: 'Drawing', translation: 'Translation',
};
type Dict = Record<keyof typeof EN, string>;

export const LAYER_STRINGS: Record<AppLanguageCode, Dict> = {
  en: EN,
  fr: { signature: 'Signature', redact: 'Caviardage', highlight: 'Surlignage', strikethrough: 'Texte barré', underline: 'Soulignement', freehand: 'Dessin', translation: 'Traduction' },
  es: { signature: 'Firma', redact: 'Censura', highlight: 'Resaltado', strikethrough: 'Tachado', underline: 'Subrayado', freehand: 'Dibujo', translation: 'Traducción' },
  de: { signature: 'Signatur', redact: 'Schwärzung', highlight: 'Markierung', strikethrough: 'Durchstreichung', underline: 'Unterstreichung', freehand: 'Zeichnung', translation: 'Übersetzung' },
  it: { signature: 'Firma', redact: 'Oscuramento', highlight: 'Evidenziazione', strikethrough: 'Barrato', underline: 'Sottolineatura', freehand: 'Disegno', translation: 'Traduzione' },
  pt: { signature: 'Assinatura', redact: 'Ocultação', highlight: 'Realce', strikethrough: 'Rasurado', underline: 'Sublinhado', freehand: 'Desenho', translation: 'Tradução' },
  nl: { signature: 'Handtekening', redact: 'Zwartlakking', highlight: 'Markering', strikethrough: 'Doorhaling', underline: 'Onderstreping', freehand: 'Tekening', translation: 'Vertaling' },
  pl: { signature: 'Podpis', redact: 'Zaczernienie', highlight: 'Wyróżnienie', strikethrough: 'Przekreślenie', underline: 'Podkreślenie', freehand: 'Rysunek', translation: 'Tłumaczenie' },
  tr: { signature: 'İmza', redact: 'Karartma', highlight: 'Vurgu', strikethrough: 'Üstü çizili', underline: 'Altı çizili', freehand: 'Çizim', translation: 'Çeviri' },
  ru: { signature: 'Подпись', redact: 'Вымарывание', highlight: 'Выделение', strikethrough: 'Зачёркивание', underline: 'Подчёркивание', freehand: 'Рисунок', translation: 'Перевод' },
  ar: { signature: 'توقيع', redact: 'تعتيم', highlight: 'تمييز', strikethrough: 'نص مشطوب', underline: 'تسطير', freehand: 'رسم', translation: 'ترجمة' },
  sv: { signature: 'Signatur', redact: 'Maskering', highlight: 'Markering', strikethrough: 'Genomstrykning', underline: 'Understrykning', freehand: 'Teckning', translation: 'Översättning' },
  ja: { signature: '署名', redact: '墨消し', highlight: 'ハイライト', strikethrough: '取り消し線', underline: '下線', freehand: '描画', translation: '翻訳' },
  ko: { signature: '서명', redact: '가림', highlight: '강조', strikethrough: '취소선', underline: '밑줄', freehand: '그림', translation: '번역' },
  zh: { signature: '签名', redact: '涂黑', highlight: '高亮', strikethrough: '删除线', underline: '下划线', freehand: '绘图', translation: '翻译' },
};

/** Les autres éléments portent le nom de leur outil. */
export const LAYER_TOOL_KEYS: Record<Exclude<AnnotationType, keyof Dict>, TranslationKey> = {
  initials: 'sign.initials',
  text: 'tool.text',
  date: 'tool.date',
  stamp: 'tool.stamp',
  checkmark: 'tool.check',
  cross: 'tool.cross',
  whiteout: 'tool.whiteout',
  'sticky-note': 'tool.stickyNote',
  arrow: 'tool.arrow',
  callout: 'tool.callout',
  ellipse: 'tool.ellipse',
  measure: 'tool.measure',
  rectangle: 'tool.rectangle',
  image: 'tool.image',
  'magic-eraser': 'tool.magicEraser',
  'blur-card': 'tool.blurCard',
  'form-field': 'tool.formField',
};

/** Nom d'un élément posé sur la page, dans la langue de l'interface. */
export function layerName(lang: AppLanguageCode, t: (key: TranslationKey) => string, type: AnnotationType): string {
  const own = (LAYER_STRINGS[lang] ?? EN) as Partial<Record<AnnotationType, string>>;
  return own[type] ?? t(LAYER_TOOL_KEYS[type as keyof typeof LAYER_TOOL_KEYS]);
}
