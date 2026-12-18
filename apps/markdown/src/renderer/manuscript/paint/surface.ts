// wordpad2 fork: ported from wordpad src/paint (same author)
import { floodFill, hexToRgba, rgbaToHex, toCanvasPoint } from './fill'
import { LINE_HEIGHT, TEXT_FONT, textLines, type Rect } from './region'

export type Tool =
  | 'pencil'
  | 'brush'
  | 'eraser'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'fill'
  | 'picker'
  | 'select'
  | 'text'
export type Point = { x: number; y: number }

const HISTORY = 30
export const MAX_SIDE = 4000
export const MIN_SIDE = 16

/**
 * 캔버스 하나에 그리는 일 (도구, 색, 굵기, 되돌리기). 화면 틀(React·NodeView)과 상관없다.
 * 바뀔 때마다 onChange — 도구 막대를 다시 그리고 자동 저장을 잡는다 (drawn = 그림이 바뀜).
 */
export class PaintSurface {
  tool: Tool = 'pencil'
  size = 3
  color = '#000000'
  fontSize = 24
  private undoStack: ImageData[] = []
  private redoStack: ImageData[] = []
  private drag: { start: Point; last: Point; base: ImageData } | null = null

  constructor(
    readonly canvas: HTMLCanvasElement,
    private onChange: (drawn: boolean) => void,
  ) {}

  get ctx(): CanvasRenderingContext2D {
    const g = this.canvas.getContext('2d', { willReadFrequently: true })
    if (!g) throw new Error('캔버스를 쓸 수 없습니다')
    return g
  }
  get canUndo() {
    return this.undoStack.length > 0
  }
  get canRedo() {
    return this.redoStack.length > 0
  }

  set(patch: Partial<Pick<PaintSurface, 'tool' | 'size' | 'color' | 'fontSize'>>) {
    Object.assign(this, patch)
    this.onChange(false)
  }

