# wordpad2 — wordpad 기능을 이음오피스 위로 옮기는 계획

상태: **승인됨** (2026-12-18, 사용자). 0단계·이름 바꾸기 끝. 1단계 원고 진행 중 (브랜치 `feat/manuscript`): 1a 모델 패키지·1b 뒷단·1c 목차 창·1d 코르크보드·스냅샷·목표 끝 (남은 작은 일은 아래 "1단계 진행")

- 저장소: https://github.com/ycsdds-hub/wordpad2 (이음오피스 `pblsketch/ieumoffice`의 포크, 원본은 `upstream` 원격)
- 옛 앱: https://github.com/ycsdds-hub/wordpad (main `9ee4f6a`, 그대로 두고 계속 씀)
- 원칙: 이음오피스 코드는 되도록 덜 고친다(원본 갱신을 계속 받기 위해). wordpad 기능은 **새 파일·새 폴더**로 넣고, 원본 파일은 연결 몇 줄만 고친다. 고친 원본 줄에는 `wordpad2 fork` 주석을 단다.

## 두 앱을 비교해 본 것

|             | wordpad                                                         | 이음오피스                                                                 |
| ----------- | --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 껍데기      | Tauri 2 (Rust) + WebView2                                       | Electron 43 (Node)                                                         |
| 편집기 엔진 | TipTap 3.35 + React 19                                          | **같은 TipTap 3 (3.31) + React 19** — docs(워드)·markdown(마크다운) 편집기 |
| 저장        | 원고 폴더(`wordpad.json` + `scenes/*.md`), 낱개 docx·pdf·md·txt | 파일 하나씩. docx는 원본을 바이트 그대로 두는 좁은 패치 저장               |
| 맞춤법      | Hunspell(C++) + hunspell-dict-ko, 낱말 밑줄                     | Chromium(Windows) 맞춤법, 마크다운 리본에 켜기 단추                        |
| 변경 추적   | 마크다운 `<ins>/<del>`                                          | 워드 편집기에 docx 진짜 변경 추적(`revisions.ts`)                          |
| 복구        | 0.8초 뒤 복구 파일                                              | 30초마다 복구 사본(`<userData>/markdown-autosave`)                         |
| 목차        | 부·장 트리, 코르크보드                                          | 제목 개요 창(Ctrl+Shift+O), 위키 링크 `[[ ]]`                              |
| AI          | 없음                                                            | 많음 → **기본 꺼짐으로 바꿈(아래 0단계)**                                  |
| 그 밖       | 그림판, 그림 붙여넣기, WordPerfect 기능                         | hwp·pdf·xlsx·pptx·epub 편집기, 고급 인쇄, 화이트보드·다이어그램            |

원고(Scrivener식) 기능을 받을 자리는 **마크다운 편집기(`apps/markdown`)** 다. 장이 원래 Markdown 파일이고, TipTap·개요 창·복구 사본·위키 링크가 이미 있다. 워드 편집기(`apps/docs`)는 docx 하나를 고치는 데 맞춰져 있어 원고 폴더에는 맞지 않는다.

## 기능별 표

옮김 = wordpad 코드를 거의 그대로 가져옴 · 다시 만듦 = 생각은 같고 Electron/이음오피스 구조에 맞게 새로 씀 · 대신함 = 이음오피스 것을 씀

