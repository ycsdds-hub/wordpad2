// wordpad2 fork: which fonts the pickers may offer
import { describe, expect, it } from 'vitest'

import {
  familyAllowed,
  isFreeLicense,
  isKnownFreeFamily,
  isOsFontPath,
  isWindowsFamily,
  parseLicenseText,
} from '../src/font-license'

function nameTable(records: Array<{ platform: number; id: number; text: string }>): Buffer {
  const strings = records.map((r) =>
    r.platform === 1 ? Buffer.from(r.text, 'latin1') : Buffer.from(r.text, 'utf16le').swap16(),
  )
  const head = Buffer.alloc(6 + 12 * records.length)
  head.writeUInt16BE(records.length, 2)
  head.writeUInt16BE(head.length, 4)
  let off = 0
  records.forEach((r, i) => {
    const at = 6 + 12 * i
    head.writeUInt16BE(r.platform, at)
    head.writeUInt16BE(r.platform === 3 ? 1 : 0, at + 2)
    head.writeUInt16BE(r.platform === 3 ? 0x409 : 0, at + 4)
    head.writeUInt16BE(r.id, at + 6)
    head.writeUInt16BE(strings[i]!.length, at + 8)
    head.writeUInt16BE(off, at + 10)
    off += strings[i]!.length
  })
  return Buffer.concat([head, ...strings])
}

describe('font licence', () => {
  it('reads the licence records of both platforms', () => {
    const buf = nameTable([
      { platform: 3, id: 1, text: 'Family' },
      { platform: 3, id: 13, text: 'This Font Software is licensed under the SIL Open Font License, Version 1.1.' },
      { platform: 1, id: 14, text: 'https://openfontlicense.org' },
    ])
    const text = parseLicenseText(buf)
    expect(text).toContain('SIL Open Font License')
    expect(text).toContain('openfontlicense.org')
    expect(text).not.toContain('Family')
    expect(isFreeLicense(text)).toBe(true)
  })

  it('tells free licences from commercial ones', () => {
    expect(isFreeLicense('Licensed under the Apache License, Version 2.0')).toBe(true)
    expect(isFreeLicense('Copyright 2011 NHN Corporation. All rights reserved.')).toBe(false)
    expect(isFreeLicense('Copyright (c) Hancom Inc. All rights reserved.')).toBe(false)
  })

  it('knows the Windows fonts and the named free families', () => {
    expect(isWindowsFamily('Malgun Gothic')).toBe(true)
    expect(isWindowsFamily('malgungothic')).toBe(true)
    expect(isWindowsFamily('HCR Batang')).toBe(false)
    expect(isKnownFreeFamily('NanumGothic')).toBe(true)
    expect(isKnownFreeFamily('나눔명조')).toBe(true)
    expect(isKnownFreeFamily('Noto Sans KR Medium')).toBe(true)
    expect(isKnownFreeFamily('Yes Gothic')).toBe(false)
    expect(isOsFontPath('/System/Library/Fonts/AppleSDGothicNeo.ttc')).toBe(true)
    expect(isOsFontPath('/Users/me/Library/Fonts/x.ttf')).toBe(false)
  })

  it('allows a family by any spelling, also without a style word', () => {
    const allowed = new Set(['kopubdotumbold', '에이투지체'])
    expect(familyAllowed('KoPubDotum', allowed)).toBe(true)
    expect(familyAllowed('에이투지체', allowed)).toBe(true)
    expect(familyAllowed('Arial', new Set())).toBe(true)
    expect(familyAllowed('Seoul Namsan', allowed)).toBe(false)
  })
})
