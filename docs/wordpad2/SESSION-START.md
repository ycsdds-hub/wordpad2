# wordpad2 새 세션 시작 안내 (Claude용, 2026-12-31)

새 세션은 이 파일부터 읽는다. 그다음 `HANDOFF.md`에서 **"다음에 바로 할 일"** 절만 읽는다.
나머지 문서(`migration-plan.md`, `DESIGN.md`, `docs/`)는 필요한 절만 `grep -n '^#'`으로 찾아 읽는다. 통째로 읽지 않는다.

## 1. 맨 처음 할 일 (순서대로)

1. 세션 제목을 `YYYY-MM-DD wordpad2 …`로 바꾼다 (`set_session_title`, 사용자 규칙).
2. 메모리 `wordpad2-project`를 읽는다 (메모리 도구 `memory_read`). Obsidian은 `C:\Users\Chan\Desktop\obvault\A folder\Claude\2026-12-24 wordpad2 전체 정리 (여기부터 보기).md`를 본다.
3. 저장소 상태를 확인한다: `git fetch -q && git status --short`, 그리고 브랜치마다 로컬과 원격이 같은지 본다.
4. 할 일을 task list(`update_plan`)에 올리고 시작한다.

## 2. 쓰는 스킬·도구

| 무엇                                                    | 언제                                 | 메모                                                                                                                    |
| ------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `token-saver` 스킬                                      | 모든 작업 시작 때 (사용자 공통 규칙) | 화면 확인은 텍스트 우선, 스크린샷은 꼭 필요할 때만. 명령 출력은 필요한 줄만 (`grep`, `tail`, `head`). 답은 짧게         |
| `ponytail` (`/ponytail-review`)                         | 코드를 쓰고 고칠 때 기본, 검토할 때  | 최소한의 동작하는 코드. 입력 검증·오류 처리·보안·접근성은 줄이지 않는다                                                 |
| `graphify`                                              | 구조·위치를 물을 때                  | `graphify-out/`이 있으면 grep보다 먼저. 12-22 현재 이 저장소에는 없다. `/graphify` 실행은 사용자에게 제안만 한다        |
| context-mode (`ctx_execute`, `ctx_search`)              | 출력이 크거나 큰 파일을 볼 때        | 4KB가 넘는 Bash·Read 결과는 잘린다. **한 번에 50줄 안쪽**으로 `sed -n a,bp`, 아니면 `ctx_execute`로 답만 출력           |
| `pstack:*` (`poteto-mode`, `typescript-best-practices`) | 스킬 목록에 있을 때만                | 12-22 세션의 목록에는 없었다. 없으면 `ponytail`로 한다                                                                  |
| `ui-ux-pro-max`, `design-system`                        | 화면 만들 때                         | **먼저 저장소 `DESIGN.md`**. 색은 토큰만 쓴다 (`npm run check:theme-colors`)                                            |
| 메모리 도구 (`memory_*`)                                | 상태가 바뀔 때                       | `memory_str_replace`, `memory_append` 모두 된다 (`if_version`에 마지막 버전을 넣는다)                                   |
| Obsidian 기록                                           | 작업 단위마다                        | `…\Claude\YYYY-MM-DD 제목.md` (frontmatter title/date/tags/aliases). 같은 날이면 덧붙인다. **지우거나 덮어쓰지 않는다** |
| `/code-review`, `simplify`                              | main에 합치기 전                     |                                                                                                                         |

관련 없는 스킬은 켜지 않는다. 서브에이전트는 사용자가 요청할 때만 쓴다.

## 3. 꼭 지킬 규칙 (사용자·저장소)

- **사용자의 실제 원고 `C:\Users\Chan\Documents\wordpad`는 절대 건드리지 않는다.** 시험은 사본으로만 한다.
  - 사본 만들기 (매 세션 새로, scratchpad에):
    ```bash
    cp -r /c/Users/Chan/Documents/wordpad "<scratchpad>/ms-copy"
    ```
  - 끝나면 원본 `wordpad.json`의 md5가 `409827d350994f7aab793cb40f35dee2` 그대로인지 확인한다. 사용자가 앱으로 원고를 쓰면 바뀔 수 있다. 다르면 고치거나 되돌리지 말고 알린다.
