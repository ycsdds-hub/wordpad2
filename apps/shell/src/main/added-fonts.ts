/**
 * wordpad2 fork: Settings > Fonts. The font lists offer the system's fonts and the ones the
 * person added here: a font already on the PC, a free font downloaded from Google Fonts, or
 * a font file of their own. New files are installed for this account, as Windows does when a
 * font file is opened and Install is pressed, so other programs show documents the same way.
 */
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { homedir, tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { promisify } from 'node:util'
import { windowsSystemTool } from '@genoffice/ai-provider/subscription'
import { extraFonts, fontFileFamilies, rescanFonts, setAddedFonts } from '@genoffice/font-metrics'
import type { FontSettings } from '../shared/home-api'
import { FREE_FONTS, freeFontUrl, type FreeFont, type FreeFontFile } from './free-fonts'

export const ADDED_FONTS_KEY = 'addedFonts'

export function normalizeAddedFonts(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const names = value.filter((n): n is string => typeof n === 'string' && !!n && n.length <= 256)
  return [...new Set(names)].slice(0, 500)
}

export interface AddedFontsDeps {
  readonly read: () => unknown
  readonly write: (families: readonly string[]) => void
  /** tell every open page that the lists changed */
  readonly notify: () => void
  readonly fontDir?: string
  readonly fetch?: typeof fetch
  /** make the system know the copied files */
  readonly register?: (paths: readonly string[]) => Promise<void>
}

const FONT_FILE = /^\.(?:ttf|otf|ttc|otc)$/i
const DOWNLOAD_TIMEOUT_MS = 120_000

function userFontDir(): string {
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
    return join(local, 'Microsoft', 'Windows', 'Fonts')
  }
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Fonts')
  return join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'fonts')
}

const quoted = (text: string): string => `'${text.replace(/['‘’‚‛]/g, '$&$&')}'`

/** What Windows' own Install does for one account: name the file in the registry, load it, tell programs. */
export function registerScript(paths: readonly string[]): string {
  return [
    "$ErrorActionPreference = 'Stop'",
    "$key = 'HKCU:\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'",
    'if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }',
    "$win = Add-Type -Name Fonts -Namespace Wordpad2 -PassThru -MemberDefinition '" +
      '[DllImport("gdi32.dll", CharSet = CharSet.Unicode)] public static extern int AddFontResourceW(string path); ' +
      '[DllImport("user32.dll")] public static extern IntPtr SendMessageTimeoutW(IntPtr w, uint m, IntPtr a, IntPtr b, uint f, uint t, out IntPtr r);' +
      "'",
    `foreach ($path in @(${paths.map(quoted).join(', ')})) {`,
    "  $name = [IO.Path]::GetFileNameWithoutExtension($path) + ' (TrueType)'",
    '  New-ItemProperty -Path $key -Name $name -Value $path -PropertyType String -Force | Out-Null',
    '  $win::AddFontResourceW($path) | Out-Null',
    '}',
    '$r = [IntPtr]::Zero',
    '$win::SendMessageTimeoutW([IntPtr]0xffff, 0x1D, [IntPtr]::Zero, [IntPtr]::Zero, 2, 1000, [ref]$r) | Out-Null',
  ].join('\n')
}

async function registerWithSystem(paths: readonly string[]): Promise<void> {
  // macOS and Linux read the folder itself
  if (process.platform !== 'win32') return
  await promisify(execFile)(
    windowsSystemTool(process.env, 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(registerScript(paths), 'utf16le').toString('base64'),
    ],
    { timeout: 60_000, windowsHide: true },
  )
}

export function createAddedFonts(deps: AddedFontsDeps) {
  const dir = deps.fontDir ?? userFontDir()
  const register = deps.register ?? registerWithSystem
  const get = deps.fetch ?? fetch

  const current = () => normalizeAddedFonts(deps.read())
  const save = (families: readonly string[]) => {
    const next = normalizeAddedFonts(families)
    deps.write(next)
    setAddedFonts(next)
    deps.notify()
  }

  async function copyIn(path: string): Promise<string> {
    const data = await readFile(path)
    const ext = extname(path)
    let target = join(dir, basename(path))
    if (existsSync(target) && !(await readFile(target)).equals(data)) {
      const tag = createHash('sha1').update(data).digest('hex').slice(0, 8)
      target = join(dir, `${basename(path, ext)}-${tag}${ext}`)
    }
    if (!existsSync(target)) await copyFile(path, target)
    return target
  }

  /** Installs the readable fonts among `paths` and offers them; the families added. */
  async function addFiles(paths: readonly string[]): Promise<string[]> {
    const fonts = paths
      .filter((path) => FONT_FILE.test(extname(path)))
      .map((path) => ({ path, families: fontFileFamilies(path) }))
      .filter((font) => font.families.length > 0)
    if (fonts.length === 0) return []
    await mkdir(dir, { recursive: true })
    const copied: string[] = []
    for (const font of fonts) copied.push(await copyIn(font.path))
    await register(copied)
    const families = [...new Set(fonts.flatMap((font) => font.families))]
    rescanFonts()
    save([...current(), ...families])
    return families
  }

  async function fetchFile(font: FreeFont, file: FreeFontFile): Promise<Buffer> {
    const response = await get(freeFontUrl(font, file), {
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`${file.name}: HTTP ${response.status}`)
    const data = Buffer.from(await response.arrayBuffer())
    const sha = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex')
    if (sha !== file.sha) throw new Error(`${file.name}: not the expected file`)
    return data
  }

  return {
    /** at startup, before the first font list is asked for */
    init: () => setAddedFonts(current()),

    async state(): Promise<FontSettings> {
      return {
        installed: await extraFonts(),
        free: FREE_FONTS.map((font) => ({
          id: font.id,
          label: font.label,
          megabytes: Math.ceil(font.files.reduce((sum, file) => sum + file.size, 0) / 1e6),
        })),
      }
    },

    setAdded(family: unknown, on: unknown): void {
      if (typeof family !== 'string') return
      const others = current().filter((name) => name !== family)
      save(on === true ? [...others, family] : others)
    },

    addFiles,

    async download(id: unknown): Promise<string[]> {
      const font = FREE_FONTS.find((f) => f.id === id)
      if (!font) return []
      const temp = await mkdtemp(join(tmpdir(), 'wordpad2-font-'))
      try {
        const paths: string[] = []
        for (const file of font.files) {
          const path = join(temp, file.name)
          await writeFile(path, await fetchFile(font, file))
          paths.push(path)
        }
        return await addFiles(paths)
      } finally {
        await rm(temp, { recursive: true, force: true })
      }
    },
  }
}
