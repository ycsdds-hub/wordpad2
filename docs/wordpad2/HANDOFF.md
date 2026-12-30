# wordpad2 — 이어서 할 때 먼저 읽기

> 새 세션은 먼저 [SESSION-START.md](SESSION-START.md)를 읽는다 (스킬, 규칙, 명령, 함정).

마지막 정리: 2026-12-31 (**계획한 단계 0\~6, 계산표 1\~4단계, 스프레드시트 넣기 ①\~③, 워드 표 칸 그림, 워드 그리기 배치와 그림 편집 통일, 메일(`.msg`) 열기, 모르는 확장자 가려 열기 모두 끝**). 설치된 앱과 main에는 12-30까지의 것이 들어 있고, 12-31의 세 가지 고침은 `feat/paint`에만 있다. 지금 할 일은 아래 "다음에 바로 할 일"의 처음 부분만 보면 된다. 단계 계획 전체는 [migration-plan.md](migration-plan.md)에 있다.

## 한눈에

- **무엇:** 옛 wordpad(Tauri, `ycsdds-hub/wordpad`)의 기능을 이음오피스(IeumOffice, GenOffice 포크, Apache-2.0) 위로 옮긴 새 앱.
- **저장소:** https://github.com/ycsdds-hub/wordpad2 (공개)
  - 원격 `origin` = 이 저장소, `upstream` = pblsketch/ieumoffice
- **로컬 폴더:** `C:\Users\Chan\Desktop\claude작업문서\wordpad2`
- **설치된 앱:** `C:\Users\Chan\Programs\wordpad2\wordpad2.exe`, 바탕화면 바로 가기 `wordpad2.lnk`
  - 설치 프로그램 없이 폴더째 넣었다. 그래서 파일 연결(.md·.docx 두 번 누르기)은 바꾸지 않았다.
  - 데이터 폴더: `%APPDATA%\wordpad2`
- **옛 wordpad:** 바탕화면 `wordpad.lnk`. 바꿀지는 사용자가 wordpad2를 써 보고 정한다. 그 전에는 지우거나 고치지 않는다.
- **사용자 원고 원본:** `C:\Users\Chan\Documents\wordpad`. **절대 건드리지 않는다. 시험은 사본으로만.**

## 브랜치 (12-30 사용자가 "합쳐"라고 해서 표 안 도형 저장, 칸 합치기, 칸 고르기, 잘라 붙이기, 12-30 밤의 여섯 가지까지 모두 main에 합침)

브랜치는 아래로 갈수록 앞 브랜치 위에 쌓인다. 맨 아래 브랜치에 앞의 것이 모두 들어 있다.

| 브랜치                | 내용                                                                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `feat/manuscript`     | 1단계 원고: 폴더 열기, 목차, 자동 저장, 스냅샷, 코르크보드, 목표, 끌어서 옮기기, Alt+↑/↓, 탭에 장 제목, 다시 켜면 마지막 원고·장                                |
| `feat/brand-wordpad2` | wordpad2 로고·아이콘, 화면에서 이음오피스 이름 정리, 처음 켤 때 "바탕이 된 앱" 소개, AI 연결 도움말을 이 저장소 `ai-connect.md`로, ODT 만든 프로그램 = wordpad2 |
| `feat/paint`          | **지금 작업 브랜치.** 앞의 둘 + 2단계 그림부터 6단계까지 전부. 이름은 paint지만 모든 기능이 들어 있다                                                           |

- 설치된 앱은 `57b89696a`(12-30 밤의 여섯 가지 고침까지)로 만든 것이다 (12-30 23:50 빌드). 바로 앞의 앱 하나만 `C:\Users\Chan\Programs\wordpad2-old-95a5d089e`에 되돌리기용으로 둔다. 옛 앱 폴더 정리는 사용자가 "알아서 해줘"라고 맡겼다(12-25). 그보다 오래된 것은 휴지통으로 보낸다. 사용자에게 "지워"라고 말해 달라고 묻지 않는다.
- main에는 메일 열기와 모르는 확장자 가려 열기까지 모두 합쳐져 있다 (12-30). 합치지 않은 것은 `git log --oneline origin/main..feat/paint`로 본다.
- 다음 작업도 `feat/paint`에서 하고, 사용자가 "합쳐"라고 할 때 다시 main에 합친다. 갈라지지 않았으면 브랜치를 바꾸지 않고 옮긴다: `git push origin feat/paint:main`, 그다음 `git fetch origin main:main`.
  - 합친 뒤 앱을 다시 빌드해 설치한다 (아래 "앱 다시 설치").
  - AI 도움말 링크(`…/blob/main/docs/wordpad2/ai-connect.md`)는 main에 합쳐서 이제 열린다.

## 다음에 바로 할 일 (12-30, 써 보기 단계)

**지금은 정해진 다음 작업이 없다.** 사용자가 설치된 앱을 써 보면서 고칠 것, 새 기능, 업데이트를 말한다(12-30). 새 일은 `feat/paint`에서 하고, "다시 설치"와 "합쳐"는 그때마다 사용자가 말한다.

**사용자가 정할 것 (12-30):** 말하기 전에는 하지 않는다. 그 밖에는 사용자가 말하는 문제나 새 기능부터 한다.

- 지금은 없다.

**12-31에 고친 세 가지 (`feat/paint`에만 있다. 설치된 앱과 main에는 아직 없다):**

1. 안쪽 표의 글을 고쳐도 꾸밈·링크·그림이 남는다. 고치기 전과 뒤의 글을 견주어 바뀐 자리만 갈아 끼운다(`editor/nested-table-edit.ts`의 `editedParas`, 한 번 칠 때마다의 글은 `extensions.ts`의 `dirty`). 링크나 그림이 든 문단도 이제 고칠 수 있다.
2. 그림을 채우거나 웹 링크·각주가 든 글상자가 다른 문서에 모양째 붙는다(`editor/cell-shapes.ts`의 `offerCells`, `readParts`). 그림 내용은 엔진에 이미 있던 `newPictures` 저장 선택으로 넘긴다. 엔진은 고치지 않았다. 각주·메모 표시는 빠진다.
3. HTML → 워드: 목록 줄 안의 큰 그림이 그 줄에 들어간다(`runs-screenshots.js`의 `largeImage`, 크기는 `word-utils.ts`). 한자·가나가 든 문단은 줄 높이를 고정하는데, 큰 그림이 있으면 고정하지 않는다(워드가 그림을 자른다).

**12-30 밤에 한꺼번에 고친 여섯 가지 (설치된 앱과 main에 있다):**

1. 칸 안의 표: 잘라 붙이거나 복사해도 따라간다 (`editor/cell-shapes.ts`의 `drawn`).
2. 다른 문서에 붙이기: 도형과 안쪽 표가 그대로 간다. 탭마다 창이 따로라 `BroadcastChannel('cell-shapes')`로 마지막에 복사한 칸을 서로 알린다(`cell-shapes-clipboard.ts`). 그림과 각주가 든 도형은 12-31에 고쳤다(위).
3. 겹친 표: 깊이에 상관없이 안쪽 칸을 누르고 고친다 (`editor/nested-table-edit.ts`, 저장은 `convert.ts`의 `nestedTextsDiff`와 `hostParasPatchedXml`).
4. 줄 끝 빈 칸 지우기가 저장된다 (`tableStructureSignature`에 `gridGap` 표시).
5. HTML → 워드: 표 칸과 링크 안의 그림이 들어간다 (`html2docx`의 `holdsLargePicture`, 사용자가 고쳐도 된다고 함). 이 패키지 시험은 `CHROME_PATH`에 Edge나 Chrome 위치를 주어야 돈다.
6. 화이트보드: 아무 쪽에도 없는 그림은 저장할 때 뺀다. 열려 있는 동안은 남아 되돌리기가 된다 (`session.ts`의 `savedBytes`). 엔진은 고치지 않았다.