- **main에는 사용자가 "합쳐"라고 할 때만 합친다.** 12-30의 메일 열기와 모르는 확장자 가려 열기까지 모두 main에 있다. 지금 어디까지인지는 `git log --oneline origin/main..feat/paint`로 본다(비어 있으면 모두 합쳐진 것). 작업 브랜치는 **feat/paint** 그대로다.
- 앱을 끌 때는 내가 띄운 pid만 끈다. 다시 설치하기 전에 사용자가 앱을 켜 두었는지 확인한다 (`Get-CimInstance Win32_Process -Filter "Name='wordpad2.exe'"`). 켜져 있으면 묻는다.
- 역슬래시나 한글이 든 코드는 Write/Edit 도구로 쓴다. 바꿀 곳이 정확히 한 번 나올 때만 `node -e`의 `rep()`(한 번인지 검사)를 쓴다.
- 커밋은 내가 바꾼 파일만 한다. stash·reset·남의 브랜치 바꾸기는 하지 않는다. 커밋 끝에 그 세션이 알려 주는 `Co-Authored-By` 줄을 붙인다.
- AI 기능은 넣지 않는다 (코드에는 있지만 기본으로 꺼 둔다). 유료 연결로 바꾸지 않는다. 구독 로그인 파일은 건드리지 않는다.
- fork 규칙:
  - 업스트림 파일은 조금만 고치고, 고친 줄에 `wordpad2 fork` 주석을 단다. 새 기능은 새 파일에 둔다.
  - `@genoffice/*`와 `GENOFFICE_*` 이름은 바꾸지 않는다. LICENSE·NOTICE를 지킨다.
  - **한글(HWP) 편집기를 바꿀 때는 `apps/hwp/scripts/rhwp-patches.mjs`의 studio patch로 한다** (예: `studio-wordpad2-font-ui`).
- 사용자 개인 정보(이메일 등)를 앱이나 바깥 서비스에 넣지 않는다.
- 두 가지로 읽히는 요청은 만들기 전에 묻는다. 답은 한국어로 짧게, 단계와 확인 결과(통과 수)를 적는다.

## 4. 명령 (저장소 루트 `C:\Users\Chan\Desktop\claude작업문서\wordpad2`)

- 빌드:
  - markdown: `npm run build -w @genoffice/markdown`
  - shell: `npm run build -w @genoffice/shell` (markdown main 코드를 바꾸면 꼭 다시)
  - hwp + studio: `npm run build -w @genoffice/hwp`
- 단위 시험:
  - `cd apps/markdown && npx vitest run tests/manuscript-*.test.ts tests/paint-*.test.ts`
  - `cd packages/manuscript && npx vitest run`
  - `cd apps/hwp && npx vitest run tests/rhwp-patches.test.ts`
  - 껍데기 전체: `cd apps/shell && npx vitest run --shard=1/2 --maxWorkers=3`, 이어서 `2/2`. `headless-export` 17개와 `ui-type-scale` 1개는 전부터 실패한다. `mcp-http-surface`, `project-tools`, `third-party-notices`, `local`은 PC가 바쁘면 시간 초과로 실패하니 따로 다시 돌려 본다. 빌드나 앱 시험과 겹쳐 돌리지 않는다.
  - 워드 전체: `cd apps/docs && npx vitest run --shard=1/2 --maxWorkers=5 --testTimeout=30000`과 `2/2`를 함께 돌려도 된다(6분쯤). `justify-shrink` 하나가 시간 초과로 실패하면 혼자 다시 돌린다.
  - `html2docx` 시험은 `CHROME_PATH`에 설치된 브라우저 경로를 넣어야 돈다. 예: `export CHROME_PATH='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'; cd packages/html2docx && npx vitest run --testTimeout=60000`.
- 형 검사: `npm run typecheck -w @genoffice/markdown --silent 2>&1 | grep "error TS"`. 린트: `npx eslint <폴더>`.
- e2e (출력은 scratchpad 파일로 보내고 필요한 줄만 grep):
  - 만든 원고: `E2E_NO_VIDEO=1 npx playwright test --config e2e/playwright.config.ts e2e/wordpad2-manuscript.spec.ts e2e/wordpad2-brand.spec.ts e2e/wordpad2-hwp-font.spec.ts e2e/wordpad2-tools.spec.ts e2e/wordpad2-export.spec.ts e2e/wordpad2-diagram-fonts.spec.ts`
  - 실제 원고 사본 (3회 연속 통과가 기준): `WORDPAD2_MS_DIR="<scratchpad>/ms-copy" E2E_NO_VIDEO=1 npx playwright test --config e2e/playwright.config.ts e2e/wordpad2-manuscript.spec.ts`
