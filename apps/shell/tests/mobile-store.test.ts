import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LANGS } from '@genoffice/i18n'
import {
  MOBILE_APP_STORE_URL,
  mobileStoreOffered,
  mobileStoreState,
  normalizeMobileStoreState,
} from '../src/shared/mobile-store'
import { mobileStoreStrings } from '../src/renderer/src/i18n/strings-mobile-store'

// wordpad2 fork: the App Store app is IeumOffice's, not this fork's, so it is offered nowhere
describe('mobileStoreOffered', () => {
  it('offers the IeumOffice store app in no region and no language', () => {
    expect(mobileStoreOffered('KR', 'en')).toBe(false)
    expect(mobileStoreOffered('kr', 'ko')).toBe(false)
    expect(mobileStoreOffered('US', 'ko')).toBe(false)
    expect(mobileStoreOffered('', 'ko')).toBe(false)
    expect(mobileStoreOffered('  ', 'ko')).toBe(false)
    expect(mobileStoreOffered('', 'en')).toBe(false)
  })
})

describe('mobileStoreState', () => {
  it('shows neither the home card nor the About row', () => {
    expect(mobileStoreState('KR', 'ko', undefined)).toEqual({ offered: false, noticeDue: false })
    expect(mobileStoreState('KR', 'ko', true)).toEqual({ offered: false, noticeDue: false })
  })

  it('shows nothing where the store does not sell the app', () => {
    expect(mobileStoreState('US', 'ko', undefined)).toEqual({ offered: false, noticeDue: false })
  })
})

describe('normalizeMobileStoreState', () => {
  it('hides everything for an unexpected answer', () => {
    expect(normalizeMobileStoreState(null)).toEqual({ offered: false, noticeDue: false })
    expect(normalizeMobileStoreState({ noticeDue: true })).toEqual({
      offered: false,
      noticeDue: false,
    })
    expect(normalizeMobileStoreState({ offered: true, noticeDue: true })).toEqual({
      offered: true,
      noticeDue: true,
    })
  })
})

describe('store address and QR picture', () => {
  it('points at the Korean App Store over https', () => {
    expect(MOBILE_APP_STORE_URL).toMatch(/^https:\/\/apps\.apple\.com\/kr\/app\/id\d+$/)
  })

  it('ships a QR picture with its own white ground', () => {
    const svg = readFileSync(
      join(__dirname, '../src/renderer/src/assets/mobile-app-store-qr.svg'),
      'utf8',
    )
    expect(svg).toMatch(/^<svg /)
    expect(svg).toContain('fill="#ffffff"')
  })
})

describe('mobile store strings', () => {
  it('has every language', () => {
    expect(Object.keys(mobileStoreStrings).sort()).toEqual([...LANGS].sort())
  })
})
