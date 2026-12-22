// wordpad2 fork: the lines the count dialog counts
import { expect, it } from 'vitest'
import { Schema } from '@tiptap/pm/model'
import { linesOf } from '../src/renderer/manuscript/ChapterCount'

const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: { content: 'inline*' },
    text: { group: 'inline' },
    hardBreak: { group: 'inline', inline: true },
    image: { group: 'inline', inline: true },
  },
  marks: { trackDelete: {} },
})
const p = (...kids: Parameters<typeof schema.node>[2][]) =>
  schema.node('paragraph', null, kids as never)
const doc = schema.node('doc', null, [
  p(
    schema.text('가나'),
    schema.text('지움', [schema.mark('trackDelete')]),
    schema.node('image'),
    schema.text('다'),
    schema.node('hardBreak'),
    schema.text('라'),
  ),
  p(),
  p(schema.text('마바사')),
])

it('takes every line, without tracked deletions and pictures', () => {
  expect(linesOf(doc)).toEqual(['가나다\n라', '', '마바사'])
})

it('takes only what is selected', () => {
  // from after 가 to after 마
  const end = doc.content.size - 1
  expect(linesOf(doc, 2, end - 2)).toEqual(['나다\n라', '', '마'])
  expect(linesOf(doc, end - 1, end)).toEqual(['사'])
})
