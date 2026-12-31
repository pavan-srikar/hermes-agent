import { useStore } from '@nanostores/react'
import { type FC, useCallback, useMemo } from 'react'

import { useSessionView } from '@/app/chat/session-view'
import {
  type ChangedFile,
  changedFileDir,
  changedFileTotals,
  deriveChangedFiles
} from '@/components/assistant-ui/thread/changed-files'
import { WIDGET_SHELL_CLASS } from '@/components/chat/widget-shell'
import { DiffCount } from '@/components/ui/diff-count'
import { DisclosureCaret } from '@/components/ui/disclosure-caret'
import { FadeScroll } from '@/components/ui/fade-scroll'
import { FileTypeIcon } from '@/components/ui/file-type-icon'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { displayPath } from '@/lib/display-path'
import { normalizeOrLocalPreviewTarget } from '@/lib/local-preview'
import { cn } from '@/lib/utils'
import { notifyError } from '@/store/notifications'
import { openPreview } from '@/store/preview'
import { $toolDisclosureOpen, setToolDisclosureOpen } from '@/store/tool-view'

// ~5 rows. A turn that rewrites twenty files should still read as one card in
// the transcript, not a wall the user has to scroll past to reach the composer.
const MAX_ROWS_HEIGHT = '9.375rem'

/**
 * Cursor-style "N files changed" summary closing out a settled assistant turn:
 * a collapsed header with the turn's total +/-, opening onto one row per file
 * it edited with that file's own counts. The file name opens the file in the
 * preview rail; the +/- opens that file's turn diff there. Review opens the
 * first file's diff. The diff comes from the turn's stored patch, so it still
 * matches the counts after the working tree is committed or reverted.
 *
 * Wears the shared `WIDGET_SHELL_CLASS` so it reads as the same panel as the
 * transcript's other inline widgets rather than inventing its own chrome.
 */
export const ChangedFilesCard: FC<{ messageId: string; parts: readonly unknown[] }> = ({ messageId, parts }) => {
  const { t } = useI18n()
  const copy = t.assistant.thread
  const files = useMemo(() => deriveChangedFiles(parts), [parts])
  const totals = useMemo(() => changedFileTotals(files), [files])
  // Review THIS surface's repo: a tile transcript pins the pane to the tile's
  // worktree; the primary passes null (follow the active session, as before).
  const view = useSessionView()
  const viewCwd = useStore(view.$cwd)
  const runtimeId = useStore(view.$runtimeId)
  const storedId = useStore(view.$storedId)
  const scopeCwd = view.kind === 'primary' ? null : viewCwd || null
  // Collapsed by default: the card is a summary first, a file list second.
  // Persisted per message so virtualizing the transcript cannot reset it.
  const disclosureId = `changed-files:${messageId}`
  const persistedOpen = useStore($toolDisclosureOpen(disclosureId))
  const open = persistedOpen ?? false

  const openFile = useCallback(
    async (file: ChangedFile, mode: 'diff' | 'source') => {
      try {
        const target = await normalizeOrLocalPreviewTarget(file.path, scopeCwd || viewCwd || undefined)

        if (!target) {
          throw new Error(t.rightSidebar.previewUnavailable)
        }

        // The card's counts and this panel must agree: hand the preview the
        // turn's own patch, not the working-tree diff (empty after a commit).
        openPreview(
          { ...target, initialMode: mode, ...(file.diff ? { turnDiff: file.diff } : {}) },
          storedId ?? null,
          runtimeId ?? null
        )
      } catch (error) {
        notifyError(error, t.rightSidebar.couldNotPreview(displayPath(file.path)))
      }
    },
    [runtimeId, scopeCwd, storedId, t.rightSidebar, viewCwd]
  )

  if (files.length === 0) {
    return null
  }

  return (
    <div
      className={cn(WIDGET_SHELL_CLASS, 'mt-1.5 text-[length:var(--conversation-tool-font-size)]')}
      data-slot="aui_changed-files"
    >
      <div className="flex items-center gap-2">
        <button
          aria-expanded={open}
          className="group/files-head flex min-w-0 flex-1 items-center gap-1.5 text-left text-(--ui-text-primary) transition-colors"
          onClick={() => setToolDisclosureOpen(disclosureId, !open)}
          type="button"
        >
          <span className="min-w-0 truncate">{copy.filesChanged(files.length)}</span>
          <span className="flex shrink-0 items-center gap-1.5 font-mono text-[0.6875rem] tabular-nums">
            {totals.added > 0 && <span className="text-(--ui-green)">+{totals.added}</span>}
            {totals.removed > 0 && <span className="text-(--ui-red)">−{totals.removed}</span>}
          </span>
          <DisclosureCaret
            className={cn(
              'shrink-0 text-(--ui-text-tertiary) transition-opacity',
              !open && 'opacity-45 group-hover/files-head:opacity-80'
            )}
            open={open}
          />
        </button>
        <button
          className="shrink-0 cursor-pointer text-(--ui-text-tertiary) transition-colors hover:text-(--ui-text-primary)"
          onClick={() => {
            setToolDisclosureOpen(disclosureId, true)
            void openFile(files[0], 'diff')
          }}
          type="button"
        >
          {copy.reviewChanges}
        </button>
      </div>
      {open && (
        <FadeScroll className="-mx-1.5 mt-1.5 flex flex-col overscroll-y-auto px-1.5" maxHeight={MAX_ROWS_HEIGHT}>
          {files.map(file => {
            const shownPath = displayPath(file.path)
            const dir = changedFileDir(shownPath)

            return (
              <div
                className="group/file flex shrink-0 items-center gap-2 rounded-md px-1.5 py-1 hover:bg-(--ui-row-hover-background)"
                key={file.path}
              >
                <Tip label={shownPath}>
                  <button
                    aria-label={`${t.statusStack.coding.openFile}: ${file.name}`}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    onClick={() => void openFile(file, 'source')}
                    type="button"
                  >
                    <FileTypeIcon className="shrink-0 text-(--ui-text-tertiary)" path={file.path} size="0.875rem" />
                    <span className="shrink-0 text-(--ui-text-secondary) transition-colors group-hover/file:text-(--ui-text-primary)">
                      {file.name}
                    </span>
                    {dir && (
                      <span className="min-w-0 truncate text-[0.6875rem] text-(--ui-text-tertiary)" title={dir}>
                        {dir}
                      </span>
                    )}
                    {file.subagent && (
                      <span
                        className="shrink-0 rounded-sm bg-(--ui-bg-tertiary) px-1 text-[0.625rem] leading-4 text-(--ui-text-tertiary)"
                        data-slot="aui_changed-files-subagent"
                      >
                        {t.statusStack.subagent}
                      </span>
                    )}
                  </button>
                </Tip>
                <Tip label={t.statusStack.coding.openChanges}>
                  <button
                    aria-label={`${t.statusStack.coding.openChanges}: ${file.name}`}
                    className="shrink-0 cursor-pointer rounded px-1 py-0.5 transition-colors hover:bg-(--ui-bg-tertiary)"
                    onClick={() => void openFile(file, 'diff')}
                    type="button"
                  >
                    <DiffCount added={file.added} removed={file.removed} />
                  </button>
                </Tip>
              </div>
            )
          })}
        </FadeScroll>
      )}
    </div>
  )
}
