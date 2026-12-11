import { describe, expect, it } from 'vitest'

import { deriveChangedFiles } from './changed-files'

/** A settled tool-call part. `result` is undefined while the call is running. */
const call = (toolName: string, args: Record<string, unknown>, result?: unknown) => ({
  type: 'tool-call' as const,
  toolName,
  args,
  ...(result === undefined ? {} : { result })
})

const write = (path: string, content: string, result: unknown = { bytes_written: content.length, verified: true }) =>
  call('write_file', { content, path }, result)

const PATCH_DIFF = '--- a/docs/README.md\n+++ b/docs/README.md\n@@ -1 +1,3 @@\n a\n+b\n+c'

describe('deriveChangedFiles', () => {
  it('counts a landed write_file, whose result carries no diff', () => {
    // The regression: write_file results are { bytes_written, verified, lint } —
    // no diff — so a diff-gated card dropped every file a turn wrote outright.
    const rows = deriveChangedFiles([write('docs/AGENTS.md', 'one\ntwo\n')])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ added: 2, diskPath: 'docs/AGENTS.md', name: 'AGENTS.md', path: 'docs/AGENTS.md', removed: 0 })
  })

  it('reads a result delivered as a JSON string', () => {
    const rows = deriveChangedFiles([write('new.md', 'hi\n', '{"bytes_written": 3, "verified": true}')])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ added: 1, name: 'new.md', removed: 0 })
  })

  it('does not count the trailing newline as an extra added line', () => {
    expect(deriveChangedFiles([write('a.md', 'x\ny\n')])[0].added).toBe(2)
    expect(deriveChangedFiles([write('a.md', 'x\ny')])[0].added).toBe(2)
  })

  it('skips a write still running and a failed one', () => {
    expect(deriveChangedFiles([call('write_file', { content: 'x', path: 'a.md' })])).toEqual([])
    expect(deriveChangedFiles([write('a.md', 'x', { error: 'disk full' })])).toEqual([])
    expect(deriveChangedFiles([{ ...write('a.md', 'x'), isError: true }])).toEqual([])
  })

  it('still counts a patch diff, and folds a write to the same file into its row', () => {
    const rows = deriveChangedFiles([
      call('patch', { path: 'docs/README.md' }, { diff: PATCH_DIFF, success: true }),
      write('docs/README.md', 'b\nc\n')
    ])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ added: 4, path: 'docs/README.md', removed: 0 })
  })

  it('keeps first-touched order', () => {
    const rows = deriveChangedFiles([write('docs/a.md', 'a\n'), call('patch', { path: 'b.md' }, { diff: PATCH_DIFF })])

    expect(rows.map(row => row.path)).toEqual(['docs/a.md', 'b.md'])
  })

  it('counts edits from an earlier row of the turn, not just the row the card sits in', () => {
    // A turn ends on prose: the card renders in that last row, but the writes
    // are in the tool-only rows before it, so it has to read the whole group.
    const messages = [
      { id: 'a1', parts: [write('notes.md', 'a\nb\n')] },
      { id: 'a2', parts: [{ type: 'text', text: 'Done.' }] }
    ]

    expect(deriveChangedFiles(threadResponseParts(messages, ['a1', 'a2']))).toMatchObject([
      { added: 2, path: 'notes.md', removed: 0 }
    ])
  })
})
