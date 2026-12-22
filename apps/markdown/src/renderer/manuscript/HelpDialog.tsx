// wordpad2 fork: the manuscript's own help (F1), as in wordpad src/ui/HelpDialog.tsx. The app's
// manual asks for every topic in 22 languages; this one is Korean and English.
import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n/locale'
import { useManuscriptText } from './strings'

type Section = { title: string; lines: string[] }

const ko: Section[] = [
  {
    title: '원고',
    lines: [
      '원고는 폴더 하나입니다. 부 안에 장이 있고, 장마다 글 파일(.md)이 하나씩 있습니다.',
      '장을 누르면 열리고, 두 번 누르거나 F2를 누르면 이름을 고칩니다. 끌거나 Alt+↑/↓로 옮깁니다.',
      '쓰는 글은 저절로 저장됩니다. 스냅샷(시계 단추)은 지금 글을 남겨 두었다가 견주고 되돌립니다.',
      '코르크보드(격자 단추)에서는 장마다 줄거리와 글자 수 목표를 적습니다.',
    ],
  },
  {
    title: '찾기와 바꾸기',
    lines: [
      'Ctrl+F는 이 장에서, Ctrl+Shift+F는 모든 장에서 찾습니다.',
      '모두 바꾸면 닫힌 장의 앞 글은 스냅샷에 남고, 열린 장은 Ctrl+Z로 되돌립니다.',
      '바꾸기 묶음은 여러 바꾸기를 차례로 한 번에 합니다.',
    ],
  },
  {
    title: '글 도구 (아래 상태 줄)',
    lines: [
      '대소문자 바꾸기(Ctrl+Shift+K), 문단 정렬, 서식 복사와 브러시가 있습니다.',
      '서식 코드 보기(Alt+F3)는 커서가 있는 문단의 서식을 코드로 보여 줍니다. 코드를 누르면 그 서식이 빠집니다.',
      '글자 수를 누르면 낱말·문단 수와 200자 원고지 장수가 나옵니다.',
      '상용구와 자동 고침은 원고 창 위의 글쓰기 도구 단추에서 정합니다.',
      '변경 추적(Ctrl+Shift+E)은 넣은 글과 지운 글을 표시해 두고, 나중에 받아들이거나 되돌립니다.',
    ],
  },
  {
    title: '그림',
    lines: [
      '그림은 붙여넣거나 끌어다 놓습니다. 나란히 놓기, 줄여서 한 줄에, 앞 그림 안에 넣기를 고를 수 있습니다.',
      '그림판 단추는 빈 그림을 넣습니다. 넣은 그림은 눌러서 고른 뒤, 그림 위에 나오는 그림판 단추로 고칩니다.',
    ],
  },
  {
    title: '가져오기와 내보내기',
    lines: [
      'Word 파일을 가져오면 새 부가 되고, 제목마다 장으로 나뉩니다.',
      '원고 전체를 Word·PDF·한글 파일로 내보냅니다. 쪽 설정은 원고와 함께 저장됩니다.',
      '쪽 수 맞추기는 여백·글자 크기·줄 간격을 바꿔 원하는 쪽 수에 맞춥니다.',
    ],
  },
  {
    title: '화면',
    lines: ['F11은 글만 보며 쓰는 집중 모드, F5는 읽기만 하는 발표 화면입니다. Esc로 끝냅니다.'],
  },
]

const en: Section[] = [
  {
    title: 'The manuscript',
    lines: [
      'A manuscript is one folder: parts hold chapters, and each chapter is a text file (.md).',
      'Click a chapter to open it; double-click it or press F2 to rename it. Drag it or press Alt+↑/↓ to move it.',
      'What you write is saved by itself. A snapshot (clock button) keeps the text as it is now, to compare and restore.',
      'The corkboard (grid button) holds a synopsis and a letter goal for each chapter.',
    ],
  },
  {
    title: 'Find and replace',
    lines: [
      'Ctrl+F searches this chapter, Ctrl+Shift+F all chapters.',
      'After replacing all, closed chapters keep their old text as a snapshot; use Ctrl+Z in the open one.',
      'A replace set runs several replacements one after the other.',
    ],
  },
  {
    title: 'Text tools (status bar)',
    lines: [
      'Letter case (Ctrl+Shift+K), sorting paragraphs, copying formatting and the brush.',
      "Formatting codes (Alt+F3) shows the cursor's paragraph with its codes. Click a code to take that formatting off.",
      'Click the letter count for words, paragraphs and 200-letter manuscript sheets.',
      'Snippets and autocorrect are set with the writing tools button above the outline.',
      'Change tracking (Ctrl+Shift+E) marks what you add and delete, to accept or reject later.',
    ],
  },
  {
    title: 'Pictures',
    lines: [
      'Paste pictures or drop them in. They can stand side by side, shrink to one row, or go inside the picture before.',
      'The drawing button puts in an empty picture. To edit a picture, click it and use the drawing button that appears over it.',
    ],
  },
  {
    title: 'Import and export',
    lines: [
      'A Word file becomes a new part, cut into chapters at its headings.',
      'The whole manuscript is exported as Word, PDF or Hangul. The page setup is kept with it.',
      'Make it fit changes margins, letter size and line spacing to reach the number of pages you ask for.',
    ],
  },
  {
    title: 'The screen',
    lines: ['F11 is a focus mode with only the text; F5 is a show for reading. Esc ends both.'],
  },
]

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const tx = useManuscriptText()
  const { lang } = useI18n()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog ref={ref} className="wp-wt wp-help" aria-labelledby="wp-help-title" onClose={onClose}>
      <h2 id="wp-help-title" className="wp-wt-title">
        {tx('manuscriptHelp')}
      </h2>
      <div className="wp-wt-body">
        {(lang === 'ko' ? ko : en).map((section) => (
          <section key={section.title}>
            <h3 className="wp-wt-h">{section.title}</h3>
            <ul>
              {section.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="wp-wt-foot">
        <button type="button" className="wp-wt-btn" onClick={() => ref.current?.close()}>
          {tx('manuscriptCountClose')}
        </button>
      </div>
    </dialog>
  )
}
