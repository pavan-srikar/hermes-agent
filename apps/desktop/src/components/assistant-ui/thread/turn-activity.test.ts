// The transcript's activity row has to account for every second the app spends
// claiming to work. Before this, it ran off a text-length signature and only
// deferred to the tail part, so it went silent — and stopped counting — in the
// gaps: between a tool result landing and the next call arriving, and while a
// hoisted tool that renders nothing was in flight.
import { describe, expect, it } from 'vitest'

import {
  activitySignature,
  formatWorkedDuration,
  isFailedActivity,
  isScaffoldActivity,
  partSpanSeconds,
  timestampMilliseconds,
  toolNarratesWait
} from './turn-activity'

const text = (value: string) => ({ text: value, type: 'text' })

const call = (toolName: string, settled: boolean) => ({
  toolName,
  type: 'tool-call',
  ...(settled ? { result: 'ok' } : {})
})

describe('activitySignature', () => {
  it('changes when a tool call lands its result', () => {
    // The result MUTATES the existing part: same part count, same text. A
    // signature blind to it reads the finished call as more of the same
    // silence, so the gap after it gets dated from when the call started.
    expect(activitySignature([text('working'), call('terminal', false)])).not.toBe(
      activitySignature([text('working'), call('terminal', true)])
    )
  })

  it('changes when prose streams and when a part is appended', () => {
    const base = activitySignature([text('wor')])

    expect(activitySignature([text('working')])).not.toBe(base)
    expect(activitySignature([text('wor'), call('read_file', false)])).not.toBe(base)
  })

  it('is stable while nothing visible happens', () => {
    const parts = [text('working'), call('terminal', true)]

    expect(activitySignature(parts)).toBe(activitySignature([...parts]))
  })
})

describe('toolNarratesWait', () => {
  it('defers to a tool call in flight — it has its own row and timer', () => {
    expect(toolNarratesWait([text('working'), call('terminal', false)])).toBe(true)
  })

  it('does not defer to a settled call: the gap after it belongs to nobody', () => {
    expect(toolNarratesWait([text('working'), call('terminal', true)])).toBe(false)
  })

  it('does not defer to silent tools, which render nothing to narrate with', () => {
    expect(toolNarratesWait([call('todo', false)])).toBe(false)
    expect(toolNarratesWait([call('react_to_message', false)])).toBe(false)
  })

  it('does not defer to a call sealed without a result', () => {
    const sealed = { completedAt: 5, toolName: 'terminal', type: 'tool-call' }

    expect(toolNarratesWait([text('working'), sealed])).toBe(false)
    expect(activitySignature([text('working'), sealed])).not.toBe(
      activitySignature([text('working'), call('terminal', false)])
    )
  })

  it('defers to a call in flight even when a later part follows it', () => {
    // Tail-part-only detection missed this: a turn that starts prose while a
    // call is still running showed the row under the tool's own timer.
    expect(toolNarratesWait([call('terminal', false), text('meanwhile')])).toBe(true)
  })
})

describe('isScaffoldActivity', () => {
  it('owns reasoning only while reasoning is drawn', () => {
    expect(isScaffoldActivity({ type: 'reasoning' })).toBe(true)
    expect(isScaffoldActivity({ type: 'reasoning' }, false)).toBe(false)
  })

  it('owns ordinary tool calls and leaves cards alone', () => {
    expect(isScaffoldActivity({ toolName: 'terminal', type: 'tool-call' })).toBe(true)
    expect(isScaffoldActivity({ toolName: 'clarify', type: 'tool-call' })).toBe(false)
    expect(isScaffoldActivity({ toolName: 'delegate_task', type: 'tool-call' })).toBe(false)
  })

  it('leaves silent tools and prose alone', () => {
    expect(isScaffoldActivity({ toolName: 'todo', type: 'tool-call' })).toBe(false)
    expect(isScaffoldActivity({ type: 'text', text: 'hello' })).toBe(false)
  })
})

describe('isFailedActivity', () => {
  it('detects a failed call from the flag or a body error', () => {
    expect(isFailedActivity({ isError: true, toolName: 'terminal', type: 'tool-call' })).toBe(true)
    expect(isFailedActivity({ result: { error: 'boom' }, toolName: 'terminal', type: 'tool-call' })).toBe(true)
    expect(isFailedActivity({ result: { ok: true }, toolName: 'terminal', type: 'tool-call' })).toBe(false)
  })
})

describe('formatWorkedDuration', () => {
  it('shows seconds under a minute, minutes under an hour, and hours above', () => {
    expect(formatWorkedDuration(0)).toBe('0s')
    expect(formatWorkedDuration(34)).toBe('34s')
    expect(formatWorkedDuration(59)).toBe('59s')
    expect(formatWorkedDuration(60)).toBe('1m')
    expect(formatWorkedDuration(125)).toBe('2m')
    expect(formatWorkedDuration(3600)).toBe('1h')
    expect(formatWorkedDuration(4500)).toBe('1h 15m')
  })
})

describe('timestampMilliseconds', () => {
  it('converts Unix seconds to milliseconds', () => {
    expect(timestampMilliseconds(1_700_000_000)).toBe(1_700_000_000_000)
  })

  it('leaves millisecond timestamps alone', () => {
    expect(timestampMilliseconds(1_700_000_000_000)).toBe(1_700_000_000_000)
  })

  it('rejects missing and non-positive values', () => {
    expect(timestampMilliseconds(undefined)).toBeUndefined()
    expect(timestampMilliseconds(0)).toBeUndefined()
    expect(timestampMilliseconds('1700000000')).toBeUndefined()
  })
})

describe('partSpanSeconds', () => {
  it('measures first-to-last part stamps, including tool completion', () => {
    expect(partSpanSeconds([{ timestamp: 100 }, { timestamp: 220 }])).toBe(120)
    expect(partSpanSeconds([{ timestamp: 100 }, { completedAt: 400 }])).toBe(300)
  })

  it('accepts millisecond stamps without inflating the duration', () => {
    expect(partSpanSeconds([{ timestamp: 1_700_000_000_000 }, { timestamp: 1_700_000_600_000 }])).toBe(600)
  })

  it('returns undefined when there is nothing to span', () => {
    expect(partSpanSeconds([])).toBeUndefined()
    expect(partSpanSeconds([{ timestamp: 100 }])).toBeUndefined()
    expect(partSpanSeconds([{ timestamp: 100 }, { timestamp: 100 }])).toBeUndefined()
  })
})