**12-30 밤에 고친 것:** 표에 도형(글상자 등)이 든 워드 문서를 고쳐 저장하면 도형의 글이 사라지던 문제. `apps/docs/src/renderer/editor/cell-shapes.ts`가 저장할 때 원본에서 되돌려 넣는다. 엔진은 고치지 않았다. 설치된 앱과 main에 있다. 이어서 칸을 합칠 때 뒤 칸의 도형이 빠지던 것도 고쳤다(합치기는 `editor/table-ops.ts`의 `mergeCells`를 쓴다. `@tiptap/pm/tables`의 것을 바로 쓰면 도형이 빠진다). 칸 합치기 고침도 설치된 앱과 main에 있다. 그 뒤에 칸 고르기를 고쳤다. 표 안에서 다른 칸으로 끌면 칸이 통째로 골라지고(사용자가 고름. 원본은 글자가 이어서 골라졌다), 고른 칸을 오른쪽 클릭해도 풀리지 않고, 고른 칸에 글자나 한글을 치면 모두 비고 첫 칸에 들어간다(`editor/cross-cell-drag.ts`). 칸 고르기 고침도 설치된 앱과 main에 있다. 그 뒤에 도형이 든 칸을 같은 문서 안에서 자르거나 복사해 붙여도 도형이 따라가게 했다(`editor/cell-shapes-clipboard.ts`). 잘라 붙이기 고침도 설치된 앱과 main에 있다.

**모르는 확장자의 파일을 내용으로 가려 열기 (12-30, 설치하고 main에 합침):** 사용자가 끌어 놓은 파일의 확장자를 모를 때 어느 편집기로 열 수 있는지 확인해 열어 달라고 했다.

- 코드: `apps/shell/src/main/unknown-file.ts`(형식 알아보기, 사본), `unknown-file-text.ts`(22개 언어), 연결은 `dropped-files.ts`의 `resolveUnknown`과 `packages/electron-utils/src/drop-open.ts`의 `isDropCandidate`.
- 알아보는 것: docx·xlsx·xlsm·pptx(서식 파일과 쇼는 보통 문서로 바꿈), doc·xls·ppt·msg·hwp, hwpx·epub·odt·ods, pdf, xmind·mm, drawio·vsdx, whiteboard·excalidraw, html, json, 그 밖의 글(txt). 옛 한글 인코딩(CP949)과 UTF-16 글은 UTF-8 사본으로 만든다.
- 원본 옆에 사본을 만드는 까닭: 편집기가 모두 확장자로 형식을 정하고, 이름 없는 사본 길(`openTemplateCopy`)은 엑셀·다이어그램·전자책을 못 연다. 폴더에 쓸 수 없으면 기본 저장 폴더에 만든다.
- **한계:** 끌어 놓기에서만 된다(파일 열기 창은 아는 확장자만 보인다). `.zip`은 전처럼 스킬 파일로 본다. 매크로 워드·파워포인트(`.docm`·`.pptm`), `.odp`, `.rtf`, 암호가 걸린 오피스 파일은 지원하지 않는다고 알린다. `.eml`은 글로 열린다. 옛 `.doc`·`.ppt`·`.msg`로 밝혀지면 사본을 만든 뒤 다시 이름 없는 워드·파워포인트 사본으로 열린다.
- 시험: `apps/shell/tests/unknown-file.test.ts`, `e2e/wordpad2-unknown-file.spec.ts`.

**Outlook 메일(`.msg`) 열기 (12-30, 설치하고 main에 합침):** 사용자가 메일을 끌어다 놓아도 열리지 않는다고 했고, 바로 열게 "만들어 줘"라고 했다.

- `.doc`처럼 이름 없는 워드 사본으로 열린다. 원본은 읽기만 한다. 끌어 놓기, 파일 열기, 홈의 폴더 나무에서 된다.
- 길: `legacy-open.ts` → `msg-to-docx.ts`(숨은 창 변환) → `msg-mail.ts`(메일 읽기). 물음 문구는 `msg-pictures-text.ts`(22개 언어).
- 인터넷 그림은 저절로 받지 않고 받을지 묻는다(기본은 받지 않음). 받지 않으면 그림 이름만 `[이름]`으로 남는다. 한 점짜리 추적 그림은 늘 버린다.
- `html2docx`는 숨은 창 설정 한 줄(`offscreen: true`)만 고쳤다(사용자 허락, 12-30). 이 PC에서는 그림이 있으면 캡처가 끝나지 않았다. 원본을 받아올 때 이 줄이 남는지 본다.
- **한계:** 그림이 든 표는 칸이 세로로 풀린다. 그림에 걸린 링크는 없어진다. 메일에 붙은 파일은 이름만 적힌다. RTF로만 쓴 메일은 글만 옮긴다. `.eml`은 메일로 읽지 않는다(끌어 놓으면 글로 열린다).
- 시험: `apps/shell/tests/msg-mail.test.ts`, `e2e/wordpad2-open-mail.spec.ts`(`WORDPAD2_MSG`에 메일 사본을 주면 그것으로 돈다).

**워드 그리기 배치와 그림 편집 통일 (12-25, 설치된 앱과 main에 있음):** 사용자 요청 "그리기로 그린 것을 골라 바꾸고, 워드의 그림 배치처럼 여러 배치를 고르게(지금의 겹쳐 그리기도 포함)", 이어서 "삽입한 그림에도 모두 같이", "일단 그림이 되면 편집을 한 함수가 통일되게 맡게".

- "그리기" 탭에 **그림 고르기**(누르거나 끌어서 고름, 옮기기·Delete·색·굵기, 글에 가려진 그림도 골라짐)와 **텍스트 줄 바꿈** 메뉴(겹쳐 그리기 + 워드의 여섯 배치)가 있다.
- **모든 그림 편집은 `apps/docs/src/renderer/editor/picture-edit.ts`를 거친다** (`selectedPicture`, `editPicture`, 끌기용 `pictureAttrsWith`). 본문 그림(`docProtected`)과 표 칸·글줄 안 그림(`docInlineImage`)을 같은 이름으로 다룬다. 새 그림 기능은 여기에 더하고, `updateAttributes('docProtected', …)`로 그림을 직접 고치지 않는다. 도형은 그대로 `floating-z-order.ts`다.
- 그린 선은 배치를 바꾸면 PNG 그림이 되고, 원래 선은 PNG 안 조각 `wpIk`에 들어 있어(`editor/ink-picture.ts`) 저장한 뒤에도 "겹쳐 그리기"로 되돌릴 수 있다. 바꾸기·되돌리기와 실행 취소는 `use-ink-pictures.ts`가 맡는다.
- **한계:** 돌리거나 자른 그림은 다시 그리기로 못 돌아간다. 표 칸·글줄 안 그림은 크기를 손잡이로 끌 수 없고(그림 서식 탭의 숫자로 바꿈), 앞뒤 순서와 아홉 자리 위치 메뉴가 없다. ODT에서는 표 칸 그림을 고칠 수 없다. 겹쳐 그린 선을 옮기거나 지운 것은 원래처럼 실행 취소가 안 된다. 저장하면 문서를 다시 읽어 그림 선택이 풀린다(원래 동작).
- 시험: `apps/docs/tests/wordpad2-ink-picture.test.ts`, `e2e/wordpad2-ink-picture-word.spec.ts`. 엔진 패키지는 고치지 않았다.

**워드 표 칸 그림 (12-25, 설치된 앱과 main에 있음):** 표 칸에 넣은 그림이 저장되지 않던 것과, 리본·붙여넣기·끌어다 놓기로 넣으면 표가 둘로 갈라지던 것을 고쳤다.

- `docx-engine`은 고치지 않았다. 엔진의 `saveDocx`에 이미 `newPictures`가 있었고 편집기가 넘기지 않았을 뿐이다. 저장할 때 `apps/docs/src/renderer/editor/new-cell-pictures.ts`가 그림 XML과 바이트를 붙인다.
- 칸 안의 그림은 글자처럼 들어가고 칸 너비에 맞춘다. 여러 칸을 고른 채 넣으면 선택이 끝난 칸에 들어가고 글은 지워지지 않는다.
- 시험: `apps/docs/tests/wordpad2-cell-picture-save.test.ts`(ODT 포함), `e2e/wordpad2-cell-picture-word.spec.ts`. 저장한 파일을 진짜 워드로 열어 칸마다 그림이 있는 것을 보았다.
- 보지 않은 것: 머리글·바닥글 안의 표, 칸 안 그림의 크기 바꾸기.

