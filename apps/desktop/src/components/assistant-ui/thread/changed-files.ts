// Pure derivation for the assistant message's "N files changed" card: fold a
// turn's file-edit tool parts into one row per file. No React/DOM.

import {
  countDiffLineStats,
  fileEditBasename,
  fileEditDiskPath,
  fileEditPath,
  inlineDiffFromResult,
  isFileEditTool,
  parseMaybeObject
} from '@/components/assistant-ui/tool/fallback-model'
import { type ChildFileChangeGroup, parseChildFileChanges } from '@/lib/child-file-changes'
import { type ToolResultMetadata, toolResultRecord } from '@/lib/tool-result-metadata'

export interface ChangedFile {
  added: number
  /** Inline diff from the tool result(s), so the row can show what changed even
   *  after the working tree moves on (commit, revert, a later turn). */
  diff?: string
  /** Full path on the machine the tool ran on. */
  diskPath: string
  /** Basename, for the row label. */
  name: string
  /** Path exactly as the tool reported it (absolute or repo-relative). */
  path: string
  /** An edit ran on another machine (`device`), so the path is not the chat's own file. */
  elsewhere?: true
  removed: number
  /** A subagent (delegate_task child) edited this file too or only it. */
  subagent?: boolean
}

/** `+added / −removed` across every row, for the collapsed card header. */
export function changedFileTotals(files: readonly ChangedFile[]): { added: number; removed: number } {
  return files.reduce(
    (total, file) => ({ added: total.added + file.added, removed: total.removed + file.removed }),
    { added: 0, removed: 0 }
  )
}

/** The folder part of a changed file's path, for the muted second column. */
export function changedFileDir(path: string): string {
  const normalized = path.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  const slash = normalized.lastIndexOf('/')

  return slash > 0 ? normalized.slice(0, slash) : ''
}

interface ChangedFilePart {
  toolResultMetadata?: ToolResultMetadata
  args?: unknown
  groups?: unknown
  isError?: unknown
  result?: unknown
  toolName?: unknown
  type?: unknown
}

/**
 * An all-additions diff for a `write_file` call. Its result carries only a byte
 * count, never a diff, so without this every file a turn wrote outright — which
 * is every new file — is dropped from the card. `content` is the file as
 * written, so for a created file the counts are exact; for an overwrite they
 * read as a whole-file rewrite (the pre-image isn't in the transcript).
 */
function writtenFileDiff(part: ChangedFilePart, args: Record<string, unknown>, result: Record<string, unknown>): string {
  // A result means the call settled; the write tool sets `bytes_written` on
  // success and `error` on failure, and a still-running call has neither.
  if (part.toolName !== 'write_file' || part.result === undefined || part.isError || result.error) {
    return ''
  }

  const content = typeof args.content === 'string' ? args.content : ''
  const path = fileEditPath(args, result)

  if (!content || !path) {
    return ''
  }

  const lines = content.replace(/\n$/, '').split('\n')

  return `--- /dev/null\n+++ b/${path}\n@@ -0,0 +1,${lines.length} @@\n${lines.map(line => `+${line}`).join('\n')}`
}

/** Fold child-origin rows in: one row per path, child contributions summed and tagged. */
function foldChildGroups(byPath: Map<string, ChangedFile>, groups: readonly ChildFileChangeGroup[]): void {
  for (const group of groups) {
    for (const change of group.files) {
      const existing = byPath.get(change.path)

      if (existing) {
        existing.added += change.added
        existing.removed += change.removed
        existing.subagent = true

        if (change.diff) {
          existing.diff = existing.diff ? `${existing.diff}\n${change.diff}` : change.diff
        }
      } else {
        byPath.set(change.path, {
          added: change.added,
          diff: change.diff,
          diskPath: change.path,
          name: fileEditBasename(change.path),
          path: change.path,
          removed: change.removed,
          subagent: true
        })
      }
    }
  }
}

/** A `delegate_task` result: structured child rows, plus any unit that fell back to inline. */
function delegateChildGroups(part: ChangedFilePart): ChildFileChangeGroup[] {
  if (part.isError) {
    return []
  }

  const result = toolResultRecord(part)

  if (result.error) {
    return []
  }

  const groups = parseChildFileChanges(result.child_file_changes)
  const inline = Array.isArray(result.inline_results) ? result.inline_results : []

  for (const raw of inline) {
    const record = parseMaybeObject(raw)

    if (Array.isArray(record.file_changes)) {
      groups.push(...parseChildFileChanges(record.file_changes))
    }
  }

  return groups
}

/**
 * One row per file the turn edited, in first-touched order, with the +/- of
 * every edit to that file summed. Only landed edits count: a call still running
 * has no result, and a failed one changed nothing. `patch` reports its diff,
 * `write_file` doesn't, so a landed write is described from its content.
 *
 * Subagent edits arrive on the `delegate_task` tool result (`child_file_changes`)
 * or, for a background child, on the notification row's `child-file-changes`
 * part — folded into the same rows and marked with `subagent`.
 */
export function deriveChangedFiles(parts: readonly unknown[]): ChangedFile[] {
  const byPath = new Map<string, ChangedFile>()

  for (const raw of parts) {
    const part = (raw ?? {}) as ChangedFilePart

    if (part.type === 'child-file-changes') {
      foldChildGroups(byPath, parseChildFileChanges(part.groups))
      continue
    }

    if (part.type !== 'tool-call' || typeof part.toolName !== 'string') {
      continue
    }

    if (part.toolName === 'delegate_task') {
      foldChildGroups(byPath, delegateChildGroups(part))
      continue
    }

    if (!isFileEditTool(part.toolName)) {
      continue
    }

    const args = parseMaybeObject(part.args)
    const result = toolResultRecord(part)
    const diff = inlineDiffFromResult(result) || writtenFileDiff(part, args, result)

    if (!diff) {
      continue
    }

    const path = fileEditPath(args, result)

    if (!path) {
      continue
    }

    const stats = countDiffLineStats(diff)
    const elsewhere = typeof args.device === 'string' && args.device !== '' && args.device !== 'agent'
    const existing = byPath.get(path)

    if (existing) {
      existing.added += stats.added
      existing.removed += stats.removed
      existing.diff = existing.diff ? `${existing.diff}\n${diff}` : diff
      if (elsewhere) {
        existing.elsewhere = true
      }
    } else {
      byPath.set(path, {
        added: stats.added,
        diff,
        diskPath: fileEditDiskPath(args, result),
        ...(elsewhere && { elsewhere: true }),
        name: fileEditBasename(path),
        path,
        removed: stats.removed
      })
    }
  }

  return [...byPath.values()]
}
