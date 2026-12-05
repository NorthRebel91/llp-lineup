import { useMemo, useState } from 'react'
import { computeLearned } from './lib/learning'
import { useAppState } from './lib/store'
import { DataView } from './views/DataView'
import { HistoryView } from './views/HistoryView'
import { PlayersView } from './views/PlayersView'
import { TrainingView } from './views/TrainingView'

export type Tab = 'training' | 'players' | 'history' | 'data'

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'training', label: 'Training', icon: '🏒' },
  { key: 'players', label: 'Spieler', icon: '👥' },
  { key: 'history', label: 'Verlauf', icon: '📈' },
  { key: 'data', label: 'Daten', icon: '💾' },
]

export default function App() {
  const [state, update] = useAppState()
  const [tab, setTab] = useState<Tab>('training')
  const learned = useMemo(() => (state ? computeLearned(state.players, state.matches) : {}), [state])

  if (!state) return <div className="loading">Lade …</div>

  const props = { state, update, learned, setTab }
  return (
    <div className="app">
      <header className="brand">
        <img src="./logo.png" alt="Lakeland Pirates" />
        <div>
          <strong>Trainingsteams</strong>
          <span>Lakeland Pirates</span>
        </div>
      </header>
      <main>
        {tab === 'training' && <TrainingView {...props} />}
        {tab === 'players' && <PlayersView {...props} />}
        {tab === 'history' && <HistoryView {...props} />}
        {tab === 'data' && <DataView {...props} />}
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>
            <span className="tab-icon" aria-hidden>
              {t.icon}
            </span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
