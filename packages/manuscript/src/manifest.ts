import { z } from 'zod'
import { isNodeId, isRelPath, type NodeId, type RelPath, type TreeNode } from './tree'
import { parsePageSetup, type PageSetup } from './pageSetup'

export const MANIFEST_FILE = 'wordpad.json'

/** target = 원고 전체 목표 글자 수 (선택), pageSetup = 내보내기 쪽 설정 (선택, 없으면 기본값) */
export type Manifest = {
  format: 'wordpad/1'
  title: string
  tree: TreeNode[]
  target?: number
  pageSetup?: PageSetup
}

const nodeId = z
  .string()
  .refine(isNodeId, '잘못된 id')
  .transform((s) => s as NodeId)
const relPath = z
  .string()
  .refine(isRelPath, '잘못된 장면 경로')
  .transform((s) => s as RelPath)

const goal = z.number().int().positive()

const treeNode: z.ZodType<TreeNode, unknown> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('folder'),
      id: nodeId,
      title: z.string(),
      children: z.array(treeNode),
    }),
    z.object({
      kind: z.literal('scene'),
      id: nodeId,
      title: z.string(),
      file: relPath,
      synopsis: z.string().optional(),
      target: goal.optional(),
    }),
  ]),
)

const manifestSchema = z.object({
  format: z.literal('wordpad/1'),
  title: z.string(),
  tree: z.array(treeNode),
  target: goal.optional(),
  // 쪽 설정은 틀린 칸만 기본값으로 고쳐 읽는다 (원고를 못 여는 일이 없게)
  pageSetup: z
    .unknown()
    .optional()
    .transform((v) => (v === undefined ? undefined : parsePageSetup(v))),
})

export type ParseResult = { ok: true; manifest: Manifest } | { ok: false; error: string }

export function parseManifest(text: string): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { ok: false, error: `JSON이 아님: ${String(e)}` }
  }
  const r = manifestSchema.safeParse(raw)
  if (!r.success)
    return {
      ok: false,
      error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    }
  const ids = new Set<string>()
  const files = new Set<string>()
  const walk = (nodes: TreeNode[]): string | undefined => {
    for (const n of nodes) {
      if (ids.has(n.id)) return `id 중복: ${n.id}`
      ids.add(n.id)
      if (n.kind === 'scene') {
        if (files.has(n.file)) return `파일 중복: ${n.file}`
        files.add(n.file)
      } else {
        const err = walk(n.children)
        if (err) return err
      }
    }
    return undefined
  }
  const dup = walk(r.data.tree)
  if (dup) return { ok: false, error: dup }
  const { pageSetup, ...rest } = r.data
  return { ok: true, manifest: pageSetup ? { ...rest, pageSetup } : rest }
}

export function serializeManifest(m: Manifest): string {
  return JSON.stringify(m, null, 2) + '\n'
}
