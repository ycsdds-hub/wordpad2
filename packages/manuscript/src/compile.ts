// wordpad2 fork: ported from wordpad src/domain/compile.ts
import type { NodeId, TreeNode } from './tree'

/** 원고 하나로 모은 모양 (내보내기 형식과 상관없음). */
export type CompiledBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string } // 폴더 제목, 깊이 = 단계 (3단계까지)
  | { kind: 'sceneTitle'; text: string }
  | { kind: 'scene'; markdown: string }
  | { kind: 'separator' } // 같은 폴더 안 장면 사이

export type CompileOptions = { sceneTitles: boolean; separators: boolean }

/** 목차 순서대로 모은다. texts = 장면 id → 지금 글(Markdown). */
export function compile(
  tree: readonly TreeNode[],
  texts: ReadonlyMap<NodeId, string>,
  o: CompileOptions,
): CompiledBlock[] {
  const out: CompiledBlock[] = []
  const walk = (nodes: readonly TreeNode[], depth: number) => {
    let prevScene = false // 바로 앞이 같은 폴더의 장면이었나
    for (const n of nodes) {
      if (n.kind === 'folder') {
        const level = depth === 0 ? 1 : depth === 1 ? 2 : 3
        out.push({ kind: 'heading', level, text: n.title })
        walk(n.children, depth + 1)
        prevScene = false
      } else {
        if (prevScene && o.separators) out.push({ kind: 'separator' })
        if (o.sceneTitles) out.push({ kind: 'sceneTitle', text: n.title })
        out.push({ kind: 'scene', markdown: texts.get(n.id) ?? '' })
        prevScene = true
      }
    }
  }
  walk(tree, 0)
  return out
}

/** 원고 제목 → 파일 이름. Windows가 거부하는 글자는 _, 예약 이름(CON 등)은 뒤에 _. */
export function safeFileName(title: string): string {
  const s = title
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, '_')
    .trim()
    .replace(/[. ]+$/, '')
  if (!s) return '원고'
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s) ? `${s}_` : s
}