| 묶음          | 기능                                                                         | 방식                      | 받을 자리 / 메모                                                                                                                                                                                                                                       |
| ------------- | ---------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0 기반        | AI 기본 끄기                                                                 | **했음**                  | `aiFeatures`는 `true`로 저장했을 때만 켜짐. 첫 실행·한 번 고르기의 AI 스위치도 꺼짐이 기본. 설정 › 편집기와 AI에서 켬                                                                                                                                  |
| 0 기반        | 앱 이름·데이터 폴더                                                          | 다시 만듦                 | 지금은 `IeumOffice`(데이터 `%APPDATA%\IeumOffice`). 진짜 이음오피스와 함께 깔 수 있게 `wordpad2`로 바꿀지 1단계에서 결정                                                                                                                               |
| 1 원고        | 원고 폴더 열기·저장 (`wordpad.json` + `scenes/*.md`)                         | 옮김                      | `domain/manifest.ts`·`tree.ts`·`sceneDoc.ts`는 화면 없는 TS라 그대로. 파일 쓰기(Rust `lib.rs`)는 Electron 메인(`apps/markdown/src/main/manuscript-*.ts`)으로 다시 만듦. **형식은 같게** 두어 옛 wordpad와 같은 원고를 번갈아 열 수 있게                |
| 1 원고        | 부·장 목차 트리 (끌기·F2·번호 잇기)                                          | 옮김                      | 마크다운 편집기 왼쪽 새 창. 개요 창과 나란히                                                                                                                                                                                                           |
| 1 원고        | 코르크보드·시놉시스                                                          | 옮김                      | `ui/Corkboard.tsx`                                                                                                                                                                                                                                     |
| 1 원고        | 자동 저장(0.8초)·창 닫기 전 저장                                             | 옮김 + 대신함             | 장 저장은 wordpad 방식, 복구는 이음오피스 복구 사본을 씀                                                                                                                                                                                               |
| 1 원고        | 스냅샷(비교·되돌리기)                                                        | 옮김                      | `domain/snapshots.ts`·`diff.ts`, `snapshots/<장 id>.json` 그대로                                                                                                                                                                                       |
| 1 원고        | 화면 상태 복원·저장하고 끝냈으면 새 문서로 시작                              | 다시 만듦                 | 껍데기의 탭 되살리기(`askRestore`)에 원고 탭을 얹음                                                                                                                                                                                                    |
| 1 원고        | 장 Ctrl+S 이름 묻기                                                          | 다시 만듦                 | 마크다운 편집기의 "다른 이름으로 저장" 경로 재사용                                                                                                                                                                                                     |
| 1 원고        | 찾기·바꾸기(모든 장)                                                         | 옮김                      | 한 장 찾기는 이음오피스 것, "모든 장"은 wordpad `domain/search.ts`                                                                                                                                                                                     |
| 1 원고        | 글자 수 목표·오늘 쓴 글자                                                    | 옮김                      | `domain/count.ts`, `ui/Goals.tsx`                                                                                                                                                                                                                      |
| 2 그림        | 장 안 그림판(떠 있는 창, □ 전체 화면, 크기, 글자, 영역 선택)                 | 옮김                      | `src/paint/*`(순수 TS·캔버스), `editor/paintPopup.ts`, `assetImage.ts`. 전체 화면은 Electron `BrowserWindow.setFullScreen`                                                                                                                             |
| 2 그림        | 그림 붙여넣기(나란히·넘치면 줄이기·그림 안에 그림·떼어 내기)                 | 옮김                      | `editor/pasteImages.ts`, `domain/imagePaste.ts`                                                                                                                                                                                                        |
| 2 그림        | 그림 사이 빈 줄 Backspace·Delete 3단계                                       | 옮김                      | `imageGapKey`                                                                                                                                                                                                                                          |
| 2 그림        | 그림 파일 보관                                                               | 다시 만듦                 | wordpad `assets.json` 그대로 쓰되, 이음오피스 `assets/.genoffice-assets.json`과 겹치지 않게. 원고 모드에서는 wordpad 형식, 낱개 .md는 이음오피스 형식                                                                                                  |
| 3 글쓰기      | 한글 IME 처리                                                                | 옮김                      | 규칙(`view.composing`·`compositionend`)을 옮긴 확장에 함께. 이음오피스 편집기의 IME도 시험으로 확인                                                                                                                                                    |
| 3 글쓰기      | 맞춤법 밑줄                                                                  | **먼저 대신함 시험**      | Chromium(Windows 맞춤법 API, 한국어)을 먼저 써 보고 부족하면 Hunspell을 Node 네이티브 또는 WASM으로 다시 만듦. hunspell-dict-ko는 GPL-3.0 → 사전을 고치지 않고 따로 된 파일로 두면 Apache-2.0 앱과 함께 배포 가능(wordpad와 같은 방식, 알림 파일 포함) |
| 3 글쓰기      | 상용구·자동 고침·바꾸기 묶음                                                 | 옮김                      | `editor/snippets.ts`·`macros.ts`, `tools.json`. 워드 편집기에 있는 자동 고침(`autocorrect-pref.ts`)과 겹치는지 확인                                                                                                                                    |
| 3 글쓰기      | 변경 추적                                                                    | 옮김(원고) / 대신함(docx) | 장(Markdown)은 wordpad `trackChanges.ts`(`<ins>/<del>`), docx 파일은 이음오피스 워드 편집기의 진짜 변경 추적                                                                                                                                           |
| 3 글쓰기      | 글자 수 창·200자 원고지                                                      | 옮김                      | `Dialogs.tsx`의 글자 수 창                                                                                                                                                                                                                             |
| 4 내보내기    | 원고 → Word·PDF (쪽 설정·표지·목차·각주)                                     | 다시 만듦                 | 장들을 하나로 모아 이음오피스 `docx-engine`/마크다운 내보내기(Word·PDF·HWP·ODT)에 넘김. 안 되는 것(부마다 새 쪽, 머리글 `{제목}`)만 wordpad `export/docx.ts`에서 가져옴                                                                                |
| 4 내보내기    | 낱개 docx·pdf·txt 열기/저장                                                  | 대신함                    | 이음오피스 워드·PDF·마크다운 편집기가 더 낫다 (mammoth·pdf.js 대신)                                                                                                                                                                                    |
| 4 내보내기    | Word 가져오기 → 새 부                                                        | 다시 만듦                 | 이음오피스 docx→md 변환을 써서 장으로 나눔                                                                                                                                                                                                             |
| 5 WordPerfect | 쪽 수 맞추기·서식 코드 보기·문서 지도·대소문자·서식 브러시·단·자동 고침·정렬 | 옮김 하나씩               | `docs/wordperfect-work.md`, `MECHANICS.md`를 따라. 이음오피스에 이미 있는 것(서식 복사 등)은 대신함                                                                                                                                                    |
| 5 WordPerfect | 인터넷 연결 없음(CSP·바깥 링크 막기)                                         | 다시 만듦·확인 필요       | 이음오피스는 업데이트·Google 드라이브·AI가 인터넷을 씀. AI 끔으로 대부분 막힘. 전부 막을지는 사용자와 따로 정함                                                                                                                                        |
| —             | 화면 나누기·탭                                                               | 대신함                    | 이음오피스 탭·창 나누기(`LiveSplit`)                                                                                                                                                                                                                   |
| —             | 집중 모드·확대·바탕                                                          | 대신함 + 옮김             | 발표 모드(F5)·테마는 이음오피스. 집중 모드(F11)만 옮김                                                                                                                                                                                                 |
| —             | 도움말(F1)                                                                   | 다시 만듦                 | 이음오피스 도움말에 원고 절을 더함(22개 언어 규칙은 한국어·영어만 먼저, 나머지는 영어로 채움)                                                                                                                                                          |

