/**
 * wordpad2: the corkboard (Scrivener's index cards). One card per chapter,
 * grouped by part: its title opens the chapter, the synopsis and the goal are
 * written to wordpad.json when the field is left.
 */
import { useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { Count, Manifest, NodeId, SceneNode, TreeNode } from '@wordpad2/manuscript'
import { IconClose } from '../../../../docs/src/renderer/components/icons'
import { useManuscriptText } from './strings'

interface Group {
  id: string
  title: string | null
  scenes: SceneNode[]
}

/** parts in outline order; chapters outside any part form a group of their own */
export function corkboardGroups(tree: readonly TreeNode[]): Group[] {
  const groups: Group[] = []
  const loose: SceneNode[] = []
  const scenesIn = (nodes: readonly TreeNode[]): SceneNode[] =>
    nodes.flatMap((n) => (n.kind === 'scene' ? [n] : scenesIn(n.children)))
  for (const node of tree) {
    if (node.kind === 'scene') loose.push(node)
    else groups.push({ id: node.id, title: node.title, scenes: scenesIn(node.children) })
  }
  if (loose.length) groups.unshift({ id: '', title: null, scenes: loose })
  return groups
}

export function Corkboard({
  manifest,
  counts,
  lang,
  activeId,
  onOpen,
  onSynopsis,
  onTarget,
  onClose,
}: {
  manifest: Manifest
  counts: ReadonlyMap<NodeId, Count>
  lang: string
  activeId: NodeId | null
  onOpen: (scene: SceneNode) => void
  onSynopsis: (id: NodeId, synopsis: string) => void
  onTarget: (id: NodeId, target: number | null) => void
  onClose: () => void
}): ReactElement {
  const tx = useManuscriptText()
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const number = (n: number) => n.toLocaleString(lang)

  return (
    <div className="wp-cork" role="dialog" aria-modal="true" aria-label={tx('manuscriptCorkboard')}>
      <div className="wp-cork-head">
        <span className="wp-cork-title">
          {tx('manuscriptCorkboard')} · {manifest.title}
        </span>
        <button
          ref={closeRef}
          type="button"
          className="wp-ms-icon"
          title={tx('manuscriptCloseBoard')}
          aria-label={tx('manuscriptCloseBoard')}
          onClick={onClose}
        >
          <IconClose size={16} />
        </button>
      </div>
      <div className="wp-cork-body">
        {corkboardGroups(manifest.tree).map((group) => (
          <section key={group.id || 'loose'} className="wp-cork-group">
            <h2 className="wp-cork-group-title">{group.title ?? tx('manuscriptUngrouped')}</h2>
            {group.scenes.length === 0 ? (
              <p className="wp-ms-hint">{tx('manuscriptNoChapters')}</p>
            ) : (
              <ul className="wp-cork-cards">
                {group.scenes.map((scene) => {
                  const chars = counts.get(scene.id)?.chars ?? 0
                  return (
                    <li
                      key={scene.id}
                      className={`wp-cork-card${scene.id === activeId ? ' active' : ''}`}
                    >
                      <button
                        type="button"
                        className="wp-cork-card-title"
                        onClick={() => onOpen(scene)}
                      >
                        {scene.title}
                      </button>
                      <CardField
                        multiline
                        label={tx('manuscriptSynopsis')}
                        value={scene.synopsis ?? ''}
                        onCommit={(text) => onSynopsis(scene.id, text)}
                      />
                      <div className="wp-cork-card-foot">
                        <span className="wp-cork-count">
                          {scene.target
                            ? tx('manuscriptCharsOf', {
                                n: number(chars),
                                target: number(scene.target),
                              })
                            : tx('manuscriptChars', { n: number(chars) })}
                        </span>
                        <CardField
                          label={tx('manuscriptTarget')}
                          value={scene.target ? String(scene.target) : ''}
                          numeric
                          onCommit={(text) => onTarget(scene.id, text.trim() ? Number(text) : null)}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}

/** a field that reports its text when left, only when it changed */
function CardField({
  label,
  value,
  multiline,
  numeric,
  onCommit,
}: {
  label: string
  value: string
  multiline?: boolean
  numeric?: boolean
  onCommit: (text: string) => void
}): ReactElement {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const commit = () => {
    if (text !== value) onCommit(text)
  }
  return multiline ? (
    <textarea
      className="wp-cork-synopsis"
      aria-label={label}
      placeholder={label}
      value={text}
      rows={4}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
    />
  ) : (
    <input
      className="wp-ms-input wp-cork-target"
      aria-label={label}
      placeholder={label}
      inputMode={numeric ? 'numeric' : undefined}
      value={text}
      onChange={(e) => setText(numeric ? e.target.value.replace(/[^\d]/g, '') : e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
      }}
    />
  )
}
