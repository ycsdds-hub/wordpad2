// wordpad2 fork: exporting the manuscript: page setup (kept in wordpad.json) and the kind of file
import { useEffect, useRef, useState, type ReactNode } from 'react'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import {
  DEFAULT_PAGE_SETUP,
  makeItFit,
  PAPERS,
  safeFileName,
  type CompileOptions,
  type FitItem,
  type Manifest,
  type PageSetup,
  type ProjectStore,
} from '@wordpad2/manuscript'
import { diagramSvgToPng, renderDiagram } from '../editor/diagrams'
import {
  collectManuscript,
  manuscriptDocx,
  manuscriptPrintHtml,
  MissingChapter,
  Pictures,
} from './exportManuscript'
import { useManuscriptText, type ManuscriptStringKey } from './strings'

type Kind = 'docx' | 'hwp' | 'pdf'
const KINDS: [Kind, ManuscriptStringKey][] = [
  ['docx', 'manuscriptExportWord'],
  ['pdf', 'manuscriptExportPdf'],
  ['hwp', 'manuscriptExportHwp'],
]
const SIDES: [keyof PageSetup['margin'], ManuscriptStringKey][] = [
  ['top', 'manuscriptMarginTop'],
  ['bottom', 'manuscriptMarginBottom'],
  ['left', 'manuscriptMarginLeft'],
  ['right', 'manuscriptMarginRight'],
]

const toBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/** a number box that takes a value only while it is one the page setup allows */
function NumberBox(p: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}) {
  const [text, setText] = useState(String(p.value))
  return (
    <label className="wp-ex-field">
      <span>{p.label}</span>
      <input
        type="number"
        className="wp-ms-input"
        min={p.min}
        max={p.max}
        step={p.step}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const n = e.target.valueAsNumber
          if (n >= p.min && n <= p.max) p.onChange(n)
        }}
        onBlur={() => setText(String(p.value))}
      />
    </label>
  )
}

