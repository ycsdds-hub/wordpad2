// wordpad2 fork: Settings > Fonts
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { familyInfoFor, setAddedFonts } from '@genoffice/font-metrics'
import { createAddedFonts, normalizeAddedFonts, registerScript } from '../src/main/added-fonts'
import { FREE_FONTS, freeFontUrl } from '../src/main/free-fonts'

afterEach(() => setAddedFonts([]))

/** a font file holding only a family name */
function font(family: string): Buffer {
  const text = Buffer.from(family, 'utf16le').swap16()
  const name = Buffer.alloc(18 + text.length)
  name.writeUInt16BE(1, 2)
  name.writeUInt16BE(18, 4)
  for (const [i, v] of [3, 1, 0x0409, 1, text.length, 0].entries()) name.writeUInt16BE(v, 6 + 2 * i)
  text.copy(name, 18)
  const head = Buffer.alloc(28)
  head.writeUInt32BE(0x00010000, 0)
  head.writeUInt16BE(1, 4)
  head.write('name', 12, 'latin1')
  head.writeUInt32BE(28, 20)
  head.writeUInt32BE(name.length, 24)
  return Buffer.concat([head, name])
}

function setup(fetched?: Buffer) {
  let stored: unknown
  const fontDir = mkdtempSync(join(tmpdir(), 'wp2-fonts-'))
  const register = vi.fn(async () => undefined)
  const notify = vi.fn()
  const fonts = createAddedFonts({
    read: () => stored,
    write: (families) => (stored = [...families]),
    notify,
    fontDir,
    register,
    fetch: (async () => new Response(new Uint8Array(fetched ?? Buffer.alloc(3)))) as typeof fetch,
  })
  return { fonts, fontDir, register, notify, stored: () => stored }
}

it('installs a font file of the person and offers it', async () => {
  const s = setup()
  const from = join(mkdtempSync(join(tmpdir(), 'wp2-from-')), 'mine.ttf')
  writeFileSync(from, font('My Own Hand'))
  expect(await s.fonts.addFiles([from])).toEqual(['My Own Hand'])
  expect(s.register).toHaveBeenCalledWith([join(s.fontDir, 'mine.ttf')])
  expect(s.stored()).toEqual(['My Own Hand'])
  expect(s.notify).toHaveBeenCalled()
  // another file of the same name does not replace the installed one
  writeFileSync(from, font('Another Hand'))
  await s.fonts.addFiles([from])
  expect(readdirSync(s.fontDir)).toHaveLength(2)
})

it('leaves a file that is not a font alone', async () => {
  const s = setup()
  const from = join(mkdtempSync(join(tmpdir(), 'wp2-from-')), 'x.ttf')
  writeFileSync(from, 'not a font at all')
  expect(await s.fonts.addFiles([from])).toEqual([])
  expect(s.register).not.toHaveBeenCalled()
  expect(readdirSync(s.fontDir)).toEqual([])
})

it('installs a download only when it is the listed file', async () => {
  const s = setup(font('Someone Else'))
  await expect(s.fonts.download('jua')).rejects.toThrow('not the expected file')
  expect(readdirSync(s.fontDir)).toEqual([])
  expect(await s.fonts.download('../etc')).toEqual([])
})

it('downloads, checks and installs a listed font', async () => {
  const data = font('Jua')
  const file = FREE_FONTS.find((f) => f.id === 'jua')!.files[0]!
  const sha = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex')
  const real = file.sha
  Object.assign(file, { sha })
  try {
    const s = setup(data)
    expect(await s.fonts.download('jua')).toEqual(['Jua'])
    expect(readdirSync(s.fontDir)).toEqual(['Jua-Regular.ttf'])
  } finally {
    Object.assign(file, { sha: real })
  }
})

it('offers a Windows font unasked and no other, and keeps the choice', async () => {
  const s = setup()
  const blocked = async () =>
    (await familyInfoFor(['Arial', 'My Own Hand']))
      .filter(([, info]) => info.blocked)
      .map(([name]) => name)
  expect(await blocked()).toEqual(['My Own Hand'])
  s.fonts.setAdded('My Own Hand', true)
  expect(s.stored()).toEqual(['My Own Hand'])
  s.fonts.setAdded('My Own Hand', false)
  expect(s.stored()).toEqual([])
}, 30_000)

it('quotes paths for PowerShell and reads only names from the settings', () => {
  expect(registerScript(["C:\\a'b.ttf"])).toContain("@('C:\\a''b.ttf')")
  expect(normalizeAddedFonts(['a', 'a', 3, ''])).toEqual(['a'])
  expect(normalizeAddedFonts('a')).toEqual([])
})

it('lists every download at one fixed place', () => {
  for (const f of FREE_FONTS)
    for (const file of f.files) {
      expect(freeFontUrl(f, file)).toMatch(
        /^https:\/\/raw\.githubusercontent\.com\/google\/fonts\/[0-9a-f]{40}\/ofl\/[a-z0-9]+\/[\w-]+\.ttf$/,
      )
      expect(file.sha).toMatch(/^[0-9a-f]{40}$/)
    }
})
