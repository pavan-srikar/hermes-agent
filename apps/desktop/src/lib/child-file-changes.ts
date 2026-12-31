/**
 * Parsing for subagent ("child") file edits carried on a `delegate_task` result
 * or on a background delegation's completion metadata. The runtime emits one
 * group per subagent: `{subagent_id, task_index, files: [{path, added, removed,
 * diff}]}`; a flat entry list is accepted too so older/partial payloads fold in.
 */

export interface ChildFileChange {
  added: number
  diff?: string
  path: string
  removed: number
}

export interface ChildFileChangeGroup {
  files: ChildFileChange[]
  subagentId?: string
  taskIndex?: number
}

function asRecord(value: unknown): null | Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function diffStats(diff: string): { added: number; removed: number } {
  let added = 0
  let removed = 0

  for (const line of diff.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) {
      added += 1
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      removed += 1
    }
  }

  return { added, removed }
}

function parseChange(value: unknown): ChildFileChange | null {
  const record = asRecord(value)

  if (!record) {
    return null
  }

  const path = typeof record.path === 'string' ? record.path.trim() : ''

  if (!path) {
    return null
  }

  const diff = typeof record.diff === 'string' && record.diff.trim() ? record.diff : undefined
  const stats = diff ? diffStats(diff) : null
  const added = asNumber(record.added) ?? stats?.added
  const removed = asNumber(record.removed) ?? stats?.removed

  if (added === undefined || removed === undefined) {
    return null
  }

  return {
    added: Math.max(0, Math.round(added)),
    ...(diff ? { diff } : {}),
    path,
    removed: Math.max(0, Math.round(removed))
  }
}

function groupMeta(record: Record<string, unknown>): Omit<ChildFileChangeGroup, 'files'> {
  const subagentId = record.subagent_id ?? record.subagentId
  const taskIndex = asNumber(record.task_index ?? record.taskIndex)

  return {
    ...(typeof subagentId === 'string' && subagentId ? { subagentId } : {}),
    ...(taskIndex !== undefined ? { taskIndex } : {})
  }
}

function parseEntries(value: unknown): ChildFileChange[] {
  return Array.isArray(value) ? value.map(parseChange).filter((entry): entry is ChildFileChange => entry !== null) : []
}

/** Accepts a JSON string, a group array, or a single group object. */
export function parseChildFileChanges(value: unknown): ChildFileChangeGroup[] {
  let raw = value

  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch {
      return []
    }
  }

  if (asRecord(raw)) {
    raw = [raw]
  }

  if (!Array.isArray(raw)) {
    return []
  }

  const groups: ChildFileChangeGroup[] = []
  const flat = new Map<string, ChildFileChangeGroup>()

  for (const item of raw) {
    const record = asRecord(item)

    if (!record) {
      continue
    }

    const list = Array.isArray(record.files) ? record.files : Array.isArray(record.changes) ? record.changes : null

    if (list) {
      const files = parseEntries(list)

      if (files.length) {
        groups.push({ ...groupMeta(record), files })
      }

      continue
    }

    const change = parseChange(record)

    if (!change) {
      continue
    }

    const meta = groupMeta(record)
    const key = `${meta.subagentId ?? ''}\n${meta.taskIndex ?? ''}`
    const target = flat.get(key) ?? { ...meta, files: [] }

    target.files.push(change)
    flat.set(key, target)

    if (!groups.includes(target)) {
      groups.push(target)
    }
  }

  return groups
}
