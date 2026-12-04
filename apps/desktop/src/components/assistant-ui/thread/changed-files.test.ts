import { describe, expect, it } from 'vitest'

import { type ChangedFile, changedFileDir, changedFileTotals } from './changed-files'

const file = (path: string, added: number, removed: number): ChangedFile => ({
  added,
  name: path.split('/').pop() || path,
  path,
  removed
})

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
