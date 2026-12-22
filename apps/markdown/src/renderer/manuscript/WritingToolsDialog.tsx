// wordpad2 fork: snippets (this manuscript's tools.json) and autocorrect (this PC) in one window
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactElement } from 'react'
import {
  DEFAULT_QUICK_CORRECT,
  readSnippets,
  writeSnippets,
  type ProjectStore,
  type Snippet,
} from '@wordpad2/manuscript'
import { IconClose } from '../../../../docs/src/renderer/components/icons'
import { dictionaryReady, myWords, refreshSpelling, saveMyWords } from './spelling'
import { useManuscriptText } from './strings'
import { quickCorrectPrefs, saveWritingPrefs, snippetSource, tabSnippets } from './writingKeys'

export function WritingToolsDialog({
  store,
  onClose,
}: {
  store: ProjectStore
  onClose: () => void
}): ReactElement {
  const tx = useManuscriptText()
  const ref = useRef<HTMLDialogElement>(null)
  const [snippets, setSnippets] = useState<readonly Snippet[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState(tabSnippets)
  const [prefs, setPrefs] = useState(quickCorrectPrefs)
  const [mine, setMine] = useState(() => myWords().join('\n'))
  const [ready] = useState(() => {
    const speller = window.wordpad2Manuscript
    return !speller || dictionaryReady(speller)
  })
  const [wrong, setWrong] = useState('')
  const [right, setRight] = useState('')

  useEffect(() => ref.current?.showModal(), [])
  useEffect(() => {
    readSnippets(store).then(setSnippets, (e: unknown) =>
      setError(tx('manuscriptSnippetsBroken', { error: String(e).slice(0, 200) })),
    )
    // once per opening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store])

  const setSnippet = (i: number, patch: Partial<Snippet>) =>
    setSnippets((list) => list && list.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  // what is still in the two boxes counts too, so that pressing Save right away does not lose it
  const entries = wrong.trim()
    ? [...prefs.entries.filter(([w]) => w !== wrong.trim()), [wrong.trim(), right] as const]
    : prefs.entries
  const add = () => {
    setPrefs({ ...prefs, entries })
    setWrong('')
    setRight('')
  }
  const onAddKey = (e: KeyboardEvent) => {
    // Korean IME: Enter that ends a composition does not add
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (wrong.trim()) add()
  }
  const save = async () => {
    if (snippets) {
      const kept = snippets.filter((s) => s.trigger && s.text)
      try {
        await writeSnippets(store, kept)
      } catch (e) {
        setError(tx('manuscriptSnippetsNotSaved', { error: String(e).slice(0, 200) }))
        return
      }
      snippetSource.current = kept
    }
    saveWritingPrefs({ ...prefs, entries }, tab)
    saveMyWords(mine.split(/\s+/).filter(Boolean))
    refreshSpelling()
    onClose()
  }
  const flag = (k: 'on' | 'sentenceCaps' | 'twoCaps' | 'doubleSpace', label: string) => (
    <label className="wp-wt-check">
      <input
        type="checkbox"
        checked={prefs[k]}
        disabled={k !== 'on' && !prefs.on}
        onChange={(e) => setPrefs({ ...prefs, [k]: e.target.checked })}
      />
      {label}
    </label>
  )

  return (
    <dialog ref={ref} className="wp-wt" aria-labelledby="wp-wt-title" onClose={onClose}>
      <h2 id="wp-wt-title" className="wp-wt-title">
        {tx('manuscriptWritingTools')}
      </h2>
      <div className="wp-wt-body">
        <section>
          <h3 className="wp-wt-h">{tx('manuscriptSnippets')}</h3>
          <p className="wp-wt-hint">{tx('manuscriptSnippetsHint')}</p>
          <label className="wp-wt-check">
            <input type="checkbox" checked={tab} onChange={(e) => setTab(e.target.checked)} />
            {tx('manuscriptTabSnippets')}
          </label>
          {error && (
            <p className="wp-wt-error" role="alert">
              {error}
            </p>
          )}
          {snippets && (
            <>
              <ul className="wp-wt-list" aria-label={tx('manuscriptSnippets')}>
                {snippets.map((s, i) => (
                  <li key={i}>
                    <input
                      className="wp-ms-input wp-wt-word"
                      aria-label={tx('manuscriptSnippetTrigger', { n: i + 1 })}
                      placeholder={tx('manuscriptSnippetTriggerHint')}
                      value={s.trigger}
                      onChange={(e) =>
                        setSnippet(i, { trigger: e.target.value.replace(/\s/g, '') })
                      }
                    />
                    <textarea
                      className="wp-ms-input wp-wt-text"
                      aria-label={tx('manuscriptSnippetText', { n: i + 1 })}
                      placeholder={tx('manuscriptSnippetTextHint')}
                      rows={2}
                      value={s.text}
                      onChange={(e) => setSnippet(i, { text: e.target.value })}
                    />
                    <button
                      type="button"
                      className="wp-ms-icon"
                      title={tx('manuscriptSnippetRemove', { n: i + 1 })}
                      aria-label={tx('manuscriptSnippetRemove', { n: i + 1 })}
                      onClick={() => setSnippets(snippets.filter((_, j) => j !== i))}
                    >
                      <IconClose size={16} />
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="wp-ms-tool"
                onClick={() => setSnippets([...snippets, { trigger: '', text: '' }])}
              >
                {tx('manuscriptSnippetAdd')}
              </button>
            </>
          )}
        </section>
        <section>
          <h3 className="wp-wt-h">{tx('manuscriptQuickCorrect')}</h3>
          {flag('on', tx('manuscriptQuickCorrectOn'))}
          {flag('twoCaps', tx('manuscriptTwoCaps'))}
          {flag('sentenceCaps', tx('manuscriptSentenceCaps'))}
          {flag('doubleSpace', tx('manuscriptDoubleSpace'))}
          <div className="wp-wt-add">
            <input
              className="wp-ms-input"
              aria-label={tx('manuscriptWrongWord')}
              placeholder={tx('manuscriptWrongWord')}
              value={wrong}
              disabled={!prefs.on}
              onChange={(e) => setWrong(e.target.value.replace(/\s/g, ''))}
              onKeyDown={onAddKey}
            />
            <span aria-hidden>→</span>
            <input
              className="wp-ms-input"
              aria-label={tx('manuscriptRightWord')}
              placeholder={tx('manuscriptRightWord')}
              value={right}
              disabled={!prefs.on}
              onChange={(e) => setRight(e.target.value)}
              onKeyDown={onAddKey}
            />
            <button
              type="button"
              className="wp-ms-tool"
              disabled={!prefs.on || !wrong.trim()}
              onClick={add}
            >
              {tx('manuscriptWordAdd')}
            </button>
          </div>
          <ul className="wp-wt-list wp-wt-words" aria-label={tx('manuscriptQuickCorrectWords')}>
            {prefs.entries.map(([w, r]) => (
              <li key={w}>
                <span>
                  {w} → {r || tx('manuscriptWordErased')}
                </span>
                <button
                  type="button"
                  className="wp-ms-icon"
                  title={tx('manuscriptWordRemove', { word: w })}
                  aria-label={tx('manuscriptWordRemove', { word: w })}
                  disabled={!prefs.on}
                  onClick={() =>
                    setPrefs({ ...prefs, entries: prefs.entries.filter(([x]) => x !== w) })
                  }
                >
                  <IconClose size={16} />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="wp-ms-tool"
            onClick={() => setPrefs(DEFAULT_QUICK_CORRECT)}
          >
            {tx('manuscriptQuickCorrectReset')}
          </button>
        </section>
        <section>
          <h3 className="wp-wt-h">{tx('manuscriptMyWords')}</h3>
          <p className="wp-wt-hint">{tx('manuscriptMyWordsHint')}</p>
          {!ready && <p className="wp-wt-error">{tx('manuscriptDictionaryMissing')}</p>}
          <textarea
            className="wp-ms-input wp-wt-text wp-wt-mine"
            aria-label={tx('manuscriptMyWords')}
            rows={4}
            spellCheck={false}
            value={mine}
            onChange={(e) => setMine(e.target.value)}
          />
        </section>
      </div>
      <div className="wp-wt-foot">
        <button type="button" className="wp-wt-btn" onClick={onClose}>
          {tx('manuscriptToolsCancel')}
        </button>
        <button type="button" className="wp-wt-btn primary" onClick={() => void save()}>
          {tx('manuscriptToolsSave')}
        </button>
      </div>
    </dialog>
  )
}