**스프레드시트 넣기 ①②③ (12-24. 셋 다 설치됨, main에도 있음):** 사용자가 "계산표가 너무 단순하다. 제목 없는 스프레드시트를 그대로 팝업으로 쓰고 문서에는 시트 그림만 넣자"고 했다. 계산표는 그대로 두고 단추를 하나 더 넣었다. 순서는 ① 공통 부분과 한글(끝) ② 워드·파워포인트(끝) ③ 마크다운·원고·HTML·화이트보드(끝).

- **쓰는 법:** 어느 편집기든(PDF 빼고) "계산표" 옆 "스프레드시트 넣기" → 엑셀 편집기 창 → 오른쪽 위 "문서에 넣기". 그림을 두 번 누르면 같은 시트가 다시 열리고, 다시 넣으면 그 자리의 그림이 바뀐다. 그 창의 파일 열기로 기존 xlsx도 넣을 수 있다(사본을 연다).
- **파일 모양:** 시트 그림 PNG 안의 `wpXs` 덩어리에 xlsx가 통째로 있다. 문서 엔진은 고치지 않았다. 진짜 워드·파워포인트가 이 PNG를 그대로 지키는 것은 확인했고, 한컴은 이 PC에 없어 확인하지 못했다. 다른 프로그램에서 그림을 압축하거나 다시 저장하면 시트가 떨어져 보통 그림이 된다.
- **보이는 범위:** 인쇄 영역, 없으면 쓴 칸 전체. 눈금선은 화면을 따른다. 그림과 시트를 합쳐 10MB, 한 변 8000px까지.
- **② 워드·파워포인트의 한계:** 워드의 표 칸에서 부르면 표 아래에 넣는다(보통 그림은 12-25부터 칸 안에 들어가고 저장된다. 시트 그림은 칸 안에서 두 번 눌러 다시 여는 것이 아직 없어 그대로 두었다). 글자와 같은 줄에 있는 그림, 파워포인트 그룹 안의 그림은 두 번 눌러도 다시 열리지 않는다. ODT에서는 단추가 꺼진다.
- **③ 마크다운·원고·HTML·화이트보드:** 앞의 셋은 그림을 문서 옆 `assets/`에 파일로 둔다. 문서만 옮기고 `assets/`를 두고 가면 시트도 없다. 저장하지 않은 새 문서에서는 넣지 못하고 먼저 저장하라고 알린다. `/` 명령에는 넣지 않았다.
- **③에서 막은 자료 손실:** 마크다운과 HTML은 저장할 때 안 쓰는 그림 파일을 지운다. 시트를 고쳐 저장하고 되돌리면 앞의 시트가 없어졌다. 그래서 앱을 켠 뒤 쓴 시트 그림은 남기고, 다음에 켜서 처음 저장할 때 지운다. 보통 그림은 원본 동작 그대로 바로 지운다.
- **알려 둘 것:** 화이트보드 파일에는 고치기 전의 시트와 지운 시트도 남는다. 지우려면 `whiteboard-engine`을 고쳐야 해서 사용자에게 먼저 묻는다. 원고 폴더의 `assets/`에도 앞의 시트가 그림 목록에 남고, 그림판 창의 목록에서 지울 수 있다.

**계산표 1단계 (12-23 밤, `feat/paint`, 설치된 앱, main에 모두 있음):** 사용자가 모든 편집기의 문서 안에 계산되는 표를 넣고 싶어 한다. 정한 순서는 ① 마크다운·원고(끝) ② 워드(끝, 아래) ③ 파워포인트·HTML(끝, 아래) ④ 한글과 화이트보드(끝, 아래)이고 PDF는 뺀다. 네 단계가 모두 끝났다.

- **쓰는 법:** 리본의 표 단추 옆 "계산표"나 `/계산표` → 작은 엑셀 창 → "문서에 넣기". 표를 두 번 누르면(또는 표 안에 커서를 두고 단추를 누르면) 다시 열린다.
- **파일 모양 (사용자가 12-23에 고름):** 계산된 값이 든 보통 표 바로 위에 `<!-- wp-calc {"v":1,"rows":[...]} -->` 한 줄. 따로 파일(`assets/`)을 두지 않아 .md만 옮기거나 스냅샷으로 되돌려도 수식이 따라간다. 칸은 `값` 또는 `[친 것, 보이는 글, 숫자 형식]`이다.
- **본문 표를 직접 고치면 본문이 이긴다.** 고친 값은 창을 열 때 가져온다. 수식 칸을 고쳤거나 줄·칸 수가 바뀌면 그 수식은 값이 되고, 창이 어느 칸인지 알리며 "원래 계산표로 열기"를 내놓는다. 본문에서 값만 고치면 합계는 창을 열어 다시 넣을 때 바뀐다.
- **옮기는 것은 글·값·숫자 형식까지다.** 글꼴·색·테두리·셀 합치기는 마크다운 표에 담을 수 없어 창에서 뺐다. 본문에서 준 굵게·정렬은 글이 그대로인 칸에 남는다. 최대 5,000칸.
- **AI로는 표만 나간다.** 숨긴 줄에는 가린 칸의 원래 값도 들어 있어 `redactJson`이 뺀다.
- **무게:** 계산 엔진 10.6MB(언어 묶음까지 앱이 약 16MB 커짐)는 창을 열 때만 불러온다. 문서 여는 시간은 그대로(6번씩 재서 평균 전 1.49초, 뒤 1.40초), 창은 처음에 1~2초.

**계산표 4단계: 한글·화이트보드 (12-24, `feat/paint`, 설치된 앱, main에 모두 있음):**

- **쓰는 법:** 한글은 도구 줄의 표 옆 "계산표"나 표 메뉴 맨 위. 화이트보드는 왼쪽 도구의 표 아래. 수식이 든 표는 두 번 누르면 열린다. 한글에서는 커서를 보통 표에 두고, 화이트보드에서는 표를 고르고 단추를 누르면 그 표를 계산표로 연다.
- **한글 파일 모양:** SUM·PRODUCT·AVERAGE·MIN·MAX·ROUND·ABS와 사칙연산은 한컴의 계산식 필드다. IF 같은 나머지는 `wp-calc` 누름틀의 메모에 둔다. `.hwp`와 `.hwpx` 모두 저장하고 다시 읽어 확인했다. 엔진(`vendor/rhwp-core`)은 고치지 않았다.
- **화이트보드 파일 모양:** 수식은 표 개체의 `wpCalc` 항목에 둔다. 엔진은 고치지 않았다. 100줄, 50칸까지다.
- **마인드맵·다이어그램·전자책은 뺐다.** 표를 넣는 기능이 없는 편집기다.
- **열리지 않는 한글 표:** 합친 칸, 그림이나 다른 표·메모·누름틀이 든 칸, `=SUM(ABOVE)`가 든 표, 표 안의 표. 단추를 누르면 그 표 뒤에 새 표를 넣는다. 머리말·꼬리말·각주에서는 열리지 않는다.
- **진짜 한글에서는 확인하지 못했다.** 이 PC에 한글 프로그램이 없다(`Hnc` 폴더만 있음).
- 시험: `apps/hwp/tests/calc-table.test.ts`·`calc-rows.test.ts`, `apps/whiteboard/tests/calc-table.test.ts`, `e2e/wordpad2-calc-hwp.spec.ts`, `e2e/wordpad2-calc-whiteboard.spec.ts`.
- **앱을 다시 설치할 때** 앞의 앱에서 `resources/app-update.yml`과 `resources/elevate.exe`를 옮긴다. `--dir` 빌드에는 이 둘이 없다. 12-24 설치 때 빠뜨렸다가 채워 넣었다.

**계산표 3단계: 파워포인트·HTML (12-24, `feat/paint`, 설치된 앱, main에 모두 있음):**

