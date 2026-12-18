// wordpad2 fork: ported from wordpad src/paint (same author)
/** 그림판 계산 (화면 없이 시험할 수 있는 것들). */

export type RGBA = [number, number, number, number]

/** "#rrggbb" → RGBA (불투명) */
export function hexToRgba(hex: string): RGBA {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  const n = m ? parseInt(m[1] ?? '000000', 16) : 0
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255]
}

export function rgbaToHex([r, g, b]: RGBA | Uint8ClampedArray): string {
  return `#${[r, g, b].map((v) => (v ?? 0).toString(16).padStart(2, '0')).join('')}`
}

/**
 * 채우기(페인트 통): (x, y)와 같은 색으로 이어진 칸을 color로 칠한다. 칠한 칸 수.
 * tolerance = 색 차이 허용 (안티에일리어싱 가장자리를 함께 칠하려고 조금 준다).
 */
export function floodFill(
  img: { data: Uint8ClampedArray; width: number; height: number },
  x: number,
  y: number,
  color: RGBA,
  tolerance = 32,
): number {
  const { data, width, height } = img
  if (x < 0 || y < 0 || x >= width || y >= height) return 0
  const at = (y * width + x) * 4
  const target: RGBA = [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0, data[at + 3] ?? 0]
  if (target.every((v, i) => v === color[i])) return 0
  const same = (i: number) =>
    Math.abs((data[i] ?? 0) - target[0]) <= tolerance &&
    Math.abs((data[i + 1] ?? 0) - target[1]) <= tolerance &&
    Math.abs((data[i + 2] ?? 0) - target[2]) <= tolerance &&
    Math.abs((data[i + 3] ?? 0) - target[3]) <= tolerance
  const seen = new Uint8Array(width * height)
  const stack = [x, y]
  let n = 0
  while (stack.length) {
    const py = stack.pop() ?? 0
    const px = stack.pop() ?? 0
    // 한 줄에서 왼쪽 끝을 찾고 오른쪽으로 칠하며 위아래 줄을 쌓는다 (스캔라인)
    let lx = px
    while (lx > 0 && !seen[py * width + lx - 1] && same((py * width + lx - 1) * 4)) lx--
    let up = false
    let down = false
    for (let cx = lx; cx < width; cx++) {
      const k = py * width + cx
      if (seen[k] || !same(k * 4)) break
      seen[k] = 1
      data.set(color, k * 4)
      n++
      for (const [ny, flag] of [
        [py - 1, 'up'],
        [py + 1, 'down'],
      ] as const) {
        if (ny < 0 || ny >= height) continue
        const nk = ny * width + cx
        const ok = !seen[nk] && same(nk * 4)
        const was = flag === 'up' ? up : down
        if (ok && !was) stack.push(cx, ny)
        if (flag === 'up') up = ok
        else down = ok
      }
    }
  }
  return n
}

/** 화면 크기로 보이는 캔버스의 누른 자리 → 캔버스 픽셀 자리 */
export function toCanvasPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  size: { width: number; height: number },
) {
  return {
    x: Math.round(((clientX - rect.left) / rect.width) * size.width),
    y: Math.round(((clientY - rect.top) / rect.height) * size.height),
  }
}
