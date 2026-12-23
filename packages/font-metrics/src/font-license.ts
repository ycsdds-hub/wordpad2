/**
 * wordpad2 fork: which of the PC's fonts the font pickers may offer.
 *
 * A font is offered when it comes with the operating system (the Windows font list
 * below, or a file in macOS's own system font folder) or the person added it in
 * Settings > Fonts, which says of each font whether its file states a free licence
 * (SIL Open Font License, Apache, Ubuntu Font Licence and the like: Google Fonts and
 * most Korean free fonts such as Nanum carry one). Other fonts on the PC stay usable for
 * showing a document that already names them, but are not offered for new text.
 */
import { norm } from './sfnt'

/** name IDs: 0 copyright, 13 license description, 14 license URL */
const LICENSE_IDS = new Set([0, 13, 14])

/** Copyright and licence text of a name table, Windows (UTF-16) and Mac Roman records. */
export function parseLicenseText(buf: Buffer): string {
  const parts: string[] = []
  if (buf.length < 6) return ''
  const count = buf.readUInt16BE(2)
  const strBase = buf.readUInt16BE(4)
  for (let i = 0; i < count; i++) {
    const r = 6 + 12 * i
    if (r + 12 > buf.length) break
    const platform = buf.readUInt16BE(r)
    const nameId = buf.readUInt16BE(r + 6)
    if (!LICENSE_IDS.has(nameId)) continue
    const len = buf.readUInt16BE(r + 8)
    const off = strBase + buf.readUInt16BE(r + 10)
    if (len === 0 || off + len > buf.length) continue
    const raw = Buffer.from(buf.subarray(off, off + len))
    if (platform === 0 || platform === 3) {
      if (len % 2 !== 0) continue
      parts.push(raw.swap16().toString('utf16le'))
    } else if (platform === 1) {
      parts.push(raw.toString('latin1'))
    }
  }
  return parts.join('\n')
}

const FREE_LICENSE =
  /open\s*font\s*licen[cs]e|\bSIL\s+OFL\b|\bOFL\b|scripts\.sil\.org|openfontlicense\.org|apache\s+licen[cs]e|apache\.org\/licenses|ubuntu\s+font\s+licen[cs]e|creativecommons\.org\/publicdomain|bitstream\s+vera|gnu\s+general\s+public\s+licen[cs]e.*font\s+exception/is

export function isFreeLicense(text: string): boolean {
  return FREE_LICENSE.test(text)
}

/**
 * Families that come with Windows 10/11, the optional language and Pan-European font
 * features included. English names; a font's Korean name is matched through its file,
 * which carries both.
 */
export const WINDOWS_FONT_FAMILIES: readonly string[] = [
  'Arial',
  'Arial Black',
  'Arial Nova',
  'Bahnschrift',
  'Calibri',
  'Calibri Light',
  'Cambria',
  'Cambria Math',
  'Candara',
  'Candara Light',
  'Cascadia Code',
  'Cascadia Mono',
  'Comic Sans MS',
  'Consolas',
  'Constantia',
  'Corbel',
  'Corbel Light',
  'Courier New',
  'Ebrima',
  'Franklin Gothic Medium',
  'Gabriola',
  'Gadugi',
  'Georgia',
  'Georgia Pro',
  'Gill Sans Nova',
  'HoloLens MDL2 Assets',
  'Impact',
  'Ink Free',
  'Javanese Text',
  'Leelawadee UI',
  'Leelawadee UI Semilight',
  'Lucida Console',
  'Lucida Sans Unicode',
  'Malgun Gothic',
  'Malgun Gothic Semilight',
  'Marlett',
  'Microsoft Himalaya',
  'Microsoft JhengHei',
  'Microsoft JhengHei Light',
  'Microsoft JhengHei UI',
  'Microsoft JhengHei UI Light',
  'Microsoft New Tai Lue',
  'Microsoft PhagsPa',
  'Microsoft Sans Serif',
  'Microsoft Tai Le',
  'Microsoft YaHei',
  'Microsoft YaHei Light',
  'Microsoft YaHei UI',
  'Microsoft YaHei UI Light',
  'Microsoft Yi Baiti',
  'MingLiU-ExtB',
  'MingLiU_HKSCS-ExtB',
  'Mongolian Baiti',
  'MS Gothic',
  'MS PGothic',
  'MS UI Gothic',
  'MV Boli',
  'Myanmar Text',
  'Neue Haas Grotesk Text Pro',
  'Nirmala UI',
  'Nirmala UI Semilight',
  'Nirmala Text',
  'Palatino Linotype',
  'PMingLiU-ExtB',
  'Rockwell Nova',
  'Segoe Fluent Icons',
  'Segoe MDL2 Assets',
  'Segoe Print',
  'Segoe Script',
  'Segoe UI',
  'Segoe UI Black',
  'Segoe UI Emoji',
  'Segoe UI Historic',
  'Segoe UI Light',
  'Segoe UI Semibold',
  'Segoe UI Semilight',
  'Segoe UI Symbol',
  'Segoe UI Variable',
  'Segoe UI Variable Display',
  'Segoe UI Variable Small',
  'Segoe UI Variable Text',
  'SimSun',
  'NSimSun',
  'SimSun-ExtB',
  'SimSun-ExtG',
  'Sitka',
  'Sitka Banner',
  'Sitka Display',
  'Sitka Heading',
  'Sitka Small',
  'Sitka Subheading',
  'Sitka Text',
  'Sylfaen',
  'Symbol',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
  'Verdana Pro',
  'Webdings',
  'Wingdings',
  'Yu Gothic',
  'Yu Gothic Light',
  'Yu Gothic Medium',
  'Yu Gothic UI',
  'Yu Gothic UI Light',
  'Yu Gothic UI Semibold',
  'Yu Gothic UI Semilight',
  // Korean supplemental fonts
  'Batang',
  'BatangChe',
  'Dotum',
  'DotumChe',
  'Gulim',
  'GulimChe',
  'Gungsuh',
  'GungsuhChe',
  // Japanese and Chinese supplemental fonts
  'Meiryo',
  'Meiryo UI',
  'MS Mincho',
  'MS PMincho',
  'Yu Mincho',
  'Yu Mincho Light',
  'Yu Mincho Demibold',
  'UD Digi Kyokasho N-R',
  'BIZ UDGothic',
  'BIZ UDPGothic',
  'BIZ UDMincho',
  'BIZ UDPMincho',
  'SimHei',
  'KaiTi',
  'FangSong',
  'DengXian',
  'DengXian Light',
  'MingLiU',
  'PMingLiU',
  'MingLiU_HKSCS',
  'DFKai-SB',
]