## 단계

각 단계: 새 브랜치 → 실패하는 시험 먼저 → 옮기기 → 확인(단위 → e2e → 실제 앱) → 커밋·푸시 → 사용자가 써 보고 승인하면 main에 합침.

- **0단계 (지금)**: 포크·빌드·실행, AI 기본 끄기, 이 계획 승인.
- **1단계 원고**: 원고 폴더 열기·저장, 목차 트리, 자동 저장·스냅샷·코르크보드·목표. 옛 wordpad의 실제 원고 **사본**으로 열고 저장해 봄(원본 `Documents\wordpad`는 건드리지 않음).
- **2단계 그림**: 그림판·그림 붙여넣기·그림 빈 줄.
- **3단계 글쓰기 도구**: IME 확인, 맞춤법(Chromium 먼저), 상용구·자동 고침, 변경 추적, 글자 수·원고지.
- **4단계 내보내기**: 원고 → Word·PDF·HWP.
- **5단계 WordPerfect 기능**.
- **6단계 바꾸기**: 이름·아이콘·설치 파일·바탕화면 바로가기. 사용자가 옛 wordpad 대신 쓸지 정함.

## 1단계 진행 (2026-12-18)

- **1a** `packages/manuscript` (`@wordpad2/manuscript`): 옛 wordpad의 원고 모델(목차 트리·원고 상태·글자 수·스냅샷·낱말 비교·찾기·자동 저장 타이머·쪽 설정)을 그대로 옮김. 시험 62개.
- **1b** 마크다운 편집기 뒷단 `apps/markdown/src/main/manuscript-*.ts`: 폴더 고르기 창에서 사람이 고른 폴더(또는 최근 목록)만 탭에 열어 줌, 폴더 밖 경로 거절, 임시 파일 뒤 이름 바꾸기로 저장.
- **1c** 목차 창 `apps/markdown/src/renderer/manuscript/`: 리본 보기 묶음의 [원고] 단추. 부·장 트리, 장을 누르면 그 `.md`를 이 탭의 파일로 열어 편집기의 원래 저장·저장 지킴이·복구 사본을 그대로 씀. 장을 여는 동안 0.8초 자동 저장. 새 장·새 부·이름 바꾸기(F2·두 번 누르기)·지우기(목차 먼저 저장 뒤 파일 지움).
  - 원본 파일은 연결 줄만 고침: `markdown-main.ts`, `preload/index.ts`, `App.tsx`, `Ribbon.tsx`, `env.d.ts`, `package.json`.
  - 글은 `manuscript/strings.ts`에 따로 둠(한국어·영어, 나머지 언어는 영어). 원본 `strings.ts`를 건드리지 않아 이음오피스 갱신을 합치기 쉬움.
  - 확인: e2e `e2e/wordpad2-manuscript.spec.ts` (만든 원고, 실제 원고 사본 둘 다 통과). 저장 뒤 장 파일은 고친 줄만 바뀜.
