import { hasResult, type Match, type Player } from './types'

/**
 * Lernen aus Resultaten (Elo-ähnlich):
 * Vor jedem Match wird aus der Stärke-Differenz eine Siegchance berechnet.
 * Nach dem Match wird das tatsächliche Ergebnis (inkl. Tordifferenz) damit verglichen.
 * War ein Team besser als erwartet, steigt die Korrektur aller seiner Spieler leicht,
 * die des anderen Teams sinkt. Die Korrektur ist auf ±MAX_CORRECTION begrenzt.
 */

/** Stärke-Differenz, bei der ein Team ca. 73 % Siegchance hat */
const SCALE = 4
/** Lernrate pro Match und Spieler */
const K = 0.15
export const MAX_CORRECTION = 1

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Siegchance des Teams mit der Stärke-Differenz `diff` (eigene minus gegnerische Stärke) */
export const winProbability = (diff: number): number => 1 / (1 + Math.exp(-diff / SCALE))

/** Ergebnis als Wert 0–1: knapper Sieg ≈ 0.66, hoher Sieg → 1, Unentschieden 0.5 */
export const outcome = (own: number, other: number): number =>
  0.5 + 0.5 * Math.tanh((own - other) / 3)

export type Learned = Record<string, number>

export const effectiveStrength = (p: Player, learned: Learned): number =>
  p.rating + (learned[p.id] ?? 0)

/** Standard-Tempo, unabhängig von der Stärke */
export const DEFAULT_TEMPO = 3

/** Tempo eines Feldspielers; nicht gesetzt = DEFAULT_TEMPO */
export const tempoOf = (p: Player): number => p.tempo ?? DEFAULT_TEMPO

/** Ein Goalie beeinflusst das Spiel deutlich mehr als ein einzelner Feldspieler */
export const GOALIE_WEIGHT = 2
/** Exponent > 1: Topspieler zählen überproportional (ein 5er ist mehr wert als 5 × ein 1er) */
const STAR_EXP = 1.5
/** Bei dieser Stärke bleibt der Wert unverändert, damit die Skala vertraut bleibt (3 → 3, 4 → 4.6, 5 → 6.5) */
const PIVOT = 3

/** Wert eines Feldspielers fürs Team bei Stärke `s` (nicht-linear) */
export const weightOf = (s: number): number => PIVOT * (Math.max(0, s) / PIVOT) ** STAR_EXP

/** Gewichteter Beitrag eines Spielers zur Teamstärke (nicht-linear, Goalie mit Faktor) */
export const weightedStrength = (p: Player, learned: Learned): number =>
  weightOf(effectiveStrength(p, learned)) * (p.position === 'G' ? GOALIE_WEIGHT : 1)

export const teamStrength = (ids: string[], byId: Map<string, Player>, learned: Learned): number =>
  ids.reduce((sum, id) => {
    const p = byId.get(id)
    return p ? sum + weightedStrength(p, learned) : sum
  }, 0)

/** Berechnet die gelernten Korrekturen aller Spieler chronologisch aus allen Matches mit Resultat. */
export function computeLearned(players: Player[], matches: Match[]): Learned {
  const byId = new Map(players.map((p) => [p.id, p]))
  const learned: Learned = {}
  const done = matches.filter(hasResult).sort((a, b) => a.date.localeCompare(b.date))

  for (const m of done) {
    const sLight = teamStrength(m.light, byId, learned)
    const sDark = teamStrength(m.dark, byId, learned)
    const expected = winProbability(sLight - sDark)
    const actual = outcome(m.scoreLight!, m.scoreDark!)
    const delta = K * (actual - expected)

    const apply = (ids: string[], sign: number) => {
      for (const id of ids) {
        const p = byId.get(id)
        if (!p) continue
        if (p.learnResetAt && m.date < p.learnResetAt) continue
        learned[id] = clamp((learned[id] ?? 0) + sign * delta, -MAX_CORRECTION, MAX_CORRECTION)
      }
    }
    apply(m.light, +1)
    apply(m.dark, -1)
  }
  return learned
}

/** Anzahl Matches mit Resultat, die für einen Spieler in die Korrektur einfliessen */
export function learnedMatchCount(p: Player, matches: Match[]): number {
  return matches.filter(
    (m) =>
      hasResult(m) &&
      (m.light.includes(p.id) || m.dark.includes(p.id)) &&
      !(p.learnResetAt && m.date < p.learnResetAt),
  ).length
}
