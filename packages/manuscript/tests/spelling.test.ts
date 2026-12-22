// wordpad2 fork: words to spell-check, and names with particles
import { expect, it } from 'vitest'
import { hangulWords, isMyWord } from '../src'

it('takes Hangul runs only', () => {
  expect(hangulWords('그는 OK, 3시에 갔다.').map((w) => w.word)).toEqual(['그는', '시에', '갔다'])
  expect(hangulWords('a 가나')[0]).toEqual({ word: '가나', from: 2, to: 4 })
})

it.each(['김하늘', '김하늘은', '김하늘이는', '김하늘에게는', '김하늘씨까지도', '김하늘이었다'])(
  'knows the name in %s',
  (word) => expect(isMyWord(word, ['김하늘'])).toBe(true),
)

it.each(['김하늘빛깔', '김하', '큰김하늘'])('does not take %s for the name', (word) =>
  expect(isMyWord(word, ['김하늘', ''])).toBe(false),
)
