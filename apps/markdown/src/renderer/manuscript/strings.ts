/**
 * wordpad2: the manuscript pane's words. Kept apart from i18n/strings.ts so
 * upstream changes to that file still merge cleanly; Korean and English are
 * written, every other language shows the English words.
 */
import { useI18n } from '../i18n/locale'

const en = {
  manuscript: 'Manuscript',
  manuscriptOpenFolder: 'Open manuscript folder',
  manuscriptEmpty:
    'Open a folder to see its parts and chapters here. An empty folder becomes a new manuscript.',
  manuscriptRecent: 'Recent manuscripts',
  manuscriptNewChapter: 'New chapter',
  manuscriptNewPart: 'New part',
  manuscriptRename: 'Rename',
  manuscriptRemove: 'Delete',
  manuscriptClose: 'Close manuscript',
  manuscriptHidePane: 'Hide manuscript pane',
  manuscriptImageBar: 'Picture',
  manuscriptImageWidth: 'Width (px)',
  manuscriptImageOwnSize: 'Own size',
  manuscriptImageWrap: 'Wrap',
  manuscriptImageResize: 'Drag to resize',
  wrap_inline: 'Default (own line)',
  'wrap_with-text': 'In line with text',
  'wrap_square-left': 'Square (left)',
  'wrap_square-right': 'Square (right)',
  'wrap_tight-left': 'Tight (left)',
  'wrap_tight-right': 'Tight (right)',
  'wrap_top-bottom': 'Top and bottom',
  wrap_behind: 'Behind text',
  wrap_front: 'In front of text',
  manuscriptCollapse: 'Collapse',
  manuscriptExpand: 'Expand',
  manuscriptRemoveChapter: 'Delete chapter "{title}"? Its file is deleted too.',
  manuscriptRemovePart: 'Delete part "{title}" and its {n} chapters? Their files are deleted too.',
  manuscriptOpenFailed: 'Could not open the manuscript: {error}',
  manuscriptSaveFailed: 'Could not save the outline: {error}',
  manuscriptRemoveFailed: 'Could not delete these files: {files}',
  manuscriptMissingFolder: 'That folder is no longer there.',
  manuscriptSaveFirst: 'The current chapter could not be saved, so it stays open.',
  manuscriptSnapshots: 'Snapshots',
  manuscriptBack: 'Back to outline',
  manuscriptSnapshotName: 'Name (optional)',
  manuscriptTakeSnapshot: 'Keep current text',
  manuscriptSnapshotEmpty: 'No snapshots of this chapter yet.',
  manuscriptSnapshotAuto: 'auto',
  manuscriptSnapshotAutoNote: 'Only the 10 newest automatic snapshots are kept.',
  manuscriptCompare: 'Compare',
  manuscriptRestore: 'Restore',
  manuscriptRestoreAsk: 'Restore "{name}"? The current text is kept as an automatic snapshot.',
  manuscriptDeleteSnapshotAsk: 'Delete this snapshot?',
  manuscriptDiffTitle: 'Snapshot → current text',
  manuscriptSnapshotFailed: 'Could not read or write the snapshot file: {error}',
  manuscriptPickChapter: 'Pick a chapter first.',
  manuscriptCorkboard: 'Corkboard',
  manuscriptSynopsis: 'Synopsis',
  manuscriptChars: '{n} chars',
  manuscriptCharsOf: '{n} / {target} chars',
  manuscriptTarget: 'Goal',
  manuscriptTotal: 'Manuscript: {n} chars',
  manuscriptTotalGoal: 'Manuscript: {n} / {target} chars ({pct}%)',
  manuscriptSetGoal: 'Set goal',
  manuscriptGoalPlaceholder: 'Target characters',
  manuscriptNoChapters: 'No chapters in this part.',
  manuscriptUngrouped: 'Outside parts',
  manuscriptCloseBoard: 'Close corkboard',
} as const

export type ManuscriptStringKey = keyof typeof en