- **쓰는 법:** 삽입 탭의 표 옆 "계산표". 수식이 든 표는 두 번 누르면 열린다. 보통 표를 고르고 단추를 누르면 그 표를 계산표로 연다.
- **HTML 파일 모양:** 보통 `<table>`이고 수식 칸에 `data-wp-calc="[친 것, 보이는 글, 형식]"`이 붙는다. 브라우저에서는 계산된 값만 보인다.
- **파워포인트 파일 모양:** 보통 표이고 수식은 칸의 확장 자리(`a:tcPr`의 `extLst`)에 숨는다. 이 때문에 `pptx-engine`에 읽고 쓰는 기능을 더했다(사용자가 12-24에 허락). 진짜 파워포인트는 이 자리를 보존하지만 **다시 계산하지는 않는다**. 파워포인트에서 값을 고쳤으면 우리 앱에서 표를 열어 다시 넣어야 합계가 바뀐다.
- **수식 칸에 다른 글을 직접 쓰면 그 글이 이긴다.** 창이 어느 칸의 수식이 값이 됐는지 알린다.
- **열리지 않는 표:** 합친 칸이 있는 표, 그림이나 다른 표가 든 칸이 있는 HTML 표, 칸의 글 일부만 가린 표. 파워포인트는 75줄·75칸까지다.
- 시험: `apps/html/tests/calc-table.test.ts`, `apps/slides/tests/calc-rows.test.ts`, `packages/pptx-engine/tests/table-calc.test.ts`, `packages/pptx-ops/tests/table-calc.test.ts`, `e2e/wordpad2-calc-html-slides.spec.ts`.
- e2e는 `E2E_NO_VIDEO=1 npx playwright test --config e2e/playwright.config.ts <이름>`으로 돌린다. 이 환경 변수가 없으면 영상 녹화 때문에 첫 질의에서 멈춘다.
- 계산표와 무관하게 본 것(고치지 않음): 슬라이드를 저장한 뒤 되돌리면 앱이 "바뀐 것 없음"으로 봐서 저장 단추가 꺼진다. 되돌린 상태는 다른 것을 더 고쳐야 저장된다.

**계산표 2단계: 워드 (12-24, `feat/paint`, 설치된 앱, main에 모두 있음):**

- **쓰는 법:** 삽입 탭의 표 옆 "계산표". 수식이 든 표는 두 번 누르면 열린다. 커서를 보통 표에 두고 단추를 누르면 그 표를 계산표로 연다.
- **파일 모양:** 워드의 원래 수식 필드. MS 워드에서 열어 값을 바꾸고 필드 업데이트(F9)를 하니 다시 계산됐다. 워드가 모르는 식(IF의 글자, VLOOKUP, `$A$1`, 백분율이 든 표)은 `ADDIN WPCALC` 필드에 두어 워드에서는 값만 보이고 깨지지 않는다.
- **엔진을 한 곳 고쳤다 (사용자가 12-24에 허락):** `docx-engine`이 표 칸의 `=` 필드를 읽을 때 버리던 것을 남기게 했다. 저장 쪽은 그대로다.
- **바뀐 칸만 다시 쓴다.** 나머지 칸의 모양은 남는다. 줄·칸은 끝에서 더하고 빼므로, 창에서 가운데에 줄을 끼우면 글은 맞지만 칸의 색 같은 모양은 원래 자리에 남는다.
- **안 되는 것:** 합친 칸이 있는 표, 표 안의 표, `=SUM(ABOVE)`가 든 표는 열지 않는다. ODT에서는 단추가 꺼진다. 63열이 넘으면 넣지 않는다.
- 계산 엔진이 워드 편집기 묶음에도 들어가 앱이 약 16MB 더 커진다. 창을 열 때만 불러온다.

**지금 상태 (12-24):** 바탕화면 wordpad2(`C:\Users\Chan\Programs\wordpad2`)는 `feat/paint` `06545df70`으로 다시 설치되어 있다. **계획한 단계가 모두 들어간 최종 앱이다.** 설치 파일 `apps/shell/release/wordpad2-Setup-0.14.3.exe`(git에는 없음)는 12-22에 만든 것이라 계산표와 스프레드시트 넣기가 없다. 나눠 줄 일이 있으면 새로 만든다. 들어 있는 것: 원고, 이름·로고, 2단계 그림 전부(2a\~2e), 한글 조합 중 자동 저장, 장 이름 두 번 클릭·Tab 고침, 상용구·자동 고침, 맞춤법, 변경 추적, 글자 수·원고지, 원고 내보내기(Word·PDF·한글), Word 가져오기, 글 도구(대소문자·정렬·서식 복사·서식 코드), 쪽 수 맞추기, 모든 장 찾기·바꾸기와 바꾸기 묶음, 집중 모드(F11), 원고 도움말(F1), 한글 글꼴 메뉴·크기 칸, 글꼴 목록(윈도우 기본 + 사용자가 추가한 글꼴만, 모든 편집기와 draw.io), 한글의 줄 간격 칸과 글자 크기 목록, 계산표 네 단계. 12-24에 모두 main에 합쳤다. **남은 요청은 없다.** 사용자가 말하는 문제나 새 기능부터 시작한다.

**사용자 계획 (12-22 바뀜):** 단계 사이에는 써 보지 않고, 모든 단계가 끝난 최종 앱을 써 본다. 이제 그때다. 새 세션은 **사용자가 말한 문제를 먼저** 실제 원고 사본으로 재현해 고친다. 옛 wordpad 대신 쓸지는 사용자가 정한다.

**문제나 새 기능 요청을 받으면 (순서):**

1. 원고 사본으로 똑같이 재현한다. 두 가지로 읽히는 요청은 먼저 묻는다.
2. `feat/paint`에서 고치고 시험을 더한다. main에는 "합쳐"라고 할 때만 합친다.
3. 검사: 단위, 원고 e2e, 원고 사본 3회, `wordpad2-tools`·`wordpad2-export`·`wordpad2-ime`(이것은 따로 혼자), 형·린트·색.
4. 커밋하고, 따로 푸시한다.
5. 앱이 꺼져 있는지 보고 다시 설치한 뒤, 이 파일의 설치 커밋을 고친다.
6. Obsidian과 메모리를 고친다.

**업데이트에 대해:**

- 앱의 업데이트 확인은 이 저장소(`ycsdds-hub/wordpad2`)의 GitHub 릴리스를 본다. 아직 릴리스가 없어 알림이 뜨지 않는다. 지금은 다시 설치하는 것이 업데이트다.
- 이음오피스 원본(`upstream/main`)은 우리 main보다 1,017 커밋 앞서 있다(12-23, 12-22에는 879). 받아오는 것은 큰 작업이므로 사용자가 원할 때만 한다. 받아오면 `packages/docx2hwp` 각주 고침(c5717753d)과 `wordpad2 fork` 표시가 남는지 본다.

### 써 보기에서 나온 문제 (12-22부터)

- **AI 지시문 점검에서 고른 네 가지 (12-23)**: 엑셀·PDF AI가 이 컴퓨터의 단축키를 말하게(`99dd768b1`), 슬라이드 그림 찾기 지시의 모순(`2a1e464af`), 다시 설치 순서(`d258244f5`), CLAUDE.md의 포크 안내(`8307478f4`). 하나만 되돌리려면 `git revert <커밋>`. 설치한 앱에도 들어 있다(12-23 저녁). 나머지 제안은 Obsidian "2026-12-23 wordpad2 프롬프트 점검 (prompt-audit)"에 있다.
- **mobile 단위 시험은 이 PC에서 원래 15건쯤 실패한다 (12-23, `748da11ac`에서도 같음)**: `startup-brand` 3건과 `v2-test-app` 2건은 제품 이름이 이음오피스라고 기대하고, `hwp-lost-app`·`text-save-while-typing`·`mindmap-save`는 5초 제한 등에 걸린다. 새로 생긴 실패인지는 이 목록과 견주어 본다.
- ~~새 한글 문서에서 글꼴·크기가 안 바뀌는 것처럼 보임~~ 12-22 고침 (072a700aa). 글을 고르지 않고 바꾼 글꼴·크기는 다음에 칠 글에 예약된다(rhwp의 `pendingCharShape`). 본문을 클릭하면 칸이 옛 값으로 돌아가 보였고, 커서 자리가 바뀌면 예약도 사라졌다. 이제 칸은 예약된 값을 보여 주고, 고른 뒤 첫 클릭 한 번은 예약이 따라간다(글을 친 뒤에는 따라가지 않음). 패치 `studio-wordpad2-caret-format`, `-click`, `-name`. 시험은 `wordpad2-hwp-font.spec.ts` 둘째.
  - 이미 쓴 글은 골라서 바꿔야 바뀐다(한컴 한글과 같음). 새 문서의 기본 글꼴은 12-23에 사용자가 골라 맑은 고딕으로 바꿨다(136cf8236, `apps/hwp/scripts/make-blank.mjs`, 모든 스타일). 이미 만든 문서는 그대로다.
  - ~~한글에서 20pt를 고르고 치면 10pt로 써짐~~ 12-23 고침 (8448c576d). 한글 조합이 `ㅎ→하→한`으로 바뀌는 둘째 단계부터 예약한 서식을 버리고 있었다. 시험은 실제 조합(CDP `Input.imeSetComposition`)으로 한다. 글자를 한 번에 넣는 시험으로는 보이지 않는다.
