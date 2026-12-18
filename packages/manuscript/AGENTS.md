# packages/manuscript (`@wordpad2/manuscript`)

wordpad2 포크가 더한 패키지다(원본 이음오피스에는 없음). 옛 wordpad(`ycsdds-hub/wordpad`)의 원고 모델을 옮겨 왔다: `src/domain/*`, `src/storage/store.ts`, `src/app/projectReducer.ts`(→ `project.ts`).

## 맡은 범위

- 원고 폴더 형식: `wordpad.json`(format `wordpad/1`, 목차 트리·장 파일 경로·시놉시스·목표·쪽 설정), `scenes/<제목>-<id>.md`, `snapshots/<장 id>.json`.
- 목차 트리 연산(`tree.ts`), 원고 상태 바꾸기(`project.ts`), 글자 수·원고지(`count.ts`), 스냅샷·낱말 비교(`snapshots.ts`·`diff.ts`), 찾기(`search.ts`), 자동 저장 타이머(`autosave.ts`), 쪽 설정(`pageSetup.ts`).
- 파일 접근은 `ProjectStore` 인터페이스(`store.ts`)로만 한다. 경로는 원고 폴더 기준 상대 경로.

## 맡지 않는 것

- 실제 디스크 읽고 쓰기, 폴더 고르기: 마크다운 편집기 뒷단(`apps/markdown/src/main/`)이 한다.
- 화면: 마크다운 편집기 화면(`apps/markdown/src/renderer/manuscript/`).

## 항상 지켜야 하는 것

- **형식은 옛 wordpad와 같게 둔다.** 같은 원고를 두 앱이 번갈아 열 수 있어야 한다. 필드를 더할 때는 옛 앱이 모르는 필드를 무시하는지 확인한다.
- Electron·DOM을 가져오지 않는다(순수 TS, node 환경 시험).
- 시험: `npm run test:wordpad2`, 형 검사 `npm run typecheck:wordpad2`.
