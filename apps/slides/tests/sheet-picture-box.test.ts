// wordpad2 fork
import { expect, it } from 'vitest'
import { changedSheetBox, newSheetBox } from '../src/renderer/calc/SlidesSheetPicture'

const slide = { widthPx: 1280, heightPx: 720, scale: 1 }

it('puts a new sheet in the middle, never larger than the slide', () => {
  expect(newSheetBox(slide, { width: 200, height: 100 })).toEqual({
    x: 540,
    y: 310,
    w: 200,
    h: 100,
  })
  const tall = newSheetBox(slide, { width: 1000, height: 6480 })
  expect(tall.h).toBeCloseTo(648)
  expect(tall.w).toBeCloseTo(100)
})

it('keeps the corner and the scale of a changed sheet', () => {
  const box = { x: 10, y: 20, w: 100, h: 50 }
  // drawn at half its size; now twice as wide and as tall as before
  expect(changedSheetBox(slide, box, { width: 400, height: 200 }, 2)).toEqual({
    x: 10,
    y: 20,
    w: 200,
    h: 100,
  })
  expect(changedSheetBox(slide, box, { width: 200, height: 7200 }, 1).h).toBeCloseTo(720)
})
