import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { ChangedFilesCard } from './changed-files-card'

const edit = (path: string) => ({
  args: { path },
  result: { inline_diff: `--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-old\n+new\n`, resolved_path: path },
  toolName: 'patch',
  type: 'tool-call'
})

afterEach(() => {
  cleanup()
})

it('starts collapsed with the turn totals and expands to the file rows', () => {
  render(<ChangedFilesCard messageId="m-card-1" parts={[edit('/work/a.txt')]} />)

  expect(screen.getByText('1 file changed')).toBeTruthy()
  expect(screen.getByText('+1')).toBeTruthy()
  expect(screen.getByText('−1')).toBeTruthy()
  expect(screen.queryByText('a.txt')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: /1 file changed/ }))

  expect(screen.getByText('a.txt')).toBeTruthy()
  expect(screen.getByText('/work')).toBeTruthy()
})

it('renders nothing when the parts contain no file edit', () => {
  render(<ChangedFilesCard messageId="m-card-2" parts={[{ type: 'text', text: 'hi' }]} />)

  expect(screen.queryByText(/file.* changed/)).toBeNull()
})
