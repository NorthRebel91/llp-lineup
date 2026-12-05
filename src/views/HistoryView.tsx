import { useMemo, useState } from 'react'
import { hasResult, type Match } from '../lib/types'
import type { ViewProps } from './types'
import { DateField, formatDate, probLightFor, ShareImageButton, Stepper, TeamColumns } from './ui'

export function HistoryView({ state, update, learned }: ViewProps) {
  const [openId, setOpenId] = useState<string | null>(null)
  const byId = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players])
  const matches = state.matches.slice().sort((a, b) => b.date.localeCompare(a.date))
  const played = matches.filter(hasResult)

  // Fairness-Kennzahl: durchschnittliche Tordifferenz der letzten 10 Matches gegenüber den 10 davor
  const avgDiff = (list: Match[]) =>
    list.length ? list.reduce((s, m) => s + Math.abs(m.scoreLight! - m.scoreDark!), 0) / list.length : null
  const recent = avgDiff(played.slice(0, 10))
  const before = avgDiff(played.slice(10, 20))

  const setMatch = (id: string, patch: Partial<Match>) =>
    update((s) => ({ ...s, matches: s.matches.map((m) => (m.id === id ? { ...m, ...patch } : m)) }))

  const remove = (m: Match) => {
    if (!confirm(`Match vom ${formatDate(m.date)} löschen? Das Gelernte wird neu berechnet.`)) return
    update((s) => ({ ...s, matches: s.matches.filter((x) => x.id !== m.id) }))
  }

  return (
    <section>
      <header className="page-head">
        <h1>Verlauf</h1>
        <p className="muted">
          {matches.length} {matches.length === 1 ? 'Training' : 'Trainings'} · {played.length} mit Resultat
        </p>
      </header>

      {recent !== null && (
        <div className="card stats">
          <div>
            <span className={`big ${before === null ? '' : recent < before ? 'good' : recent > before ? 'bad' : ''}`}>{recent.toFixed(1)}</span>
            <span className="muted">Ø Tordifferenz (letzte {Math.min(10, played.length)})</span>
          </div>
          {before !== null && (
            <div>
              <span className="big">{before.toFixed(1)}</span>
              <span className="muted">Ø davor</span>
            </div>
          )}
          <p className="muted small-text">Je kleiner die Tordifferenz, desto ausgeglichener die Teams.</p>
        </div>
      )}

      {matches.length === 0 && <p className="muted center">Noch keine Trainings. Teile auf dem Tab «Training» die Teams ein.</p>}

      <ul className="list">
        {matches.map((m) => {
          const open = openId === m.id
          const pct = Math.round(m.expectedLight * 100)
          return (
            <li key={m.id} className={open ? 'open' : ''}>
              <button className="history-row" onClick={() => setOpenId(open ? null : m.id)}>
                <span className="date">{formatDate(m.date)}</span>
                <span className="score">
                  {hasResult(m) ? (
                    <>
                      <b className={m.scoreDark! > m.scoreLight! ? 'win' : ''}>{m.scoreDark}</b> : <b className={m.scoreLight! > m.scoreDark! ? 'win' : ''}>{m.scoreLight}</b>
                    </>
                  ) : m.noResult ? (
                    <span className="muted">kein Resultat</span>
                  ) : (
                    <span className="badge">läuft</span>
                  )}
                </span>
                <span className="muted small-text">
                  erw. {100 - pct}:{pct}
                </span>
              </button>
              {open && (
                <div className="editor">
                  <DateField value={m.date} onChange={(iso) => setMatch(m.id, { date: iso })} />
                  <TeamColumns
                    teams={m}
                    byId={byId}
                    learned={learned}
                    onChange={(t) => setMatch(m.id, { light: t.light, dark: t.dark, slots: t.slots, expectedLight: probLightFor(t, byId, learned) })}
                    hint="Lineup korrigieren: Spieler antippen. Das Gelernte wird neu berechnet."
                  />
                  <div className="score-row">
                    <Stepper label="Schwarz" value={m.scoreDark ?? 0} onChange={(v) => setMatch(m.id, { scoreDark: v, scoreLight: m.scoreLight ?? 0, noResult: false })} />
                    <span className="colon">:</span>
                    <Stepper label="Weiss" value={m.scoreLight ?? 0} onChange={(v) => setMatch(m.id, { scoreLight: v, scoreDark: m.scoreDark ?? 0, noResult: false })} />
                  </div>
                  <ShareImageButton teams={m} byId={byId} learned={learned} date={m.date} />
                  <button className="danger small" onClick={() => remove(m)}>
                    Match löschen
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
