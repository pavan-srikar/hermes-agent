import type { ThreadMessage } from '@assistant-ui/react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { $previewTabs } from '@/store/preview'

import { stubThreadEnvironment, stubThreadViewportSize, ThreadRuntime } from '../test-utils'
import { Thread } from '../thread'

stubThreadEnvironment()
stubThreadViewportSize()

const DIFF = '--- a/a.ts\n+++ b/a.ts\n@@ -1 +1,2 @@\n-old\n+new\n+more'

function message(id = 'assistant-turn-1', path = '/tmp/a.ts', diff = DIFF): ThreadMessage {
  return {
    id,
    role: 'assistant',
    content: [
      { type: 'reasoning', text: 'checking the file' },
      {
        type: 'tool-call',
        toolCallId: `patch-${id}`,
        toolName: 'patch',
        args: { path },
        result: { inline_diff: diff },
        completedAt: 1_700_000_030
      },
      { type: 'text', text: 'Done.' }
    ],
    status: { type: 'complete', reason: 'stop' },
    createdAt: new Date('2026-09-11T12:00:00Z'),
    metadata: {
      unstable_state: null,
      unstable_annotations: [],
      unstable_data: [],
      steps: [],
      custom: { durationS: 420, timelineTimestamp: 1_700_000_000 }
    }
  } as unknown as ThreadMessage
}

function user(id: string): ThreadMessage {
  return {
    id,
    role: 'user',
    content: [{ type: 'text', text: 'do it' }],
    attachments: [],
    createdAt: new Date('2026-09-11T12:00:00Z'),
    metadata: { custom: {} }
  } as unknown as ThreadMessage
}

afterEach(() => {
  cleanup()
  $previewTabs.set([])
})

describe('turn activity + changed-files card', () => {
  it('keeps a card on an earlier turn when a newer message arrives', async () => {
    render(
      <ThreadRuntime
        messages={[
          user('user-1'),
          message('assistant-1', '/tmp/a.ts'),
          user('user-2'),
          message('assistant-2', '/tmp/b.ts', '--- a/b.ts\n+++ b/b.ts\n@@ -1 +1 @@\n-x\n+y')
        ]}
      >
        <Thread />
      </ThreadRuntime>
    )

    expect(await screen.findAllByText('1 file changed')).toHaveLength(2)
  })

  it('derives a duration from part stamps when history has no durationS', async () => {
    const historical = message('assistant-history') as ThreadMessage
    const parts = historical.content as unknown as Array<{ timestamp?: number }>

    parts[0].timestamp = 1_700_000_000
    parts[1].timestamp = 1_700_000_900
    ;(historical.metadata as { custom: Record<string, unknown> }).custom = { timelineTimestamp: 1_700_000_000 }

    render(
      <ThreadRuntime messages={[historical]}>
        <Thread />
      </ThreadRuntime>
    )

    expect(await screen.findByText('Worked for 15m')).toBeTruthy()
  })

  it('collapses the turn scaffolding and toggles back open', async () => {
    const { container } = render(
      <ThreadRuntime messages={[message()]}>
        <Thread />
      </ThreadRuntime>
    )

    const header = await screen.findByText('Worked for 7m')
    const row = header.closest('[data-slot="aui_turn-activity"]')

    expect(row?.getAttribute('data-turn-activity-collapsed')).toBe('')

    fireEvent.click(header)

    await waitFor(() => expect(row?.getAttribute('data-turn-activity-collapsed')).toBeNull())
    expect(container.querySelector('[data-slot="aui_thinking-disclosure"]')).not.toBeNull()
  })

  it('opens the file source from the name and the turn diff from +/-', async () => {
    render(
      <ThreadRuntime messages={[message()]}>
        <Thread />
      </ThreadRuntime>
    )

    fireEvent.click(await screen.findByText('1 file changed'))
    const file = await screen.findByLabelText('Open file: a.ts')

    fireEvent.click(file)

    await waitFor(() => expect($previewTabs.get()).toHaveLength(1))
    expect($previewTabs.get()[0].target.initialMode).toBe('source')

    fireEvent.click(screen.getByLabelText('Open changes: a.ts'))

    await waitFor(() => expect($previewTabs.get()).toHaveLength(1))
    expect($previewTabs.get()[0].target.initialMode).toBe('diff')
    expect($previewTabs.get()[0].target.turnDiff).toBe(DIFF)
  })
})