function Choice<T extends string>(p: {
  label: string
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}) {
  return (
    <label className="wp-ex-field">
      <span>{p.label}</span>
      <select
        className="wp-ms-input"
        value={p.value}
        onChange={(e) => p.onChange(e.target.value as T)}
      >
        {p.options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}

const FITS: [string, ManuscriptStringKey, FitItem[]][] = [
  ['margin', 'manuscriptFitMargins', ['left', 'right', 'top', 'bottom']],
  ['font', 'manuscriptFitFont', ['font']],
  ['line', 'manuscriptFitLine', ['line']],
]

async function pdfPages(html: string): Promise<number> {
  const made = await window.markdownApi.renderPrintPreview({ html, cssPageSize: true })
  if (!made.ok) throw new Error(made.error)
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  GlobalWorkerOptions.workerSrc = workerUrl
  const pdf = await getDocument({ data: made.pdf }).promise
  const pages = pdf.numPages
  void pdf.loadingTask.destroy()
  return pages
}

export function ExportDialog({
  store,
  manifest,
  saveOpenChapter,
  onPageSetup,
  onClose,
}: {
  store: ProjectStore
  manifest: Manifest
  /** write the open chapter's unsaved edits; false when that failed */
  saveOpenChapter: () => Promise<boolean>
  onPageSetup: (page: PageSetup) => Promise<unknown>
  onClose: () => void
}) {
  const tx = useManuscriptText()
  const ref = useRef<HTMLDialogElement>(null)
  const [page, setPage] = useState(manifest.pageSetup ?? DEFAULT_PAGE_SETUP)
  const [options, setOptions] = useState<CompileOptions>({ sceneTitles: false, separators: true })
  const [kind, setKind] = useState<Kind>('docx')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null)
  useEffect(() => ref.current?.showModal(), [])
  const set = (patch: Partial<PageSetup>) => setPage((was) => ({ ...was, ...patch }))

  // WordPerfect's Make It Fit: the margins, letters and lines that fill the pages asked for
  const [target, setTarget] = useState(10)
  const [fits, setFits] = useState<ReadonlySet<string>>(new Set(['margin', 'font', 'line']))
  const [fitting, setFitting] = useState(false)
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => void (gone.current = true)
  }, [])
  // the boxes hold their own text: they are made anew with the values found
  const [made, setMade] = useState(0)
  const fit = async () => {
    setFitting(true)
    try {
      if (!(await saveOpenChapter())) throw new Error(tx('manuscriptExportUnsaved'))
      const pieces = await collectManuscript(store, manifest, options)
      const pictures = new Pictures(store, (src) => window.markdownApi.readImage(src))
      let tries = 0
      const items = FITS.flatMap(([key, , of]) => (fits.has(key) ? of : []))
      const found = await makeItFit(page, items, target, async (setup) => {
        if (gone.current) throw new Error('closed')
        setNote({ text: tx('manuscriptFitting', { n: ++tries }), error: false })
        return pdfPages(await manuscriptPrintHtml(manifest.title, pieces, setup, pictures))
      })
      if (found.kind === 'ok') {
        setPage(found.setup)
        setMade((n) => n + 1)
      }
      const key = {
        ok: 'manuscriptFitDone',
        tooLong: 'manuscriptFitLong',
        tooShort: 'manuscriptFitShort',
      }
      setNote({
        text: tx(key[found.kind] as ManuscriptStringKey, { n: found.pages }),
        error: found.kind !== 'ok',
      })
    } catch (e) {
      if (gone.current) return
      const text =
        e instanceof MissingChapter
          ? tx('manuscriptExportNoChapter', { title: e.message })
          : tx('manuscriptFitFailed', { error: String(e).slice(0, 200) })
      setNote({ text, error: true })
    } finally {
      setFitting(false)
    }
  }

  const run = async () => {
    setBusy(true)
    setNote(null)
    try {
      if (!(await saveOpenChapter())) throw new Error(tx('manuscriptExportUnsaved'))
      if (JSON.stringify(page) !== JSON.stringify(manifest.pageSetup ?? DEFAULT_PAGE_SETUP))
        await onPageSetup(page)
      const pieces = await collectManuscript(store, manifest, options)
      const pictures = new Pictures(store, (src) => window.markdownApi.readImage(src))
      const suggestedName = safeFileName(manifest.title)
      let result
      if (kind === 'pdf') {
        const html = await manuscriptPrintHtml(manifest.title, pieces, page, pictures)
        result = await window.markdownApi.exportPdf({ html, suggestedName, cssPageSize: true })
      } else {
        const bytes = await manuscriptDocx(
          manifest.title,
          pieces,
          page,
          pictures,
          async (source, language) => {
            const drawn = await renderDiagram(language, source, 600)
            return drawn.ok ? diagramSvgToPng(drawn.svg, 600) : null
          },
          kind === 'hwp',
        )
        const base64 = toBase64(bytes)
        result =
          kind === 'hwp'
            ? await window.markdownApi.exportHwp({ base64, suggestedName })
            : await window.markdownApi.exportDocx({ base64, suggestedName, mode: 'dialog' })
      }
      if (!result.ok) throw new Error(result.error)
      if ('canceled' in result) return
      if (pictures.missing.size)
        setNote({
          text: tx('manuscriptExportMissing', {
            n: String(pictures.missing.size),
            files: [...pictures.missing].slice(0, 3).join(', ').slice(0, 200),
          }),
          error: true,
        })
      else setNote({ text: tx('manuscriptExportDone'), error: false })
    } catch (e) {
      const text =
        e instanceof MissingChapter
          ? tx('manuscriptExportNoChapter', { title: e.message })
          : tx('manuscriptExportFailed', { error: String(e).slice(0, 200) })
      setNote({ text, error: true })
    } finally {
      setBusy(false)
    }
  }

  const check = (label: string, on: boolean, change: (on: boolean) => void): ReactNode => (
    <label className="wp-wt-check">
      <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />
      {label}
    </label>
  )
  const text = (label: string, value: string, change: (value: string) => void): ReactNode => (
    <label className="wp-ex-field wide">
      <span>{label}</span>
      <input
        className="wp-ms-input"
        maxLength={200}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  )

  return (
    <dialog
      ref={ref}
      className="wp-wt"
      aria-labelledby="wp-ex-title"
      onCancel={(e) => busy && e.preventDefault()}
      onClose={onClose}
    >
      <h2 id="wp-ex-title" className="wp-wt-title">
        {tx('manuscriptExport')}
      </h2>
      <div className="wp-wt-body">
        <section>
          <h3 className="wp-wt-h">{tx('manuscriptExportKind')}</h3>
          <div className="wp-ex-kinds" role="radiogroup" aria-label={tx('manuscriptExportKind')}>
            {KINDS.map(([value, label]) => (
              <label key={value} className="wp-wt-check">
                <input
                  type="radio"
                  name="wp-ex-kind"
                  checked={kind === value}
                  onChange={() => setKind(value)}
                />
                {tx(label)}
              </label>
            ))}
          </div>
        </section>
        <section>
          <h3 className="wp-wt-h">{tx('manuscriptExportContents')}</h3>
          {check(tx('manuscriptExportCover'), page.titlePage, (titlePage) => set({ titlePage }))}
          {check(tx('manuscriptExportToc'), page.toc, (toc) => set({ toc }))}
          {check(tx('manuscriptExportChapterNames'), options.sceneTitles, (sceneTitles) =>
            setOptions({ ...options, sceneTitles }),
          )}
          {check(tx('manuscriptExportSeparators'), options.separators, (separators) =>
            setOptions({ ...options, separators }),
          )}
        </section>
        <section>
          <h3 className="wp-wt-h">{tx('manuscriptExportPage')}</h3>
          <div className="wp-ex-grid">
            <Choice
              label={tx('manuscriptExportPaper')}
              value={page.paper}
              options={(Object.keys(PAPERS) as PageSetup['paper'][]).map((p) => [p, p])}
              onChange={(paper) => set({ paper })}
            />
            <Choice
              label={tx('manuscriptExportDirection')}
              value={page.landscape ? 'landscape' : 'portrait'}
              options={[
                ['portrait', tx('manuscriptExportPortrait')],
                ['landscape', tx('manuscriptExportLandscape')],
              ]}
              onChange={(v) => set({ landscape: v === 'landscape' })}
            />
            {SIDES.map(([side, label]) => (
              <NumberBox
                key={`${side}${made}`}
                label={tx(label)}
                value={page.margin[side]}
                min={0}
                max={60}
                step={0.5}
                onChange={(mm) =>
                  setPage((was) => ({ ...was, margin: { ...was.margin, [side]: mm } }))
                }
              />
            ))}
            <NumberBox
              key={`font${made}`}
              label={tx('manuscriptExportFont')}
              value={page.fontPt}
              min={7}
              max={18}
              step={0.5}
              onChange={(fontPt) => set({ fontPt })}
            />
            <NumberBox
              key={`line${made}`}
              label={tx('manuscriptExportLine')}
              value={page.lineHeight}
              min={1.1}
              max={2.6}
              step={0.1}
              onChange={(lineHeight) => set({ lineHeight })}
            />
            <Choice
              label={tx('manuscriptExportNewPage')}
              value={page.newPageFor}
              options={[
                ['none', tx('manuscriptExportNewPageNone')],
                ['part', tx('manuscriptExportNewPagePart')],
                ['chapter', tx('manuscriptExportNewPageChapter')],
              ]}
              onChange={(newPageFor) => set({ newPageFor })}
            />
            <Choice
              label={tx('manuscriptExportColumns')}
              value={String(page.columns) as '1' | '2' | '3'}
              options={[
                ['1', '1'],
                ['2', '2'],
                ['3', '3'],
              ]}
              onChange={(v) => set({ columns: Number(v) as PageSetup['columns'] })}
            />
            <Choice
              label={tx('manuscriptExportNumber')}
              value={page.pageNumber}
              options={[
                ['none', tx('manuscriptExportNumberNone')],
                ['plain', '1'],
                ['dash', '- 1 -'],
                ['ofTotal', '1 / 10'],
              ]}
              onChange={(pageNumber) => set({ pageNumber })}
            />
            {text(tx('manuscriptExportHeader'), page.header, (header) => set({ header }))}
            {text(tx('manuscriptExportFooter'), page.footer, (footer) => set({ footer }))}
          </div>
          <p className="wp-wt-hint">{tx('manuscriptExportHint')}</p>
        </section>
        <section>
          <h3 className="wp-wt-h">{tx('manuscriptFit')}</h3>
          <div className="wp-ex-fit">
            <NumberBox
              label={tx('manuscriptFitPages')}
              value={target}
              min={1}
              max={2000}
              step={1}
              onChange={(n) => setTarget(Math.round(n))}
            />
            {FITS.map(([key, label]) => (
              <span key={key}>
                {check(tx(label), fits.has(key), (on) =>
                  setFits((was) => new Set(on ? [...was, key] : [...was].filter((k) => k !== key))),
                )}
              </span>
            ))}
            <button
              type="button"
              className="wp-wt-btn"
              disabled={busy || fitting || fits.size === 0}
              onClick={() => void fit()}
            >
              {tx('manuscriptFitRun')}
            </button>
          </div>
          <p className="wp-wt-hint">{tx('manuscriptFitHint')}</p>
        </section>
      </div>
      {note && (
        <p
          className={note.error ? 'wp-wt-error wp-ex-note' : 'wp-wt-hint wp-ex-note'}
          role={note.error ? 'alert' : 'status'}
        >
          {note.text}
        </p>
      )}
      <div className="wp-wt-foot">
        <button type="button" className="wp-wt-btn" disabled={busy} onClick={onClose}>
          {tx('manuscriptCountClose')}
        </button>
        <button
          type="button"
          className="wp-wt-btn primary"
          disabled={busy || fitting}
          onClick={() => void run()}
        >
          {tx(busy ? 'manuscriptExporting' : 'manuscriptExportRun')}
        </button>
      </div>
    </dialog>
  )
}
