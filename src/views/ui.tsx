import { useEffect, useState } from 'react'
import { downloadImage, renderLineupImage, shareImage } from '../lib/shareImage'
import { lineup, type Slot } from '../lib/balance'
import { effectiveStrength, type Learned, teamStrength, winProbability } from '../lib/learning'
import { fullRoleLabel, lineupName, lineupOps, type Player, POSITION_ORDER, type Position, type Teams } from '../lib/types'

export const fmt = (n: number) => n.toFixed(1).replace('.0', '')

export function PosBadge({ pos, label, title, emergency, manual }: { pos: Position; label?: string; title?: string; emergency?: boolean; manual?: boolean }) {
  return (
    <span className={`pos pos-${pos}${emergency ? ' pos-emergency' : ''}${manual ? ' pos-manual' : ''}`} title={title}>
      {label ?? pos}
    </span>
  )
}

/** Name in Listen, mit Spitzname dahinter */
export const NameWithNick = ({ p }: { p: Player }) => (
  <span className="name">
    {p.name}
    {p.nickname?.trim() && <small className="nick"> «{p.nickname.trim()}»</small>}
  </span>
)

/** Kürzel der Positionen, z. B. «C/FL» oder «FL · notf. D» */
export function RoleTag({ p }: { p: Player }) {
  const label = fullRoleLabel(p)
  return label ? <span className="role-tag">{label}</span> : null
}

/** Bewertung, ggf. mit gelernter Stärke daneben */
export function Strength({ p, learned, compact }: { p: Player; learned: Learned; compact?: boolean }) {
  const corr = learned[p.id] ?? 0
  const shown = Math.abs(corr) >= 0.05
  if (compact)
    return (
      <span className={`strength ${shown ? (corr > 0 ? 'up' : 'down') : ''}`} title={`Bewertung ${p.rating}`}>
        {shown ? effectiveStrength(p, learned).toFixed(1) : p.rating}
      </span>
    )
  return (
    <span className="strength" title="Bewertung (gelernte Stärke)">
      {p.rating}
      {shown && (
        <small className={corr > 0 ? 'up' : 'down'}>
          {corr > 0 ? '▲' : '▼'}
          {effectiveStrength(p, learned).toFixed(1)}
        </small>
      )}
    </span>
  )
}

export const sortPlayers = (list: Player[], learned: Learned) =>
  list
    .slice()
    .sort(
      (a, b) =>
        POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position) ||
        effectiveStrength(b, learned) - effectiveStrength(a, learned) ||
        a.name.localeCompare(b.name),
    )

interface TeamColumnsProps<T extends Teams> {
  teams: T
  byId: Map<string, Player>
  learned: Learned
  /** Wenn gesetzt, ist das Lineup manuell bearbeitbar */
  onChange?: (t: T) => void
  hint?: string
}

const SLOT_ORDER: Slot[] = ['G', 'D', 'C', 'W']
const SLOT_TEXT: Record<Slot, string> = { G: 'Goalie', D: 'Verteidiger', C: 'Center', W: 'Flügel' }
const SLOT_BADGE: Record<Slot, { pos: Position; label: string }> = {
  G: { pos: 'G', label: 'G' },
  D: { pos: 'D', label: 'D' },
  C: { pos: 'F', label: 'C' },
  W: { pos: 'F', label: 'FL' },
}

