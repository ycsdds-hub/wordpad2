// wordpad2 fork: find and replace in all chapters, and the replace sets kept in tools.json
// (wordpad src/ui/SearchPanel.tsx)
import { useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import {
  readMacros,
  writeMacros,
  type Macro,
  type MacroStep,
  type ProjectStore,
  type SceneNode,
} from '@wordpad2/manuscript'
import { ClosedChapters, compileSteps, findInDoc, replaceIn, type Match } from './searchChapters'
import { useManuscriptText, type ManuscriptStringKey } from './strings'

type Found = { scene: SceneNode; matches: Match[] }
type Toggle = 'caseSensitive' | 'wholeWord' | 'regex'
const TOGGLES: [Toggle, ManuscriptStringKey][] = [
  ['caseSensitive', 'manuscriptFindCase'],
  ['wholeWord', 'manuscriptFindWord'],
  ['regex', 'manuscriptFindRegex'],
]

export function SearchView({
  store,
  scenes,
  isOpen,
  editor,
  onJump,
  onChanged,
  onBack,
}: {
  store: ProjectStore
  /** in the order of the outline */
  scenes: SceneNode[]
  isOpen: (scene: SceneNode) => boolean
  /** the editor, while it shows a chapter */
  editor: Editor | null
  /** open the chapter; false when it could not */
  onJump: (scene: SceneNode) => Promise<boolean>
  /** chapter files were written */
  onChanged: () => void
  onBack: () => void
}) {
  const tx = useManuscriptText()
  const [step, setStep] = useState<MacroStep>({
    query: '',
    replacement: '',
    regex: false,
    caseSensitive: false,
    wholeWord: false,
  })
  const [found, setFound] = useState<Found[]>([])
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [macros, setMacros] = useState<Macro[]>([])
  const [macroId, setMacroId] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    let live = true
    readMacros(store).then(
      (list) => live && setMacros(list),
      (e: unknown) => live && setNote({ text: String(e).slice(0, 200), error: true }),
    )
    return () => {
      live = false
    }
  }, [store])

  const tell = (text: string) => setNote({ text, error: false })
  const work = async (job: (closed: ClosedChapters) => Promise<void>) => {
    setBusy(true)
    const closed = new ClosedChapters(store)
    try {
      await job(closed)
    } catch (e) {
      setNote({ text: tx('manuscriptFindFailed', { error: String(e).slice(0, 200) }), error: true })
    } finally {
      closed.destroy()
      setBusy(false)
    }
  }
  /** the live editor of the open chapter, null for a closed one */
  const live = (scene: SceneNode): Editor | null => {
    if (!isOpen(scene)) return null
    if (!editor) throw new Error(scene.title)
    return editor
  }

  const search = async (closed: ClosedChapters): Promise<number> => {
    const { re } = compileSteps([step])[0]!
    const out: Found[] = []
    for (const scene of scenes) {
      const open = live(scene)
      const matches = open ? findInDoc(open.state.doc, re) : await closed.find(scene, re)
      if (matches.length) out.push({ scene, matches })
    }
    setFound(out)
    return out.reduce((n, f) => n + f.matches.length, 0)
  }
  const find = () =>
    work(async (closed) => {
      const n = await search(closed)
      tell(n ? tx('manuscriptFound', { n }) : tx('manuscriptFoundNone'))
    })

  const replaceAll = (steps: readonly MacroStep[]) =>
    work(async (closed) => {
      const made = compileSteps(steps)
      let n = 0
      let chapters = 0
      try {
        for (const scene of scenes) {
          const open = live(scene)
          const here = open
            ? replaceIn(open, made)
            : await closed.replace(scene, made, tx('manuscriptReplaceSnapshot'))
          n += here
          if (here) chapters++
        }
      } finally {
        setFound([])
        if (n) onChanged()
        // also when a chapter failed: what was replaced before it stays
        tell(n ? tx('manuscriptReplaced', { n, chapters }) : tx('manuscriptFoundNone'))
      }
    })

  const replaceOne = (scene: SceneNode, m: Match) =>
    work(async (closed) => {
      const made = compileSteps([step])
      const open = live(scene)
      // only where the same words still stand
      const n = open
        ? replaceIn(open, made, m)
        : await closed.replace(scene, made, tx('manuscriptReplaceSnapshot'), m)
      if (n) onChanged()
      await search(closed)
      tell(n ? tx('manuscriptReplaced', { n, chapters: 1 }) : tx('manuscriptFoundMoved'))
    })

  const jump = async (scene: SceneNode, m: Match) => {
    if (!editor) return void setNote({ text: scene.title, error: true })
    if (!isOpen(scene) && !(await onJump(scene))) return
    const { re } = compileSteps([step])[0]!
    // the text can have changed since: the same words nearest to that place
    const near = findInDoc(editor.state.doc, re)
      .filter((x) => x.text === m.text)
      .sort((a, b) => Math.abs(a.from - m.from) - Math.abs(b.from - m.from))[0]
    if (!near) return tell(tx('manuscriptFoundMoved'))
    editor.chain().focus().setTextSelection(near).scrollIntoView().run()
  }

  const saveMacros = async (next: Macro[], selectId: string) => {
    try {
      await writeMacros(store, next)
      setMacros(next)
      setMacroId(selectId)
    } catch (e) {
      setNote({ text: String(e).slice(0, 200), error: true })
    }
  }
  const macro = macros.find((m) => m.id === macroId)
  const addToMacro = () => {
    if (macro)
      return saveMacros(
        macros.map((m) => (m === macro ? { ...m, steps: [...m.steps, step] } : m)),
        macro.id,
      )
    const made = {
      id: crypto.randomUUID().replace(/-/g, '').slice(0, 12),
      name: `${step.query} → ${step.replacement}`.slice(0, 60),
      steps: [step],
    }
    return saveMacros([...macros, made], made.id)
  }

  return (
    <div className="wp-ms-snaps">
      <div className="wp-ms-tools">
        <button type="button" className="wp-ms-tool" onClick={onBack}>
          {tx('manuscriptBack')}
        </button>
        <span className="wp-ms-snaps-title">{tx('manuscriptFindAll')}</span>
      </div>
      <form
        className="wp-find"
        onSubmit={(e) => {
          e.preventDefault()
          if (step.query && !busy) void find()
        }}
      >
        <input
          ref={input}
          className="wp-ms-input"
          aria-label={tx('manuscriptFindWhat')}
          placeholder={tx('manuscriptFindWhat')}
          value={step.query}
          onChange={(e) => setStep({ ...step, query: e.target.value })}
        />
        <input
          className="wp-ms-input"
          aria-label={tx('manuscriptReplaceWith')}
          placeholder={tx('manuscriptReplaceWith')}
          value={step.replacement}
          onChange={(e) => setStep({ ...step, replacement: e.target.value })}
        />
        {TOGGLES.map(([key, label]) => (
          <label key={key} className="wp-wt-check">
            <input
              type="checkbox"
              checked={step[key]}
              onChange={(e) => setStep({ ...step, [key]: e.target.checked })}
            />
            {tx(label)}
          </label>
        ))}
        <div className="wp-find-row">
          <button type="submit" className="wp-ms-tool" disabled={busy || !step.query}>
            {tx('manuscriptFind')}
          </button>
          <button
            type="button"
            className="wp-ms-tool"
            disabled={busy || !step.query}
            onClick={() => void replaceAll([step])}
          >
            {tx('manuscriptReplaceAll')}
          </button>
        </div>
      </form>
      {note && (
        <div className={`wp-ms-notice${note.error ? '' : ' told'}`} role="status">
          {note.text}
        </div>
      )}
      <div className="wp-find-results">
        {found.map(({ scene, matches }) => (
          <section key={scene.id} aria-label={scene.title}>
            <h3 className="wp-wt-h">
              {scene.title} ({matches.length})
            </h3>
            {matches.slice(0, 200).map((m) => (
              <div key={m.from} className="wp-find-hit">
                <button type="button" onClick={() => void jump(scene, m)}>
                  {m.before}
                  <mark>{m.text}</mark>
                  {m.after}
                </button>
                <button
                  type="button"
                  className="wp-ms-tool"
                  disabled={busy}
                  onClick={() => void replaceOne(scene, m)}
                >
                  {tx('manuscriptReplaceOne')}
                </button>
              </div>
            ))}
          </section>
        ))}
      </div>
      <details className="wp-find-sets">
        <summary>{tx('manuscriptMacros')}</summary>
        <p className="wp-wt-hint">{tx('manuscriptMacrosHint')}</p>
        <select
          className="wp-ms-input"
          aria-label={tx('manuscriptMacros')}
          value={macroId}
          onChange={(e) => setMacroId(e.target.value)}
        >
          <option value="">{tx('manuscriptMacroNew')}</option>
          {macros.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.steps.length})
            </option>
          ))}
        </select>
        {macro && (
          <>
            <input
              key={macro.id}
              className="wp-ms-input"
              aria-label={tx('manuscriptMacroName')}
              defaultValue={macro.name}
              onBlur={(e) => {
                const name = e.target.value.trim()
                if (name && name !== macro.name)
                  void saveMacros(
                    macros.map((m) => (m === macro ? { ...m, name } : m)),
                    macro.id,
                  )
              }}
            />
            <ol>
              {macro.steps.map((s, i) => (
                <li key={i}>
                  {s.query} → {s.replacement}
                </li>
              ))}
            </ol>
          </>
        )}
        <div className="wp-find-row">
          <button
            type="button"
            className="wp-ms-tool"
            disabled={busy || !step.query}
            onClick={() => void addToMacro()}
          >
            {tx('manuscriptMacroAdd')}
          </button>
          {macro && (
            <>
              <button
                type="button"
                className="wp-ms-tool"
                disabled={busy}
                onClick={() => void replaceAll(macro.steps)}
              >
                {tx('manuscriptMacroRun')}
              </button>
              <button
                type="button"
                className="wp-ms-tool"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(tx('manuscriptMacroRemoveAsk', { name: macro.name })))
                    void saveMacros(
                      macros.filter((m) => m !== macro),
                      '',
                    )
                }}
              >
                {tx('manuscriptMacroRemove')}
              </button>
            </>
          )}
        </div>
      </details>
    </div>
  )
}
