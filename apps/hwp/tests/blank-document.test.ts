/**
 * The document a new HWP tab starts from (src/renderer/assets/blank.hwp, written by
 * scripts/make-blank.mjs): an A4 page holding one empty paragraph, which the engine opens
 * and writes like any other HWP.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import init, { HwpDocument } from '@rhwp/core'

const require = createRequire(import.meta.url)
const BLANK = join(__dirname, '..', 'src', 'renderer', 'assets', 'blank.hwp')

beforeAll(async () => {
  const wasm = join(dirname(require.resolve('@rhwp/core')), 'rhwp_bg.wasm')
  await init({ module_or_path: readFileSync(wasm) })
})

describe('the blank document', () => {
  it('is an HWP 5 file of one empty paragraph on one A4 page', () => {
    const bytes = readFileSync(BLANK)
    // the compound-file signature every HWP 5 document starts with
    expect([...bytes.subarray(0, 8)]).toEqual([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    const doc = new HwpDocument(bytes)
    expect(doc.getSectionCount()).toBe(1)
    expect(doc.getParagraphCount(0)).toBe(1)
    expect(doc.getParagraphLength(0, 0)).toBe(0)
    expect(doc.pageCount()).toBe(1)
    const page = JSON.parse(doc.getPageDef(0)) as { width: number; height: number }
    // A4 in HWPUNIT (1/7200 inch), as Hangul writes it: 210 × 297 mm
    expect(page.width).toBe(59528)
    expect(page.height).toBe(84186)
  })

  it('is what the engine makes for a blank document now', () => {
    const fresh = HwpDocument.createEmpty()
    fresh.createBlankDocument()
    const made = new HwpDocument(fresh.exportHwp())
    const bundled = new HwpDocument(readFileSync(BLANK))
    // run scripts/make-blank.mjs when an engine update changes the blank document
    expect(bundled.getPageDef(0)).toBe(made.getPageDef(0))
    // wordpad2 fork: all but the font (and the shape ids it renumbers), which the next test checks
    const styles = (doc: HwpDocument) =>
      (JSON.parse(doc.getStyleList()) as Record<string, unknown>[]).map(
        ({ charShapeId: _id, ...rest }) => rest,
      )
    expect(styles(bundled)).toEqual(styles(made))
    const looks = (doc: HwpDocument) => {
      const {
        fontFamily: _one,
        fontFamilies: _all,
        charShapeId: _id,
        ...rest
      } = JSON.parse(doc.getCharPropertiesAt(0, 0, 0))
      return rest
    }
    expect(looks(bundled)).toEqual(looks(made))
    expect(bundled.getParaPropertiesAt(0, 0)).toBe(made.getParaPropertiesAt(0, 0))
  })

  it('is in 맑은 고딕 in the text and in every style (wordpad2 fork)', () => {
    const doc = new HwpDocument(readFileSync(BLANK))
    expect(JSON.parse(doc.getCharPropertiesAt(0, 0, 0)).fontFamily).toBe('맑은 고딕')
    for (const { id, name } of JSON.parse(doc.getStyleList()) as { id: number; name: string }[]) {
      const { charProps } = JSON.parse(doc.getStyleDetail(id))
      expect(new Set([charProps.fontFamily, ...charProps.fontFamilies]), name).toEqual(
        new Set(['맑은 고딕']),
      )
    }
  })

  it('takes text and writes it, in both formats', () => {
    const doc = new HwpDocument(readFileSync(BLANK))
    doc.insertText(0, 0, 0, '새 문서의 첫 문단')
    for (const written of [doc.exportHwp(), doc.exportHwpx()]) {
      const back = new HwpDocument(written)
      expect(back.getTextRange(0, 0, 0, back.getParagraphLength(0, 0))).toBe('새 문서의 첫 문단')
    }
  })
})
