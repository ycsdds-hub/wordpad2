import { describe, expect, it } from 'vitest'
import { subscriptionConnectHelpUrl } from '../src/browser'

describe('subscriptionConnectHelpUrl', () => {
  it('opens the section of each path the connect guide offers', () => {
    expect(subscriptionConnectHelpUrl('claude-code')).toBe('https://github.com/ycsdds-hub/wordpad2/blob/main/docs/wordpad2/ai-connect.md#claude')
    expect(subscriptionConnectHelpUrl('codex')).toBe('https://github.com/ycsdds-hub/wordpad2/blob/main/docs/wordpad2/ai-connect.md#codex')
    expect(subscriptionConnectHelpUrl('free')).toBe('https://github.com/ycsdds-hub/wordpad2/blob/main/docs/wordpad2/ai-connect.md#free')
  })

  it('opens the top of the page for anything else a renderer sends', () => {
    for (const path of [null, undefined, '', 'toString', '#evil', 'https://example.com', 42]) {
      expect(subscriptionConnectHelpUrl(path)).toBe('https://github.com/ycsdds-hub/wordpad2/blob/main/docs/wordpad2/ai-connect.md')
    }
  })
})
