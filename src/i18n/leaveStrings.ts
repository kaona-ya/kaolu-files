import type { AppLanguageCode } from './translations';

/** Questions posées avant de fermer une fenêtre, un onglet ou l'application. */
const EN = {
  title: 'Close this window?',
  body: 'What you typed or started here could be lost.',
  leave: 'Close',
  stay: 'Stay',
  unsavedTitle: 'Unsaved changes',
  unsavedTab: '“{name}” has changes that have not been saved yet.',
  quitOne: '1 tab has unsaved changes. Save the active tab before quitting?',
  quitMany: '{count} tabs have unsaved changes. Save the active tab before quitting?',
  discard: 'Close without saving',
  saveClose: 'Save and close',
};

export type LeaveStringKey = keyof typeof EN;
type Dict = Record<LeaveStringKey, string>;

const FR: Dict = {
  title: 'Fermer cette fenêtre ?',
  body: 'Ce que vous avez saisi ou lancé ici pourrait être perdu.',
  leave: 'Fermer',
  stay: 'Rester',
  unsavedTitle: 'Modifications non enregistrées',
  unsavedTab: '« {name} » contient des modifications qui ne sont pas encore enregistrées.',
  quitOne: '1 onglet contient des modifications non enregistrées. Enregistrer l’onglet actif avant de quitter ?',
  quitMany: '{count} onglets contiennent des modifications non enregistrées. Enregistrer l’onglet actif avant de quitter ?',
  discard: 'Fermer sans enregistrer',
  saveClose: 'Enregistrer et fermer',
};
const ES: Dict = {
  title: '¿Cerrar esta ventana?',
  body: 'Lo que ha escrito o iniciado aquí podría perderse.',
  leave: 'Cerrar',
  stay: 'Quedarse',
  unsavedTitle: 'Cambios sin guardar',
  unsavedTab: '«{name}» tiene cambios que aún no se han guardado.',
  quitOne: '1 pestaña tiene cambios sin guardar. ¿Guardar la pestaña activa antes de salir?',
  quitMany: '{count} pestañas tienen cambios sin guardar. ¿Guardar la pestaña activa antes de salir?',
  discard: 'Cerrar sin guardar',
  saveClose: 'Guardar y cerrar',
};
const DE: Dict = {
  title: 'Dieses Fenster schließen?',
  body: 'Was Sie hier eingegeben oder gestartet haben, könnte verloren gehen.',
  leave: 'Schließen',
  stay: 'Bleiben',
  unsavedTitle: 'Nicht gespeicherte Änderungen',
  unsavedTab: '„{name}“ enthält Änderungen, die noch nicht gespeichert sind.',
  quitOne: '1 Tab enthält nicht gespeicherte Änderungen. Den aktiven Tab vor dem Beenden speichern?',
  quitMany: '{count} Tabs enthalten nicht gespeicherte Änderungen. Den aktiven Tab vor dem Beenden speichern?',
  discard: 'Ohne Speichern schließen',
  saveClose: 'Speichern und schließen',
};
const IT: Dict = {
  title: 'Chiudere questa finestra?',
  body: 'Ciò che hai scritto o avviato qui potrebbe andare perso.',
  leave: 'Chiudi',
  stay: 'Resta',
  unsavedTitle: 'Modifiche non salvate',
  unsavedTab: '«{name}» contiene modifiche non ancora salvate.',
  quitOne: '1 scheda contiene modifiche non salvate. Salvare la scheda attiva prima di uscire?',
  quitMany: '{count} schede contengono modifiche non salvate. Salvare la scheda attiva prima di uscire?',
  discard: 'Chiudi senza salvare',
  saveClose: 'Salva e chiudi',
};
const PT: Dict = {
  title: 'Fechar esta janela?',
  body: 'O que você digitou ou iniciou aqui pode ser perdido.',
  leave: 'Fechar',
  stay: 'Ficar',
  unsavedTitle: 'Alterações não salvas',
  unsavedTab: '“{name}” tem alterações que ainda não foram salvas.',
  quitOne: '1 aba tem alterações não salvas. Salvar a aba ativa antes de sair?',
  quitMany: '{count} abas têm alterações não salvas. Salvar a aba ativa antes de sair?',
  discard: 'Fechar sem salvar',
  saveClose: 'Salvar e fechar',
};
const NL: Dict = {
  title: 'Dit venster sluiten?',
  body: 'Wat je hier hebt getypt of gestart, kan verloren gaan.',
  leave: 'Sluiten',
  stay: 'Blijven',
  unsavedTitle: 'Niet-opgeslagen wijzigingen',
  unsavedTab: '“{name}” bevat wijzigingen die nog niet zijn opgeslagen.',
  quitOne: '1 tabblad bevat niet-opgeslagen wijzigingen. Het actieve tabblad opslaan voordat je afsluit?',
  quitMany: '{count} tabbladen bevatten niet-opgeslagen wijzigingen. Het actieve tabblad opslaan voordat je afsluit?',
  discard: 'Sluiten zonder opslaan',
  saveClose: 'Opslaan en sluiten',
};
const PL: Dict = {
  title: 'Zamknąć to okno?',
  body: 'To, co tu wpisano lub uruchomiono, może zostać utracone.',
  leave: 'Zamknij',
  stay: 'Zostań',
  unsavedTitle: 'Niezapisane zmiany',
  unsavedTab: '„{name}” zawiera zmiany, które nie zostały jeszcze zapisane.',
  quitOne: '1 karta zawiera niezapisane zmiany. Zapisać aktywną kartę przed wyjściem?',
  quitMany: 'Karty z niezapisanymi zmianami: {count}. Zapisać aktywną kartę przed wyjściem?',
  discard: 'Zamknij bez zapisywania',
  saveClose: 'Zapisz i zamknij',
};
const TR: Dict = {
  title: 'Bu pencere kapatılsın mı?',
  body: 'Burada yazdıklarınız veya başlattığınız işlem kaybolabilir.',
  leave: 'Kapat',
  stay: 'Kal',
  unsavedTitle: 'Kaydedilmemiş değişiklikler',
  unsavedTab: '“{name}” henüz kaydedilmemiş değişiklikler içeriyor.',
  quitOne: '1 sekmede kaydedilmemiş değişiklikler var. Çıkmadan önce etkin sekme kaydedilsin mi?',
  quitMany: '{count} sekmede kaydedilmemiş değişiklikler var. Çıkmadan önce etkin sekme kaydedilsin mi?',
  discard: 'Kaydetmeden kapat',
  saveClose: 'Kaydet ve kapat',
};
const RU: Dict = {
  title: 'Закрыть это окно?',
  body: 'Введённое или запущенное здесь может быть потеряно.',
  leave: 'Закрыть',
  stay: 'Остаться',
  unsavedTitle: 'Несохранённые изменения',
  unsavedTab: 'В документе «{name}» есть изменения, которые ещё не сохранены.',
  quitOne: 'В 1 вкладке есть несохранённые изменения. Сохранить активную вкладку перед выходом?',
  quitMany: 'Вкладок с несохранёнными изменениями: {count}. Сохранить активную вкладку перед выходом?',
  discard: 'Закрыть без сохранения',
  saveClose: 'Сохранить и закрыть',
};
const AR: Dict = {
  title: 'هل تريد إغلاق هذه النافذة؟',
  body: 'قد تفقد ما كتبته أو بدأته هنا.',
  leave: 'إغلاق',
  stay: 'البقاء',
  unsavedTitle: 'تغييرات غير محفوظة',
  unsavedTab: 'يحتوي «{name}» على تغييرات لم تُحفظ بعد.',
  quitOne: 'توجد علامة تبويب واحدة بها تغييرات غير محفوظة. هل تريد حفظ علامة التبويب النشطة قبل الخروج؟',
  quitMany: 'عدد علامات التبويب التي بها تغييرات غير محفوظة: {count}. هل تريد حفظ علامة التبويب النشطة قبل الخروج؟',
  discard: 'إغلاق دون حفظ',
  saveClose: 'حفظ وإغلاق',
};
const SV: Dict = {
  title: 'Stänga det här fönstret?',
  body: 'Det du har skrivit eller startat här kan gå förlorat.',
  leave: 'Stäng',
  stay: 'Stanna kvar',
  unsavedTitle: 'Osparade ändringar',
  unsavedTab: '”{name}” har ändringar som inte har sparats än.',
  quitOne: '1 flik har osparade ändringar. Vill du spara den aktiva fliken innan du avslutar?',
  quitMany: '{count} flikar har osparade ändringar. Vill du spara den aktiva fliken innan du avslutar?',
  discard: 'Stäng utan att spara',
  saveClose: 'Spara och stäng',
};
const JA: Dict = {
  title: 'このウィンドウを閉じますか？',
  body: 'ここで入力した内容や開始した処理が失われる可能性があります。',
  leave: '閉じる',
  stay: '戻る',
  unsavedTitle: '未保存の変更',
  unsavedTab: '「{name}」にはまだ保存されていない変更があります。',
  quitOne: '1個のタブに未保存の変更があります。終了する前にアクティブなタブを保存しますか？',
  quitMany: '{count}個のタブに未保存の変更があります。終了する前にアクティブなタブを保存しますか？',
  discard: '保存せずに閉じる',
  saveClose: '保存して閉じる',
};
const KO: Dict = {
  title: '이 창을 닫을까요?',
  body: '여기에 입력하거나 시작한 내용이 사라질 수 있습니다.',
  leave: '닫기',
  stay: '계속하기',
  unsavedTitle: '저장하지 않은 변경 사항',
  unsavedTab: '“{name}”에 아직 저장하지 않은 변경 사항이 있습니다.',
  quitOne: '탭 1개에 저장하지 않은 변경 사항이 있습니다. 종료하기 전에 활성 탭을 저장할까요?',
  quitMany: '탭 {count}개에 저장하지 않은 변경 사항이 있습니다. 종료하기 전에 활성 탭을 저장할까요?',
  discard: '저장하지 않고 닫기',
  saveClose: '저장하고 닫기',
};
const ZH: Dict = {
  title: '关闭此窗口？',
  body: '您在此输入或启动的内容可能会丢失。',
  leave: '关闭',
  stay: '留下',
  unsavedTitle: '未保存的更改',
  unsavedTab: '“{name}”包含尚未保存的更改。',
  quitOne: '1 个标签页有未保存的更改。退出前要保存当前标签页吗？',
  quitMany: '{count} 个标签页有未保存的更改。退出前要保存当前标签页吗？',
  discard: '不保存并关闭',
  saveClose: '保存并关闭',
};

export const LEAVE_STRINGS: Record<AppLanguageCode, Dict> = {
  en: EN, fr: FR, es: ES, de: DE, it: IT, pt: PT, nl: NL, pl: PL, tr: TR, ru: RU, ar: AR,
  sv: SV, ja: JA, ko: KO, zh: ZH,
};

export function leaveString(lang: AppLanguageCode, key: LeaveStringKey): string {
  return LEAVE_STRINGS[lang]?.[key] ?? EN[key];
}

/** Onglet fermé : le nom du document. */
export function unsavedTabQuestion(lang: AppLanguageCode, name: string): string {
  return leaveString(lang, 'unsavedTab').replace('{name}', () => name);
}

/** Application quittée : une phrase entière pour un onglet, une autre pour plusieurs. */
export function unsavedQuitQuestion(lang: AppLanguageCode, count: number): string {
  return leaveString(lang, count === 1 ? 'quitOne' : 'quitMany').replace('{count}', String(count));
}