export function TeamColumns<T extends Teams>({ teams, byId, learned, onChange, hint }: TeamColumnsProps<T>) {
  const [selected, setSelected] = useState<string | null>(null)
  const lu = lineup(teams, byId, learned)
  const col = (key: 'light' | 'dark', title: string) => {
    const slotOf = (p: Player): Slot => lu.slot.get(p.id) ?? (p.position === 'F' ? 'W' : p.position)
    // nach Position in der Aufstellung: G, D, C, FL
    const list = sortPlayers(
      teams[key].map((id) => byId.get(id)).filter((p): p is Player => !!p),
      learned,
    ).sort((a, b) => SLOT_ORDER.indexOf(slotOf(a)) - SLOT_ORDER.indexOf(slotOf(b)))
    const badge = (p: Player) => {
      const sl = slotOf(p)
      const em = lu.emergency.has(p.id)
      const off = !em && p.fwd1 && (sl === 'C' || sl === 'W') && p.fwd1 !== sl
      const man = lu.manual.has(p.id)
      const note = man ? ' (manuell)' : em ? ' (Notfall)' : off ? (p.fwdFlex ? ' (2. Position)' : ' (nicht seine Position!)') : ''
      return <PosBadge {...SLOT_BADGE[sl]} emergency={em && !man} manual={man} title={SLOT_TEXT[sl] + note} />
    }
    const sum = teamStrength(teams[key], byId, learned)
    return (
      <div className={`team team-${key}`}>
        <div className="team-head">
          <img src={key === 'light' ? './jersey-white.png' : './jersey-black.png'} alt="" />
          <div>
            <strong>{title}</strong>
            <span title="Aufstellung: Verteidiger · Stürmer · Gesamtstärke (gewichtet: Topspieler überproportional, Goalie doppelt)">
              {list.filter((p) => slotOf(p) === 'D').length} D · {list.filter((p) => slotOf(p) === 'C' || slotOf(p) === 'W').length} F · Σ {fmt(sum)}
            </span>
          </div>
        </div>
        <ul>
          {list.map((p) => (
            <li key={p.id}>
              {onChange ? (
                <button className="team-row" onClick={() => setSelected(p.id)}>
                  {badge(p)}
                  <span className="name" title={p.nickname ? p.name : undefined}>
                    {lineupName(p)}
                  </span>
                  <Strength p={p} learned={learned} compact />
                </button>
              ) : (
                <div className="team-row">
                  {badge(p)}
                  <span className="name" title={p.nickname ? p.name : undefined}>
                    {lineupName(p)}
                  </span>
                  <Strength p={p} learned={learned} compact />
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    )
  }
  const sel = selected ? byId.get(selected) : undefined
  return (
    <>
      {hint && onChange && <p className="hint">{hint}</p>}
      <div className="teams">
        {col('dark', 'Schwarz')}
        {col('light', 'Weiss')}
      </div>
      {onChange && <AddToLineup teams={teams} byId={byId} onAdd={(id, side) => onChange(lineupOps.add(teams, id, side))} />}
      {onChange && sel && (
        <PlayerSheet<T>
          p={sel}
          side={teams.light.includes(sel.id) ? 'light' : 'dark'}
          slot={lu.slot.get(sel.id)}
          manual={!!teams.slots?.[sel.id]}
          onClose={() => setSelected(null)}
          onChange={(fn) => onChange(fn(teams))}
        />
      )}
    </>
  )
}

const SIDE_NAME = { light: 'Weiss', dark: 'Schwarz' } as const

/** Bearbeiten eines Spielers im Lineup (Team, Position, entfernen) */
function PlayerSheet<T extends Teams>({
  p,
  side,
  slot,
  manual,
  onClose,
  onChange,
}: {
  p: Player
  side: 'light' | 'dark'
  slot?: Slot
  manual: boolean
  onClose: () => void
  onChange: (fn: (t: T) => T) => void
}) {
  const other = side === 'light' ? 'dark' : 'light'
  const setSlot = (s?: Slot) => onChange((t) => lineupOps.setSlot(t, p.id, s))
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={`${p.name} bearbeiten`} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <div>
            <strong>{lineupName(p)}</strong>
            <span className="muted small-text">
              {SIDE_NAME[side]} · {slot ? SLOT_TEXT[slot] : ''}
              {manual ? ' (manuell)' : ' (automatisch)'}
            </span>
          </div>
          <button className="icon" aria-label="Schliessen" onClick={onClose}>
            ✕
          </button>
        </div>

        <button
          className="primary"
          onClick={() => {
            onChange((t) => lineupOps.move(t, p.id))
            onClose()
          }}
        >
          → zu {SIDE_NAME[other]}
        </button>

        {p.position !== 'G' && (
          <div className="field">
            <span>Position in diesem Match</span>
            <div className="segmented">
              {(['D', 'C', 'W'] as Slot[]).map((s) => (
                <button type="button" key={s} className={manual && slot === s ? 'on' : ''} onClick={() => setSlot(s)}>
                  {SLOT_BADGE[s].label}
                </button>
              ))}
              <button type="button" className={!manual ? 'on' : ''} onClick={() => setSlot(undefined)} title="Position automatisch bestimmen">
                Auto
              </button>
            </div>
          </div>
        )}

        <button
          className="danger"
          onClick={() => {
            onChange((t) => lineupOps.remove(t, p.id))
            onClose()
          }}
        >
          Aus dem Lineup entfernen
        </button>
      </div>
    </div>
  )
}

/** Spieler nachträglich ins Lineup aufnehmen (z. B. kommt später) */
function AddToLineup({ teams, byId, onAdd }: { teams: Teams; byId: Map<string, Player>; onAdd: (id: string, side: 'light' | 'dark') => void }) {
  const [id, setId] = useState('')
  const inLineup = new Set([...teams.light, ...teams.dark])
  const options = [...byId.values()].filter((p) => !inLineup.has(p.id)).sort((a, b) => Number(!!a.guest) - Number(!!b.guest) || a.name.localeCompare(b.name))
  if (!options.length) return null
  return (
    <div className="card add-lineup">
      <select value={id} onChange={(e) => setId(e.target.value)}>
        <option value="">+ Spieler ins Lineup aufnehmen …</option>
        {options.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({p.position}){p.guest ? ' – Aushilfe' : ''}
          </option>
        ))}
      </select>
      {id && (
        <div className="row">
          <button
            onClick={() => {
              onAdd(id, 'dark')
              setId('')
            }}
          >
            zu Schwarz
          </button>
          <button
            onClick={() => {
              onAdd(id, 'light')
              setId('')
            }}
          >
            zu Weiss
          </button>
        </div>
      )}
    </div>
  )
}

export function BalanceBar({ probLight }: { probLight: number }) {
  const pct = Math.round(probLight * 100)
  const diff = Math.abs(pct - 50)
  const label = diff <= 4 ? 'sehr ausgeglichen' : diff <= 10 ? 'ausgeglichen' : diff <= 18 ? 'eher einseitig' : 'einseitig'
  return (
    <div className="balance">
      <div className="balance-labels">
        <span>Schwarz {100 - pct} %</span>
        <span className={`balance-verdict v${diff <= 4 ? 0 : diff <= 10 ? 1 : diff <= 18 ? 2 : 3}`}>{label}</span>
        <span>{pct} % Weiss</span>
      </div>
      <div className="balance-track">
        <div className="balance-fill" style={{ width: `${100 - pct}%` }} />
        <div className="balance-mid" />
      </div>
      <small className="muted">Erwartete Siegchance</small>
    </div>
  )
}

export const probLightFor = (teams: Teams, byId: Map<string, Player>, learned: Learned) =>
  winProbability(teamStrength(teams.light, byId, learned) - teamStrength(teams.dark, byId, learned))

export function Stepper({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div className="stepper">
      <span className="stepper-label">{label}</span>
      <div className="stepper-row">
        <button aria-label={`${label} minus`} onClick={() => onChange(Math.max(0, value - 1))}>
          −
        </button>
        <span className="stepper-value">{value}</span>
        <button aria-label={`${label} plus`} onClick={() => onChange(value + 1)}>
          +
        </button>
      </div>
    </div>
  )
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('de-CH', { weekday: 'short', day: 'numeric', month: 'numeric', year: '2-digit' })

export function teamsAsText(teams: Teams, byId: Map<string, Player>, learned: Learned, date?: string) {
  const lu = lineup(teams, byId, learned)
  const slotOf = (p: Player): Slot => lu.slot.get(p.id) ?? (p.position === 'F' ? 'W' : p.position)
  const list = (ids: string[]) =>
    sortPlayers(ids.map((id) => byId.get(id)).filter((p): p is Player => !!p), learned)
      .sort((a, b) => SLOT_ORDER.indexOf(slotOf(a)) - SLOT_ORDER.indexOf(slotOf(b)))
      .map((p) => `${SLOT_BADGE[slotOf(p)].label}  ${lineupName(p)}`)
      .join('\n')
  const head = date ? `Training ${formatDate(date)}\n\n` : ''
  return `${head}⚫ SCHWARZ\n${list(teams.dark)}\n\n⚪ WEISS\n${list(teams.light)}`
}

export async function shareText(text: string): Promise<string> {
  if (navigator.share) {
    try {
      await navigator.share({ text })
      return ''
    } catch {
      /* abgebrochen → Zwischenablage */
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'In die Zwischenablage kopiert'
  } catch {
    return 'Teilen nicht möglich'
  }
}

/** ISO-Zeitpunkt → «JJJJ-MM-TT» (lokal) für <input type="date"> */
export const isoToDateInput = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** «JJJJ-MM-TT» → ISO (heute: aktuelle Zeit, sonst 12:00 lokal, damit keine Zeitzonen-Verschiebung) */
export const dateInputToIso = (value: string) => {
  const [y, m, d] = value.split('-').map(Number)
  const now = new Date()
  if (y === now.getFullYear() && m === now.getMonth() + 1 && d === now.getDate()) return now.toISOString()
  return new Date(y, m - 1, d, 12).toISOString()
}

export function DateField({ value, onChange, label = 'Datum' }: { value: string; onChange: (iso: string) => void; label?: string }) {
  return (
    <label className="date-field">
      <span>{label}</span>
      <input type="date" value={isoToDateInput(value)} onChange={(e) => e.target.value && onChange(dateInputToIso(e.target.value))} />
    </label>
  )
}

/** Button «Bild teilen»: erzeugt das Lineup-Bild (ohne Stärken) und zeigt eine Vorschau */
export function ShareImageButton({
  teams,
  byId,
  learned,
  date,
  className,
}: {
  teams: Teams
  byId: Map<string, Player>
  learned: Learned
  date?: string
  className?: string
}) {
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const filename = `lineup-${(date ?? new Date().toISOString()).slice(0, 10)}.png`

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])

  const open = async () => {
    setBusy(true)
    setMsg('')
    try {
      const b = await renderLineupImage(teams, byId, learned, date)
      setBlob(b)
      setUrl(URL.createObjectURL(b))
    } finally {
      setBusy(false)
    }
  }
  const close = () => {
    setBlob(null)
    setUrl(null)
  }

  return (
    <>
      <button className={className} onClick={open} disabled={busy}>
        {busy ? 'Erstelle …' : '📷 Bild teilen'}
      </button>
      {blob && url && (
        <div className="sheet-backdrop" onClick={close}>
          <div className="sheet share-sheet" role="dialog" aria-label="Lineup als Bild teilen" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <div>
                <strong>Lineup als Bild</strong>
                <span className="muted small-text">Ohne Stärke-Angaben</span>
              </div>
              <button className="icon" aria-label="Schliessen" onClick={close}>
                ✕
              </button>
            </div>
            <img className="share-preview" src={url} alt="Vorschau des Lineups" />
            <button
              className="primary"
              onClick={async () => {
                const r = await shareImage(blob, filename)
                if (r === 'shared') close()
                else if (r === 'downloaded') setMsg('Teilen wird hier nicht unterstützt – Bild wurde gespeichert.')
              }}
            >
              Teilen (z. B. WhatsApp)
            </button>
            <div className="row">
              <button onClick={() => downloadImage(blob, filename)}>Bild speichern</button>
              <button onClick={async () => setMsg(await shareText(teamsAsText(teams, byId, learned, date)))}>Als Text teilen</button>
            </div>
            {msg && <p className="toast">{msg}</p>}
          </div>
        </div>
      )}
    </>
  )
}