- ~~첫 낱말을 지우고 다시 치면 고른 글꼴이 풀림~~ 12-23 고침. 한영 자동 변환 프로그램이 친 영문을 Backspace로 지우고 한글로 다시 칠 때 글꼴이 맑은 고딕으로 돌아갔다. 예약한 서식은 이제 그 서식으로 친 첫 글자 자리까지 지워도 남는다(`studio-wordpad2-caret-format`의 `pendingCharShapeStart`). 시험은 `wordpad2-hwp-font.spec.ts` "outlive". 글을 골라 통째로 지울 때는 원래대로다.
- ~~한글 글자 크기를 1pt씩만 바꿈~~ 12-23 고침. 크기 칸이 7~96pt 목록을 연다(`studio-wordpad2-font-size-list`). 직접 입력은 그대로이고 1pt ▲▼ 단추는 숨겼다. 함께 고친 것: 크기를 골라 친 글을 선택해 다른 크기로 바꿔도 그 끝에서 이어 친 글이 앞서 고른 크기로 돌아가던 것(`studio-wordpad2-caret-format`). 시험은 `wordpad2-hwp-font.spec.ts` "from a list".
- ~~한글 도구줄의 `160 %`가 확대로 보임~~ 12-23 고침 (사용자가 두 번 물음). 줄 간격 칸을 글꼴 묶음에서 떼어 문단 정렬 단추 왼쪽으로 옮기고 "줄 간격" 이름을 붙였다. 패치 `studio-wordpad2-line-spacing`, 시험 `e2e/wordpad2-hwp-line-spacing.spec.ts`. 도구줄이 828px보다 좁아 두 줄이 되면 원래 자리에 있고, 자리가 모자란 폭(828\~855, 962\~999px)에서는 이름만 빠진다.
- ~~글꼴은 윈도우 것만, 나머지는 "추가 글꼴"로~~ 12-23 끝 (사용자 요청: 호환성). 모든 글꼴 목록은 **윈도우 기본 글꼴 + 사용자가 설정 → 글꼴에서 추가한 글꼴**만 낸다. 나눔처럼 이미 설치된 무료 글꼴도 체크해야 나온다.
  - 추가하는 길 셋: 설치된 글꼴 체크(바로 반영), 무료 글꼴 17종 내려받기(Google Fonts, 커밋 고정·지문 확인), 글꼴 파일 추가. 뒤의 둘은 윈도우에 내 계정으로 설치하고, 앱을 다시 켜면 목록에 나온다(사용자가 고름).
  - 코드: 규칙 `packages/font-metrics/src/family-info.ts`, 설치·내려받기 `apps/shell/src/main/added-fonts.ts`·`free-fonts.ts`, 화면 `SettingsFonts.tsx`, 문구 `packages/ui/src/strings-add-fonts.ts`. 설정 값은 `addedFonts`. 바뀌면 `ieum-fonts-changed` 이벤트로 모든 편집기가 목록을 다시 읽는다.
  - 메뉴 맨 아래 "추가 글꼴…": 한글·Word·Excel·슬라이드·마크다운·마인드맵. 다이어그램에는 없다(목록 규칙은 같다).
  - Word 목록에서 이 PC에 없는 글꼴(맥 글꼴 등)도 뺐다.
  - 가변 글꼴(Noto Sans/Serif KR, Hahmlet)은 다른 프로그램에서 굵기가 어긋날 수 있어 내려받기 목록에 넣지 않았다.
  - 실제 내려받기와 윈도우 등록도 확인됐다: 12-23에 사용자가 나눔고딕을 받아 썼고, 이 PC의 사용자 글꼴에 3개 파일이 등록되어 있다.
  - ~~`hwp-missing-fonts.spec.ts` 실패~~ 12-23에 시험을 지금 메뉴에 맞췄다. 없는 글꼴은 알림과 글꼴 칸에만 표시되고 메뉴에는 나오지 않는 것을 본다. 한 번에 1분 남짓 걸려 제한 시간을 180초로 늘렸다.

**아직 확인하지 않은 것 (12-23):**

- 실제 한영 자동 변환 프로그램을 켜고 한 확인. 시험은 Backspace와 한글 조합으로 흉내 냈다.
- 표에서 셀 블록(F5)으로 크기를 바꾼 뒤 이어 칠 때 앞서 고른 크기가 남는지.
- 사람이 직접 하는 확인: 실제 Ctrl+V 그림, 탐색기에서 끌어 놓기, "줄여서 한 줄에", 그림 안에 넣기·떼어 내기, 설치된 앱의 draw.io 글꼴 메뉴, 설치 파일 실행.

**전부터 실패하는 검사 (12-23에 봄, 원인은 보지 않음. 새로 깨졌다고 착각하지 않기):** 단위 시험 `headless-export`, `dialog-memory`, `default-save-dir`, `ui-type-scale`(`onboarding.css:405`), `image-export`, `wiki-tags`, 모바일 14개. 모바일은 12-24에 13개였다: `startup-brand` 3개와 `v2-test-app` 2개는 이름을 wordpad2로 바꾼 뒤 옛 이름이나 언어를 기대해서, `hwp-lost-app` 7개와 `pdf-redact-session` 1개는 이 PC에서 느려 5초 제한을 넘겨서다(`--testTimeout=60000`이나 혼자 돌리면 통과). 바꾸기 전 상태와 견주어 보지는 않았다. `check:english-comments`는 `packages/i18n/src/font-names.ts:25` 때문에 실패한다.

### 끝난 작업 기록 (결정과 한계를 찾을 때만 읽는다)

1. ~~한글 글꼴 메뉴와 크기 칸~~ 12-19 끝 (커밋 0a09f3bbc, 다시 설치함).
2. ~~2c 그림판~~ 12-19 끝 (커밋 5d112a693).
3. ~~2d-1 장에 그림 붙여넣기~~ 12-19 끝 (커밋 679f8d93c). 사용자가 다시 설치한 앱으로 써 본다.
4. ~~2d-2 앞 그림 안에 넣기·떼어 내기~~ 12-19 끝 (커밋 8419a936a). 붙여넣기 옵션·그림 막대의 "앞 그림 안에 넣기" → 그림판에서 조각으로 얹어 확정하면 원래 모습은 새 바탕 그림판으로 남고 title에 `wp-layers base@… file@x,y,w,h` 기록. 겹친 그림 막대의 "떼어 내기" → 바탕과 조각을 나란히 되돌림.
   4a. ~~글꼴은 윈도우 기본·무료 글꼴만, ◆ 대표 글꼴 빼기~~ 12-19 끝 (12-23에 무료 글꼴도 직접 추가한 것만 나오게 바뀜) (사용자 요청: 저작권 문제 없는 글꼴만, 문서에 쓰인 다른 글꼴도 목록에서 뺌). `packages/font-metrics/src/font-license.ts`(파일 라이선스 OFL·Apache 등 + 윈도우 기본 목록 + 나눔·구글 한글 글꼴 이름) → `familyInfo.blocked`(워드·엑셀·슬라이드·마크다운·마인드맵·설정), 한글은 `hwp:allowed-fonts` + studio 패치 `studio-wordpad2-free-fonts*`. 다이어그램(draw.io)도 12-20 적용(커밋 c2c6846ab: `/__ieum/fonts.js` → defaultFonts, "사용자 지정..."·"초기화" 뺌). HTML·EPUB·화이트보드·PDF는 글꼴 고르기가 없음.
