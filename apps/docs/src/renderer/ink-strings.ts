import { createI18n, defineStrings } from '@genoffice/i18n'

/** wordpad2 fork: choosing what was drawn and laying it out with the text */
export const inkStrings = defineStrings({
  zh: {
    inkPick: '选择对象',
    inkPickTip:
      '单击或拖动以选择已绘制的线条。可移动、删除，或更改颜色、粗细和布局。也可选择被文字遮住的图片。',
    inkOver: '叠加绘制',
    inkLayoutTip: '设置所选绘图与文字的布局',
    inkLabel: '绘图',
    inkNoPlace: '没有可附着绘图的段落。请先输入文字并保存，然后重试。',
    inkFailed: '无法更改绘图的布局，文档未更改。',
  },
  en: {
    inkPick: 'Pick objects',
    inkPickTip:
      'Click or drag to pick what was drawn. Then move or delete it, or change its color, thickness, and layout. It also picks pictures that text covers.',
    inkOver: 'Drawn over text',
    inkLayoutTip: 'Set how the picked drawing sits with the text',
    inkLabel: 'Drawing',
    inkNoPlace:
      'There is no paragraph to attach the drawing to. Type some text, save, and try again.',
    inkFailed: 'The layout of the drawing could not be changed. The document was not changed.',
  },
  vi: {
    inkPick: 'Chọn đối tượng',
    inkPickTip:
      'Nhấp hoặc kéo để chọn nét đã vẽ. Sau đó di chuyển, xóa hoặc đổi màu, độ dày và bố cục. Công cụ này cũng chọn được hình bị chữ che.',
    inkOver: 'Vẽ đè lên chữ',
    inkLayoutTip: 'Đặt cách hình vẽ đã chọn nằm cùng văn bản',
    inkLabel: 'Hình vẽ',
    inkNoPlace: 'Không có đoạn văn nào để gắn hình vẽ. Hãy nhập chữ, lưu rồi thử lại.',
    inkFailed: 'Không thể đổi bố cục hình vẽ. Tài liệu không thay đổi.',
  },
  tr: {
    inkPick: 'Nesne seç',
    inkPickTip:
      'Çizilenleri seçmek için tıklayın veya sürükleyin. Ardından taşıyın, silin ya da rengini, kalınlığını ve düzenini değiştirin. Metnin kapattığı resimleri de seçer.',
    inkOver: 'Metnin üzerine çizim',
    inkLayoutTip: 'Seçili çizimin metinle düzenini ayarlayın',
    inkLabel: 'Çizim',
    inkNoPlace: 'Çizimin bağlanacağı paragraf yok. Metin yazıp kaydedin ve yeniden deneyin.',
    inkFailed: 'Çizimin düzeni değiştirilemedi. Belge değişmedi.',
  },
  ja: {
    inkPick: 'オブジェクトの選択',
    inkPickTip:
      'クリックまたはドラッグして描いた線を選びます。移動、削除、色・太さ・配置の変更ができます。文字に隠れた図も選べます。',
    inkOver: '重ねて描画',
    inkLayoutTip: '選んだ描画と文字の配置を決めます',
    inkLabel: '描画',
    inkNoPlace:
      '描画を結び付ける段落がありません。文字を入力して保存してから、もう一度お試しください。',
    inkFailed: '描画の配置を変更できませんでした。文書は変更されていません。',
  },
  ko: {
    inkPick: '그림 고르기',
    inkPickTip:
      '그린 선을 누르거나 끌어서 고릅니다. 고른 것은 옮기거나 지우고, 색과 굵기, 배치를 바꿀 수 있습니다. 글에 가려진 그림도 고를 수 있습니다.',
    inkOver: '겹쳐 그리기',
    inkLayoutTip: '고른 그림을 글과 어떻게 배치할지 정합니다',
    inkLabel: '그린 그림',
    inkNoPlace: '그림을 붙여 둘 문단이 없습니다. 글을 쓰고 저장한 뒤 다시 해 보세요.',
    inkFailed: '그림의 배치를 바꾸지 못했습니다. 문서는 그대로입니다.',
  },
  fr: {
    inkPick: 'Choisir un objet',
    inkPickTip:
      'Cliquez ou faites glisser pour choisir les traits dessinés. Vous pouvez ensuite les déplacer, les supprimer ou en changer la couleur, l’épaisseur et la disposition. Cet outil choisit aussi les images couvertes par le texte.',
    inkOver: 'Dessin sur le texte',
    inkLayoutTip: 'Définir la disposition du dessin choisi par rapport au texte',
    inkLabel: 'Dessin',
    inkNoPlace:
      'Aucun paragraphe auquel rattacher le dessin. Saisissez du texte, enregistrez, puis réessayez.',
    inkFailed: 'Impossible de changer la disposition du dessin. Le document n’a pas été modifié.',
  },
  de: {
    inkPick: 'Objekt wählen',
    inkPickTip:
      'Klicken oder ziehen Sie, um Gezeichnetes auszuwählen. Danach können Sie es verschieben, löschen oder Farbe, Stärke und Layout ändern. Auch vom Text verdeckte Bilder lassen sich auswählen.',
    inkOver: 'Über dem Text gezeichnet',
    inkLayoutTip: 'Festlegen, wie die gewählte Zeichnung zum Text steht',
    inkLabel: 'Zeichnung',
    inkNoPlace:
      'Es gibt keinen Absatz, an den die Zeichnung angehängt werden kann. Geben Sie Text ein, speichern Sie und versuchen Sie es erneut.',
    inkFailed:
      'Das Layout der Zeichnung konnte nicht geändert werden. Das Dokument ist unverändert.',
  },
  es: {
    inkPick: 'Elegir objeto',
    inkPickTip:
      'Haga clic o arrastre para elegir lo dibujado. Después puede moverlo, eliminarlo o cambiar su color, grosor y diseño. También elige imágenes cubiertas por el texto.',
    inkOver: 'Dibujo sobre el texto',
    inkLayoutTip: 'Definir cómo se coloca el dibujo elegido con el texto',
    inkLabel: 'Dibujo',
    inkNoPlace:
      'No hay ningún párrafo al que unir el dibujo. Escriba texto, guarde e inténtelo de nuevo.',
    inkFailed: 'No se pudo cambiar el diseño del dibujo. El documento no ha cambiado.',
  },
  th: {
    inkPick: 'เลือกวัตถุ',
    inkPickTip:
      'คลิกหรือลากเพื่อเลือกเส้นที่วาด จากนั้นย้าย ลบ หรือเปลี่ยนสี ความหนา และเค้าโครงได้ เลือกรูปภาพที่ข้อความบังอยู่ได้ด้วย',
    inkOver: 'วาดทับข้อความ',
    inkLayoutTip: 'กำหนดการจัดวางภาพวาดที่เลือกกับข้อความ',
    inkLabel: 'ภาพวาด',
    inkNoPlace: 'ไม่มีย่อหน้าให้ยึดภาพวาด โปรดพิมพ์ข้อความ บันทึก แล้วลองอีกครั้ง',
    inkFailed: 'เปลี่ยนเค้าโครงของภาพวาดไม่ได้ เอกสารไม่มีการเปลี่ยนแปลง',
  },
  id: {
    inkPick: 'Pilih objek',
    inkPickTip:
      'Klik atau seret untuk memilih coretan. Lalu pindahkan, hapus, atau ubah warna, ketebalan, dan tata letaknya. Gambar yang tertutup teks juga dapat dipilih.',
    inkOver: 'Digambar di atas teks',
    inkLayoutTip: 'Atur letak gambar yang dipilih terhadap teks',
    inkLabel: 'Gambar coretan',
    inkNoPlace: 'Tidak ada paragraf untuk menempelkan gambar. Ketik teks, simpan, lalu coba lagi.',
    inkFailed: 'Tata letak gambar tidak dapat diubah. Dokumen tidak berubah.',
  },
  ru: {
    inkPick: 'Выбрать объект',
    inkPickTip:
      'Щёлкните или перетащите, чтобы выбрать нарисованное. Затем его можно переместить, удалить или изменить цвет, толщину и расположение. Можно выбрать и изображение, закрытое текстом.',
    inkOver: 'Рисунок поверх текста',
    inkLayoutTip: 'Задать расположение выбранного рисунка относительно текста',
    inkLabel: 'Рисунок от руки',
    inkNoPlace:
      'Нет абзаца, к которому можно привязать рисунок. Введите текст, сохраните документ и повторите попытку.',
    inkFailed: 'Не удалось изменить расположение рисунка. Документ не изменён.',
  },
  ar: {
    inkPick: 'اختيار كائن',
    inkPickTip:
      'انقر أو اسحب لاختيار ما رُسم، ثم انقله أو احذفه أو غيّر لونه وسُمكه وتخطيطه. ويمكنك أيضًا اختيار الصور التي يغطيها النص.',
    inkOver: 'رسم فوق النص',
    inkLayoutTip: 'تحديد موضع الرسم المختار بالنسبة إلى النص',
    inkLabel: 'رسم',
    inkNoPlace: 'لا توجد فقرة لربط الرسم بها. اكتب نصًا واحفظ المستند ثم أعد المحاولة.',
    inkFailed: 'تعذّر تغيير تخطيط الرسم. لم يتغير المستند.',
  },
  pt: {
    inkPick: 'Escolher objeto',
    inkPickTip:
      'Clique ou arraste para escolher o que foi desenhado. Depois mova, exclua ou altere a cor, a espessura e o layout. Também escolhe imagens cobertas pelo texto.',
    inkOver: 'Desenho sobre o texto',
    inkLayoutTip: 'Definir como o desenho escolhido fica em relação ao texto',
    inkLabel: 'Desenho',
    inkNoPlace:
      'Não há parágrafo ao qual prender o desenho. Digite um texto, salve e tente novamente.',
    inkFailed: 'Não foi possível alterar o layout do desenho. O documento não foi alterado.',
  },
  it: {
    inkPick: 'Scegli oggetto',
    inkPickTip:
      'Fai clic o trascina per scegliere i tratti disegnati. Poi puoi spostarli, eliminarli o cambiarne colore, spessore e layout. Sceglie anche le immagini coperte dal testo.',
    inkOver: 'Disegno sopra il testo',
    inkLayoutTip: 'Imposta la disposizione del disegno scelto rispetto al testo',
    inkLabel: 'Disegno',
    inkNoPlace:
      'Non c’è un paragrafo a cui collegare il disegno. Scrivi del testo, salva e riprova.',
    inkFailed: 'Impossibile cambiare il layout del disegno. Il documento non è stato modificato.',
  },
  pl: {
    inkPick: 'Wybierz obiekt',
    inkPickTip:
      'Kliknij lub przeciągnij, aby wybrać narysowane linie. Potem możesz je przenieść, usunąć albo zmienić kolor, grubość i układ. Można też wybrać obrazy zasłonięte tekstem.',
    inkOver: 'Rysunek na tekście',
    inkLayoutTip: 'Ustaw położenie wybranego rysunku względem tekstu',
    inkLabel: 'Rysunek',
    inkNoPlace:
      'Brak akapitu, do którego można przypiąć rysunek. Wpisz tekst, zapisz i spróbuj ponownie.',
    inkFailed: 'Nie udało się zmienić układu rysunku. Dokument pozostał bez zmian.',
  },
  cs: {
    inkPick: 'Vybrat objekt',
    inkPickTip:
      'Kliknutím nebo tažením vyberte nakreslené čáry. Pak je můžete přesunout, odstranit nebo změnit barvu, tloušťku a rozložení. Vybrat lze i obrázky zakryté textem.',
    inkOver: 'Kresba přes text',
    inkLayoutTip: 'Nastavit umístění vybrané kresby vůči textu',
    inkLabel: 'Kresba',
    inkNoPlace:
      'Není zde odstavec, ke kterému lze kresbu připojit. Napište text, uložte dokument a zkuste to znovu.',
    inkFailed: 'Rozložení kresby se nepodařilo změnit. Dokument zůstal beze změny.',
  },
  nl: {
    inkPick: 'Object kiezen',
    inkPickTip:
      'Klik of sleep om te kiezen wat is getekend. Daarna kunt u het verplaatsen, verwijderen of de kleur, dikte en indeling wijzigen. Ook afbeeldingen achter tekst kunt u kiezen.',
    inkOver: 'Over de tekst getekend',
    inkLayoutTip: 'Instellen hoe de gekozen tekening bij de tekst staat',
    inkLabel: 'Tekening',
    inkNoPlace:
      'Er is geen alinea om de tekening aan te koppelen. Typ tekst, sla op en probeer het opnieuw.',
    inkFailed:
      'De indeling van de tekening kon niet worden gewijzigd. Het document is ongewijzigd.',
  },
  ms: {
    inkPick: 'Pilih objek',
    inkPickTip:
      'Klik atau seret untuk memilih garisan yang dilukis. Kemudian alihkan, padam atau tukar warna, ketebalan dan reka letaknya. Gambar yang dilindungi teks juga boleh dipilih.',
    inkOver: 'Dilukis di atas teks',
    inkLayoutTip: 'Tetapkan kedudukan lukisan yang dipilih dengan teks',
    inkLabel: 'Lukisan',
    inkNoPlace: 'Tiada perenggan untuk melekatkan lukisan. Taip teks, simpan, kemudian cuba lagi.',
    inkFailed: 'Reka letak lukisan tidak dapat ditukar. Dokumen tidak berubah.',
  },
  he: {
    inkPick: 'בחירת אובייקט',
    inkPickTip:
      'לחצו או גררו כדי לבחור את מה שצויר. אחר כך אפשר להזיז, למחוק או לשנות צבע, עובי ופריסה. אפשר לבחור גם תמונות שהטקסט מכסה.',
    inkOver: 'ציור מעל הטקסט',
    inkLayoutTip: 'קביעת מיקום הציור הנבחר ביחס לטקסט',
    inkLabel: 'ציור',
    inkNoPlace: 'אין פסקה שאפשר לצרף אליה את הציור. הקלידו טקסט, שמרו ונסו שוב.',
    inkFailed: 'לא ניתן היה לשנות את פריסת הציור. המסמך לא השתנה.',
  },
  hi: {
    inkPick: 'ऑब्जेक्ट चुनें',
    inkPickTip:
      'बनाई गई रेखाएँ चुनने के लिए क्लिक करें या खींचें। फिर उन्हें हटाएँ, दूसरी जगह ले जाएँ या उनका रंग, मोटाई और लेआउट बदलें। टेक्स्ट से ढकी तस्वीरें भी चुनी जा सकती हैं।',
    inkOver: 'टेक्स्ट के ऊपर ड्रॉइंग',
    inkLayoutTip: 'चुनी गई ड्रॉइंग का टेक्स्ट के साथ लेआउट तय करें',
    inkLabel: 'ड्रॉइंग',
    inkNoPlace:
      'ड्रॉइंग जोड़ने के लिए कोई पैराग्राफ़ नहीं है। टेक्स्ट लिखें, सहेजें और फिर कोशिश करें।',
    inkFailed: 'ड्रॉइंग का लेआउट नहीं बदला जा सका। दस्तावेज़ में कोई बदलाव नहीं हुआ।',
  },
  'zh-TW': {
    inkPick: '選取物件',
    inkPickTip:
      '按一下或拖曳以選取已繪製的線條。可移動、刪除，或變更色彩、粗細和版面配置。也可選取被文字遮住的圖片。',
    inkOver: '疊加繪製',
    inkLayoutTip: '設定所選繪圖與文字的配置方式',
    inkLabel: '繪圖',
    inkNoPlace: '沒有可附加繪圖的段落。請先輸入文字並儲存，然後再試一次。',
    inkFailed: '無法變更繪圖的版面配置，文件未變更。',
  },
})

export const inkText = createI18n(inkStrings)
