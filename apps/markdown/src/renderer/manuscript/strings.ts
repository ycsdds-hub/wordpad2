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
  manuscriptCollapse: 'Collapse',
  manuscriptExpand: 'Expand',
  manuscriptRemoveChapter: 'Delete chapter "{title}"? Its file is deleted too.',
  manuscriptRemovePart: 'Delete part "{title}" and its {n} chapters? Their files are deleted too.',
  manuscriptOpenFailed: 'Could not open the manuscript: {error}',
  manuscriptSaveFailed: 'Could not save the outline: {error}',
  manuscriptRemoveFailed: 'Could not delete these files: {files}',
  manuscriptMissingFolder: 'That folder is no longer there.',
  manuscriptSaveFirst: 'The current chapter could not be saved, so it stays open.',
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
  manuscriptCollapse: '접기',
  manuscriptExpand: '펼치기',
  manuscriptRemoveChapter: '장 "{title}"을(를) 지울까요? 파일도 지워집니다.',
  manuscriptRemovePart: '부 "{title}"와 안의 장 {n}개를 지울까요? 파일도 지워집니다.',
  manuscriptOpenFailed: '원고를 열지 못함: {error}',
  manuscriptSaveFailed: '목차를 저장하지 못함: {error}',
  manuscriptRemoveFailed: '파일을 지우지 못함: {files}',
  manuscriptMissingFolder: '그 폴더가 이제 없습니다.',
  manuscriptSaveFirst: '지금 장을 저장하지 못해 그대로 둡니다.',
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
