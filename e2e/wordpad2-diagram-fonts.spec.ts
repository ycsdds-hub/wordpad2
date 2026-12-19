// wordpad2 fork: draw.io's font menu offers only the PC's OS and free fonts, no "Custom..." entry
import { expect, test } from '@playwright/test'
import {
  answerMessageBoxes,
  copyAsset,
  drawioFrame,
  liveText,
  openDiagramPage,
  openPath,
  scratchDir,
} from './diagram-lib'
import { closeAndSaveVideo, launchShell } from './helpers'

test('draw.io font menu lists only OS and free fonts', async () => {
  test.setTimeout(180_000)
  const dir = await scratchDir('wp2-fonts')
  const path = await copyAsset('sample.drawio', dir)
  const launched = await launchShell({ onboardingSeen: true, recordVideo: false })
  const { app, page: shell } = launched
  try {
    await answerMessageBoxes(app, 1)
    const page = await openDiagramPage(app, () => openPath(shell, path))
    const frame = drawioFrame(page)
    await frame.evaluate(() => {
      const w = window as unknown as {
        EditorUi: { prototype: { getXmlFileData: (...args: unknown[]) => unknown } }
        __ui?: unknown
      }
      const original = w.EditorUi.prototype.getXmlFileData
      w.EditorUi.prototype.getXmlFileData = function (this: unknown, ...args: unknown[]) {
        w.__ui = this
        return original.apply(this, args)
      }
    })
    await liveText(page)
    const seen = await frame.evaluate(() => {
      const w = window as unknown as {
        __ieumAllowedFonts?: string[]
        Menus: { prototype: { defaultFonts: string[] } }
        mxPopupMenu: new () => { div: HTMLElement; destroy(): void }
        mxResources: { get(key: string): string }
        __ui: { menus: { customFonts: string[]; get(name: string): { funct(menu: unknown, parent: unknown): void } } }
      }
      const menus = w.__ui.menus
      menus.customFonts.push('Some Typed Font')
      const popup = new w.mxPopupMenu() as unknown as { div: HTMLElement; destroy(): void; tbody?: unknown; init(): void }
      if (!popup.tbody) popup.init()
      menus.get('fontFamily').funct(popup, null)
      const items = [...popup.div.querySelectorAll('td.mxPopupMenuItem')].map((td) => td.textContent ?? '')
      popup.destroy()
      return {
        allowed: w.__ieumAllowedFonts ?? [],
        defaults: w.Menus.prototype.defaultFonts,
        custom: menus.customFonts.length,
        items,
        customLabel: `${w.mxResources.get('custom')}...`,
      }
    })
    expect(seen.allowed.length).toBeGreaterThan(5)
    expect(seen.defaults).toEqual(seen.allowed)
    expect(seen.defaults).not.toContain('Helvetica')
    expect(seen.defaults).not.toContain('Garamond')
    expect(seen.defaults.filter((f) => f.includes('함초롬'))).toEqual([])
    expect(seen.custom).toBe(0)
    expect(seen.items).not.toContain(seen.customLabel)
    expect(seen.items).not.toContain('Some Typed Font')
    expect(seen.items.length).toBeGreaterThan(5)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-diagram-fonts')
  }
})