5. ~~2d-3 그림판 안 그림 목록·안전한 지우기~~ 12-22 끝 (커밋 47ae13de3). 그림판 오른쪽 목록(`PictureList.tsx`)에 붙여넣은 원본 "그림 N"이 보이고, 누르면 조각으로 얹힌다. ×는 확인을 물은 뒤 목록과 파일을 함께 지운다. 장·스냅샷·열린 글(저장 전 포함)·`wp-layers` 기록 가운데 한 곳이라도 파일 경로가 있으면 지우지 않는다(`removePicture`, `assetUsage`). 붙여넣은 원본 위에 그리면 이제 새 그림판 파일이 되고 원본은 남는다(`saveDrawingFile`, 옛 wordpad와 다른 점). 옛 목록의 "붙여넣기" 단추(그림판 안 Ctrl+V)는 옮기지 않았다.
6. ~~2e 그림 사이 빈 줄 키~~ 12-22 끝 (커밋 071db705f). 그림 사이 빈 줄에서 같은 키를 거듭 누르면: 빈 줄이 모두 없어짐 → 두 그림이 나란히 → Backspace는 앞 그림, Delete는 뒤 그림을 지움. `pasteImages.ts`의 `imageGapKey`·`imageGapPlugin`, 원고 장에서만 `ChapterPaste.tsx`가 켠다. 커서가 뒤 그림 바로 앞에 있고 위에 빈 줄이 있으면 기본 동작(한 줄씩)이다(옛 wordpad와 같음).
7. **3단계 글쓰기 도구**
   - ~~한글 입력 확인~~ 12-22 끝 (커밋 90262c4e4). 찾은 결함 하나를 고쳤다: 마지막 글자가 조합 중이면 장 자동 저장이 끝없이 미뤄졌다(`useManuscriptChapters.ts`). 진짜 Windows 입력기로 타자·Enter·목록 Tab·Backspace·장 이름·그림판 글자를 확인했다(`e2e/wordpad2-ime.spec.ts`).
   - ~~상용구·자동 고침~~ 12-22 끝 (커밋 47d77cbe3). 원고 창 머리의 "상용구·자동 고침" 단추(`WritingToolsDialog.tsx`), 편집기 쪽은 `writingKeys.ts`, 규칙과 파일은 `packages/manuscript/src/tools.ts`·`quickCorrect.ts`. 상용구는 원고의 `tools.json`(옛 앱과 같은 형식), 자동 고침 설정은 이 PC의 localStorage(`wordpad2.quickCorrect`, `wordpad2.tabSnippets`). 옛 앱의 바꾸기 묶음은 화면을 옮기지 않았고 파일 안의 내용만 보존한다. 워드 편집기의 자동 고침(`autocorrect-pref.ts`)과는 따로다.
   - ~~맞춤법~~ 12-22 끝 (커밋 292ae86b7). Hunspell을 넣지 않고 브라우저 엔진의 한국어 사전(`webFrame.isWordMisspelled`)을 쓴다. 틀린 말 14개 중 12개를 잡고 맞는 말 150개 중 2개를 잘못 잡았다(옛 Hunspell: 10/14, 1/160). 밑줄은 `manuscript/spelling.ts`가 원고 장에서만 그리고 메뉴는 `ChapterSpelling.tsx`, 내 사전은 이 PC의 localStorage(`wordpad2.myWords`). 사전(11MB)은 새 프로필에서 처음 한 번 Google 서버에서 내려받는다. 못 받으면 밑줄이 없고 "내 사전" 자리에 알린다. 띄어쓰기와 문맥은 보지 못한다.
   - ~~변경 추적~~ 12-22 끝 (커밋 e2bcfa22b). 옛 앱처럼 장 파일에 `<ins>`·`<del>`로 남긴다. 추적은 `manuscript/trackChanges.ts`, 파일 읽기·쓰기는 `changeTags.ts`, 막대와 Ctrl+Shift+E는 `ChapterChanges.tsx`. 원고 장을 열 때만 태그를 변경 표시로 읽고(`readChangeTagsOf`), 다른 문서의 `<del>`은 취소선 그대로다. 그 전에는 옛 원고의 `<ins>`가 고친 문단에서 사라졌다. 내보내기·인쇄·글자 수·맞춤법은 지운 글을 뺀다. 서식, 문단 나누기·합치기, 그림 크기는 추적하지 않는다(옛 앱과 같음).
   - ~~원고지~~ 12-22 끝 (커밋 f22b94709). 옛 앱처럼 칸 화면이 아니라 "글자 수" 창의 200자 원고지 매수다(공백 포함 글자 수 ÷ 200, 올림). 원고 장에서 상태 줄의 글자 수를 누르면 열린다(`ChapterCount.tsx`). 이 창은 상태 줄 안에 있어 `white-space: nowrap`을 물려받으므로 따로 풀었다. 상태 줄의 수는 원래 앱의 셈이라 문단 사이 줄 바꿈과 한글 글자를 단어로 세어 창의 수와 조금 다르다.
   - 3단계는 끝났다. 바꾸기 묶음도 5단계 때 넣었다.
   - ~~4단계 내보내기~~ 12-22 끝 (커밋 b22342753). 원고 창 위 문서 단추 → `ExportDialog.tsx`. 모으기 `packages/manuscript/src/compile.ts`, 파일 만들기 `exportManuscript.ts`(Word 바이트는 `mapDocToSaveBlocks` + `saveDocx` 옵션, 한글은 같은 바이트를 `exportHwp`로, PDF는 `printCss`와 `cssPageSize`). 쪽 설정은 `wordpad.json`의 `pageSetup`에 남고, 장 이름·`* * *` 선택은 남지 않는다. 엔진은 고치지 않았다.
     - 한글 파일의 한계(변환기 `packages/docx2hwp`): 표지에도 머리글·바닥글이 나오고, 목차에 쪽 번호가 없고, 표 안 각주는 `[^1]` 글로 남는다. PDF 목차에도 쪽 번호가 없고, PDF 각주는 장 끝에 모인다.
     - 변환기 각주 결함은 12-22 고쳤다(c5717753d, 사용자 허락). `lower.ts` `noteParas`가 이미 번호가 빠진 글에서 첫 조각을 또 버려, 보통 Word 각주·미주의 글이 비었다. 워드 편집기의 한글 저장에도 적용된다. 기존 시험 문서는 번호를 글자로 친 각주라 이것을 못 잡았다. 원본(IeumOffice) 변경을 받아올 때 이 고침이 남는지 본다.
     - 내보내기 창을 열면 자동 저장이 시작되는데 그때 내보내면 '저장하지 못했습니다'로 멈추던 것을 고쳤다(640a1be21, `App.tsx` `saveChapter`가 진행 중인 저장을 기다린다. 스냅숏·장 열기도 같은 길).
     - e2e `wordpad2-export.spec.ts`(`WORDPAD2_EXPORT_DIR`로 파일을 남긴다). 화면 녹화를 켜면 이 PC에서 창 준비가 멈춘 적이 있으니 `E2E_NO_VIDEO=1`로 돌린다.
   - ~~Word 가져오기 → 새 부~~ 12-22 끝 (620154d04). 원고 창 위 화살표 단추 → `importDocx.ts`. `readDocx`(`parseDocx` 블록 → 편집기 JSON, 장 나누기) → `writeChapters`(그림 저장, 화면 없는 편집기로 Markdown) → `session.ts` `addPartWith`(장 파일 먼저, 목차는 한 번, 실패하면 만든 파일을 지운다).
     - 장은 두 번 넘게 쓰인 가장 높은 제목 단계에서 나눈다. 그 앞의 글은 파일 이름의 장이 된다.
     - 번호가 붙은 제목 스타일을 엔진은 목록으로 읽는다. `headingStyleIds`로 되돌린다.
     - 한계: 밑줄·색·글꼴·정렬은 Markdown에 없어 옮기지 않고 알리지도 않는다. 합친 칸은 빈칸으로 펴진다. Word가 들여쓰기만 한 하위 목록은 한 단계가 된다. 가져오다 실패하면 이미 저장한 그림은 `assets/`에 남는다.
     - 단추 이름에 "새 부"를 넣으면 원고 e2e가 단추를 둘로 찾는다.
   - ~~5단계와 앞 단계에서 남은 것~~ 12-22 끝 (e9359233d).
     - 글 도구: 상태 줄 "글 도구" 단추(`ChapterTools.tsx`), 편집은 `textTools.ts`, 규칙은 `packages/manuscript/src/caseConvert.ts`. Ctrl+Shift+K 대소문자, Alt+F3 서식 코드. 정렬은 고른 문단이나 커서가 있는 목록만 한다(옛 앱은 고르지 않으면 장 전체였다).
     - 쪽 수 맞추기: 내보내기 창. `makeItFit`이 PDF를 여러 번 만들어 쪽을 센다. pdfjs를 쓰는 곳마다 `GlobalWorkerOptions.workerSrc`를 넣어야 한다.
     - 모든 장 찾기·바꾸기: Ctrl+Shift+F, `SearchView.tsx`·`searchChapters.ts`. 열린 장은 편집기에서 바꾸고(Ctrl+Z), 닫힌 장은 화면 없는 편집기로 바뀐 문단만 다시 쓰고 앞 글을 스냅샷으로 남긴다. 묶음은 `tools.json`의 `macros`(옛 앱과 같은 형식).
     - 집중 모드 F11(`useFocusMode.ts`), 원고 도움말 F1(`HelpDialog.tsx`, 한국어·영어). 앱 설명서는 22개 언어를 모두 요구해서 원고 도움말을 따로 두었다.
     - 시험: `e2e/wordpad2-tools.spec.ts`, `manuscript-search.test.ts`, `manuscript-text-tools.test.ts`. `.wp-count-button`은 이제 여러 개라 시험에서는 title로 찾는다.
   - ~~작은 문제 둘~~ 12-22 고침 (커밋 ec3a6baf3): 열려 있지 않은 장을 두 번 클릭해도 이름 칸이 남는다(`useManuscriptChapters.ts`). 원고 장의 문단에서 Tab은 탭 글자를 넣고 초점이 나가지 않는다(`manuscript/tabKey.ts`). 문단 맨 앞 탭은 `&#9;`로 저장한다(`editor/markdownEscape.ts`, 모든 마크다운 문서에 적용).
   - `wordpad2-brand.spec.ts`의 넘침 검사가 한 번 1px로 실패한 적이 있다. 다시 8번은 통과했고 원인은 모른다.

