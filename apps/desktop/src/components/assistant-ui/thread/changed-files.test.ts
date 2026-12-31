import { describe, expect, it } from 'vitest'

import { type ChangedFile, changedFileDir, changedFileTotals, deriveChangedFiles } from './changed-files'
import { threadResponseParts } from './thread-message-index'

const file = (path: string, added: number, removed: number): ChangedFile => ({
  added,
  diskPath: path,
  name: path.split('/').pop() || path,
  path,
  removed
})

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

describe('changedFileTotals', () => {
  it('sums every row', () => {
    expect(changedFileTotals([file('/a.ts', 4, 4), file('/b.ts', 35, 28)])).toEqual({ added: 39, removed: 32 })
  })

  it('is zero for no rows', () => {
    expect(changedFileTotals([])).toEqual({ added: 0, removed: 0 })
  })
})

describe('changedFileDir', () => {
  it('keeps the folder, not the basename', () => {
    expect(changedFileDir('/home/pavan/project/src/api/browserTransport.js')).toBe('/home/pavan/project/src/api')
  })

  it('handles repo-relative paths and backslashes', () => {
    expect(changedFileDir('src\\flow\\browserJob.js')).toBe('src/flow')
  })

  it('is empty for a bare filename', () => {
    expect(changedFileDir('queue.js')).toBe('')
  })
})

describe('deriveChangedFiles', () => {
  it('counts a landed write_file, whose result carries no diff', () => {
    // The regression: write_file results are { bytes_written, verified, lint } —
    // no diff — so a diff-gated card dropped every file a turn wrote outright.
    const rows = deriveChangedFiles([write('docs/AGENTS.md', 'one\ntwo\n')])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ added: 2, diskPath: 'docs/AGENTS.md', name: 'AGENTS.md', path: 'docs/AGENTS.md', removed: 0 })
    expect(rows[0].diff).toContain('+++ b/docs/AGENTS.md')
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

const WRITE_DIFF = '--- /dev/null\n+++ b/docs/NEW.md\n@@ -0,0 +1,2 @@\n+one\n+two'

/** The structured `child_file_changes` a `delegate_task` result carries. */
const childResult = (files: unknown[]) =>
  call('delegate_task', { tasks: [{ goal: 'edit docs' }] }, {
    child_file_changes: [{ subagent_id: 'sa-0-abc', task_index: 0, files }],
    results: []
  })

describe('deriveChangedFiles with subagent edits', () => {
  it('counts a child-only patch', () => {
    const rows = deriveChangedFiles([
      childResult([{ added: 2, diff: PATCH_DIFF, path: 'docs/README.md', removed: 0 }])
    ])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ added: 2, name: 'README.md', path: 'docs/README.md', removed: 0, subagent: true })
  })

  it('counts a child-only write_file whose diff came from the child runtime', () => {
    const rows = deriveChangedFiles([childResult([{ added: 2, diff: WRITE_DIFF, path: 'docs/NEW.md', removed: 0 }])])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ added: 2, name: 'NEW.md', path: 'docs/NEW.md', removed: 0, subagent: true })
  })

  it('folds parent and child edits of the same file into one row with summed counts', () => {
    const rows = deriveChangedFiles([
      call('patch', { path: 'docs/README.md' }, { diff: PATCH_DIFF, success: true }),
      childResult([{ added: 1, diff: WRITE_DIFF, path: 'docs/README.md', removed: 0 }])
    ])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ added: 3, path: 'docs/README.md', removed: 0, subagent: true })
    expect(rows[0].diff).toContain('+++ b/docs/README.md')
    expect(rows[0].diff).toContain('+++ b/docs/NEW.md')
  })

  it('folds a background completion row, where the child result arrives as its own message', () => {
    const rows = deriveChangedFiles([
      {
        type: 'child-file-changes',
        groups: [
          {
            subagent_id: 'sa-0-abc',
            files: [
              { added: 2, diff: PATCH_DIFF, path: 'docs/README.md', removed: 0 },
              { added: 2, diff: WRITE_DIFF, path: 'docs/NEW.md', removed: 0 }
            ]
          }
        ]
      }
    ])

    expect(rows.map(row => row.path)).toEqual(['docs/README.md', 'docs/NEW.md'])
    expect(rows.every(row => row.subagent)).toBe(true)
  })

  it('ignores a failed delegate_task result', () => {
    expect(deriveChangedFiles([call('delegate_task', {}, { error: 'boom' })])).toEqual([])
  })
})
