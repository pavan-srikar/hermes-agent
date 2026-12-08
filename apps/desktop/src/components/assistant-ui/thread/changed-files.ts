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
import { type ToolResultMetadata, toolResultRecord } from '@/lib/tool-result-metadata'

export interface ChangedFile {
  added: number
  /** Full path on the machine the tool ran on. */
  diskPath: string
  /** Basename, for the row label. */
  name: string
  /** Path exactly as the tool reported it (absolute or repo-relative). */
  path: string
  /** An edit ran on another machine (`device`), so the path is not the chat's own file. */
  elsewhere?: true
  removed: number
}

interface ChangedFilePart {
  toolResultMetadata?: ToolResultMetadata
  args?: unknown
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

/**
 * One row per file the turn edited, in first-touched order, with the +/- of
 * every edit to that file summed. Only landed edits count: a call still running
 * has no result, and a failed one changed nothing. `patch` reports its diff,
 * `write_file` doesn't, so a landed write is described from its content.
 */
export function deriveChangedFiles(parts: readonly unknown[]): ChangedFile[] {
  const byPath = new Map<string, ChangedFile>()

  for (const raw of parts) {
    const part = (raw ?? {}) as ChangedFilePart

    if (part.type !== 'tool-call' || typeof part.toolName !== 'string' || !isFileEditTool(part.toolName)) {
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
      if (elsewhere) {
        existing.elsewhere = true
      }
    } else {
      byPath.set(path, {
        added: stats.added,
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