## 단계 진행

- [x] 0단계: 포크, 빌드, AI 기본 끄기(설정에서 켬), 이름 wordpad2
- [x] 1단계: 원고 (위 표)
- [x] 이름·로고 정리
- [ ] **2단계 그림 (진행 중, 지금 `feat/paint`)**
  - [x] 2a: 장 안의 wordpad 그림이 제 폭·배치로 보이고, 저장해도 표기가 그대로 남는다
  - [x] 2b: 그림을 누르면 막대(폭 칸·원래 크기·배치 9가지)와 오른쪽 아래 끌기 손잡이. 값은 `이름|폭|배치`로 저장 (`ImageBar.tsx`, `imageTools.ts`, `changeImageAlt`). 원고 장에서만 나온다
  - [x] 2c: 장 안 그림판 (`PaintWindow.tsx` 창·도구, `ManuscriptPaint.tsx` 불러오기·저장·본문 그림 고침, `drawings.ts` assets/·assets.json, `paint/*` 옛 코드 그대로). 열기: 그림 막대 "✎ 그림판", 원고 창 "✎ 그림판"(새 그림 600×320). 같은 파일 다시 그림 → `localImage.ts` `bumpImageVersion`·`shownImageSrc` (?v=N). md-asset 그림을 캔버스에 그리면 오염되므로 바이트는 store.readBytes로 읽는다. 도구 이름(TOOLS 제목)은 아직 한국어만
  - [x] 2d-1 (12-19, 679f8d93c): 장에 붙여넣기·끌어 놓기 → 원본 "그림 N" + PNG 사본 "그림판 N"(장에 보이는 것), assets.json 갱신. 나란히/새 줄에, 넘치면 다음 줄로/줄여서 한 줄에, 붙여넣기 옵션 막대(고른 것이 다음 기본, localStorage `wordpad.imagePaste`). 코드: `pasteImages.ts`(배치 로직), `pastePictures.ts`(저장·놓기), `PasteOptions.tsx`, `ChapterPaste.tsx`(App에 연결), `localImage.ts`의 `setChapterPictureHandler`(fork 훅), `drawings.ts` `savePastedPicture`
  - [x] 2d-2 (12-19, 8419a936a): 앞 그림 안에 넣기(그림판 조각, 바탕 보존, wp-layers 기록), 떼어 내기
  - [x] 2d-3 (12-22, 47ae13de3): 그림판 안 그림 목록, assetUsage, 안전한 지우기
  - [ ] (원래 2d 설명) 원고 장에서 그림 붙여넣기 → 원고 `assets/`에 저장하고 `assets.json`(wordpad-assets/1) 갱신. 나란히 놓기, 넘치면 줄이기, 그림 안에 그림, 떼어 내기 (옛 `editor/pasteImages.ts`, `domain/imagePaste.ts`)
  - [x] 2e (12-22, 071db705f): 그림 사이 빈 줄에서 Backspace·Delete 3단계 (`imageGapKey`)
- [x] 3단계 글쓰기 도구: ~~한글 IME 확인~~(12-22, 90262c4e4), ~~맞춤법~~(12-22, 292ae86b7, 엔진 사전으로 대신함), ~~상용구·자동 고침~~(12-22, 47d77cbe3), ~~변경 추적~~(12-22, e2bcfa22b), ~~원고지~~(12-22, f22b94709)
- [x] 4단계 내보내기: 원고 → Word·PDF·HWP (12-22, b22342753)
- [x] 4단계 Word 가져오기 → 새 부 (12-22, 620154d04)
- [x] 5단계 WordPerfect X6 기능, 모든 장 찾기·바꾸기, 바꾸기 묶음, 집중 모드, 도움말 (12-22, e9359233d)
- [x] 6단계: 설치 파일, 바탕화면 바로 가기 (12-22). 옛 `wordpad.lnk`는 그대로 두었다. 옛 wordpad 대신 쓸지는 사용자가 정한다

## 코드 지도 (wordpad2에서 새로 만든 곳)

- `packages/manuscript/`: 화면 없는 원고 로직 (manifest, tree, snapshots, diff, search, count, imageAlt …) + 시험
- `apps/markdown/src/main/manuscript-main.ts`: 원고 IPC
  - 폴더 허가, 장 열기, 탭 제목 훅, 다시 켜기 기억(`userData/wordpad2-manuscript-session.json`), 그림 허가(`manuscriptImageRoots`)
- `apps/markdown/src/main/manuscript-fs.ts`: 원고 폴더 안 경로만 허용, 원자적 쓰기, `renameRetrying`
- `apps/markdown/src/renderer/manuscript/`: 원고 화면 전부. 목차 창, 스냅샷, 코르크보드, 그림판, 글쓰기 도구, 맞춤법, 변경 추적, 내보내기·가져오기, 글 도구, 모든 장 찾기, 집중 모드, 도움말, 문자열(ko·en)
- `packages/ui/src/calc/`: 계산표 창(`CalcWindow.tsx`·`calcEngine.ts`·`calcSheet.ts`·`strings.ts`). 문서 형식을 모르고 편집기들이 함께 쓴다. 마크다운 연결은 `apps/markdown/src/renderer/calc/MarkdownCalc.tsx`와 `editor/calcTable.ts`, 워드 연결은 `apps/docs/src/renderer/calc/WordCalc.tsx`와 `calcTable.ts`
- 원본 파일은 연결 몇 줄만 고쳤다. 고친 곳에는 모두 `wordpad2 fork` 주석이 있다 (`grep -rn "wordpad2 fork"`).
  - 주요 곳: `markdown-main.ts`, `App.tsx`, `Ribbon.tsx`, `localImage.ts`, 셸 `index.ts`·`tab-manager.ts`, `Onboarding.tsx`, `SettingsModal.tsx`, `product.ts`
- 로고 원본: `apps/shell/build/brand/*.svg` → `node tools/gen-brand-assets.mjs`

