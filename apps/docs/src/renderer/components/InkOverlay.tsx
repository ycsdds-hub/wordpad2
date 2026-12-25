import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  HIGHLIGHTER_ALPHA,
  nextInkId,
  strokeHitTest,
  strokePathD,
  type InkAnnotation,
  type InkPoint,
  type InkStroke,
  type InkTool,
} from '../editor/ink'
import {
  annotationOf,
  boxesTouch,
  clusterOf,
  inkBounds,
  placeItem,
  unionBounds,
} from '../editor/ink-picture'

/**
 * Transparent drawing layer covering the page (pen/highlighter/eraser). Lives inside
 * .page-wrap, which is inside the zoomed .doc-zoom container — pointer
 * coordinates are divided by the zoom factor so stroke geometry is stored at
 * 100% zoom, matching the engine's EMU offsets on save.
 *
 * Finished strokes are anchored to the nearest body paragraph (data-idx) and
 * stored relative to its top-left corner, so they follow the paragraph when
 * content above reflows.
 */

interface InkOverlayProps {
  tool: InkTool
  /** hex without '#' */
  color: string
  width: number
  zoom: number
  annotations: InkAnnotation[]
  onAdd: (annotation: InkAnnotation) => void
  onRemove: (ids: string[]) => void
  /** wordpad2 fork: ids chosen with the pick tool */
  picked: string[]
  onPick: (ids: string[]) => void
  /** the pick tool clicked where nothing is drawn */
  onPickMiss: (clientX: number, clientY: number) => void
  /** the same annotations by id, moved */
  onChange: (changed: InkAnnotation[]) => void
}

/** overlay-relative top-left of every anchored paragraph, at 100% zoom */
export type AnchorPositions = Map<number, InkPoint>

const ERASER_RADIUS = 6

export function measureAnchors(overlay: HTMLElement, zoomFactor: number): AnchorPositions {
  const positions: AnchorPositions = new Map()
  const base = overlay.getBoundingClientRect()
  const blocks = overlay.parentElement?.querySelectorAll<HTMLElement>('.ProseMirror > [data-idx]')
  for (const el of blocks ? Array.from(blocks) : []) {
    const idx = parseInt(el.dataset.idx ?? '', 10)
    if (!Number.isFinite(idx)) continue
    const rect = el.getBoundingClientRect()
    positions.set(idx, {
      x: (rect.left - base.left) / zoomFactor,
      y: (rect.top - base.top) / zoomFactor,
    })
  }
  return positions
}

/** anchor for a stroke: the paragraph whose top is closest above its first point */
export function pickAnchor(positions: AnchorPositions, start: InkPoint): number | null {
  let best: number | null = null
  let bestTop = -Infinity
  for (const [idx, pos] of positions) {
    if (pos.y <= start.y && pos.y > bestTop) {
      bestTop = pos.y
      best = idx
    }
  }
  if (best !== null) return best
  // stroke above every paragraph: fall back to the topmost one
  let top = Infinity
  for (const [idx, pos] of positions) {
    if (pos.y < top) {
      top = pos.y
      best = idx
    }
  }
  return best
}

