// Shared position lookups over `s.thread.messages`, built once per array.
//
// Every mounted message row re-runs its `useAuiState` selectors on each thread
// notify — one per streamed chunk. A selector that scans the transcript to find
// its own row therefore costs mounted-rows x transcript-length per chunk, which
// is how streaming into a long chat got slower with every settled turn
// (#126486). The runtime publishes one messages array per notify, so keying on
// its identity lets every row in that notify share a single O(n) pass.

type Row = { readonly id: string; readonly role: string }
type PartRow = { readonly id: string; readonly parts: readonly unknown[] }

const indexCache = new WeakMap<readonly Row[], Map<string, number>>()
const userOrdinalCache = new WeakMap<readonly Row[], Map<string, number>>()
const partsCache = new WeakMap<readonly PartRow[], Map<string, readonly unknown[]>>()

function memo(
  cache: WeakMap<readonly Row[], Map<string, number>>,
  messages: readonly Row[],
  build: () => Map<string, number>
) {
  let map = cache.get(messages)

  if (!map) {
    map = build()
    cache.set(messages, map)
  }

  return map
}

/** Index of the LAST row with `id`, or -1. */
export function threadMessageIndex(messages: readonly Row[], id: string): number {
  return (
    memo(indexCache, messages, () => {
      const map = new Map<string, number>()

      messages.forEach((message, index) => map.set(message.id, index))

      return map
    }).get(id) ?? -1
  )
}

/** Position of `id` among the user rows (first occurrence), or null. */
export function threadUserOrdinal(messages: readonly Row[], id: string): null | number {
  return (
    memo(userOrdinalCache, messages, () => {
      const map = new Map<string, number>()

      for (const message of messages) {
        if (message.role === 'user' && !map.has(message.id)) {
          map.set(message.id, map.size)
        }
      }

      return map
    }).get(id) ?? null
  )
}

/**
 * The parts of several rows, in the order given, as one array.
 *
 * The changed-files card closes a response group but renders in one row of it,
 * so it has to reach the tool calls sitting in the group's other rows — a turn
 * that ends on prose would otherwise summarise only that prose. Flattening
 * inside the selector would hand React a fresh array on every notify and
 * re-derive the card per streamed chunk, so the result is keyed on the messages
 * array (one identity per notify) and comes back referentially stable until the
 * transcript actually moves.
 */
export function threadResponseParts(messages: readonly PartRow[], ids: readonly string[]): readonly unknown[] {
  const key = ids.join('\n')
  let byKey = partsCache.get(messages)

  if (!byKey) {
    byKey = new Map()
    partsCache.set(messages, byKey)
  }

  const cached = byKey.get(key)

  if (cached) {
    return cached
  }

  const parts: unknown[] = []

  for (const id of ids) {
    // ids come from the group's own rows, so a miss is a transcript replaced
    // mid-notify: that snapshot still caches what resolved for it.
    const row = messages.find(message => message.id === id)

    if (row) {
      parts.push(...row.parts)
    }
  }

  byKey.set(key, parts)

  return parts
}
