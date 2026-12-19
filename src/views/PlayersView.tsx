import { useState } from 'react'
import { DEFAULT_TEMPO, learnedMatchCount } from '../lib/learning'
import { type ForwardRole, newId, type Player, POSITION_LABEL, POSITION_ORDER, type Position, ROLE_LABEL, type RuleType } from '../lib/types'
import type { ViewProps } from './types'
import { fmt, NameWithNick, PosBadge, RoleTag, Strength } from './ui'

export function PlayersView({ state, update, learned }: ViewProps) {
  const [name, setName] = useState('')
  const [position, setPosition] = useState<Position>('F')
  const [guest, setGuest] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  const add = (e: { preventDefault: () => void }) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    const p: Player = { id: newId(), name: n, position, rating: 3, ...(guest ? { guest: true } : {}) }
    update((s) => ({ ...s, players: [...s.players, p], present: [...s.present, p.id] }))
    setName('')
  }

  const kader = state.players.filter((p) => !p.guest)
  const guests = state.players.filter((p) => p.guest)

  const patch = (id: string, change: Partial<Player>) =>
    update((s) => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, ...change } : p)) }))

  const remove = (p: Player) => {
    if (!confirm(`${p.name} wirklich löschen? Vergangene Matches bleiben erhalten.`)) return
    update((s) => ({
      ...s,
      players: s.players.filter((x) => x.id !== p.id),
      present: s.present.filter((x) => x !== p.id),
      rules: s.rules.filter((r) => r.a !== p.id && r.b !== p.id),
      draft: s.draft && { ...s.draft, light: s.draft.light.filter((x) => x !== p.id), dark: s.draft.dark.filter((x) => x !== p.id) },
    }))
    setOpenId(null)
  }

  return (
    <section>
      <header className="page-head">
        <h1>Spieler</h1>
        <p className="muted">
          {kader.length} im Kader{guests.length > 0 && ` · ${guests.length} ${guests.length === 1 ? 'Aushilfe' : 'Aushilfen'}`} · Tippe auf einen Spieler zum Bearbeiten
        </p>
      </header>

      <form className="card add-form" onSubmit={add}>
        <input placeholder="Name des Spielers" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
        <div className="row">
          <Segmented value={position} onChange={setPosition} />
          <div className="segmented">
            <button type="button" className={!guest ? 'on' : ''} onClick={() => setGuest(false)}>
              Kader
            </button>
            <button type="button" className={guest ? 'on' : ''} onClick={() => setGuest(true)}>
              Aushilfe
            </button>
          </div>
        </div>
        <button className="primary" type="submit" disabled={!name.trim()}>
          {guest ? 'Aushilfe hinzufügen' : 'Zum Kader hinzufügen'}
        </button>
      </form>

      {[
        ...POSITION_ORDER.map((pos) => ({ key: pos, title: POSITION_LABEL[pos], list: kader.filter((p) => p.position === pos) })),
        { key: 'guests', title: 'Aushilfen', list: guests },
      ].map(({ key, title, list }) => {
        if (!list.length) return null
        return (
          <div key={key} className="group">
            <h2>
              {title} ({list.length})
            </h2>
            <ul className="list">
              {sortByPosName(list).map((p) => (
                <li key={p.id} className={openId === p.id ? 'open' : ''}>
                  <button className="player-row" onClick={() => setOpenId(openId === p.id ? null : p.id)}>
                    <PosBadge pos={p.position} />
                    <NameWithNick p={p} />
                    <RoleTag p={p} />
                    {p.position !== 'G' && p.tempo !== undefined && p.tempo !== DEFAULT_TEMPO && (
                      <span className="role-tag tempo-tag" title="Tempo / Eislaufen">
                        ⚡{p.tempo}
                      </span>
                    )}
                    <Strength p={p} learned={learned} />
                  </button>
                  {openId === p.id && (
                    <PlayerEditor
                      p={p}
                      correction={learned[p.id] ?? 0}
                      matches={learnedMatchCount(p, state.matches)}
                      onChange={(c) => patch(p.id, c)}
                      onRemove={() => remove(p)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </div>
        )
      })}

      {state.players.length >= 2 && <RulesEditor {...{ state, update }} />}
    </section>
  )
}

const sortByPosName = (list: Player[]) =>
  list.slice().sort((a, b) => POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position) || a.name.localeCompare(b.name))

export function Segmented({ value, onChange }: { value: Position; onChange: (p: Position) => void }) {
  return (
    <div className="segmented" role="radiogroup">
      {POSITION_ORDER.map((p) => (
        <button type="button" key={p} className={value === p ? 'on' : ''} onClick={() => onChange(p)} title={POSITION_LABEL[p]}>
          {p}
        </button>
      ))}
    </div>
  )
}

function PlayerEditor({
  p,
  correction,
  matches,
  onChange,
  onRemove,
}: {
  p: Player
  correction: number
  matches: number
  onChange: (c: Partial<Player>) => void
  onRemove: () => void
}) {
  return (
    <div className="editor">
      <div className="field">
        <span>Position</span>
        <Segmented value={p.position} onChange={(position) => onChange({ position })} />
      </div>
      {p.position === 'F' && <RoleEditor p={p} onChange={onChange} />}
      <div className="field">
        <span>Stärke (deine Einschätzung)</span>
        <div className="segmented rating">
          {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((r) => (
            <button type="button" key={r} className={`${p.rating === r ? 'on' : ''} ${r % 1 ? 'half' : ''}`} onClick={() => onChange({ rating: r })}>
              {r % 1 ? `${Math.floor(r)}½` : r}
            </button>
          ))}
        </div>
      </div>
      {p.position !== 'G' && (
        <div className="field">
          <span>Tempo / Eislaufen (Standard 3 – nur bei schnellen oder langsamen Spielern ändern)</span>
          <div className="segmented rating">
            {[1, 2, 3, 4, 5].map((t) => (
              <button
                type="button"
                key={t}
                className={(p.tempo ?? DEFAULT_TEMPO) === t ? 'on' : ''}
                onClick={() => onChange({ tempo: t === DEFAULT_TEMPO ? undefined : t })}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}

      <details className="more">
        <summary>Mehr: Name, Kader, Notfall, Gelerntes</summary>
        <div className="more-body">
          <label>
            Name
            <input value={p.name} onChange={(e) => onChange({ name: e.target.value })} autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
          </label>
          <label>
            Spitzname (fürs Lineup, optional)
            <input value={p.nickname ?? ''} placeholder="z. B. Gerbi" onChange={(e) => onChange({ nickname: e.target.value || undefined })} autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
          </label>
          <div className="field">
            <span>Zugehörigkeit</span>
            <div className="segmented">
              <button type="button" className={!p.guest ? 'on' : ''} onClick={() => onChange({ guest: false })}>
                Fixer Kader
              </button>
              <button type="button" className={p.guest ? 'on' : ''} onClick={() => onChange({ guest: true })}>
                Aushilfe
              </button>
            </div>
          </div>
          {p.position !== 'G' && (
            <div className="field">
              <span>Notfalls auch als {p.position === 'F' ? 'Verteidiger' : 'Stürmer'} einsetzbar</span>
              <div className="segmented">
                <button type="button" className={!p.canSwitch ? 'on' : ''} onClick={() => onChange({ canSwitch: false })}>
                  nein
                </button>
                <button type="button" className={p.canSwitch ? 'on' : ''} onClick={() => onChange({ canSwitch: true })}>
                  ja, notfalls
                </button>
              </div>
            </div>
          )}
          <div className="learned-box">
            <div>
              <strong>Gelernt aus Resultaten:</strong> {correction >= 0 ? '+' : ''}
              {fmt(Math.round(correction * 10) / 10)} → Stärke {(p.rating + correction).toFixed(1)}
            </div>
            <small className="muted">
              Aus {matches} {matches === 1 ? 'Match' : 'Matches'}
              {matches < 10 ? ' – wird nach ca. 10 Matches aussagekräftig.' : '.'}
            </small>
            {Math.abs(correction) > 0.001 && (
              <button className="small" onClick={() => onChange({ learnResetAt: new Date().toISOString() })}>
                Gelerntes zurücksetzen
              </button>
            )}
          </div>
          <button className="danger small" onClick={onRemove}>
            Spieler löschen
          </button>
        </div>
      </details>
    </div>
  )
}

function RoleEditor({ p, onChange }: { p: Player; onChange: (c: Partial<Player>) => void }) {
  const other: ForwardRole | undefined = p.fwd1 && (p.fwd1 === 'C' ? 'W' : 'C')
  return (
    <>
      <div className="field">
        <span>1. Position</span>
        <div className="segmented">
          {(['C', 'W'] as ForwardRole[]).map((r) => (
            <button type="button" key={r} className={p.fwd1 === r ? 'on' : ''} onClick={() => onChange({ fwd1: r })}>
              {ROLE_LABEL[r]}
            </button>
          ))}
        </div>
      </div>
      {other && (
        <div className="field">
          <span>2. Position</span>
          <div className="segmented">
            <button type="button" className={!p.fwdFlex ? 'on' : ''} onClick={() => onChange({ fwdFlex: false })}>
              keine (nur {ROLE_LABEL[p.fwd1!]})
            </button>
            <button type="button" className={p.fwdFlex ? 'on' : ''} onClick={() => onChange({ fwdFlex: true })}>
              {ROLE_LABEL[other]}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

function RulesEditor({ state, update }: Pick<ViewProps, 'state' | 'update'>) {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [type, setType] = useState<RuleType>('apart')
  const byId = new Map(state.players.map((p) => [p.id, p]))
  const sorted = state.players.slice().sort((x, y) => x.name.localeCompare(y.name))

  const add = () => {
    if (!a || !b || a === b) return
    update((s) => ({
      ...s,
      rules: [...s.rules.filter((r) => !((r.a === a && r.b === b) || (r.a === b && r.b === a))), { id: newId(), a, b, type }],
    }))
    setA('')
    setB('')
  }

  const options = (exclude: string) =>
    sorted
      .filter((p) => p.id !== exclude)
      .map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))

  return (
    <div className="group">
      <h2>Paar-Regeln</h2>
      <p className="muted small-text">Die automatische Einteilung versucht, diese Regeln einzuhalten.</p>
      {state.rules.length > 0 && (
        <ul className="list rules">
          {state.rules.map((r) => (
            <li key={r.id} className="rule-row">
              <span className={`rule-type ${r.type}`}>{r.type === 'apart' ? '↔ trennen' : '🤝 zusammen'}</span>
              <span className="name">
                {byId.get(r.a)?.name} &amp; {byId.get(r.b)?.name}
              </span>
              <button className="icon" aria-label="Regel löschen" onClick={() => update((s) => ({ ...s, rules: s.rules.filter((x) => x.id !== r.id) }))}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="card rule-form">
        <select value={a} onChange={(e) => setA(e.target.value)}>
          <option value="">Spieler A …</option>
          {options(b)}
        </select>
        <div className="segmented">
          <button type="button" className={type === 'apart' ? 'on' : ''} onClick={() => setType('apart')}>
            nie zusammen
          </button>
          <button type="button" className={type === 'together' ? 'on' : ''} onClick={() => setType('together')}>
            immer zusammen
          </button>
        </div>
        <select value={b} onChange={(e) => setB(e.target.value)}>
          <option value="">Spieler B …</option>
          {options(a)}
        </select>
        <button className="primary" disabled={!a || !b} onClick={add}>
          Regel hinzufügen
        </button>
      </div>
    </div>
  )
}
