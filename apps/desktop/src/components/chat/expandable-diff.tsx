import { useMemo, useState } from 'react'

import { type DiffLine, parseFullFileDiff } from '@/components/chat/diff-lines'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

/** Lines of context kept around each change before a gap is worth collapsing. */
const CONTEXT_LINES = 3
/** A run shorter than this is left inline; a button would cost more than it saves. */
const MIN_GAP_LINES = 6

interface GapRange {
  end: number
  key: string
  start: number
}

function hiddenRanges(lines: readonly DiffLine[]): GapRange[] {
  if (!lines.some(line => line.kind !== 'context')) {
    return []
  }

  const interesting = new Set<number>()

  lines.forEach((line, index) => {
    if (line.kind === 'context') {
      return
    }

    for (let offset = -CONTEXT_LINES; offset <= CONTEXT_LINES; offset += 1) {
      const at = index + offset

      if (at >= 0 && at < lines.length) {
        interesting.add(at)
      }
    }
  })

  const ranges: GapRange[] = []
  let start: null | number = null

  for (let index = 0; index <= lines.length; index += 1) {
    const isGap = index < lines.length && !interesting.has(index)

    if (isGap && start === null) {
      start = index
    } else if (!isGap && start !== null) {
      if (index - start >= MIN_GAP_LINES) {
        ranges.push({ end: index, key: `${start}:${index}`, start })
      }

      start = null
    }
  }

  return ranges
}

const TINT: Record<DiffLine['kind'], string> = {
  add: 'border-(--ui-diff-add-border) bg-(--ui-diff-add-background)',
  context: 'border-transparent',
  remove: 'border-(--ui-diff-remove-border) bg-(--ui-diff-remove-background)'
}

const TEXT: Record<DiffLine['kind'], string> = {
  add: 'text-(--ui-diff-add-foreground)',
  context: 'text-(--ui-text-secondary)',
  remove: 'text-(--ui-diff-remove-foreground)'
}

function DiffRow({ line }: { line: DiffLine }) {
  return (
    <div className="flex h-5 min-w-max">
      <span className="w-10 shrink-0 select-none pr-2 text-right leading-5 tabular-nums text-(--ui-text-tertiary)/55">
        {line.newNo ?? line.oldNo ?? ''}
      </span>
      <span className={cn('min-w-0 flex-1 whitespace-pre border-l-2 px-2.5 leading-5', TINT[line.kind], TEXT[line.kind])}>
        {line.text || ' '}
      </span>
    </div>
  )
}

/**
 * A turn diff that keeps the whole file's line map but folds long unchanged
 * stretches into a visible expander row. Antigravity-style: the reader sees the
 * changed regions plus a little context, and can pull the missing range back in
 * without leaving the panel or reopening Source.
 */
export function ExpandableDiff({ diff, fullText }: { diff: string; fullText: string }) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
  const lines = useMemo(() => parseFullFileDiff(diff, fullText), [diff, fullText])
  const gaps = useMemo(() => hiddenRanges(lines), [lines])
  const gapByStart = useMemo(() => new Map(gaps.map(gap => [gap.start, gap])), [gaps])

  const toggle = (key: string) => {
    setExpanded(current => {
      const next = new Set(current)

      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }

      return next
    })
  }

  const entries = useMemo(() => {
    const out: Array<{ gap: GapRange; type: 'gap' } | { index: number; line: DiffLine; type: 'line' }> = []
    let index = 0

    while (index < lines.length) {
      const gap = gapByStart.get(index)

      if (gap && !expanded.has(gap.key)) {
        out.push({ gap, type: 'gap' })
        index = gap.end

        continue
      }

      out.push({ index, line: lines[index], type: 'line' })
      index += 1
    }

    return out
  }, [expanded, gapByStart, lines])

  return (
    <div
      className="h-full min-h-0 overflow-auto font-mono text-[0.7rem] leading-5 text-(--ui-text-secondary)"
      data-slot="expandable-diff"
    >
      <div className="min-w-max py-3">
        {entries.map(entry => {
          if (entry.type === 'gap') {
            const count = entry.gap.end - entry.gap.start

            return (
              <button
                className="flex h-5 w-full min-w-0 items-center gap-1.5 border-y border-(--ui-stroke-tertiary) bg-(--ui-bg-tertiary) px-2.5 text-left text-[0.65rem] text-(--ui-text-tertiary) transition-colors hover:text-(--ui-text-primary)"
                key={entry.gap.key}
                onClick={() => toggle(entry.gap.key)}
                type="button"
              >
                <Codicon name="chevron-down" size="0.75rem" />
                <span>{t.preview.expandUnchanged(count)}</span>
                <span className="ml-auto underline underline-offset-2">{t.preview.expandAction}</span>
              </button>
            )
          }

          return <DiffRow key={`${entry.index}-${entry.line.newNo ?? entry.line.oldNo ?? ''}`} line={entry.line} />
        })}
      </div>
    </div>
  )
}
