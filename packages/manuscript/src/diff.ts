/** 두 글의 차이 (스냅샷 비교). same = 그대로, del = 옛 글에만, add = 새 글에만. */
export type DiffPart = { kind: 'same' | 'add' | 'del'; text: string }

// 낱말 수 곱이 이보다 크면 줄 단위로 비교한다 (LCS 표가 너무 커지지 않게).
const MAX_CELLS = 4_000_000

/** 낱말 단위 비교. 공백도 토큰으로 두어 이어 붙이면 원래 글이 된다. */
export function diffWords(a: string, b: string): DiffPart[] {
  const words = (s: string) => s.split(/(\s+)/).filter((t) => t !== '')
  let ta = words(a)
  let tb = words(b)
  if (ta.length * tb.length > MAX_CELLS) {
    const lines = (s: string) => s.split(/(\n)/).filter((t) => t !== '')
    ta = lines(a)
    tb = lines(b)
  }
  return merge(lcsDiff(ta, tb))
}

function lcsDiff(a: string[], b: string[]): DiffPart[] {
  // 앞뒤 같은 부분은 표에서 뺀다 (보통 대부분이 같다)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const out: DiffPart[] = a.slice(0, start).map((text) => ({ kind: 'same', text }))
  const ma = a.slice(start, endA)
  const mb = b.slice(start, endB)
  const n = ma.length
  const m = mb.length
  if (n * m > MAX_CELLS) {
    // 줄 단위로도 너무 크면 통째로 삭제+추가
    out.push(
      ...ma.map((text): DiffPart => ({ kind: 'del', text })),
      ...mb.map((text): DiffPart => ({ kind: 'add', text })),
    )
  } else {
    // dp[i][j] = ma[i..]와 mb[j..]의 LCS 길이 (1차원 배열로)
    const w = m + 1
    const dp = new Uint32Array((n + 1) * w)
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i * w + j] =
          ma[i] === mb[j]
            ? (dp[(i + 1) * w + j + 1] ?? 0) + 1
            : Math.max(dp[(i + 1) * w + j] ?? 0, dp[i * w + j + 1] ?? 0)
      }
    }
    let i = 0
    let j = 0
    while (i < n && j < m) {
      if (ma[i] === mb[j]) {
        out.push({ kind: 'same', text: ma[i++] ?? '' })
        j++
      } else if ((dp[(i + 1) * w + j] ?? 0) >= (dp[i * w + j + 1] ?? 0))
        out.push({ kind: 'del', text: ma[i++] ?? '' })
      else out.push({ kind: 'add', text: mb[j++] ?? '' })
    }
    while (i < n) out.push({ kind: 'del', text: ma[i++] ?? '' })
    while (j < m) out.push({ kind: 'add', text: mb[j++] ?? '' })
  }
  out.push(...a.slice(endA).map((text): DiffPart => ({ kind: 'same', text })))
  return out
}

/** 같은 종류가 이어지면 합친다. 삭제·추가 사이의 공백 하나는 양쪽에 같이 있으면 same으로 남는다. */
function merge(parts: DiffPart[]): DiffPart[] {
  const out: DiffPart[] = []
  for (const p of parts) {
    const last = out.at(-1)
    if (last && last.kind === p.kind) last.text += p.text
    else out.push({ ...p })
  }
  return out
}
