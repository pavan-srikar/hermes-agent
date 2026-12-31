import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ExpandableDiff } from './expandable-diff'

const fullText = Array.from({ length: 120 }, (_, index) => `const line${index + 1} = ${index + 1};`).join('\n')

const diff = [
  '--- a/f.ts',
  '+++ b/f.ts',
  '@@ -39,1 +39,1 @@',
  '-const line39 = 39;',
  '+const line39 = 390;',
  '@@ -109,1 +109,1 @@',
  '-const line109 = 109;',
  '+const line109 = 1090;'
].join('\n')

afterEach(cleanup)

describe('ExpandableDiff', () => {
  it('folds the unchanged range between distant hunks and expands it on click', async () => {
    render(<ExpandableDiff diff={diff} fullText={fullText} />)

    expect(screen.getByText('63 unchanged lines')).toBeTruthy()
    expect(screen.queryByText('const line50 = 50;')).toBeNull()

    fireEvent.click(screen.getByText('63 unchanged lines'))

    await waitFor(() => expect(screen.getByText('const line50 = 50;')).toBeTruthy())
    expect(screen.queryByText('63 unchanged lines')).toBeNull()
  })

  it('keeps short gaps inline instead of adding a noisy button', () => {
    const shortDiff = [
      '@@ -10,1 +10,1 @@',
      '-const line10 = 10;',
      '+const line10 = 100;',
      '@@ -15,1 +15,1 @@',
      '-const line15 = 15;',
      '+const line15 = 150;'
    ].join('\n')

    render(<ExpandableDiff diff={shortDiff} fullText={fullText} />)

    // The 4-line gap between the two hunks stays inline, so line 12 is visible.
    expect(screen.getByText('const line12 = 12;')).toBeTruthy()
  })

  it('shows the whole file when the diff has no changes', () => {
    render(<ExpandableDiff diff="" fullText={fullText} />)

    expect(screen.queryByText(/unchanged lines/)).toBeNull()
    expect(screen.getByText('const line1 = 1;')).toBeTruthy()
    expect(screen.getByText('const line120 = 120;')).toBeTruthy()
  })
})
