// wordpad2 fork: the spreadsheet inside the calculation table window: the Univer engine the Excel
// editor uses, with one sheet. Large, so only CalcWindow loads it, with a dynamic import.
import {
  CellValueType,
  LifecycleService,
  LifecycleStages,
  LocaleType,
  LogLevel,
  Univer,
} from '@univerjs/core'
import type { ICellData, ILocales, Plugin, PluginCtor } from '@univerjs/core'
import { FUniver } from '@univerjs/core/lib/facade'
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core'
import '@univerjs/preset-sheets-core/lib/index.css'
import type { Lang } from '@genoffice/i18n'
import { lastFilled, type CalcCell, type CalcInput, type CalcSheet } from './calcSheet'

type LocalePack = Promise<{ default: unknown }>
/** Univer has no pack for the languages missing here (tr, th, cs, nl, ms, he, hi): they get English */
const LOCALES: Partial<Record<Lang, [LocaleType, () => LocalePack]>> = {
  zh: [LocaleType.ZH_CN, () => import('@univerjs/preset-sheets-core/locales/zh-CN')],
  'zh-TW': [LocaleType.ZH_TW, () => import('@univerjs/preset-sheets-core/locales/zh-TW')],
  vi: [LocaleType.VI_VN, () => import('@univerjs/preset-sheets-core/locales/vi-VN')],
  ja: [LocaleType.JA_JP, () => import('@univerjs/preset-sheets-core/locales/ja-JP')],
  ko: [LocaleType.KO_KR, () => import('@univerjs/preset-sheets-core/locales/ko-KR')],
  fr: [LocaleType.FR_FR, () => import('@univerjs/preset-sheets-core/locales/fr-FR')],
  de: [LocaleType.DE_DE, () => import('@univerjs/preset-sheets-core/locales/de-DE')],
  es: [LocaleType.ES_ES, () => import('@univerjs/preset-sheets-core/locales/es-ES')],
  id: [LocaleType.ID_ID, () => import('@univerjs/preset-sheets-core/locales/id-ID')],
  ru: [LocaleType.RU_RU, () => import('@univerjs/preset-sheets-core/locales/ru-RU')],
  ar: [LocaleType.AR_SA, () => import('@univerjs/preset-sheets-core/locales/ar-SA')],
  pt: [LocaleType.PT_BR, () => import('@univerjs/preset-sheets-core/locales/pt-BR')],
  it: [LocaleType.IT_IT, () => import('@univerjs/preset-sheets-core/locales/it-IT')],
  pl: [LocaleType.PL_PL, () => import('@univerjs/preset-sheets-core/locales/pl-PL')],
}
const ENGLISH: [LocaleType, () => LocalePack] = [
  LocaleType.EN_US,
  () => import('@univerjs/preset-sheets-core/locales/en-US'),
]

/** right-click entries for things a table in the text cannot keep */
const HIDDEN_MENUS = [
  'sheet.contextMenu.permission',
  'sheet.menu.sheet-frozen',
  'sheet.column-header-menu.sheet-frozen',
  'sheet.row-header-menu.sheet-frozen',
]

function toUniver(cell: CalcCell): ICellData | null {
  if (cell === '') return null
  const [input, , pattern]: [CalcInput, string, string] = Array.isArray(cell)
    ? cell
    : [cell, '', '']
  const style = pattern ? { s: { n: { pattern } } } : {}
  if (Array.isArray(cell) && typeof input === 'string' && input.startsWith('='))
    return { f: input, ...style }
  if (typeof input === 'number') return { v: input, t: CellValueType.NUMBER, ...style }
  if (typeof input === 'boolean') return { v: input ? 1 : 0, t: CellValueType.BOOLEAN, ...style }
  return { v: input, t: CellValueType.STRING, ...style }
}

export interface CalcEngine {
  /** the number format of the selected cells; '' = general */
  setFormat(pattern: string): void
  /** ends the typing, waits for the formulas and reads the sheet up to its last filled cell */
  read(): Promise<CalcSheet>
  dispose(): void
}

export async function startCalcEngine(
  container: HTMLElement,
  sheet: CalcSheet | null,
  options: { lang: Lang; dark: boolean },
): Promise<CalcEngine> {
  const [locale, load] = LOCALES[options.lang] ?? ENGLISH
  const pack = (await load()).default as ILocales[LocaleType]
  const univer = new Univer({
    logLevel: LogLevel.WARN,
    darkMode: options.dark,
    locale,
    locales: { [locale]: pack },
  })
  const preset = UniverSheetsCorePreset({
    container,
    header: true,
    toolbar: false, // fonts, colours, borders and merging do not reach the table in the text
    formulaBar: true,
    footer: false,
    contextMenu: true,
    menu: Object.fromEntries(HIDDEN_MENUS.map((id) => [id, { hidden: true }])),
  })
  for (const entry of preset.plugins) {
    const [plugin, config] = (Array.isArray(entry) ? entry : [entry, undefined]) as [
      PluginCtor<Plugin>,
      undefined,
    ]
    univer.registerPlugin(plugin, config)
  }
  const api = FUniver.newAPI(univer)
  const cellData: Record<number, Record<number, ICellData>> = {}
  sheet?.rows.forEach((row, r) =>
    row.forEach((cell, c) => {
      const data = toUniver(cell)
      if (data) (cellData[r] ??= {})[c] = data
    }),
  )
  const book = api.createWorkbook({
    id: 'calc',
    name: 'calc',
    sheetOrder: ['s'],
    sheets: {
      s: {
        id: 's',
        name: 'Sheet1',
        rowCount: Math.max(100, (sheet?.rows.length ?? 0) + 20),
        columnCount: Math.max(26, (sheet?.rows[0]?.length ?? 0) + 5),
        cellData,
      },
    },
  })

  // before this, typed keys are lost
  await univer.__getInjector().get(LifecycleService).onStage(LifecycleStages.Rendered)

  return {
    setFormat(pattern) {
      book
        .getActiveSheet()
        .getActiveRange()
        ?.setNumberFormat(pattern || 'General')
    },
    async read() {
      await book.endEditingAsync(true)
      const formula = api.getFormula()
      const applied = formula.onCalculationResultApplied(10_000)
      formula.executeCalculation()
      await applied
      const ws = book.getActiveSheet()
      const range = ws.getRange(0, 0, ws.getLastRow() + 1, ws.getLastColumn() + 1)
      const shown = range.getDisplayValues()
      const formulas = range.getFormulas()
      const raw = range.getRawValues()
      const formats = range.getNumberFormats()
      const cells = shown.map((row, r) =>
        row.map((value, c): CalcCell => {
          const text = value ?? ''
          const input = formulas[r]![c] || (raw[r]![c] ?? '')
          const format = formats[r]![c] ?? ''
          const pattern = format === 'General' ? '' : format
          if (!formulas[r]![c] && !pattern && typeof input !== 'boolean' && String(input) === text)
            return input
          return input === '' && text === '' ? '' : [input, text, pattern]
        }),
      )
      const filled = (cell: CalcCell | undefined) => cell !== '' && cell !== undefined
      const height = lastFilled(cells, (row) => row.some(filled))
      const width = Math.max(0, ...cells.map((row) => lastFilled(row, filled)))
      return { v: 1, rows: cells.slice(0, height).map((row) => row.slice(0, width)) }
    },
    dispose: () => univer.dispose(),
  }
}
