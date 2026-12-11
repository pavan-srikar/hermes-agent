import { describe, expect, it } from 'vitest'

import { threadMessageIndex, threadResponseParts, threadUserOrdinal } from './thread-message-index'

const rows = [
  { id: 'u1', role: 'user' },
  { id: 'a1', role: 'assistant' },
  { id: 'u2', role: 'user' },
  { id: 'a2', role: 'assistant' }
]

describe('thread message index', () => {
  it('finds a row index and a user ordinal, or reports none', () => {
    expect(threadMessageIndex(rows, 'a2')).toBe(3)
    expect(threadMessageIndex(rows, 'missing')).toBe(-1)
    expect(threadUserOrdinal(rows, 'u2')).toBe(1)
    expect(threadUserOrdinal(rows, 'a1')).toBeNull()
  })

  it('is keyed by array identity, so a new transcript array is re-indexed', () => {
    expect(threadMessageIndex(rows, 'a2')).toBe(3)

    const next = [{ id: 'u0', role: 'user' }, ...rows]

    expect(threadMessageIndex(next, 'a2')).toBe(4)
    expect(threadUserOrdinal(next, 'u2')).toBe(2)
  })
})

describe('threadResponseParts', () => {
  const parts = (label: string) => [{ type: 'text', text: label }]

  const messages = [
    { id: 'u1', parts: parts('prompt') },
    { id: 'a1', parts: [...parts('editing'), { type: 'tool-call', toolName: 'write_file' }] },
    { id: 'a2', parts: parts('done') }
  ]

  it('flattens every row of the group, in transcript order', () => {
    expect(
      threadResponseParts(messages, ['a1', 'a2']).map(part => (part as { type?: string }).type)
    ).toEqual(['text', 'tool-call', 'text'])
  })

  it('returns the same array for the same snapshot, so the card can memoize on it', () => {
    expect(threadResponseParts(messages, ['a1', 'a2'])).toBe(threadResponseParts(messages, ['a1', 'a2']))
  })

  it('re-reads a replaced transcript array', () => {
    const first = threadResponseParts(messages, ['a1', 'a2'])
    const next = [...messages.slice(0, 2), { id: 'a2', parts: [...parts('done'), { type: 'tool-call' }] }]

    expect(threadResponseParts(next, ['a1', 'a2'])).not.toBe(first)
    expect(threadResponseParts(next, ['a1', 'a2'])).toHaveLength(4)
  })

  it('ignores an id the snapshot no longer holds', () => {
    expect(threadResponseParts(messages, ['a1', 'gone'])).toHaveLength(2)
  })
})
