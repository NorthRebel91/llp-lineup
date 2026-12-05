import type { Tab } from '../App'
import type { Learned } from '../lib/learning'
import type { Updater } from '../lib/store'
import type { AppState } from '../lib/types'

export interface ViewProps {
  state: AppState
  update: Updater
  learned: Learned
  setTab: (t: Tab) => void
}
