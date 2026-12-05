import { get, set } from 'idb-keyval'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type AppState, emptyState } from './types'

const KEY = 'eishockey-teams-v1'

/** Prüft grob, ob ein importiertes Objekt ein gültiger App-Stand ist, und ergänzt fehlende Felder. */
export function normalizeState(raw: unknown): AppState {
  if (!raw || typeof raw !== 'object') return emptyState()
  const r = raw as Partial<AppState>
  if (!Array.isArray(r.players) || !Array.isArray(r.matches)) {
    throw new Error('Die Datei enthält keine gültigen Daten dieser App.')
  }
  const ids = new Set(r.players.map((p) => p.id))
  return {
    version: 1,
    players: r.players,
    rules: Array.isArray(r.rules) ? r.rules : [],
    matches: r.matches,
    present: Array.isArray(r.present) ? r.present.filter((id) => ids.has(id)) : [],
    draft: r.draft,
  }
}

export type Updater = (fn: (s: AppState) => AppState) => void

export function useAppState(): [AppState | null, Updater] {
  const [state, setState] = useState<AppState | null>(null)
  const loaded = useRef(false)

  useEffect(() => {
    get(KEY)
      .then((raw) => {
        try {
          setState(raw ? normalizeState(raw) : emptyState())
        } catch {
          setState(emptyState())
        }
      })
      .catch(() => setState(emptyState()))
    // Browser bitten, die Daten nicht automatisch zu löschen
    navigator.storage?.persist?.().catch(() => {})
  }, [])

  useEffect(() => {
    if (!state) return
    if (!loaded.current) {
      loaded.current = true
      return
    }
    set(KEY, state).catch((e) => console.error('Speichern fehlgeschlagen', e))
  }, [state])

  const update = useCallback<Updater>((fn) => {
    setState((prev) => (prev ? fn(prev) : prev))
  }, [])

  return [state, update]
}
