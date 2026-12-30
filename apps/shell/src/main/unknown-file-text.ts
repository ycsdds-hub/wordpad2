import type { Lang } from '@genoffice/i18n'

/** wordpad2 fork: the question a dropped file of an unknown extension asks (`unknown-file.ts`). */
interface UnknownFileText {
  message: string
  detail: string
  open: string
  cancel: string
}

export const UNKNOWN_FILE_TEXT: Record<Lang, UnknownFileText> = {
  zh: {
    message: '要按文件内容打开吗？',
    detail: '将在同一文件夹中创建副本并打开，原文件保持不变。',
    open: '创建副本并打开',
    cancel: '取消',
  },
  en: {
    message: 'Open by what the file contains?',
    detail: 'A copy is made in the same folder and opened; the original stays as it is.',
    open: 'Make a copy and open',
    cancel: 'Cancel',
  },
  vi: {
    message: 'Mở theo nội dung của tệp?',
    detail: 'Một bản sao sẽ được tạo trong cùng thư mục và mở ra; tệp gốc giữ nguyên.',
    open: 'Tạo bản sao và mở',
    cancel: 'Hủy',
  },
  tr: {
    message: 'Dosya içeriğine göre açılsın mı?',
    detail: 'Aynı klasörde bir kopya oluşturulup açılır; özgün dosya olduğu gibi kalır.',
    open: 'Kopya oluştur ve aç',
    cancel: 'İptal',
  },
  ja: {
    message: 'ファイルの内容に合わせて開きますか？',
    detail: '同じフォルダーにコピーを作成して開きます。元のファイルはそのまま残ります。',
    open: 'コピーを作成して開く',
    cancel: 'キャンセル',
  },
  ko: {
    message: '파일 내용에 맞는 편집기로 열까요?',
    detail: '같은 폴더에 사본을 만들어 열고, 원본은 그대로 둡니다.',
    open: '사본을 만들어 열기',
    cancel: '취소',
  },
  fr: {
    message: 'Ouvrir selon le contenu du fichier ?',
    detail: "Une copie est créée dans le même dossier puis ouverte ; l'original reste inchangé.",
    open: 'Créer une copie et ouvrir',
    cancel: 'Annuler',
  },
  de: {
    message: 'Nach dem Inhalt der Datei öffnen?',
    detail:
      'Im selben Ordner wird eine Kopie erstellt und geöffnet; das Original bleibt unverändert.',
    open: 'Kopie erstellen und öffnen',
    cancel: 'Abbrechen',
  },
  es: {
    message: '¿Abrir según el contenido del archivo?',
    detail: 'Se crea una copia en la misma carpeta y se abre; el original no cambia.',
    open: 'Crear una copia y abrir',
    cancel: 'Cancelar',
  },
  th: {
    message: 'เปิดตามเนื้อหาของไฟล์หรือไม่',
    detail: 'ระบบจะสร้างสำเนาในโฟลเดอร์เดียวกันแล้วเปิด โดยไฟล์ต้นฉบับคงเดิม',
    open: 'สร้างสำเนาแล้วเปิด',
    cancel: 'ยกเลิก',
  },
  id: {
    message: 'Buka berdasarkan isi file?',
    detail: 'Salinan dibuat di folder yang sama lalu dibuka; file asli tetap seperti semula.',
    open: 'Buat salinan dan buka',
    cancel: 'Batal',
  },
  ru: {
    message: 'Открыть файл по его содержимому?',
    detail: 'В той же папке будет создана и открыта копия; исходный файл не изменится.',
    open: 'Создать копию и открыть',
    cancel: 'Отмена',
  },
  ar: {
    message: 'هل تريد الفتح حسب محتوى الملف؟',
    detail: 'تُنشأ نسخة في المجلد نفسه وتُفتح، ويبقى الملف الأصلي كما هو.',
    open: 'إنشاء نسخة وفتحها',
    cancel: 'إلغاء',
  },
  pt: {
    message: 'Abrir de acordo com o conteúdo do arquivo?',
    detail: 'Uma cópia é criada na mesma pasta e aberta; o original não muda.',
    open: 'Criar uma cópia e abrir',
    cancel: 'Cancelar',
  },
  it: {
    message: 'Aprire in base al contenuto del file?',
    detail: "Viene creata e aperta una copia nella stessa cartella; l'originale resta invariato.",
    open: 'Crea una copia e apri',
    cancel: 'Annulla',
  },
  pl: {
    message: 'Otworzyć według zawartości pliku?',
    detail:
      'W tym samym folderze powstanie kopia, która zostanie otwarta; oryginał pozostanie bez zmian.',
    open: 'Utwórz kopię i otwórz',
    cancel: 'Anuluj',
  },
  cs: {
    message: 'Otevřít podle obsahu souboru?',
    detail: 'Ve stejné složce se vytvoří a otevře kopie; původní soubor zůstane beze změny.',
    open: 'Vytvořit kopii a otevřít',
    cancel: 'Zrušit',
  },
  nl: {
    message: 'Openen op basis van de inhoud van het bestand?',
    detail: 'In dezelfde map wordt een kopie gemaakt en geopend; het origineel blijft ongewijzigd.',
    open: 'Kopie maken en openen',
    cancel: 'Annuleren',
  },
  ms: {
    message: 'Buka mengikut kandungan fail?',
    detail: 'Salinan dibuat dalam folder yang sama lalu dibuka; fail asal kekal seperti sedia ada.',
    open: 'Buat salinan dan buka',
    cancel: 'Batal',
  },
  he: {
    message: 'לפתוח לפי תוכן הקובץ?',
    detail: 'ייווצר וייפתח עותק באותה תיקייה, והמקור יישאר ללא שינוי.',
    open: 'יצירת עותק ופתיחה',
    cancel: 'ביטול',
  },
  hi: {
    message: 'फ़ाइल की सामग्री के अनुसार खोलें?',
    detail: 'उसी फ़ोल्डर में एक प्रति बनाकर खोली जाएगी; मूल फ़ाइल वैसी ही रहेगी।',
    open: 'प्रति बनाकर खोलें',
    cancel: 'रद्द करें',
  },
  'zh-TW': {
    message: '要依檔案內容開啟嗎？',
    detail: '會在同一個資料夾建立副本並開啟，原始檔案保持不變。',
    open: '建立副本並開啟',
    cancel: '取消',
  },
}
