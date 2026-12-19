import { useRef, useState } from 'react'
import { sampleState } from '../lib/sample'
import { shareFile } from '../lib/shareImage'
import { normalizeState } from '../lib/store'
import { emptyState } from '../lib/types'
import type { ViewProps } from './types'

export function DataView({ state, update }: ViewProps) {
  const [msg, setMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const exportData = async () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
    const r = await shareFile(blob, `trainingsteams-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json')
    if (r === 'shared') setMsg('Backup gesichert.')
    else if (r === 'downloaded') setMsg('Backup wurde heruntergeladen.')
  }

  const importData = async (file: File) => {
    try {
      const next = normalizeState(JSON.parse(await file.text()))
      if (!confirm(`Backup mit ${next.players.length} Spielern und ${next.matches.length} Matches laden? Die aktuellen Daten werden ersetzt.`)) return
      update(() => next)
      setMsg('Backup geladen.')
    } catch (e) {
      setMsg(`Import fehlgeschlagen: ${e instanceof Error ? e.message : 'unbekannter Fehler'}`)
    }
  }

  const resetLearning = () => {
    if (!confirm('Gelernte Korrekturen aller Spieler zurücksetzen? Der Verlauf bleibt erhalten.')) return
    const now = new Date().toISOString()
    update((s) => ({ ...s, players: s.players.map((p) => ({ ...p, learnResetAt: now })) }))
    setMsg('Gelerntes zurückgesetzt.')
  }

  const wipe = () => {
    if (!confirm('Wirklich ALLE Daten löschen (Spieler, Regeln, Verlauf)? Das kann nicht rückgängig gemacht werden.')) return
    update(() => emptyState())
    setMsg('Alle Daten gelöscht.')
  }

  return (
    <section>
      <header className="page-head">
        <h1>Daten</h1>
        <p className="muted">
          {state.players.length} Spieler · {state.rules.length} Regeln · {state.matches.length} Matches
        </p>
      </header>

      <div className="card">
        <h2>Backup</h2>
        <p className="muted small-text">
          Alle Daten liegen nur auf diesem Gerät. Mach regelmässig ein Backup, z. B. nach jedem Training – auf dem iPhone am besten mit «In Dateien
          sichern» (iCloud Drive). So verlierst du nichts, wenn du das Handy wechselst
          oder der Browser-Speicher gelöscht wird.
        </p>
        <div className="row">
          <button className="primary" onClick={exportData}>
            Backup speichern
          </button>
          <button onClick={() => fileRef.current?.click()}>Backup laden</button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) importData(f)
            e.target.value = ''
          }}
        />
      </div>

      <div className="card">
        <h2>So lernt die App</h2>
        <p className="muted small-text">
          Vor jedem Match berechnet die App die erwartete Siegchance aus der Stärke der Spieler. Nach dem Match vergleicht sie das Resultat damit. Gewinnt ein Team
          klarer als erwartet, steigt die Stärke seiner Spieler leicht, die des anderen Teams sinkt. Die Korrektur beträgt höchstens ±1 Stufe und wird nach etwa
          10 Matches aussagekräftig. Deine eigene Bewertung bleibt immer die Grundlage.
        </p>
        <button onClick={resetLearning}>Gelerntes aller Spieler zurücksetzen</button>
      </div>

      <div className="card">
        <h2>Zurücksetzen</h2>
        <div className="row">
          <button
            onClick={() => {
              if (state.players.length && !confirm('Aktuelle Daten durch Beispieldaten ersetzen?')) return
              update(() => sampleState())
              setMsg('Beispieldaten geladen.')
            }}
          >
            Beispieldaten laden
          </button>
          <button className="danger" onClick={wipe}>
            Alles löschen
          </button>
        </div>
      </div>

      {msg && <p className="toast">{msg}</p>}
    </section>
  )
}