export function InkOverlay({
  tool,
  color,
  width,
  zoom,
  annotations,
  onAdd,
  onRemove,
  picked,
  onPick,
  onPickMiss,
  onChange,
}: InkOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const [anchors, setAnchors] = useState<AnchorPositions>(new Map())
  const [livePoints, setLivePoints] = useState<InkPoint[] | null>(null)
  const drawingRef = useRef<InkPoint[] | null>(null)
  const erasedRef = useRef<Set<string>>(new Set())

  /** wordpad2 fork: a running drag of the pick tool, over empty paper (a box) or over the chosen ink (a move) */
  const [drag, setDrag] = useState<{ from: InkPoint; to: InkPoint; box: boolean } | null>(null)

  const zoomFactor = zoom / 100
  const drawing = tool === 'pen' || tool === 'highlighter'

  const remeasure = useCallback(() => {
    const overlay = overlayRef.current
    if (overlay) setAnchors(measureAnchors(overlay, zoomFactor))
  }, [zoomFactor])

  // paragraph positions shift on every edit/zoom/resize; observe the page and
  // re-measure so anchored strokes stay glued to their paragraphs
  useEffect(() => {
    remeasure()
    const page = overlayRef.current?.parentElement
    if (!page) return
    const observer = new ResizeObserver(remeasure)
    observer.observe(page)
    const mutations = new MutationObserver(remeasure)
    mutations.observe(page, { childList: true, subtree: true, characterData: true })
    return () => {
      observer.disconnect()
      mutations.disconnect()
    }
  }, [remeasure, annotations])

  const localPoint = (e: ReactPointerEvent): InkPoint => {
    const rect = overlayRef.current!.getBoundingClientRect()
    return { x: (e.clientX - rect.left) / zoomFactor, y: (e.clientY - rect.top) / zoomFactor }
  }

  const eraseAt = useCallback(
    (point: InkPoint) => {
      const hits: string[] = []
      for (const ann of annotations) {
        if (erasedRef.current.has(ann.id)) continue
        const pos = anchors.get(ann.anchorIndex)
        if (!pos) continue
        const rel = { x: point.x - pos.x, y: point.y - pos.y }
        if (ann.stroke) {
          if (strokeHitTest(ann.stroke, rel, ERASER_RADIUS)) hits.push(ann.id)
        } else if (ann.image) {
          const { offsetXPx: x, offsetYPx: y, widthPx: w, heightPx: h } = ann.image
          if (rel.x >= x && rel.x <= x + w && rel.y >= y && rel.y <= y + h) hits.push(ann.id)
        }
      }
      if (hits.length > 0) {
        for (const id of hits) erasedRef.current.add(id)
        onRemove(hits)
      }
    },
    [annotations, anchors, onRemove],
  )

  // wordpad2 fork: where every annotation is on the overlay
  const boxes = new Map(
    annotations.flatMap((ann) => {
      const pos = anchors.get(ann.anchorIndex)
      return pos ? [[ann.id, inkBounds(placeItem(ann, pos.x, pos.y))] as const] : []
    }),
  )
  const pickedBoxes = picked.flatMap((id) => boxes.get(id) ?? [])
  const pickedBox = pickedBoxes.length > 0 ? unionBounds(pickedBoxes) : null
  const boxOf = (a: InkPoint, b: InkPoint) =>
    unionBounds([
      { ...a, w: 0, h: 0 },
      { ...b, w: 0, h: 0 },
    ])
  const shift =
    drag && !drag.box ? { x: drag.to.x - drag.from.x, y: drag.to.y - drag.from.y } : { x: 0, y: 0 }

  const hitAt = (point: InkPoint): string | undefined =>
    [...annotations].reverse().find((ann) => {
      const pos = anchors.get(ann.anchorIndex)
      if (!pos) return false
      if (ann.stroke)
        return strokeHitTest(ann.stroke, { x: point.x - pos.x, y: point.y - pos.y }, ERASER_RADIUS)
      return boxesTouch(boxes.get(ann.id)!, { ...point, w: 0, h: 0 })
    })?.id

  const startPick = (point: InkPoint, add: boolean) => {
    const hit = hitAt(point)
    const inside = pickedBox !== null && boxesTouch(pickedBox, { ...point, w: 0, h: 0 })
    if (hit && !picked.includes(hit)) onPick([...(add ? picked : []), ...clusterOf(boxes, hit)])
    else if (!hit && !inside && !add) onPick([])
    setDrag({ from: point, to: point, box: !hit && !inside })
  }

  const endPick = (e: ReactPointerEvent) => {
    const add = e.shiftKey
    setDrag(null)
    if (!drag) return
    if (Math.hypot(drag.to.x - drag.from.x, drag.to.y - drag.from.y) < 2) {
      if (drag.box) onPickMiss(e.clientX, e.clientY)
      return
    }
    if (drag.box) {
      const area = boxOf(drag.from, drag.to)
      const inArea = [...boxes].filter(([, box]) => boxesTouch(area, box)).map(([id]) => id)
      onPick([...new Set([...(add ? picked : []), ...inArea])])
      return
    }
    // the moved ink holds on to the paragraph it is over now
    onChange(
      annotations
        .filter((ann) => picked.includes(ann.id) && boxes.has(ann.id))
        .map((ann) => {
          const pos = anchors.get(ann.anchorIndex)!
          const moved = placeItem(ann, pos.x + shift.x, pos.y + shift.y)
          const anchor = pickAnchor(anchors, inkBounds(moved)) ?? ann.anchorIndex
          const at = anchors.get(anchor)!
          return { ...annotationOf(placeItem(moved, -at.x, -at.y), anchor), id: ann.id }
        }),
    )
  }

  useEffect(() => {
    if (tool !== 'pick' || picked.length === 0) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      // a dialog or a field of its own keeps its keys
      if (target !== document.body && !target.closest('.ProseMirror, .ribbon')) return
      if (e.key === 'Delete' || e.key === 'Backspace') onRemove(picked)
      else if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onPick([])
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [tool, picked, onRemove, onPick])

  const onPointerDown = (e: ReactPointerEvent) => {
    if (tool === 'select' || e.button !== 0) return
    e.preventDefault()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    const point = localPoint(e)
    if (tool === 'pick') {
      startPick(point, e.shiftKey)
      return
    }
    if (tool === 'eraser') {
      erasedRef.current = new Set()
      drawingRef.current = [] // non-null marks "eraser drag active"
      eraseAt(point)
      return
    }
    drawingRef.current = [point]
    setLivePoints([point])
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    if (drag) setDrag({ ...drag, to: localPoint(e) })
    if (!drawingRef.current) return
    const point = localPoint(e)
    if (tool === 'eraser') {
      eraseAt(point)
      return
    }
    const points = drawingRef.current
    const last = points[points.length - 1]
    if (Math.hypot(point.x - last.x, point.y - last.y) < 0.8) return
    points.push(point)
    setLivePoints([...points])
  }

  const onPointerUp = (e: ReactPointerEvent) => {
    if (tool === 'pick') endPick(e)
    const points = drawingRef.current
    drawingRef.current = null
    if (tool !== 'pen' && tool !== 'highlighter') return
    setLivePoints(null)
    if (!points || points.length === 0) return
    const anchorIndex = pickAnchor(anchors, points[0])
    if (anchorIndex === null) return
    const pos = anchors.get(anchorIndex)!
    const stroke: InkStroke = {
      tool,
      color,
      width,
      points: points.map((p) => ({ x: p.x - pos.x, y: p.y - pos.y })),
    }
    onAdd({ id: nextInkId(), anchorIndex, stroke })
  }

  const strokeStyle = (s: InkStroke) => ({
    stroke: `#${s.color}`,
    strokeWidth: s.width,
    strokeOpacity: s.tool === 'highlighter' ? HIGHLIGHTER_ALPHA : 1,
    fill: 'none' as const,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  })

  return (
    <div
      ref={overlayRef}
      className={`ink-overlay ${tool !== 'select' ? `ink-active ink-tool-${tool}` : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => (drag ? setDrag(null) : onPointerUp(e))}
    >
      <svg className="ink-svg" aria-hidden>
        {annotations.map((ann) => {
          const at = anchors.get(ann.anchorIndex)
          if (!at) return null
          const pos = picked.includes(ann.id) ? { x: at.x + shift.x, y: at.y + shift.y } : at
          if (ann.stroke) {
            return (
              <path
                key={ann.id}
                d={strokePathD(ann.stroke.points)}
                transform={`translate(${pos.x} ${pos.y})`}
                {...strokeStyle(ann.stroke)}
              />
            )
          }
          if (ann.image?.dataUrl) {
            return (
              <image
                key={ann.id}
                href={ann.image.dataUrl}
                x={pos.x + ann.image.offsetXPx}
                y={pos.y + ann.image.offsetYPx}
                width={ann.image.widthPx}
                height={ann.image.heightPx}
              />
            )
          }
          return null
        })}
        {tool === 'pick' && pickedBox && (
          <rect
            className="ink-picked"
            x={pickedBox.x + shift.x}
            y={pickedBox.y + shift.y}
            width={pickedBox.w}
            height={pickedBox.h}
          />
        )}
        {drag?.box && (
          <rect
            className="ink-picking"
            x={Math.min(drag.from.x, drag.to.x)}
            y={Math.min(drag.from.y, drag.to.y)}
            width={Math.abs(drag.to.x - drag.from.x)}
            height={Math.abs(drag.to.y - drag.from.y)}
          />
        )}
        {livePoints && drawing && (
          <path
            d={strokePathD(livePoints)}
            {...strokeStyle({ tool, color, width, points: livePoints })}
          />
        )}
      </svg>
    </div>
  )
}
