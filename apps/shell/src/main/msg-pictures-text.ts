import type { Lang } from '@genoffice/i18n'

/** wordpad2 fork: the question a mail with internet pictures asks as it opens (`msg-to-docx.ts`). */
interface MailPicturesText {
  message: string
  /** {n}: how many pictures */
  detail: string
  fetch: string
  skip: string
}

export const MAIL_PICTURES_TEXT: Record<Lang, MailPicturesText> = {
  zh: {
    message: '要下载这封邮件中的网络图片吗？',
    detail: '有 {n} 张图片存放在互联网上。下载后，发件人可能会知道您打开了这封邮件。',
    fetch: '下载图片',
    skip: '不下载',
  },
  en: {
    message: 'Download the internet pictures in this mail?',
    detail:
      'Pictures kept on the internet: {n}. If you download them, the sender may learn that you opened the mail.',
    fetch: 'Download pictures',
    skip: 'Open without them',
  },
  vi: {
    message: 'Tải các hình ảnh trên internet của thư này?',
    detail:
      'Số hình ảnh nằm trên internet: {n}. Nếu bạn tải xuống, người gửi có thể biết rằng bạn đã mở thư.',
    fetch: 'Tải hình ảnh',
    skip: 'Mở không có hình',
  },
  tr: {
    message: 'Bu e-postadaki internet resimleri indirilsin mi?',
    detail:
      'İnternette duran resim sayısı: {n}. İndirirseniz gönderen, e-postayı açtığınızı öğrenebilir.',
    fetch: 'Resimleri indir',
    skip: 'Resimsiz aç',
  },
  ja: {
    message: 'このメールのインターネット上の画像をダウンロードしますか？',
    detail:
      'インターネット上にある画像: {n} 個。ダウンロードすると、メールを開いたことが送信者に伝わる場合があります。',
    fetch: '画像をダウンロード',
    skip: '画像なしで開く',
  },
  ko: {
    message: '이 메일의 인터넷 그림을 받을까요?',
    detail:
      '인터넷에 있는 그림: {n}개. 그림을 받으면 메일을 열었다는 것을 보낸 사람이 알 수도 있습니다.',
    fetch: '그림 받기',
    skip: '받지 않고 열기',
  },
  fr: {
    message: 'Télécharger les images Internet de ce message ?',
    detail:
      'Images conservées sur Internet : {n}. Si vous les téléchargez, l’expéditeur peut savoir que vous avez ouvert le message.',
    fetch: 'Télécharger les images',
    skip: 'Ouvrir sans les images',
  },
  de: {
    message: 'Die Internetbilder dieser E-Mail herunterladen?',
    detail:
      'Bilder, die im Internet liegen: {n}. Wenn Sie sie herunterladen, kann der Absender erfahren, dass Sie die E-Mail geöffnet haben.',
    fetch: 'Bilder herunterladen',
    skip: 'Ohne Bilder öffnen',
  },
  es: {
    message: '¿Descargar las imágenes de Internet de este correo?',
    detail:
      'Imágenes alojadas en Internet: {n}. Si las descarga, el remitente puede saber que ha abierto el correo.',
    fetch: 'Descargar imágenes',
    skip: 'Abrir sin ellas',
  },
  th: {
    message: 'ดาวน์โหลดรูปภาพจากอินเทอร์เน็ตในอีเมลนี้หรือไม่',
    detail: 'รูปภาพที่อยู่บนอินเทอร์เน็ต: {n} รูป หากดาวน์โหลด ผู้ส่งอาจทราบว่าคุณเปิดอีเมลนี้แล้ว',
    fetch: 'ดาวน์โหลดรูปภาพ',
    skip: 'เปิดโดยไม่มีรูปภาพ',
  },
  id: {
    message: 'Unduh gambar internet dalam email ini?',
    detail:
      'Gambar yang berada di internet: {n}. Jika Anda mengunduhnya, pengirim dapat mengetahui bahwa Anda membuka email ini.',
    fetch: 'Unduh gambar',
    skip: 'Buka tanpa gambar',
  },
  ru: {
    message: 'Загрузить изображения этого письма из интернета?',
    detail:
      'Изображений в интернете: {n}. Если загрузить их, отправитель может узнать, что вы открыли письмо.',
    fetch: 'Загрузить изображения',
    skip: 'Открыть без них',
  },
  ar: {
    message: 'هل تريد تنزيل صور الإنترنت في هذه الرسالة؟',
    detail: 'عدد الصور الموجودة على الإنترنت: {n}. إذا نزّلتها فقد يعرف المرسل أنك فتحت الرسالة.',
    fetch: 'تنزيل الصور',
    skip: 'الفتح دون الصور',
  },
  pt: {
    message: 'Baixar as imagens da internet deste e-mail?',
    detail:
      'Imagens que estão na internet: {n}. Se você as baixar, o remetente poderá saber que você abriu o e-mail.',
    fetch: 'Baixar imagens',
    skip: 'Abrir sem imagens',
  },
  it: {
    message: 'Scaricare le immagini Internet di questa e-mail?',
    detail:
      'Immagini che si trovano su Internet: {n}. Se le scarichi, il mittente può sapere che hai aperto l’e-mail.',
    fetch: 'Scarica immagini',
    skip: 'Apri senza immagini',
  },
  pl: {
    message: 'Pobrać obrazy internetowe z tej wiadomości?',
    detail:
      'Obrazy znajdujące się w internecie: {n}. Jeśli je pobierzesz, nadawca może się dowiedzieć, że wiadomość została otwarta.',
    fetch: 'Pobierz obrazy',
    skip: 'Otwórz bez obrazów',
  },
  cs: {
    message: 'Stáhnout internetové obrázky této zprávy?',
    detail:
      'Obrázky uložené na internetu: {n}. Pokud je stáhnete, odesílatel se může dozvědět, že jste zprávu otevřeli.',
    fetch: 'Stáhnout obrázky',
    skip: 'Otevřít bez obrázků',
  },
  nl: {
    message: 'De internetafbeeldingen in deze e-mail downloaden?',
    detail:
      'Afbeeldingen die op internet staan: {n}. Als u ze downloadt, kan de afzender te weten komen dat u de e-mail hebt geopend.',
    fetch: 'Afbeeldingen downloaden',
    skip: 'Zonder afbeeldingen openen',
  },
  ms: {
    message: 'Muat turun gambar internet dalam e-mel ini?',
    detail:
      'Gambar yang berada di internet: {n}. Jika anda memuat turunnya, penghantar mungkin tahu bahawa anda telah membuka e-mel ini.',
    fetch: 'Muat turun gambar',
    skip: 'Buka tanpa gambar',
  },
  he: {
    message: 'להוריד את התמונות מהאינטרנט שבהודעה זו?',
    detail: 'מספר התמונות שנמצאות באינטרנט: {n}. אם תורידו אותן, השולח עשוי לדעת שפתחתם את ההודעה.',
    fetch: 'הורדת התמונות',
    skip: 'פתיחה ללא התמונות',
  },
  hi: {
    message: 'क्या इस मेल की इंटरनेट वाली तस्वीरें डाउनलोड करें?',
    detail:
      'इंटरनेट पर मौजूद तस्वीरें: {n}। डाउनलोड करने पर भेजने वाले को पता चल सकता है कि आपने मेल खोला है।',
    fetch: 'तस्वीरें डाउनलोड करें',
    skip: 'तस्वीरों के बिना खोलें',
  },
  'zh-TW': {
    message: '要下載這封郵件中的網路圖片嗎？',
    detail: '有 {n} 張圖片存放在網際網路上。下載後，寄件者可能會知道您開啟了這封郵件。',
    fetch: '下載圖片',
    skip: '不下載',
  },
}