const WINDOWS = new Set(WINDOWS_FONT_FAMILIES.map(norm))

export function isWindowsFamily(name: string): boolean {
  return WINDOWS.has(norm(name))
}

/**
 * Free fonts whose older files state no licence: every Nanum font (Naver, SIL OFL) and
 * the Korean families Google Fonts gives out, under their file names and Google names.
 */
export const KNOWN_FREE_FAMILIES: readonly string[] = [
  'Noto Sans KR',
  'Noto Serif KR',
  'Black Han Sans',
  'Do Hyeon',
  'Jua',
  'Gamja Flower',
  'Gowun Batang',
  'Gowun Dodum',
  'Gothic A1',
  'IBM Plex Sans KR',
  'Hahmlet',
  'Song Myung',
  'Stylish',
  'Sunflower',
  'Yeon Sung',
  'Gaegu',
  'Hi Melody',
  'Poor Story',
  'Cute Font',
  'Dokdo',
  'East Sea Dokdo',
  'Gugi',
  'Kirang Haerang',
  'Single Day',
  'Orbit',
  'Diphylleia',
  'Dongle',
  'Gasoek One',
  'Grandiflora One',
  'Bagel Fat One',
  'Moirai One',
  'Pretendard',
]
const KNOWN_FREE = new Set(KNOWN_FREE_FAMILIES.map(norm))
const NANUM = /^(?:nanum|나눔)/

/** A family that is free by its name (Nanum, Google Fonts' Korean families). */
export function isKnownFreeFamily(name: string): boolean {
  const key = norm(name)
  if (NANUM.test(key)) return true
  for (const free of KNOWN_FREE) if (key === free || key.startsWith(free)) return true
  return false
}

/** A font file in macOS's own system font folders comes with the system. */
export function isOsFontPath(path: string): boolean {
  return /^\/System\/Library\/(?:Fonts|AssetsV2)\//.test(path)
}

// the OS drops weight/width/slope words from an enumerated family name (names here are normalized: no spaces)
const STYLE_SUFFIX =
  /^(?:(?:extra|ultra|semi|demi)?(?:thin|hairline|light|regular|normal|book|medium|bold|heavy|black|italic|oblique|condensed|narrow|expanded))+$/

/**
 * Whether an enumerated family may be offered: one of its spellings is an added or OS
 * font (`allowed` holds normalized names), allowing for a style word the enumeration
 * dropped. A family that no scanned file names is not offered.
 */
export function familyAllowed(family: string, allowed: ReadonlySet<string>): boolean {
  if (isWindowsFamily(family)) return true
  const key = norm(family)
  if (allowed.has(key)) return true
  for (const name of allowed) {
    if (name.startsWith(key) && STYLE_SUFFIX.test(name.slice(key.length))) return true
  }
  return false
}