- **1d** 코르크보드(창 전체를 덮는 층, 부마다 장 카드: 제목 누르면 그 장 열기, 줄거리·목표는 칸을 떠날 때 `wordpad.json`에 저장), 스냅샷(목차 창 안 보기: 지금 글 남기기·낱말 비교·되돌리기 — 되돌리기 전 지금 글은 자동 스냅샷, 파일은 옛 wordpad와 같은 `snapshots/<장 id>.json`), 목표(목차 창 아래 원고 글자 수와 목표, 장 목표는 카드에서). 글자 수는 장 파일의 마크다운 기호·그림·HTML을 뺀 글로 셈. e2e에 세 가지 모두 넣음.
- **1단계 나머지** (12-18): 목차 끌어서 옮기기(행 위·아래쪽 = 앞·뒤, 부 가운데 = 안으로)와 Alt+↑/↓, 탭 이름·상태 줄에 장 제목(셸 `setTabFileFor`에 제목 인자, 훅은 `manuscript-main.ts`), 다시 켜면 마지막 원고·장 되살리기(`userData/wordpad2-manuscript-session.json`; 셸이 홈 대신 마크다운 탭을 열고 그 탭이 원고를 다시 엶; Ctrl+S 뒤 더 고치지 않고 끝냈으면 원고는 열되 빈 문서로 시작; 원고를 닫으면 홈으로). 목차 창은 숨겨도 원고가 닫히지 않음. 장을 여는 중에 누른 장은 끝나자마자 열림.
- 남은 것: wordpad 그림 문법(2단계)

## 정한 것 (사용자, 2026-12-18)

1. 앱 이름·데이터 폴더를 **`wordpad2`로 바꾼다** (화면 이름·데이터 폴더·설치 이름만. 코드 내부 이름 `@genoffice/*`는 그대로). 진짜 이음오피스와 같은 PC에 따로 깔 수 있게.
2. 편집기는 **모두 켜 둔다** (기본 끄기 없음).
3. 인터넷 기능(업데이트 확인·Google 드라이브)은 **남긴다**. AI만 기본 꺼짐. 그래서 표의 "인터넷 연결 없음" 줄은 하지 않는다.

## 이름·로고 정리 (2026-12-18, 브랜치 `feat/brand-wordpad2`)

- 새 로고: 접힌 모서리가 있는 종이 + 글줄(파란 바탕, 흰 선, 노란 글줄). 원본은 `apps/shell/build/brand/` 의 SVG 3개, `node tools/gen-brand-assets.mjs` 로 앱·설치 아이콘(png·ico·icns·리눅스 크기)과 왼쪽 위 로고를 만든다. 글자는 Pretendard Bold(OFL)를 윤곽선으로 바꿔 넣음.
- 화면에 보이던 이음오피스 이름 정리: 업데이트 창 그림 설명, 가독성 규칙 이름, GitHub 요청 User-Agent. 설정의 "상표·저작권 연락처"(이음오피스 관리자 메일)는 주소가 없으면 숨김.
- 처음 켤 때 안내 첫 화면에 "바탕이 된 앱" 상자: 이음오피스(GenOffice에서 갈라져 나옴), Apache License 2.0, 별개의 앱이라는 말, 라이선스 고지 보기 단추. 설정 › 정보의 "GenOffice 기반" 문구는 그대로.
- 남긴 것(이유): LICENSE·NOTICE(Apache 2.0 의무, NOTICE에 wordpad2 로고 절 추가), 내부 코드 이름 `@genoffice/*`·`GENOFFICE_*`(저장소 규칙), 파일 형식·프로토콜 이름(`ieumoffice` CLI, 화이트보드 mime·UTI, 질문 카드 catalog id, odt `meta:generator` — 문서 엔진이라 사람 확인 필요), 무료 AI 서버가 보내는 문장과 맞추는 비교 문자열, 주석. AI 연결 도움말 링크는 아직 ieumoffice.com/connect (AI는 기본으로 꺼져 있음). MS Store 그림·모바일 앱 아이콘은 쓰지 않아 그대로.
- (12-18 덧붙임, 사용자 "둘 다 바꾸기") AI 연결 도움말 링크 → 저장소의 `docs/wordpad2/ai-connect.md` (`PRODUCT_WEBSITE` = GitHub 저장소, 제목이 곧 #claude·#codex·#chatgpt·#antigravity·#free 앵커). main에 합쳐야 링크가 열린다. ODT 내보내기의 `meta:generator` → `wordpad2` (엔진이 이 값을 읽는 곳은 없음, odt-engine 시험 291 통과).