const ko: Record<ManuscriptStringKey, string> = {
  manuscript: '원고',
  manuscriptOpenFolder: '원고 폴더 열기',
  manuscriptEmpty: '폴더를 열면 부·장 목차가 여기 보입니다. 빈 폴더는 새 원고가 됩니다.',
  manuscriptRecent: '최근 원고',
  manuscriptNewChapter: '새 장',
  manuscriptNewPart: '새 부',
  manuscriptRename: '이름 바꾸기',
  manuscriptRemove: '지우기',
  manuscriptClose: '원고 닫기',
  manuscriptHidePane: '원고 창 숨기기',
  manuscriptImageBar: '그림',
  manuscriptImageWidth: '폭 (px)',
  manuscriptImageOwnSize: '원래 크기',
  manuscriptImageWrap: '배치',
  manuscriptImageResize: '끌어서 크기 바꾸기',
  wrap_inline: '기본 (그림이 한 줄)',
  'wrap_with-text': '글 줄 안 (글자처럼)',
  'wrap_square-left': '네모 (왼쪽)',
  'wrap_square-right': '네모 (오른쪽)',
  'wrap_tight-left': '빽빽하게 (왼쪽)',
  'wrap_tight-right': '빽빽하게 (오른쪽)',
  'wrap_top-bottom': '위아래 (가운데)',
  wrap_behind: '글 뒤',
  wrap_front: '글 앞',
  manuscriptCollapse: '접기',
  manuscriptExpand: '펼치기',
  manuscriptRemoveChapter: '장 "{title}"을(를) 지울까요? 파일도 지워집니다.',
  manuscriptRemovePart: '부 "{title}"와 안의 장 {n}개를 지울까요? 파일도 지워집니다.',
  manuscriptOpenFailed: '원고를 열지 못함: {error}',
  manuscriptSaveFailed: '목차를 저장하지 못함: {error}',
  manuscriptRemoveFailed: '파일을 지우지 못함: {files}',
  manuscriptMissingFolder: '그 폴더가 이제 없습니다.',
  manuscriptSaveFirst: '지금 장을 저장하지 못해 그대로 둡니다.',
  manuscriptSnapshots: '스냅샷',
  manuscriptBack: '목차로',
  manuscriptSnapshotName: '이름 (선택)',
  manuscriptTakeSnapshot: '지금 글 남기기',
  manuscriptSnapshotEmpty: '이 장의 스냅샷이 아직 없습니다.',
  manuscriptSnapshotAuto: '자동',
  manuscriptSnapshotAutoNote: '자동 스냅샷은 최근 10개만 남깁니다.',
  manuscriptCompare: '비교',
  manuscriptRestore: '되돌리기',
  manuscriptRestoreAsk: '"{name}" 판으로 되돌릴까요? 지금 글은 자동 스냅샷으로 남깁니다.',
  manuscriptDeleteSnapshotAsk: '이 스냅샷을 지울까요?',
  manuscriptDiffTitle: '스냅샷 → 지금 글',
  manuscriptSnapshotFailed: '스냅샷 파일을 읽거나 쓰지 못함: {error}',
  manuscriptPickChapter: '장을 먼저 고르세요.',
  manuscriptCorkboard: '코르크보드',
  manuscriptSynopsis: '줄거리',
  manuscriptChars: '{n}자',
  manuscriptCharsOf: '{n} / {target}자',
  manuscriptTarget: '목표',
  manuscriptTotal: '원고 {n}자',
  manuscriptTotalGoal: '원고 {n} / {target}자 ({pct}%)',
  manuscriptSetGoal: '목표 정하기',
  manuscriptGoalPlaceholder: '목표 글자 수',
  manuscriptNoChapters: '이 부에는 장이 없습니다.',
  manuscriptUngrouped: '부 밖',
  manuscriptCloseBoard: '코르크보드 닫기',
}

export function manuscriptText(
  lang: string,
  key: ManuscriptStringKey,
  params?: Record<string, string | number>,
): string {
  const table: Record<ManuscriptStringKey, string> = lang === 'ko' ? ko : en
  let text = table[key]
  for (const [name, value] of Object.entries(params ?? {})) {
    text = text.split(`{${name}}`).join(String(value))
  }
  return text
}

export function useManuscriptText(): (
  key: ManuscriptStringKey,
  params?: Record<string, string | number>,
) => string {
  const { lang } = useI18n()
  return (key, params) => manuscriptText(lang, key, params)
}
