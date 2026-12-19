import { useMemo, useState } from 'react'
import { autoAssign, findIssues, type Issue } from '../lib/balance'
import { sampleState } from '../lib/sample'
import { type Draft, isOpen, type Match, newId, type Player, POSITION_LABEL, POSITION_ORDER, type Position, type Teams } from '../lib/types'
import { Segmented } from './PlayersView'
import type { ViewProps } from './types'
import { BalanceBar, DateField, NameWithNick, PosBadge, RoleTag, probLightFor, sortPlayers, Stepper, ShareImageButton, Strength, TeamColumns } from './ui'

export function TrainingView(props: ViewProps) {
  const { state } = props
  const openMatch = state.matches.find(isOpen)
  if (state.draft) return <DraftView {...props} draft={state.draft} />
  if (openMatch) return <OpenMatchView {...props} match={openMatch} />
  return <AttendanceView {...props} />
}

/* ---------- 1. Anwesenheit ---------- */

function AttendanceView({ state, update, learned, setTab }: ViewProps) {
  const [guestName, setGuestName] = useState('')
  const [guestPos, setGuestPos] = useState<Position>('F')
  const present = new Set(state.present)
  const presentPlayers = state.players.filter((p) => present.has(p.id))
  const kader = state.players.filter((p) => !p.guest)
  const guests = state.players.filter((p) => p.guest).sort((a, b) => a.name.localeCompare(b.name))
  const presentKader = kader.filter((p) => present.has(p.id)).length
  const presentGuests = presentPlayers.length - presentKader

  const addGuest = (e: { preventDefault: () => void }) => {
    e.preventDefault()
    const n = guestName.trim()
    if (!n) return
    const p: Player = { id: newId(), name: n, position: guestPos, rating: 3, guest: true }
    update((s) => ({ ...s, players: [...s.players, p], present: [...s.present, p.id] }))
    setGuestName('')
  }

  if (state.players.length === 0) {
    return (
      <section className="empty">
        <h1>Willkommen 👋</h1>
        <p>Erfasse zuerst die Spieler deines Teams. Danach kannst du vor jedem Training die Anwesenden abhaken und die Teams einteilen.</p>
        <button className="primary" onClick={() => setTab('players')}>
          Spieler erfassen
        </button>
        <button className="ghost" onClick={() => update(() => sampleState())}>
          Mit Beispieldaten ausprobieren
        </button>
      </section>
    )
  }

  const toggle = (id: string) =>
    update((s) => ({
      ...s,
      present: s.present.includes(id) ? s.present.filter((x) => x !== id) : [...s.present, id],
    }))

  const counts = POSITION_ORDER.map((pos) => `${presentPlayers.filter((p) => p.position === pos).length} ${pos}`).join(' · ')

  const assign = () =>
    update((s) => ({
      ...s,
      draft: autoAssign(
        s.players.filter((p) => s.present.includes(p.id)),
        s.rules,
        learned,
      ),
    }))

  return (
    <section>
      <header className="page-head">
        <h1>Wer ist da?</h1>
        <p className="muted">
          {presentKader} von {kader.length}
          {presentGuests > 0 && ` + ${presentGuests} ${presentGuests === 1 ? 'Aushilfe' : 'Aushilfen'}`} · {counts}
        </p>
        <div className="row">
          <button
            className="small"
            onClick={() =>
              update((s) => ({
                ...s,
                // ganzer Kader; bereits angehakte Aushilfen bleiben
                present: [...new Set([...s.players.filter((p) => !p.guest).map((p) => p.id), ...s.present])],
              }))
            }
          >
            Ganzer Kader
          </button>
          <button className="small" onClick={() => update((s) => ({ ...s, present: [] }))}>
            Keine
          </button>
        </div>
      </header>

      {POSITION_ORDER.map((pos) => {
        const list = sortPlayers(
          kader.filter((p) => p.position === pos),
          learned,
        ).sort((a, b) => a.name.localeCompare(b.name))
        if (!list.length) return null
        return (
          <div key={pos} className="group">
            <h2>{POSITION_LABEL[pos]}</h2>
            <ul className="list">
              {list.map((p) => (
                <li key={p.id}>
                  <button className={`check-row ${present.has(p.id) ? 'on' : ''}`} onClick={() => toggle(p.id)}>
                    <span className="check">{present.has(p.id) ? '✓' : ''}</span>
                    <PosBadge pos={p.position} />
                    <NameWithNick p={p} />
                    <RoleTag p={p} />
                    <Strength p={p} learned={learned} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      })}

      <div className="group">
        <h2>Aushilfen</h2>
        {guests.length > 0 && (
          <ul className="list">
            {guests.map((p) => (
              <li key={p.id}>
                <button className={`check-row ${present.has(p.id) ? 'on' : ''}`} onClick={() => toggle(p.id)}>
                  <span className="check">{present.has(p.id) ? '✓' : ''}</span>
                  <PosBadge pos={p.position} />
                  <NameWithNick p={p} />
                  <RoleTag p={p} />
                  <Strength p={p} learned={learned} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form className="card guest-form" onSubmit={addGuest}>
          <input placeholder="Neue Aushilfe (Name)" value={guestName} onChange={(e) => setGuestName(e.target.value)} autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
          <div className="row">
            <Segmented value={guestPos} onChange={setGuestPos} />
            <button className="primary" type="submit" disabled={!guestName.trim()}>
              + Dabei
            </button>
          </div>
          <small className="muted">Stärke ist 3. Details kannst du im Tab «Spieler» anpassen.</small>
        </form>
      </div>

      <div className="sticky-actions">
        <button className="primary" disabled={presentPlayers.length < 2} onClick={assign}>
          Teams einteilen ({presentPlayers.length})
        </button>
      </div>
    </section>
  )
}

/* ---------- 2. Einteilung prüfen & anpassen ---------- */

function DraftView({ state, update, learned, draft }: ViewProps & { draft: Draft }) {
  const byId = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players])
  const teams: Teams = {
    light: draft.light.filter((id) => byId.has(id)),
    dark: draft.dark.filter((id) => byId.has(id)),
    slots: draft.slots,
  }
  const issues = findIssues(teams, state.players, state.rules, learned)
  const prob = probLightFor(teams, byId, learned)
  const date = draft.date ?? new Date().toISOString()

  const edit = (t: Teams) => update((s) => (s.draft ? { ...s, draft: { light: t.light, dark: t.dark, slots: t.slots, date: s.draft.date } } : s))

  const reshuffle = () =>
    update((s) => ({
      ...s,
      draft: {
        ...autoAssign(
          s.players.filter((p) => s.present.includes(p.id)),
          s.rules,
          learned,
        ),
        date: s.draft?.date,
      },
    }))

  const accept = () =>
    update((s) => {
      const match: Match = { id: newId(), date, ...teams, expectedLight: prob }
      return { ...s, draft: undefined, matches: [...s.matches, match] }
    })

  return (
    <section>
      <header className="page-head">
        <div className="head-row">
          <h1>Einteilung</h1>
          <div className="head-tools">
            <button className="small" onClick={() => update((s) => ({ ...s, draft: undefined }))}>
              ← Zurück
            </button>
            <ShareImageButton className="small" label="📷 Teilen" teams={teams} byId={byId} learned={learned} date={date} />
          </div>
        </div>
        <DateField label="Training vom" value={date} onChange={(iso) => update((s) => (s.draft ? { ...s, draft: { ...s.draft, date: iso } } : s))} />
        <BalanceBar probLight={prob} />
      </header>

      <IssueList issues={issues} />

      <TeamColumns teams={teams} byId={byId} learned={learned} onChange={edit} hint="Tippe auf einen Spieler, um Team oder Position zu ändern." />


      <div className="sticky-actions">
        <div className="row action-bar">
          <button onClick={reshuffle}>🔀 Mischen</button>
          <button className="primary" onClick={accept}>
            Übernehmen
          </button>
        </div>
      </div>
    </section>
  )
}

/* ---------- 3. Match läuft → Resultat ---------- */

function OpenMatchView({ state, update, learned, match }: ViewProps & { match: Match }) {
  const [light, setLight] = useState(0)
  const [dark, setDark] = useState(0)
  const byId = useMemo(() => new Map<string, Player>(state.players.map((p) => [p.id, p])), [state.players])

  const setMatch = (patch: Partial<Match>) =>
    update((s) => ({ ...s, matches: s.matches.map((m) => (m.id === match.id ? { ...m, ...patch } : m)) }))

  const editAgain = () =>
    update((s) => ({
      ...s,
      draft: { light: match.light, dark: match.dark, slots: match.slots, date: match.date },
      matches: s.matches.filter((m) => m.id !== match.id),
    }))

  return (
    <section>
      <header className="page-head">
        <h1>Match läuft</h1>
        <DateField label="Training vom" value={match.date} onChange={(iso) => setMatch({ date: iso })} />
        <BalanceBar probLight={match.expectedLight} />
      </header>

      <div className="card score-card">
        <h2>Resultat eintragen</h2>
        <div className="score-row">
          <Stepper label="Schwarz" value={dark} onChange={setDark} />
          <span className="colon">:</span>
          <Stepper label="Weiss" value={light} onChange={setLight} />
        </div>
        <button className="primary" onClick={() => setMatch({ scoreLight: light, scoreDark: dark })}>
          Resultat speichern
        </button>
        <p className="muted small-text">Die App lernt aus dem Resultat, wie stark die Spieler wirklich sind.</p>
      </div>

      <IssueList issues={findIssues(match, state.players, state.rules, learned)} />
      <TeamColumns
        teams={match}
        byId={byId}
        learned={learned}
        onChange={(t) => setMatch({ light: t.light, dark: t.dark, slots: t.slots, expectedLight: probLightFor(t, byId, learned) })}
        hint="Auch während des Matches: Spieler antippen, um Team oder Position zu ändern."
      />


      <div className="row actions-bottom">
        <ShareImageButton teams={match} byId={byId} learned={learned} date={match.date} />
        <button onClick={editAgain}>Einteilung ändern</button>
        <button onClick={() => setMatch({ noResult: true })}>Ohne Resultat beenden</button>
      </div>
    </section>
  )
}

function IssueList({ issues }: { issues: Issue[] }) {
  if (!issues.length) return null
  return (
    <ul className="issues">
      {issues.map((i, n) => (
        <li key={n} className={i.kind === 'emergency' ? 'info' : ''}>
          {i.kind === 'emergency' ? 'ℹ️' : '⚠️'} {i.text}
        </li>
      ))}
    </ul>
  )
}