  private snapshot(): ImageData {
    return this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height)
  }
  /** 바꾸기 전에 부른다 */
  remember() {
    this.undoStack = [...this.undoStack.slice(-(HISTORY - 1)), this.snapshot()]
    this.redoStack = []
  }
  private restore(img: ImageData) {
    this.canvas.width = img.width
    this.canvas.height = img.height
    this.ctx.putImageData(img, 0, 0)
  }
  undo() {
    const prev = this.undoStack.pop()
    if (!prev) return
    this.redoStack.push(this.snapshot())
    this.restore(prev)
    this.onChange(true)
  }
  redo() {
    const next = this.redoStack.pop()
    if (!next) return
    this.undoStack.push(this.snapshot())
    this.restore(next)
    this.onChange(true)
  }

  /** 흰 바탕 w×h로 시작 (기록 지움) */
  blank(w: number, h: number) {
    this.canvas.width = w
    this.canvas.height = h
    const g = this.ctx
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, w, h)
    this.undoStack = []
    this.redoStack = []
  }
  /** 그림으로 시작 (기록 지움) */
  load(img: CanvasImageSource & { width: number; height: number }) {
    this.blank(img.width, img.height)
    this.ctx.drawImage(img, 0, 0)
  }

  /** 캔버스 크기 바꾸기: 그림은 왼쪽 위에 그대로, 늘어난 곳은 흰색 */
  resize(w: number, h: number) {
    const W = Math.max(MIN_SIDE, Math.min(MAX_SIDE, Math.round(w)))
    const H = Math.max(MIN_SIDE, Math.min(MAX_SIDE, Math.round(h)))
    if (W === this.canvas.width && H === this.canvas.height) return
    this.remember()
    const old = this.snapshot()
    this.canvas.width = W
    this.canvas.height = H
    const g = this.ctx
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, W, H)
    g.putImageData(old, 0, 0)
    this.onChange(true)
  }

  /** 붙인 그림을 그 자리·크기로 찍는다 */
  stamp(img: CanvasImageSource, x: number, y: number, w: number, h: number) {
    this.remember()
    this.ctx.drawImage(img, x, y, w, h)
    this.onChange(true)
  }

  /** 고른 영역을 새 캔버스로 복사 */
  region(r: Rect): HTMLCanvasElement {
    const c = Object.assign(document.createElement('canvas'), { width: r.w, height: r.h })
    c.getContext('2d')!.putImageData(this.ctx.getImageData(r.x, r.y, r.w, r.h), 0, 0)
    return c
  }
  /** 고른 영역을 흰색으로 */
  clear(r: Rect) {
    this.remember()
    const g = this.ctx
    g.fillStyle = '#ffffff'
    g.fillRect(r.x, r.y, r.w, r.h)
    this.onChange(true)
  }
  /** 고른 영역만 남기고 캔버스를 그 크기로 */
  crop(r: Rect) {
    this.remember()
    const img = this.ctx.getImageData(r.x, r.y, r.w, r.h)
    this.canvas.width = r.w
    this.canvas.height = r.h
    this.ctx.putImageData(img, 0, 0)
    this.onChange(true)
  }
  /** 글자를 at(왼쪽 위)부터 지금 색·글자 크기로 그린다. 빈 글이면 아무것도 안 함 */
  text(s: string, at: Point) {
    const lines = textLines(s)
    if (!lines.length) return
    this.remember()
    const g = this.ctx
    g.fillStyle = this.color
    g.font = `${this.fontSize}px ${TEXT_FONT}`
    g.textBaseline = 'top'
    lines.forEach((l, i) => g.fillText(l, at.x, at.y + i * this.fontSize * LINE_HEIGHT))
    this.onChange(true)
  }

  /** 화면 좌표 → 캔버스 픽셀 (캔버스 안으로 자름) */
  point(clientX: number, clientY: number): Point {
    const c = this.canvas
    const p = toCanvasPoint(clientX, clientY, c.getBoundingClientRect(), c)
    return {
      x: Math.min(Math.max(p.x, 0), c.width - 1),
      y: Math.min(Math.max(p.y, 0), c.height - 1),
    }
  }

  private pen(g: CanvasRenderingContext2D) {
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.strokeStyle = this.tool === 'eraser' ? '#ffffff' : this.color
    g.lineWidth =
      this.tool === 'brush'
        ? this.size * 2
        : this.tool === 'pencil'
          ? Math.max(1, Math.ceil(this.size / 3))
          : this.size
  }
  private freehand() {
    return this.tool === 'pencil' || this.tool === 'brush' || this.tool === 'eraser'
  }
  private shape(g: CanvasRenderingContext2D, a: Point, b: Point) {
    g.beginPath()
    if (this.tool === 'line') {
      g.moveTo(a.x, a.y)
      g.lineTo(b.x, b.y)
    } else if (this.tool === 'rect') {
      g.rect(a.x, a.y, b.x - a.x, b.y - a.y)
    } else {
      g.ellipse(
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
        Math.abs(b.x - a.x) / 2,
        Math.abs(b.y - a.y) / 2,
        0,
        0,
        Math.PI * 2,
      )
    }
    g.stroke()
  }

  down(at: Point) {
    if (this.tool === 'select' || this.tool === 'text') return // 그림판 틀(assetImage)이 맡는다
    const g = this.ctx
    if (this.tool === 'picker') {
      this.color = rgbaToHex(g.getImageData(at.x, at.y, 1, 1).data)
      this.tool = 'pencil'
      this.onChange(false)
      return
    }
    this.remember()
    if (this.tool === 'fill') {
      const img = this.snapshot()
      floodFill(img, at.x, at.y, hexToRgba(this.color))
      g.putImageData(img, 0, 0)
      this.onChange(true)
      return
    }
    this.drag = { start: at, last: at, base: this.snapshot() }
    this.pen(g)
    if (this.freehand()) {
      g.beginPath()
      g.moveTo(at.x, at.y)
      g.lineTo(at.x + 0.01, at.y)
      g.stroke()
    }
  }
  move(at: Point) {
    const d = this.drag
    if (!d) return
    const g = this.ctx
    this.pen(g)
    if (this.freehand()) {
      g.beginPath()
      g.moveTo(d.last.x, d.last.y)
      g.lineTo(at.x, at.y)
      g.stroke()
      d.last = at
    } else {
      g.putImageData(d.base, 0, 0) // 모양은 처음 그림 위에 다시 그려 미리 보인다
      this.shape(g, d.start, at)
    }
  }
  up() {
    if (!this.drag) return
    this.drag = null
    this.onChange(true)
  }

  toBlob(type = 'image/png'): Promise<Blob | null> {
    return new Promise((r) => this.canvas.toBlob(r, type, 0.92))
  }
}

export const TOOLS: { id: Tool; label: string; title: string }[] = [
  { id: 'pencil', label: '✏', title: '연필' },
  { id: 'brush', label: '🖌', title: '붓' },
  { id: 'eraser', label: '⌫', title: '지우개' },
  { id: 'line', label: '╱', title: '직선' },
  { id: 'rect', label: '▭', title: '사각형' },
  { id: 'ellipse', label: '◯', title: '타원' },
  { id: 'fill', label: '🪣', title: '채우기' },
  { id: 'picker', label: '💧', title: '색 고르기 (스포이드)' },
  { id: 'text', label: 'A', title: '글자' },
  { id: 'select', label: '⬚', title: '영역 선택' },
]
export const SIZES = [1, 3, 6, 10, 16, 24]
// prettier-ignore
export const PALETTE = [
  "#000000", "#7f7f7f", "#880015", "#ed1c24", "#ff7f27", "#fff200", "#22b14c", "#00a2e8", "#3f48cc", "#a349a4",
  "#ffffff", "#c3c3c3", "#b97a57", "#ffaec9", "#ffc90e", "#efe4b0", "#b5e61d", "#99d9ea", "#7092be", "#c8bfe7",
]
