import type { AppLanguageCode } from './translations';

const LANGS: AppLanguageCode[] = ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv', 'ja', 'ko', 'zh'];

/** Texts of a finished scan and of its animation. One per language, in the order of LANGS, separated by "|". */
export const SCAN_ROWS = {
  receipt: 'Receipt|Ticket|Recibo|Beleg|Scontrino|Recibo|Bon|Paragon|Fiş|Чек|إيصال|Kvitto|レシート|영수증|小票',
  document: 'Document|Document|Documento|Dokument|Documento|Documento|Document|Dokument|Belge|Документ|مستند|Dokument|書類|문서|文档',
  asReceipt: 'View as a receipt|Voir en ticket|Ver como recibo|Als Beleg zeigen|Vedi come scontrino|Ver como recibo|Als bon tonen|Pokaż jako paragon|Fiş olarak göster|Показать как чек|عرض كإيصال|Visa som kvitto|レシートとして表示|영수증으로 보기|以小票显示',
  asDocument: 'View as a document|Voir en document|Ver como documento|Als Dokument zeigen|Vedi come documento|Ver como documento|Als document tonen|Pokaż jako dokument|Belge olarak göster|Показать как документ|عرض كمستند|Visa som dokument|書類として表示|문서로 보기|以文档显示',
  reading: 'Reading the receipt…|Lecture du ticket…|Leyendo el recibo…|Beleg wird gelesen…|Lettura dello scontrino…|A ler o recibo…|Bon wordt gelezen…|Odczytuję paragon…|Fiş okunuyor…|Читаем чек…|جارٍ قراءة الإيصال…|Läser kvittot…|レシートを読み取り中…|영수증 읽는 중…|正在读取小票…',
  total: 'Total|Total|Total|Summe|Totale|Total|Totaal|Razem|Toplam|Итого|المجموع|Summa|合計|합계|合计',
  net: 'Before tax|Hors taxes|Sin impuestos|Netto|Imponibile|Sem impostos|Excl. btw|Netto|Vergisiz|Без налога|قبل الضريبة|Exkl. moms|税抜|세전|税前',
  tax: 'Tax|TVA|Impuestos|Steuer|IVA|Impostos|Btw|Podatek|Vergi|Налог|الضريبة|Moms|税額|세금|税额',
  noTotal: 'No total found|Aucun total trouvé|No se encontró el total|Keine Summe gefunden|Nessun totale trovato|Total não encontrado|Geen totaal gevonden|Nie znaleziono sumy|Toplam bulunamadı|Сумма не найдена|لم يُعثر على مجموع|Ingen summa hittades|合計が見つかりません|합계를 찾지 못함|未找到合计',
  readHere: 'Read on this device, nothing is sent. Only what is clearly legible is shown.|Lu sur cet appareil, rien n’est envoyé. Seul ce qui est bien lisible est affiché.|Leído en este dispositivo, no se envía nada. Solo se muestra lo que se lee con claridad.|Auf diesem Gerät gelesen, nichts wird gesendet. Nur klar Lesbares wird gezeigt.|Letto su questo dispositivo, nulla viene inviato. Si mostra solo ciò che è ben leggibile.|Lido neste dispositivo, nada é enviado. Só aparece o que está bem legível.|Gelezen op dit apparaat, er wordt niets verstuurd. Alleen wat goed leesbaar is, staat hier.|Odczytano na tym urządzeniu, nic nie jest wysyłane. Widać tylko to, co wyraźne.|Bu cihazda okundu, hiçbir şey gönderilmez. Yalnızca net okunanlar gösterilir.|Прочитано на этом устройстве, ничего не отправляется. Показано только то, что читается ясно.|قُرئ على هذا الجهاز ولا يُرسل شيء. يظهر فقط ما يُقرأ بوضوح.|Läst på enheten, inget skickas. Bara det som är tydligt visas.|この端末で読み取り、何も送信しません。はっきり読めた内容だけを表示します。|이 기기에서 읽으며 아무것도 보내지 않습니다. 또렷이 읽힌 내용만 표시합니다.|在此设备上读取，不会发送任何内容。仅显示清晰可辨的内容。',
  effects: 'Scan|Scan|Escaneo|Scan|Scansione|Digitalização|Scan|Skan|Tarama|Сканирование|المسح|Skanning|スキャン|스캔|扫描',
  animation: 'Scan animation|Animation du scan|Animación del escaneo|Scan-Animation|Animazione della scansione|Animação da digitalização|Scananimatie|Animacja skanu|Tarama animasyonu|Анимация скана|حركة المسح|Skanningsanimation|スキャンの演出|스캔 애니메이션|扫描动画',
  animationNote: 'Off: a simple fade|Coupée : un simple fondu|Desactivada: un fundido simple|Aus: einfaches Überblenden|Disattivata: una semplice dissolvenza|Desligada: um fundido simples|Uit: een eenvoudige overgang|Wyłączona: zwykłe przenikanie|Kapalı: basit geçiş|Выкл.: простое появление|عند الإيقاف: تلاشٍ بسيط|Av: en enkel toning|オフ：シンプルなフェード|끔: 단순한 페이드|关闭时：简单淡入',
  calm: 'Off here: your device asks for less motion.|Coupée ici : votre appareil demande moins d’animations.|Desactivada aquí: tu dispositivo pide menos movimiento.|Hier aus: Dein Gerät wünscht weniger Bewegung.|Disattivata qui: il dispositivo chiede meno movimento.|Desligada aqui: o dispositivo pede menos movimento.|Hier uit: je apparaat vraagt om minder beweging.|Tu wyłączona: urządzenie prosi o mniej ruchu.|Burada kapalı: cihazınız daha az hareket istiyor.|Здесь выключена: на устройстве включено меньше движения.|متوقفة هنا: جهازك يطلب حركة أقل.|Av här: enheten vill ha mindre rörelse.|この端末では「視差効果を減らす」設定のためオフです。|기기에서 동작 줄이기를 사용해 꺼져 있습니다.|此处已关闭：设备要求减少动态效果。',
  effect: 'Effect|Effet|Efecto|Effekt|Effetto|Efeito|Effect|Efekt|Efekt|Эффект|التأثير|Effekt|効果|효과|效果',
  bloom: 'Bloom|Éclosion|Eclosión|Aufblühen|Fioritura|Eclosão|Opbloeien|Rozkwit|Açılış|Раскрытие|تفتّح|Utslag|開花|개화|绽放',
  classic: 'Classic|Classique|Clásico|Klassisch|Classico|Clássico|Klassiek|Klasyczny|Klasik|Классика|كلاسيكي|Klassisk|クラシック|클래식|经典',
  light: 'Light|Lumière|Luz|Licht|Luce|Luz|Licht|Światło|Işık|Свет|الضوء|Ljus|光|빛|光线',
  prism: 'Prism|Prisme|Prisma|Prisma|Prisma|Prisma|Prisma|Pryzmat|Prizma|Призма|منشور|Prisma|プリズム|프리즘|棱镜',
  theme: 'Theme|Thème|Tema|Design|Tema|Tema|Thema|Motyw|Tema|Тема|السمة|Tema|テーマ|테마|主题',
  tryIt: 'Try|Essayer|Probar|Ausprobieren|Prova|Experimentar|Proberen|Wypróbuj|Dene|Попробовать|جرّب|Prova|試す|체험|试试',
} as const;

export function scanString(lang: AppLanguageCode, key: keyof typeof SCAN_ROWS): string {
  const all = SCAN_ROWS[key].split('|');
  return all[LANGS.indexOf(lang)] || all[0];
}
