import { z } from 'zod'
import type { NodeId } from './tree'

/** 장면의 그때 글 (Markdown). at = ISO 시각, name은 비어 있을 수 있음, auto = 되돌리기 전에 앱이 남긴 것. */
export type Snapshot = { id: string; at: string; name: string; text: string; auto?: boolean }

/** 자동 스냅샷은 최근 이만큼만 (되돌릴 때마다 쌓여 파일이 끝없이 커지지 않게). 이름 붙인 것은 지우지 않는다. */
export const MAX_AUTO = 10

const FORMAT = 'wordpad-snapshots/1'
const fileSchema = z.object({
  format: z.literal(FORMAT),
  items: z.array(
    z.object({
      id: z.string(),
      at: z.string(),
      name: z.string(),
      text: z.string(),
      auto: z.boolean().optional(),
    }),
  ),
})

/** 원고 폴더 안, 장면마다 파일 하나 (목록 명령 없이 읽고 쓰고, git에도 보인다). */
export const snapshotPath = (sceneId: NodeId): string => `snapshots/${sceneId}.json`

export type ParsedSnapshots = { ok: true; items: Snapshot[] } | { ok: false; error: string }

/** 없으면 빈 목록. 망가졌으면 오류 — 그때는 덮어쓰지 않는다. */
export function parseSnapshots(text: string | null): ParsedSnapshots {
  if (text === null) return { ok: true, items: [] }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { ok: false, error: `JSON이 아님: ${String(e)}` }
  }
  const r = fileSchema.safeParse(raw)
  return r.success
    ? { ok: true, items: r.data.items }
    : { ok: false, error: r.error.issues.map((i) => i.message).join('; ') }
}

export function serializeSnapshots(items: readonly Snapshot[]): string {
  return JSON.stringify({ format: FORMAT, items }, null, 2) + '\n'
}

/** 최근 것이 앞. 자동 스냅샷은 최근 MAX_AUTO개만 남긴다. */
export function addSnapshot(items: readonly Snapshot[], s: Snapshot): Snapshot[] {
  let autos = 0
  return [s, ...items].filter((x) => !x.auto || ++autos <= MAX_AUTO)
}
export const removeSnapshot = (items: readonly Snapshot[], id: string): Snapshot[] =>
  items.filter((s) => s.id !== id)
