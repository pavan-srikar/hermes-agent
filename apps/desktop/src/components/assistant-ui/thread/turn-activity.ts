import { toolCallFailed } from '@/components/assistant-ui/tool/fallback-model/format'
import { QUESTION_CARD_TOOLS } from '@/lib/chat-messages'
import { isCardTool, isSilentTool } from '@/lib/tool-render-class'

/**
 * Seconds of silence before an unnamed wait earns a row of its own.
 *
 * Long enough that the pause between one tool call finishing and the next
 * arriving stays silent — a row that appeared for 300ms between every call
 * would strobe down a long run — short enough that a real gap is timed almost
 * as soon as it starts.
 */
export const TURN_QUIET_S = 2

export interface ActivityPart {
  completedAt?: number
  result?: unknown
  text?: unknown
  toolName?: string
  type: string
}

// A sealed call carries a completion marker and no result.
const settled = (part: ActivityPart): boolean => part.result !== undefined || part.completedAt !== undefined

// A question card is the user's move, not the agent's. Open, the user is
// answering it; answered, it narrates nothing, and its result landing is the
// user's answer coming back rather than the agent producing something. The
// indicator times that hand-back itself.
const isQuestionCard = (part: ActivityPart): boolean =>
  part.type === 'tool-call' && QUESTION_CARD_TOOLS.has(part.toolName ?? '')

/**
 * What the tail message has produced so far, as a value that changes exactly
 * when the turn makes visible progress.
 *
 * Part count and text length cover streamed prose and each new call. Settled
 * calls are counted separately because a result lands by MUTATING the part
 * that was already there: neither the count nor the text changes, so a
 * signature without it reads a finished tool call as more of the same silence
 * and dates the gap after it from whenever the call started.
 */
export function activitySignature(content: readonly ActivityPart[], reasoningShown = true): string {
  let parts = 0
  let textLength = 0
  let settledTools = 0

  for (const part of content) {
    // Reasoning the transcript does not draw (the guided chat, or the user
    // turned it off) is the model thinking in silence, not progress on screen.
    if (!reasoningShown && part.type === 'reasoning') {
      continue
    }

    parts += 1

    if (typeof part.text === 'string') {
      textLength += part.text.length
    }

    if (part.type === 'tool-call' && settled(part) && !isQuestionCard(part)) {
      settledTools += 1
    }
  }

  return `${parts}:${textLength}:${settledTools}`
}

/**
 * Whether a tool call is already narrating this wait.
 *
 * A call in flight renders its own row, with its own timer, so a second
 * spinner under it would count the same seconds twice. Silent tools don't:
 * `todo` is hoisted to its own panel and a reaction's UI is the emoji landing
 * on the bubble, so neither leaves anything on screen to time — a wait on one
 * of those is as unnarrated as a wait on nothing at all.
 */
export function toolNarratesWait(content: readonly ActivityPart[]): boolean {
  return content.some(
    part => part.type === 'tool-call' && !settled(part) && !isSilentTool(part.toolName ?? '') && !isQuestionCard(part)
  )
}

interface ScaffoldPart {
  isError?: boolean
  result?: unknown
  toolName?: string
  type?: string
}

/**
 * Whether a transcript part is scaffolding the turn summary owns: visible
 * thinking and ordinary tool activity. Cards that carry their own surface
 * (a clarify question, a delegation list, an image) are content and stay put;
 * so are silent tools (todos, reactions), which the transcript hoists
 * elsewhere.
 */
export function isScaffoldActivity(part: unknown, reasoningVisible = true): boolean {
  const candidate = (part ?? {}) as ScaffoldPart

  if (candidate.type === 'reasoning') {
    return reasoningVisible
  }

  if (candidate.type !== 'tool-call' || typeof candidate.toolName !== 'string') {
    return false
  }

  return !isCardTool(candidate.toolName) && !isSilentTool(candidate.toolName)
}

/** A failed call must survive the fold: hiding the error behind a summary line
 *  is how a turn looks finished when it actually needs the user. */
export function isFailedActivity(part: unknown): boolean {
  const candidate = (part ?? {}) as ScaffoldPart

  return candidate.type === 'tool-call' && toolCallFailed(candidate)
}

/** Coarse wall-clock for the turn summary — "2m", not a clock face like
 *  "2:05". Seconds stay exact for the first minute. */
export function formatWorkedDuration(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))

  if (whole < 60) {
    return `${whole}s`
  }

  if (whole < 3600) {
    return `${Math.floor(whole / 60)}m`
  }

  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)

  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
}

function timingSeconds(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return undefined
  }

  // Transcript stamps are Unix seconds; accept millisecond stamps too so an
  // imported/older row cannot turn a two-minute turn into "Worked".
  return value > 1_000_000_000_000 ? value / 1000 : value
}

/** Wall-clock span of a settled message's parts, in seconds.
 *
 * History has no `durationS` (the desktop stamps it only while it watches a
 * turn run) and old rows can predate completion metadata too. The part stamps
 * are still there, so the summary can say "Worked for 2m" instead of a bare
 * "Worked". */
export function partSpanSeconds(parts: readonly unknown[]): number | undefined {
  let first: number | undefined
  let last: number | undefined

  for (const raw of parts) {
    const part = (raw ?? {}) as { completedAt?: unknown; timestamp?: unknown }

    for (const value of [part.timestamp, part.completedAt]) {
      const seconds = timingSeconds(value)

      if (seconds === undefined) {
        continue
      }

      first = first === undefined ? seconds : Math.min(first, seconds)
      last = last === undefined ? seconds : Math.max(last, seconds)
    }
  }

  if (first === undefined || last === undefined || last <= first) {
    return undefined
  }

  return Math.max(1, Math.round(last - first))
}

/** Transcript timestamps are Unix SECONDS (`occurredAt = Date.now() / 1000`),
 *  but the elapsed-timer hook works in milliseconds. Anything below the
 *  millisecond epoch is seconds; already-millisecond values pass through. */
export function timestampMilliseconds(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return undefined
  }

  return value < 1_000_000_000_000 ? value * 1000 : value
}