- 바탕화면 앱 다시 설치 (빌드 5~13분, 백그라운드로. 빌드 중에는 소스를 고치지 않는다):
  1. `export PATH="$HOME/.cargo/bin:$PATH"; npm run dist:win -- -- --publish never --dir`
  2. 앱이 꺼져 있는지 확인한다.
  3. 옛 폴더를 지우지 말고 옆으로 옮긴 뒤 새 폴더를 넣는다 (이름 뒤에 그 앱의 커밋을 붙인다. 아래 `<커밋>`은 HANDOFF의 "설치된 앱은" 줄에 있다):
     ```bash
     P=/c/Users/Chan/Programs
     O="$P/wordpad2-old-<커밋>"
     test ! -e "$O" && mv "$P/wordpad2" "$O" && cp -r apps/shell/release/win-unpacked "$P/wordpad2" && cp "$O/resources/app-update.yml" "$O/resources/elevate.exe" "$P/wordpad2/resources/"
     ```
     - `--dir` 빌드에는 `resources/app-update.yml`과 `elevate.exe`가 없어서 옛 폴더에서 가져온다. 4번 확인이 끝나면 바로 앞의 앱 하나만 남기고, 더 오래된 `wordpad2-old*`는 안에 프로그램 파일만 있는지 보고 휴지통으로 보낸다(12-25 사용자가 정리를 맡김). `VisualBasic.FileIO`의 `DeleteDirectory`는 이 PC에서 실패하니 `Shell.Application`의 `Namespace(10).MoveHere`를 쓴다.
  4. 확인: `node tools/wordpad2/check-installed.mjs "$(pwd)" "<scratchpad>/installed.png"`. "name wordpad2 credit 1 title wordpad2"가 나오면 된다. 새로 설치한 뒤 첫 실행은 3분쯤 걸릴 수 있으니 백그라운드로 돌린다.
  - 편집기 화면 코드는 app.asar가 아니라 `resources/modules/<앱>/`에 있다. 새 코드가 들어갔는지는 거기서 grep한다.
- GitHub는 계정 ycsdds-hub를 쓴다 (`C:\Program Files\GitHub CLI\gh.exe`). 원격은 `origin` = ycsdds-hub/wordpad2, `upstream` = pblsketch/ieumoffice.

## 5. 함정 (실제로 겪은 것)

