// wordpad2 fork: ported from wordpad src/domain/assets.ts (same author); the picture-name syntax is in imageAlt.ts
import { z } from 'zod'

/**
 * 그림 에셋: 원고 폴더 assets/ 안의 그림 파일과 그 목록(assets.json).
 * 장 안에서는 Markdown 그림 `![이름|폭](assets/파일)` 으로 가리킨다 (Obsidian과 같은 "|폭" 표기).
 */
export type AssetKind = 'png' | 'jpg' | 'gif' | 'webp'
/** kind "drawing" = 장 안 그림판 그림 (에셋 목록에는 안 보임). 없으면 붙여넣은 그림 */
export type Asset = {
  id: string
  name: string
  file: string
  width: number
  height: number
  kind?: 'drawing'
}
export type AssetList = { assets: Asset[] }

export const ASSETS_FILE = 'assets.json'
const FORMAT = 'wordpad-assets/1'
export const emptyAssets: AssetList = { assets: [] }

const MIME: Record<AssetKind, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
}

const schema = z.object({
  format: z.literal(FORMAT),
  assets: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      file: z.string().regex(/^assets\/[A-Za-z0-9_-]+\.(png|jpg|gif|webp)$/),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      kind: z.literal('drawing').optional(),
    }),
  ),
})

export type ParsedAssets = { ok: true; list: AssetList } | { ok: false; error: string }

/** 없으면 빈 목록. 망가졌으면 오류 — 그때는 덮어쓰지 않는다. */
export function parseAssets(text: string | null): ParsedAssets {
  if (text === null) return { ok: true, list: emptyAssets }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { ok: false, error: `JSON이 아님: ${String(e)}` }
  }
  const r = schema.safeParse(raw)
  return r.success
    ? { ok: true, list: { assets: r.data.assets } }
    : {
        ok: false,
        error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      }
}

export function serializeAssets(l: AssetList): string {
  return JSON.stringify({ format: FORMAT, ...l }, null, 2) + '\n'
}

/** 붙여넣은 파일 종류 → 저장할 확장자. 모르는 종류면 null (그림판에서 PNG로 다시 저장해 넣는다). */
export function kindOfMime(mime: string): AssetKind | null {
  const hit = (Object.keys(MIME) as AssetKind[]).find((k) => MIME[k] === mime)
  return hit ?? null
}

export function mimeOfFile(file: string): string {
  const ext = file.slice(file.lastIndexOf('.') + 1)
  const hit = (Object.keys(MIME) as AssetKind[]).find((k) => k === ext)
  return hit ? MIME[hit] : 'application/octet-stream'
}

export function assetFileFor(id: string, kind: AssetKind): string {
  return `assets/${id}.${kind}`
}

/** 다음 이름 "그림 N"·"그림판 N" (지금 있는 가장 큰 N + 1). */
export function nextAssetName(l: AssetList, prefix = '그림'): string {
  let max = 0
  for (const a of l.assets) {
    if (!a.name.startsWith(`${prefix} `)) continue
    const n = a.name.slice(prefix.length + 1)
    if (/^\d+$/.test(n)) max = Math.max(max, Number(n))
  }
  return `${prefix} ${max + 1}`
}

/** 오른쪽 에셋 목록에 보일 것 (붙여넣은 그림만) */
export const listedAssets = (l: AssetList) => l.assets.filter((a) => a.kind !== 'drawing')

/**
 * 이 그림 파일을 가리키는 글의 수. 지우기 전에 본다.
 * 파일 경로가 글 어디에든 있으면 쓰는 것으로 본다: 그림, 제목의 wp-layers 기록(합친 그림의 원본), HTML <img>.
 */
export const assetUsage = (texts: readonly string[], file: string): number =>
  texts.filter((t) => t.includes(file)).length

/** 새 그림 파일의 id (옛 wordpad와 같은 12자) */
export const newAssetId = (): string => crypto.randomUUID().replace(/-/g, '').slice(0, 12)
