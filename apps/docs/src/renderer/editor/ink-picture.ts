/**
 * wordpad2 fork: a drawing of the Draw tab as a picture of the document, so that it takes the text
 * layouts pictures have. The strokes travel inside the PNG (chunk `wpIk`), which lets the picture be
 * turned back into live strokes, also after the file was saved.
 */
import { INK_CHUNK, base64Of, bytesOf, chunkOf } from '@genoffice/electron-utils/sheet-picture'
import { crc32 } from '../odt-label-docx'
import {
  HIGHLIGHTER_ALPHA,
  nextInkId,
  strokeBounds,
  type InkAnnotation,
  type InkBounds,
  type InkPoint,
} from './ink'

/** a stroke or restored image, placed from the drawing's own top-left corner */
export type InkItem = Pick<InkAnnotation, 'stroke' | 'image'>

export interface InkDrawing {
  /** px at 100% zoom, before the picture was resized */
  width: number
  height: number
  items: InkItem[]
}

/** strokes closer than this are one drawing for a click */
const CLUSTER_GAP = 12

/** the item's box, from its anchor's corner */
export function inkBounds(item: InkItem): InkBounds {
  if (item.stroke) return strokeBounds(item.stroke)
  const image = item.image
  if (!image) return { x: 0, y: 0, w: 0, h: 0 }
  return { x: image.offsetXPx, y: image.offsetYPx, w: image.widthPx, h: image.heightPx }
}

export function unionBounds(boxes: InkBounds[]): InkBounds {
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  return {
    x,
    y,
    w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
    h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
  }
}

export const boxesTouch = (a: InkBounds, b: InkBounds, gap = 0): boolean =>
  a.x <= b.x + b.w + gap &&
  b.x <= a.x + a.w + gap &&
  a.y <= b.y + b.h + gap &&
  b.y <= a.y + a.h + gap

/** `start` and every box reached from it over small gaps: the drawing a click means */
export function clusterOf(boxes: Map<string, InkBounds>, start: string): string[] {
  const found = new Set([start])
  // a Set visits what is added while it is walked
  for (const id of found) {
    for (const [other, box] of boxes)
      if (!found.has(other) && boxesTouch(boxes.get(id)!, box, CLUSTER_GAP)) found.add(other)
  }
  return [...found]
}

/** moved by (dx, dy), then scaled about the origin */
export function placeItem(item: InkItem, dx: number, dy: number, sx = 1, sy = 1): InkItem {
  const { stroke, image } = item
  if (stroke) {
    const place = (p: InkPoint): InkPoint => ({ x: (p.x + dx) * sx, y: (p.y + dy) * sy })
    return {
      stroke: {
        ...stroke,
        width: stroke.width * Math.sqrt(sx * sy),
        points: stroke.points.map(place),
      },
    }
  }
  if (!image) return {}
  return {
    image: {
      ...image,
      offsetXPx: (image.offsetXPx + dx) * sx,
      offsetYPx: (image.offsetYPx + dy) * sy,
      widthPx: image.widthPx * sx,
      heightPx: image.heightPx * sy,
    },
  }
}

export const annotationOf = (item: InkItem, anchorIndex: number): InkAnnotation => ({
  id: nextInkId(),
  anchorIndex,
  ...item,
})

/** `png` with the drawing's strokes in a chunk of its own before the end of the file */
export function putDrawing(png: Uint8Array, drawing: InkDrawing): Uint8Array {
  // the id keeps two equal drawings apart, so undo knows which one came or went
  const json = JSON.stringify({ v: 1, id: nextInkId(), ...drawing }, (key, value) =>
    (key === 'x' || key === 'y') && typeof value === 'number' ? Math.round(value * 10) / 10 : value,
  )
  const data = new TextEncoder().encode(json)
  const chunk = new Uint8Array(12 + data.length)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) chunk[4 + i] = INK_CHUNK.charCodeAt(i)
  chunk.set(data, 8)
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)))
  // IEND, always the last chunk, is 12 bytes
  const out = new Uint8Array(png.length + chunk.length)
  out.set(png.subarray(0, -12))
  out.set(chunk, png.length - 12)
  out.set(png.subarray(-12), png.length - 12 + chunk.length)
  return out
}

const num = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const size = (value: unknown): value is number => num(value) && value > 0

/** the file is not ours to trust: anything that is not a drawing is left out */
function itemFrom(raw: InkItem | null): InkItem | null {
  const { stroke, image } = raw ?? {}
  if (stroke) {
    const ok =
      (stroke.tool === 'pen' || stroke.tool === 'highlighter') &&
      /^[0-9A-Fa-f]{6}$/.test(String(stroke.color)) &&
      size(stroke.width) &&
      Array.isArray(stroke.points) &&
      stroke.points.length > 0 &&
      stroke.points.every((p) => num(p?.x) && num(p?.y))
    if (!ok) return null
    const { tool, color, width, points } = stroke
    return { stroke: { tool, color, width, points: points.map(({ x, y }) => ({ x, y })) } }
  }
  if (!image) return null
  const { dataUrl, offsetXPx, offsetYPx, widthPx, heightPx } = image
  const ok =
    /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(String(dataUrl)) &&
    num(offsetXPx) &&
    num(offsetYPx) &&
    size(widthPx) &&
    size(heightPx)
  return ok ? { image: { dataUrl, offsetXPx, offsetYPx, widthPx, heightPx } } : null
}

export function drawingFrom(chunk: Uint8Array | null): InkDrawing | null {
  if (!chunk) return null
  try {
    const raw = JSON.parse(new TextDecoder().decode(chunk)) as InkDrawing & { v: number }
    if (raw.v !== 1 || !size(raw.width) || !size(raw.height) || !Array.isArray(raw.items))
      return null
    const items = raw.items.map(itemFrom).filter((item) => item !== null)
    return items.length > 0 ? { width: raw.width, height: raw.height, items } : null
  } catch {
    return null
  }
}

/** the drawing a document picture carries; null for any other picture */
export async function drawingOfPicture(url: string): Promise<InkDrawing | null> {
  const data = /^data:image\/png;base64,(.+)$/s.exec(url)
  if (data) return drawingFrom(chunkOf(bytesOf(data[1]!), INK_CHUNK))
  if (!url || url.startsWith('data:')) return null
  return drawingFrom(await window.desktop.inkPicture(url))
}

/** the drawing as a transparent PNG that carries its strokes, base64 */
export async function renderDrawing(drawing: InkDrawing): Promise<string> {
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(drawing.width * scale))
  canvas.height = Math.max(1, Math.ceil(drawing.height * scale))
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const { stroke, image } of drawing.items) {
    if (stroke) {
      ctx.globalAlpha = stroke.tool === 'highlighter' ? HIGHLIGHTER_ALPHA : 1
      ctx.strokeStyle = `#${stroke.color}`
      ctx.lineWidth = stroke.width
      ctx.beginPath()
      stroke.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
      if (stroke.points.length === 1) ctx.lineTo(stroke.points[0]!.x + 0.01, stroke.points[0]!.y)
      ctx.stroke()
    } else if (image) {
      const img = new Image()
      img.src = image.dataUrl
      await img.decode()
      ctx.globalAlpha = 1
      ctx.drawImage(img, image.offsetXPx, image.offsetYPx, image.widthPx, image.heightPx)
    }
  }
  const png = bytesOf(canvas.toDataURL('image/png').split(',')[1]!)
  return base64Of(putDrawing(png, drawing))
}