## 확인하는 법

- 단위 시험: `cd apps/markdown && npx vitest run tests/manuscript-*.test.ts`, `cd packages/manuscript && npx vitest run`
- 형 검사: `npm run typecheck -w @genoffice/markdown`. 색 검사: `npm run check:theme-colors`
- 빌드: `npm run build -w @genoffice/markdown && npm run build -w @genoffice/shell` (markdown의 main 코드는 셸에 묶이므로 셸도 다시 빌드)
- e2e: `E2E_NO_VIDEO=1 npx playwright test --config e2e/playwright.config.ts e2e/wordpad2-manuscript.spec.ts e2e/wordpad2-brand.spec.ts`
  - 실제 원고 사본으로 돌리려면 `WORDPAD2_MS_DIR=<사본 폴더>`를 붙인다. 시험이 그 폴더를 다시 임시 폴더로 복사해서 쓴다.

## 앱 다시 설치

1. xlsx 보조 프로그램을 한 번 복사해 둔다: `apps/sheets/native/xlsx-engine/target/release/xlsx-sidecar.exe` → `target/x86_64-pc-windows-gnu/release/`
2. `npm run dist:win -- -- --publish never --dir` (몇 분 걸림)
3. 앱을 닫고 `apps/shell/release/win-unpacked`를 `C:\Users\Chan\Programs\wordpad2`에 덮어쓴다. 앞의 앱의 `resources/app-update.yml`과 `resources/elevate.exe`도 옮긴다(빌드 결과에 없다).

## 겪은 함정 (다시 하지 않기)

- 표의 마크다운 해석기(`Table.config.markdownTokenizer`)는 보통 표에 `undefined`를 돌려주고 marked에 맡긴다. 감쌀 때는 `lexer.blockTokens`로 직접 풀어야 한다.
- Univer는 `Rendered` 단계 전에 친 글자를 잃는다. `Steady`는 그보다 3초쯤 늦으니 기다리지 않는다. 치던 수식을 읽으려면 `endEditingAsync` 뒤에 `onCalculationResultApplied`를 먼저 걸고 `executeCalculation`을 부른다.
- 편집기가 화면에 붙을 때 `editor.view.dom`이 바뀐다. 거기에 바로 건 이벤트는 문서를 다시 연 뒤 듣지 않는다. `window`에 걸고 안쪽인지 본다.

- 이어 붙이는 문자열 줄 끝에 `//` 주석을 달면 다음 줄의 `(`가 함수 호출로 읽힌다 (TS2349).
- Windows에서 읽는 중인 파일 위로 rename하면 EPERM이 난다. 그래서 `renameRetrying`을 둔다.
- 빠르게 잇따른 변경 두 개가 같은 옛 내용에서 출발하면 하나가 사라진다.
  - 목차 변경: `manifestQueue`로 하나씩 처리한다.
  - 다시 켜기 기억: main에서 하나씩 쓴다.
- e2e의 Alt+↑: 목차를 다시 그리면 초점이 사라지므로, 초점을 확인한 뒤 누른다.
- `settings:{lang}`로는 화면 언어가 바뀌지 않는다. `launchShell({ lang: 'ko' })`를 쓴다.
- 큰 출력은 scratchpad 파일로 받아 필요한 줄만 읽는다.

## 남은 것·확인 못 한 것

- 사용자가 새 로고와 "바탕이 된 앱" 문구를 직접 보고 판단해야 한다.
- 설치 파일(`wordpad2-Setup-0.14.3.exe`)은 만들기만 하고 실행해 보지 않았다.
- 사람이 손으로 아직 안 해 본 것: 탐색기에서 그림 끌어 놓기, 실제 Ctrl+V 그림, "줄여서 한 줄에", 그림 안에 넣기·떼어 내기, 설치된 앱의 draw.io 글꼴 메뉴.
- 한글(HWP) 편집기 글꼴·크기
  - 사용자 말: "함초롬바탕에서 다른 글꼴로 안 바뀌고, 크기도 안 바뀐다." 글을 고른 뒤에도 안 됐다고 한다.
  - 마우스로 그대로 해 봤을 때는 모두 바뀌었다.
    - 글꼴: 메뉴의 "모든 글꼴" 탭에서 맑은 고딕, 궁서로 바뀌었고, "대표 글꼴" 탭의 ◆바탕으로도 바뀌었다.
    - 크기: ▲ 단추와, 숫자를 친 뒤 Enter로 바뀌었다.
  - "안 바뀐다"로 보이는 원인 두 가지 (studio `src/ui/toolbar.ts`, 원래 동작이다):
    1. 글꼴 칸을 누르면 studio의 자체 메뉴 창이 열린다. 이 창은 "문서 글꼴" 탭으로 열리는데, 거기에는 함초롬돋움과 함초롬바탕만 있다. 시스템 글꼴은 처음 켠 뒤 약 6초가 지나야 채워진다 (1,481개, `refreshPcFonts`).
    2. 크기 칸은 Enter에만 적용된다. 숫자를 치고 글을 다시 누르면 적용되지 않는다.
  - (끝남) 사용자가 "둘 다 바꿔줘"라고 했다 (12-18). **12-19 만들었다**: patch `studio-wordpad2-font-ui`, 시험 `rhwp-patches.test.ts` "wordpad2 font menu…", e2e `e2e/wordpad2-hwp-font.spec.ts`(마우스로 크기 18 글 클릭·22 Tab·14 Enter, 메뉴 첫 탭 모든 글꼴 → 맑은 고딕). 아래는 그때 세운 방법이다.
    - 방법: `apps/hwp/scripts/rhwp-patches.mjs`에 wordpad2 fork patch `studio-wordpad2-font-ui`를 더하고, `STUDIO_PATCHES` 목록에도 넣는다. 대상은 `/[\\/]rhwp-studio[\\/]src[\\/]ui[\\/]toolbar\.ts$/`.
    - 고칠 곳 (원본에서 각각 한 번씩만 나오는 것을 확인했다):
      - `  private fontMenuCategory: FontMenuCategory = 'document';` → `'all'`
      - `    this.fontMenuCategory = this.fontMenuDocumentFonts.length > 0 ? 'document' : 'current';` → `this.fontMenuCategory = 'all';`
      - `    // 크기 입력 (Enter 키로 확정)` 앞에 블록 하나를 넣는다.
        - `input`이 오면 "친 값 있음"으로 표시한다.
        - 칸 밖에서 `pointerdown`이 일어나면 (window capture, 편집기가 커서를 옮기기 전) 적용한다. `blur`(Tab 등)에서도 적용한다.
        - Enter는 원래 처리가 적용하므로, 그때는 표시만 지운다.
        - 적용 식은 원래 Enter와 같다: `format-char`, `fontSize: Math.round(pt*100)`, 1~4096pt.
    - 시험: `apps/hwp/tests/rhwp-patches.test.ts`에 'studio-missing-font-marks' 시험과 같은 모양으로 넣는다. e2e는 마우스로 한다 (글 끌어 고르기 → 크기 18 입력 → 글 클릭 → 18.0, 메뉴 첫 탭이 "모든 글꼴").
    - studio를 다시 빌드한다 (`npm run build -w @genoffice/hwp`, studio 포함). 그다음 다시 설치한다.
  - 조사 메모:
    - 시험에서 `selectOption`은 자체 메뉴를 건너뛴다. 사람처럼 시험하려면 `#font-name`을 클릭한 뒤 `.font-picker-menu`의 `.font-picker-category`와 `.font-picker-option`을 누른다.
    - studio 원본은 `apps/hwp/node_modules/.cache/rhwp-studio/v0.9.1/`에 있다.
- 남긴 이음오피스 흔적(이유: 규칙·호환):
  - LICENSE·NOTICE
  - 내부 이름 `@genoffice/*`
  - 파일 형식·프로토콜 id: `ieumoffice` CLI, 화이트보드 mime·UTI, 질문 카드 catalog id
  - 무료 AI 서버 문장 비교 문자열, 주석
- 전체 markdown 시험 중 원래부터 실패하던 것: `image-export`, `wiki-tags`. 여럿을 함께 돌릴 때만 실패하는 것도 몇 개 있다.
