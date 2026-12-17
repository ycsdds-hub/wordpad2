import { afterEach, describe, expect, it } from 'vitest'
import {
  ALL_ON_APP_CHOICE,
  APP_CHOICE_CHANNELS,
  APP_CHOICE_KEYS,
  EDITOR_ITEM_IDS,
  EDITOR_ONLY_ITEM_IDS,
  aiFeaturesOn,
  allEditorsOff,
  appChoice,
  appChoiceFromSettings,
  editorOffList,
  isEditorItemId,
  isEditorItemOff,
  isToolItem,
  normalizeAiFeatures,
  normalizeAppChoice,
  normalizeEditorOff,
  setAppChoiceSource,
} from '../src/app-choice'

afterEach(() => setAppChoiceSource(null))

const ELEVEN_EDITORS = [
  'docs',
  'sheets',
  'slides',
  'pdf',
  'markdown',
  'html',
  'mindmap',
  'diagram',
  'whiteboard',
  'hwp',
  'epub',
]

describe('editor items', () => {
  it('lists twelve items in a fixed order, eleven editors and one tool', () => {
    expect(EDITOR_ITEM_IDS).toEqual([
      'docs',
      'sheets',
      'slides',
      'pdf',
      'pdfTools',
      'markdown',
      'html',
      'mindmap',
      'diagram',
      'whiteboard',
      'hwp',
      'epub',
    ])
    expect(EDITOR_ONLY_ITEM_IDS).toEqual(ELEVEN_EDITORS)
    expect(EDITOR_ITEM_IDS.filter(isToolItem)).toEqual(['pdfTools'])
  })

  it('knows its ids', () => {
    expect(isEditorItemId('pdfTools')).toBe(true)
    expect(isEditorItemId('docx')).toBe(false)
    expect(isEditorItemId(3)).toBe(false)
  })
})

describe('reading the stored choice', () => {
  it('reads absent or empty values as everything on', () => {
    expect(normalizeEditorOff(undefined)).toEqual([])
    expect(normalizeEditorOff({})).toEqual([])
    expect(normalizeEditorOff({ off: [] })).toEqual([])
    expect(normalizeEditorOff('docs')).toEqual([])
    expect(normalizeEditorOff([])).toEqual([])
  })

  it('drops unknown ids and duplicates and keeps the fixed order', () => {
    expect(normalizeEditorOff({ off: ['epub', 'nope', 'docs', 'epub', 7] })).toEqual([
      'docs',
      'epub',
    ])
  })

  it('reads all eleven editors off as everything on, with or without the tool', () => {
    expect(normalizeEditorOff({ off: ELEVEN_EDITORS })).toEqual([])
    expect(normalizeEditorOff({ off: [...EDITOR_ITEM_IDS] })).toEqual([])
    // only the PDF tools on still means no editor is on
    expect(allEditorsOff(editorOffList({ off: ELEVEN_EDITORS }))).toBe(true)
    expect(allEditorsOff(editorOffList({ off: ELEVEN_EDITORS.slice(1) }))).toBe(false)
  })

  it('keeps the tool alone off', () => {
    expect(normalizeEditorOff({ off: ['pdfTools'] })).toEqual(['pdfTools'])
  })

  // wordpad2 fork: AI is off by default and on only when stored as exactly true
  it('reads AI as off unless it is exactly true', () => {
    expect(normalizeAiFeatures(undefined)).toBe(false)
    expect(normalizeAiFeatures('true')).toBe(false)
    expect(normalizeAiFeatures(1)).toBe(false)
    expect(normalizeAiFeatures(false)).toBe(false)
    expect(normalizeAiFeatures(true)).toBe(true)
  })

  it('reads the whole app-settings object', () => {
    expect(appChoiceFromSettings({})).toEqual({ off: [], aiFeatures: false, locked: false })
    expect(appChoiceFromSettings({ [APP_CHOICE_KEYS.aiFeatures]: true }).aiFeatures).toBe(true)
    expect(
      appChoiceFromSettings({
        [APP_CHOICE_KEYS.editors]: { off: ['hwp', 'pdfTools'] },
        [APP_CHOICE_KEYS.aiFeatures]: false,
        theme: 'dark',
      }),
    ).toEqual({ off: ['pdfTools', 'hwp'], aiFeatures: false, locked: false })
  })

  it('normalizes a value sent over IPC', () => {
    expect(normalizeAppChoice(null)).toEqual({ off: [], aiFeatures: false, locked: false })
    expect(normalizeAppChoice({ off: ['epub', 'x'], aiFeatures: false, locked: true })).toEqual({
      off: ['epub'],
      aiFeatures: false,
      locked: false,
    })
  })
})

describe('the source editor mains read', () => {
  it('answers everything on and AI on while no source is set (an editor on its own)', () => {
    expect(appChoice()).toEqual(ALL_ON_APP_CHOICE)
    expect(aiFeaturesOn()).toBe(true)
    expect(isEditorItemOff('docs')).toBe(false)
  })

  it('answers what the shell source gives', () => {
    setAppChoiceSource(() => ({ off: ['docs'], aiFeatures: false, locked: false }))
    expect(aiFeaturesOn()).toBe(false)
    expect(isEditorItemOff('docs')).toBe(true)
    expect(isEditorItemOff('sheets')).toBe(false)
  })

  it('falls back to every editor on and AI off when the source throws (wordpad2 fork)', () => {
    setAppChoiceSource(() => {
      throw new Error('settings unreadable')
    })
    expect(appChoice()).toEqual({ off: [], aiFeatures: false, locked: false })
  })

  it('hands out copies, never the shared default', () => {
    const a = appChoice()
    a.off.push('docs')
    expect(appChoice().off).toEqual([])
    expect(ALL_ON_APP_CHOICE.off).toEqual([])
  })
})

describe('channels', () => {
  it('names every channel under app: once', () => {
    const names = Object.values(APP_CHOICE_CHANNELS)
    for (const name of names) expect(name).toMatch(/^app:[a-z-]+$/)
    expect(new Set(names).size).toBe(names.length)
  })
})
