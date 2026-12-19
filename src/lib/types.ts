export type Position = 'G' | 'D' | 'F'

export const POSITION_LABEL: Record<Position, string> = {
  G: 'Goalie',
  D: 'Verteidiger',
  F: 'Stürmer',
}

export const POSITION_ORDER: Position[] = ['G', 'D', 'F']

/** Stürmer-Rolle: Center oder Flügel */
export type ForwardRole = 'C' | 'W'

export const ROLE_LABEL: Record<ForwardRole, string> = { C: 'Center', W: 'Flügel' }
/** Kurzform für Badges */
export const ROLE_SHORT: Record<ForwardRole, string> = { C: 'C', W: 'FL' }

export interface Player {
  id: string
  name: string
  position: Position
  /** Einschätzung des Trainers, 1–5 */
  rating: number
  /** Optional, nur Feldspieler: Tempo / Eislaufen 1–5. Leer = 3 (Standard) */
  tempo?: number
  /** Nur Stürmer: 1. Position (bevorzugt) */
  fwd1?: ForwardRole
  /** Nur Stürmer: kann auch die andere Position spielen (2. Position) */
  fwdFlex?: boolean
  /** Feldspieler: kann notfalls die andere Position spielen (Stürmer → Verteidiger bzw. umgekehrt) */
  canSwitch?: boolean
  /** Spitzname, wird im Lineup statt des Namens angezeigt */
  nickname?: string
  /** Aushilfsspieler: kommt ab und zu, gehört nicht zum fixen Kader */
  guest?: boolean
  /** Ab diesem Zeitpunkt (ISO) zählen Resultate für die gelernte Korrektur. */
  learnResetAt?: string
}

export type RuleType = 'apart' | 'together'

export interface PairRule {
  id: string
  a: string
  b: string
  type: RuleType
}

/** Position in der Aufstellung: Goalie, Verteidiger, Center, Flügel */
export type Slot = 'G' | 'D' | 'C' | 'W'

export interface Teams {
  light: string[]
  dark: string[]
  /** Manuell gesetzte Positionen (überschreiben die automatische Aufstellung) */
  slots?: Record<string, Slot>
}

/* ---------- Manuelle Änderungen am Lineup ---------- */

const without = (ids: string[], id: string) => ids.filter((x) => x !== id)
const withoutSlot = (slots: Teams['slots'], id: string) => {
  if (!slots || !(id in slots)) return slots
  const { [id]: _removed, ...rest } = slots
  return Object.keys(rest).length ? rest : undefined
}

export const lineupOps = {
  /** ins andere Team schieben (manuelle Position bleibt) */
  move: <T extends Teams>(t: T, id: string): T =>
    t.light.includes(id) ? { ...t, light: without(t.light, id), dark: [...t.dark, id] } : { ...t, dark: without(t.dark, id), light: [...t.light, id] },
  /** Position festlegen; undefined = wieder automatisch */
  setSlot: <T extends Teams>(t: T, id: string, slot?: Slot): T => ({
    ...t,
    slots: slot ? { ...(t.slots ?? {}), [id]: slot } : withoutSlot(t.slots, id),
  }),
  remove: <T extends Teams>(t: T, id: string): T => ({ ...t, light: without(t.light, id), dark: without(t.dark, id), slots: withoutSlot(t.slots, id) }),
  add: <T extends Teams>(t: T, id: string, side: 'light' | 'dark'): T => ({ ...t, [side]: [...without(t[side], id), id] }),
}

export interface Match extends Teams {
  id: string
  /** ISO-Zeitpunkt */
  date: string
  /** Erwartete Siegchance Weiss (light) (0–1) zum Zeitpunkt der Einteilung */
  expectedLight: number
  scoreLight?: number
  scoreDark?: number
  /** Match ohne Resultat abgeschlossen */
  noResult?: boolean
}

/** Einteilung in Bearbeitung, optional mit gewähltem Trainingsdatum */
export interface Draft extends Teams {
  date?: string
}

export interface AppState {
  version: 1
  players: Player[]
  rules: PairRule[]
  matches: Match[]
  /** IDs der anwesenden Spieler fürs nächste Training */
  present: string[]
  /** Einteilung in Bearbeitung (noch nicht übernommen) */
  draft?: Draft
}

export const emptyState = (): AppState => ({
  version: 1,
  players: [],
  rules: [],
  matches: [],
  present: [],
})

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36)

/** Name fürs Lineup: Spitzname, falls vorhanden */
export const lineupName = (p: Player): string => p.nickname?.trim() || p.name

/** Für schmale Spalten: Spitzname, sonst lange Namen als «Vorname N.» */
export const shortName = (p: Player): string => {
  const n = lineupName(p)
  if (p.nickname?.trim() || n.length <= 13) return n
  const parts = n.split(/\s+/)
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : n
}

export const hasResult = (m: Match): boolean =>
  typeof m.scoreLight === 'number' && typeof m.scoreDark === 'number'

export const isOpen = (m: Match): boolean => !hasResult(m) && !m.noResult

/** z. B. «C», «C/FL», «FL/C», «FL» – leer, wenn nicht festgelegt */
export const roleLabel = (p: Player): string => {
  if (p.position !== 'F' || !p.fwd1) return ''
  const other: ForwardRole = p.fwd1 === 'C' ? 'W' : 'C'
  return p.fwdFlex ? `${ROLE_SHORT[p.fwd1]}/${ROLE_SHORT[other]}` : ROLE_SHORT[p.fwd1]
}

/** Kürzel inkl. Notfall-Position, z. B. «FL/C · notf. D» */
export const fullRoleLabel = (p: Player): string => {
  const base = roleLabel(p)
  if (!p.canSwitch || p.position === 'G') return base
  const alt = `notf. ${p.position === 'F' ? 'D' : 'F'}`
  return base ? `${base} · ${alt}` : alt
}
