import { useAuiState } from '@assistant-ui/react'
import { useStore } from '@nanostores/react'
import { type FC } from 'react'

import {
  formatWorkedDuration,
  isFailedActivity,
  isScaffoldActivity,
  timestampMilliseconds
} from '@/components/assistant-ui/thread/turn-activity'
import { useElapsedSeconds } from '@/components/chat/activity-timer'
import { SCAFFOLD_LABEL_CLASS, ScaffoldRow } from '@/components/chat/scaffold-row'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { $showReasoning } from '@/store/reasoning-disclosure'
import { $toolDisclosureOpen, setToolDisclosureOpen } from '@/store/tool-view'

interface TurnActivityState {
  /** True when the message actually has scaffolding to fold. */
  visible: boolean
  /** True when the scaffolding is currently hidden. */
  collapsed: boolean
  /** A failed call is folded too; the header names it instead of pinning the
   *  whole turn open. */
  failed: number
  label: string
  open: boolean
  running: boolean
  toggle: () => void
}

/**
 * One disclosure for a whole turn's thinking and tool activity.
 *
 * Live turns rest open so the work is watchable; the moment the turn settles
 * they fold to a single "Worked for 2m" line. A user toggle outranks that
 * default and persists per message (the transcript virtualizes, so component
 * state would be lost). A pending approval or a failed call forces the fold
 * open — those are decisions, not narration.
 */
export function useTurnActivity({
  durationS,
  forceOpen,
  messageId
}: {
  durationS?: number
  forceOpen?: boolean
  messageId: string
}): TurnActivityState {
  const { t } = useI18n()
  const copy = t.assistant.thread
  const showReasoning = useStore($showReasoning)

  const hasActivity = useAuiState(s =>
    s.message.parts.some(part => isScaffoldActivity(part, showReasoning))
  )

  const failed = useAuiState(s => s.message.parts.filter(isFailedActivity).length)
  const running = useAuiState(s => s.message.status?.type === 'running')

  const startedAt = useAuiState(s =>
    timestampMilliseconds(
      (s.message.metadata?.custom as { timelineTimestamp?: unknown } | undefined)?.timelineTimestamp
    )
  )

  const finishedAt = useAuiState(s =>
    timestampMilliseconds(
      (s.message.metadata?.custom as { timelineCompletedAt?: unknown } | undefined)?.timelineCompletedAt
    )
  )

  // Live turns carry no durationS; a hydrated settled turn does, unless it was
  // born before the field existed. Fall back to its own start/completion marks
  // so history still reads "Worked for 2m" instead of a bare "Worked".
  const measuredSeconds =
    durationS ??
    (startedAt !== undefined && finishedAt !== undefined && finishedAt > startedAt
      ? Math.max(1, Math.round((finishedAt - startedAt) / 1000))
      : undefined)

  const disclosureId = `turn-activity:${messageId}`
  const persistedOpen = useStore($toolDisclosureOpen(disclosureId))
  const elapsed = useElapsedSeconds(running, undefined, startedAt)
  const pinnedOpen = Boolean(forceOpen)
  const open = pinnedOpen || (persistedOpen ?? running)

  let label: string

  if (running) {
    label = copy.workingFor(formatWorkedDuration(elapsed))
  } else if (measuredSeconds !== undefined && measuredSeconds > 0) {
    label = copy.workedFor(formatWorkedDuration(measuredSeconds))
  } else {
    label = copy.worked
  }

  return {
    collapsed: hasActivity && !open,
    failed,
    label,
    open,
    running,
    toggle: () => setToolDisclosureOpen(disclosureId, !open),
    visible: hasActivity
  }
}

/**
 * The single transcript row that owns a turn's thinking and tool activity.
 * Renders nothing when the turn has no scaffolding. It is a direct child of
 * the message content, so its own `data-turn-activity-collapsed` marker lets
 * CSS hide the scaffold siblings with `:has()` — no parent subscription, no
 * attribute writes outside this leaf.
 */
export const TurnActivityDisclosure: FC<{ durationS?: number; forceOpen?: boolean }> = ({
  durationS,
  forceOpen
}) => {
  const { t } = useI18n()
  const messageId = useAuiState(s => s.message.id)
  const activity = useTurnActivity({ durationS, forceOpen, messageId })

  if (!activity.visible) {
    return null
  }

  return (
    <div
      className="text-[length:var(--conversation-tool-font-size)] text-(--ui-text-tertiary)"
      data-conversation-scaffold=""
      data-slot="aui_turn-activity"
      data-turn-activity-collapsed={activity.collapsed ? '' : undefined}
    >
      <ScaffoldRow onToggle={activity.toggle} open={activity.open}>
        <span className={cn(SCAFFOLD_LABEL_CLASS, activity.running && 'shimmer')}>{activity.label}</span>
        {activity.failed > 0 && (
          <span className="shrink-0 text-[0.625rem] text-destructive">
            {t.assistant.tool.failedCalls(activity.failed)}
          </span>
        )}
      </ScaffoldRow>
    </div>
  )
}
