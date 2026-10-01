import { useSyncExternalStore } from 'react'

/**
 * "Recently opened" and "favourite" patients. V1 has no accounts, so these are per-device
 * conveniences kept in localStorage (only name + Patient ID, never clinical data).
 */
export interface Shortcut {
  patient_id: string
  full_name: string
}

interface State {
  recent: Shortcut[]
  favorites: Shortcut[]
}

const KEY = 'medory.shortcuts.v1'
const MAX_RECENT = 8

function load(): State {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (raw && Array.isArray(raw.recent) && Array.isArray(raw.favorites)) return raw
  } catch {
    /* storage unavailable or corrupted: start fresh */
  }
  return { recent: [], favorites: [] }
}

let state = load()
const listeners = new Set<() => void>()

function commit(next: State) {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* private mode: keep in memory only */
  }
  listeners.forEach((l) => l())
}

export const shortcuts = {
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  getSnapshot: () => state,
  markOpened(p: Shortcut) {
    const recent = [p, ...state.recent.filter((r) => r.patient_id !== p.patient_id)].slice(0, MAX_RECENT)
    commit({ ...state, recent })
  },
  toggleFavorite(p: Shortcut) {
    const isFav = state.favorites.some((f) => f.patient_id === p.patient_id)
    commit({
      ...state,
      favorites: isFav ? state.favorites.filter((f) => f.patient_id !== p.patient_id) : [p, ...state.favorites],
    })
  },
  forget(patient_id: string) {
    commit({
      recent: state.recent.filter((r) => r.patient_id !== patient_id),
      favorites: state.favorites.filter((f) => f.patient_id !== patient_id),
    })
  },
}

export const useShortcuts = () => useSyncExternalStore(shortcuts.subscribe, shortcuts.getSnapshot)
