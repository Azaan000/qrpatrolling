import { openDB } from 'idb'
import type { QueryClient } from '@tanstack/react-query'

const DB_NAME = 'qr-patrol-cache'
const STORE_NAME = 'queries'
const CACHE_KEY = 'react-query-state'
const MAX_AGE_MS = 1000 * 60 * 60 * 24 // 24 hours

interface PersistedEntry {
  queryKey: readonly unknown[]
  data: unknown
  dataUpdatedAt: number
}

async function getDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    },
  })
}

/**
 * Hydrate React Query cache from IndexedDB for instant offline-first startup,
 * and persist successful query results in the background.
 */
export async function setupQueryPersistence(queryClient: QueryClient): Promise<void> {
  try {
    const db = await getDb()
    const entries = (await db.get(STORE_NAME, CACHE_KEY)) as PersistedEntry[] | undefined
    const now = Date.now()

    if (Array.isArray(entries)) {
      for (const entry of entries) {
        if (now - entry.dataUpdatedAt < MAX_AGE_MS && entry.data !== undefined) {
          queryClient.setQueryData(entry.queryKey, entry.data, {
            updatedAt: entry.dataUpdatedAt,
          })
        }
      }
    }
  } catch (err) {
    console.warn('Failed to hydrate query cache:', err)
  }

  let saveTimer: ReturnType<typeof setTimeout> | null = null

  queryClient.getQueryCache().subscribe(() => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(async () => {
      try {
        const now = Date.now()
        const entries: PersistedEntry[] = []

        for (const query of queryClient.getQueryCache().getAll()) {
          if (
            query.state.status === 'success' &&
            query.state.data !== undefined &&
            now - query.state.dataUpdatedAt < MAX_AGE_MS
          ) {
            entries.push({
              queryKey: query.queryKey,
              data: query.state.data,
              dataUpdatedAt: query.state.dataUpdatedAt,
            })
          }
        }

        const db = await getDb()
        await db.put(STORE_NAME, entries, CACHE_KEY)
      } catch (err) {
        console.warn('Failed to persist query cache:', err)
      }
    }, 500)
  })
}

export async function clearPersistedQueryCache(): Promise<void> {
  try {
    const db = await getDb()
    await db.delete(STORE_NAME, CACHE_KEY)
  } catch (err) {
    console.warn('Failed to clear persisted query cache:', err)
  }
}