- Bash나 PowerShell 호출이 "Repeat the identical call"로 거절되면 **같은 호출을 한 번 더** 보낸다. commit과 push를 한 줄에 묶으면 계속 거절되었다. 따로 실행하면 된다.
- e2e에서 `selectOption`을 쓰면 사람이 보는 메뉴를 건너뛴다. 한글 편집기 글꼴은 `#font-name`을 클릭하고 `.font-picker-menu` 안을 클릭해서 시험한다.
- `md-asset://` 그림을 캔버스에 그리면 캔버스가 오염되어 저장할 수 없다. 바이트는 store.readBytes로 읽는다.
- 같은 이름의 그림 파일을 다시 쓰면 화면이 바뀌지 않는다 (캐시). `localImage.ts`의 `bumpImageVersion`으로 주소에 `?v=N`을 붙인다.
- Windows에서 `wordpad.json`을 바꿔 쓸 때 EPERM이 난다. `renameRetrying`을 쓴다.
- 원고 목록(manifest)은 `manifestQueue`로, 세션 쓰기는 main에서 차례로 처리한다 (동시에 바꾸면 사라진다).
- 한글 편집기의 글꼴·크기 시험은 사람이 치는 방식대로 한다(CDP `Input.imeSetComposition` 조합, 지우고 다시 치기, 고른 뒤 이어 치기). 글자를 한 번에 넣는 시험은 예약 서식(`pendingCharShape`)이 풀리는 버그를 놓친다.
- 백그라운드 명령 끝에 `grep -c`를 붙이면 0건일 때 코드 1로 끝나 실패로 보인다. 빌드 성공은 `dist exit 0`으로 판단한다.
- 반복 e2e에는 `timeout 240`을 붙인다. 12-19에 한 번 출력 없이 2시간 넘게 멈췄다.
- 한글 studio 패치 시험(`rhwp-patches.test.ts`)은 패치마다 **원본에 따로** 적용한다. 그래서 다른 패치가 넣은 줄을 기준으로 삼으면 안 된다. 새 대상 파일은 시험의 `files` 목록에 더한다.
- **e2e는 반드시 `E2E_NO_VIDEO=1`로 돌린다.** 이 PC에서는 화면 녹화를 켜면 앱이 시작에서 멈춰 전부 시간 초과가 난다.
- 단위 시험 여러 묶음을 한꺼번에 돌리면 시간 초과로 수십 개가 실패한다. 실패한 파일만 `--maxWorkers=3`으로 다시 돌려 판단한다.
- 글꼴 목록에는 윈도우 기본 글꼴과 사용자가 추가한 글꼴(설정 `addedFonts`)만 나온다. 판정은 `packages/font-metrics/src/family-info.ts`(윈도우 목록과 라이선스는 `font-license.ts`)에 있다. 화면은 `familyInfo.blocked`로, 한글은 `hwp:allowed-fonts`로, draw.io는 `/__ieum/fonts.js`로 받는다. e2e 개발판은 PC 글꼴 열거가 11개뿐이라, 실제 목록은 설치본에서 확인한다(scratchpad의 probe-installed.mjs 방식).
- draw.io 앱판은 `Menus`의 기본 메뉴를 자기 것으로 덮어쓴다. 메뉴를 바꾸려면 `ui.menus.get(이름).funct`를 감싼다.
- 진짜 한글 입력기 시험: `WORDPAD2_REAL_IME=1 E2E_NO_VIDEO=1 npx playwright test --config e2e/playwright.config.ts e2e/wordpad2-ime.spec.ts -g "real Korean"`. 진짜 키를 보내므로 사용자가 자판을 30초 넘게 안 쓸 때만 시작하고(`tools/wordpad2/send-keys.ps1`), 앞 창이 바뀌면 멈춘다. "in use"로 멈추면 억지로 하지 말고 기다린다.
- 한글 입력기는 다음 키가 올 때까지 마지막 글자를 조합 중(`view.composing`)으로 둔다. "조합이 끝나면 한다"로 미루는 코드는 손을 멈춘 동안 영영 실행되지 않는다.
- `e2e/wordpad2-ime.spec.ts`는 다른 e2e와 동시에 돌리지 않는다. 조합 중에 다른 시험 창이 초점을 가져가면 글자가 겹쳐(`한글입입력`) 실패한다. 앱 결함이 아니라 흉내 입력의 한계다.
- `webFrame.isWordMisspelled`는 사전을 받기 전에는 모든 말을 맞다고 하고, `addWordToSpellCheckerDictionary`로 넣은 말도 반영하지 않는다. 그래서 `몇일`로 준비됐는지 보고 내 사전은 따로 둔다.
- e2e에서 화살표 키 바로 뒤에 Backspace 같은 키를 누르면 편집기의 커서가 아직 옛 자리다(장이 길수록 잘 드러남). `.doc-editor`의 `editor.state.selection`이 바뀐 것을 확인한 뒤 누른다.
- 원고 글에서 문단 사이 `\n\n\n\n`은 빈 줄 하나가 있다는 뜻이다(`&nbsp;`만 빈 줄이 아니다).
- Electron의 `window.confirm`은 OS 상자라 Playwright의 `page.on('dialog')`로 답할 수 없고, 시험이 말없이 멈춘다. e2e에서는 `page.evaluate`로 `window.confirm`을 바꿔 둔다.
- 형 검사·린트·단위 시험을 한꺼번에 돌리면 vitest가 "Failed to start forks worker"로 실패할 수 있다. 시험 실패가 아니니 vitest만 따로 다시 돌린다.
- e2e의 편집기 요소는 `.doc-editor`다. `.doc-editor .ProseMirror`는 없다. 커서를 옮길 때는 그림을 클릭한 뒤 키를 누른다.

- 붙이기를 시험하는 e2e(`docs-paste*`, `docs-web-paste-font`, `wordpad2-cell-*`)는 PC의 클립보드 하나를 함께 쓴다. `--workers=1`로 차례로 돌린다. 단위 시험과 e2e를 함께 돌려도 시간 초과가 난다.
- `docs-word-interaction-smoke`의 7번(눈금자)은 옛 빌드에서도 실패한다(`docs/tracking/findings.md`).
- 편집기 단위 시험에서 `console.log`가 보이지 않는다. 값을 보려면 오류로 던진다.

## 6. 지금 단계 (자세한 것은 HANDOFF)

- **계획한 단계 0~6은 모두 끝났다 (12-22).** 써 보기에서 나온 문제도 12-31까지 모두 고쳐 설치하고 main에 합쳤다. 사용자가 계속 써 보는 단계다.
- 다음: 사용자가 말한 문제를 고치거나 새 기능을 넣는다. 순서는 HANDOFF "다음에 바로 할 일"에 있다. 말이 없으면 새 일을 스스로 만들지 않는다.
- 사용자가 정할 것: 옛 wordpad 대신 쓸지, 새 작업을 main에 합칠 때("합쳐").
- 옛 wordpad 코드는 `C:\Users\Chan\Desktop\claude작업문서\wordpad\src`에 있다. 읽기만 한다.
