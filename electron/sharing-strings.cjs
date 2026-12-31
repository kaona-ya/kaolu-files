'use strict';

// Words of the Drop Shelf and of the right-click menu, which live outside the page.
// One text per language, in the order of LANGS, separated by "|".

const { appName: APP_NAME } = require('./brand.json');

const LANGS = ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv', 'ja', 'ko', 'zh'];

const SHELF = {
  dropHere: 'Drop files here|Déposez des fichiers ici|Suelta archivos aquí|Dateien hier ablegen|Rilascia qui i file|Solte arquivos aqui|Zet bestanden hier neer|Upuść pliki tutaj|Dosyaları buraya bırakın|Перетащите файлы сюда|أفلت الملفات هنا|Släpp filer här|ここにファイルをドロップ|여기에 파일을 놓으세요|将文件拖到这里',
  dropNote: 'They wait for you while you change window.|Ils vous attendent pendant que vous changez de fenêtre.|Te esperan mientras cambias de ventana.|Sie warten, während du das Fenster wechselst.|Ti aspettano mentre cambi finestra.|Eles esperam enquanto você muda de janela.|Ze wachten terwijl je van venster wisselt.|Poczekają, gdy zmienisz okno.|Pencere değiştirirken sizi bekler.|Они подождут, пока вы меняете окно.|تنتظرك أثناء تبديل النافذة.|De väntar medan du byter fönster.|ウィンドウを切り替える間、ここで待ちます。|창을 바꾸는 동안 여기서 기다립니다.|切换窗口时，它们会在这里等你。',
  dragAll: 'Drag all {n}|Tout glisser ({n})|Arrastrar todo ({n})|Alle {n} ziehen|Trascina tutti ({n})|Arrastar tudo ({n})|Alle {n} slepen|Przeciągnij ({n})|Tümünü sürükle ({n})|Перетащить все ({n})|اسحب الكل ({n})|Dra alla {n}|すべてドラッグ ({n})|모두 끌기 ({n})|全部拖动（{n}）',
  send: 'Send|Envoyer|Enviar|Senden|Invia|Enviar|Versturen|Wyślij|Gönder|Отправить|إرسال|Skicka|送信|보내기|发送',
  empty: 'Empty the shelf|Vider l’étagère|Vaciar el estante|Ablage leeren|Svuota lo scaffale|Esvaziar a prateleira|Plank leegmaken|Opróżnij półkę|Rafı boşalt|Очистить полку|إفراغ الرف|Töm hyllan|シェルフを空にする|선반 비우기|清空暂存架',
  fold: 'Fold|Replier|Plegar|Einklappen|Riduci|Recolher|Inklappen|Zwiń|Daralt|Свернуть|طي|Fäll ihop|たたむ|접기|收起',
  unfold: 'Unfold|Déplier|Desplegar|Ausklappen|Espandi|Expandir|Uitklappen|Rozwiń|Genişlet|Развернуть|توسيع|Fäll ut|開く|펼치기|展开',
  close: 'Close|Fermer|Cerrar|Schließen|Chiudi|Fechar|Sluiten|Zamknij|Kapat|Закрыть|إغلاق|Stäng|閉じる|닫기|关闭',
  remove: 'Remove|Retirer|Quitar|Entfernen|Rimuovi|Remover|Verwijderen|Usuń|Kaldır|Убрать|إزالة|Ta bort|外す|빼기|移除',
  folder: 'Folder|Dossier|Carpeta|Ordner|Cartella|Pasta|Map|Folder|Klasör|Папка|مجلد|Mapp|フォルダ|폴더|文件夹',
  B: 'B|o|B|B|B|B|B|B|B|Б|بايت|B|B|B|B',
  KB: 'KB|Ko|KB|KB|KB|KB|KB|KB|KB|КБ|ك.ب|kB|KB|KB|KB',
  MB: 'MB|Mo|MB|MB|MB|MB|MB|MB|MB|МБ|م.ب|MB|MB|MB|MB',
  GB: 'GB|Go|GB|GB|GB|GB|GB|GB|GB|ГБ|غ.ب|GB|GB|GB|GB',
};

const MENU = {
  compress: 'Compress|Compresser|Comprimir|Komprimieren|Comprimi|Comprimir|Comprimeren|Kompresuj|Sıkıştır|Сжать|ضغط|Komprimera|圧縮|압축|压缩',
  merge: 'Merge into one PDF|Fusionner en un PDF|Unir en un PDF|Zu einem PDF zusammenfügen|Unisci in un PDF|Juntar em um PDF|Samenvoegen tot één pdf|Połącz w jeden PDF|Tek PDF’de birleştir|Объединить в один PDF|دمج في ملف PDF واحد|Slå ihop till en PDF|1 つの PDF に結合|하나의 PDF로 병합|合并为一个 PDF',
  convert: 'Convert…|Convertir…|Convertir…|Umwandeln…|Converti…|Converter…|Converteren…|Konwertuj…|Dönüştür…|Преобразовать…|تحويل…|Konvertera…|変換…|변환…|转换…',
  protect: 'Protect…|Protéger…|Proteger…|Schützen…|Proteggi…|Proteger…|Beveiligen…|Zabezpiecz…|Koru…|Защитить…|حماية…|Skydda…|保護…|보호…|保护…',
  send: 'Send…|Envoyer…|Enviar…|Senden…|Invia…|Enviar…|Versturen…|Wyślij…|Gönder…|Отправить…|إرسال…|Skicka…|送信…|보내기…|发送…',
  shelf: 'Leave on the Drop Shelf|Poser sur le Drop Shelf|Dejar en Drop Shelf|Auf Drop Shelf ablegen|Lascia su Drop Shelf|Deixar no Drop Shelf|Op Drop Shelf zetten|Zostaw na Drop Shelf|Drop Shelf’e bırak|Положить на Drop Shelf|ضع في Drop Shelf|Lägg på Drop Shelf|Drop Shelf に置く|Drop Shelf에 두기|放到 Drop Shelf',
};

const langOf = (code) => {
  const base = String(code || '').toLowerCase().split(/[-_]/)[0];
  return LANGS.includes(base) ? base : 'en';
};
const pick = (rows, code) => {
  const i = LANGS.indexOf(langOf(code));
  return Object.fromEntries(Object.entries(rows).map(([key, row]) => [key, row.split('|')[i]]));
};

const shelfTexts = (code) => ({ locale: langOf(code), dir: langOf(code) === 'ar' ? 'rtl' : 'ltr', words: pick(SHELF, code) });
/** On a Mac the entries sit among those of other apps: each one carries the name of this one. */
function menuLabels(code, platform = process.platform) {
  const words = pick(MENU, code);
  if (platform !== 'darwin') return { menu: APP_NAME, ...words };
  return Object.fromEntries(Object.entries(words).map(([key, word]) => [key, `${APP_NAME}: ${word.replace('…', '')}`]));
}

module.exports = { LANGS, SHELF, MENU, shelfTexts, menuLabels };
