import { DEFAULT_TEMPO, effectiveStrength, type Learned, tempoOf, weightedStrength } from './learning'
import { lineupName, type PairRule, type Player, type Position, type Slot, type Teams } from './types'

export type { Slot }

/**
 * Automatische Einteilung in Schwarz / Weiss.
 *
 * Regeln (vom Trainer vorgegeben):
 * 1. Optimal pro Team: 1 Goalie, 4 Verteidiger, 6 Stürmer.
 * 2. Sind weniger Spieler da, spielt man zuerst mit 3 statt 4 Verteidigern.
 * 3. Die Verteidigungspaare sollen im Vergleich Schwarz/Weiss ähnlich stark sein –
 *    nicht nur die Gesamtstärke, sondern auch Verteidigung und Sturm einzeln.
 * 4. Pro Team 2 Spieler, die Center spielen können.
 * 5. Topspieler (Stärke ab STAR_MIN) gleichmässig auf beide Teams verteilen.
 * 6. Tempo (Standard 3, pro Spieler höher/tiefer) ähnlich verteilen: Die Abweichungen vom Standard
 *    sollen sich ausgleichen – nur als Feinsteuerung, schwächer gewichtet als die Stärke.
 *
 * Stärken werden gewichtet (siehe weightedStrength): Topspieler zählen überproportional,
 * der Goalie doppelt.
 *
 * Bewertet jede Einteilung mit "Kosten" (je kleiner, desto fairer) und sucht mit
 * mehreren zufälligen Starts + Tauschen/Verschieben eine möglichst gute Lösung.
 * Aus allen fast gleich guten Lösungen wird zufällig eine gewählt, damit
 * "Neu mischen" Abwechslung bringt.
 */

const W_RULE = 8 // pro verletzter Paar-Regel
const W_GOALIE = 12 // pro Goalie zu viel auf einer Seite
const W_DEFENSE = 3 // pro Verteidiger zu viel
const W_SKATERS = 4 // pro Feldspieler zu viel
const W_ROLE = 1 // Stürmer-Positionen (siehe roleCosts)
const W_EMERGENCY = 2.5 // pro Spieler auf Notfall-Position (nur wenn es sich lohnt)
const W_SHORT = 6 // pro fehlendem Verteidiger unter MIN_D (ein Team mit nur 1 Verteidiger ist kaum spielbar)
const W_DGAP = 1.5 // pro Verteidiger Abweichung vom Soll (4 bzw. 3)
const W_POS_D = 0.6 // Stärke-Differenz der Verteidigung Schwarz vs. Weiss
const W_POS_F = 0.4 // Stärke-Differenz des Sturms Schwarz vs. Weiss
const W_PAIR = 0.4 // Stärke-Differenz Paar 1 vs. Paar 1, Paar 2 vs. Paar 2
const W_STAR = 3 // pro Topspieler zu viel auf einer Seite
const W_TEMPO = 0.4 // Differenz der Tempo-Abweichungen (vom Standard 3) Schwarz vs. Weiss
/** Ab dieser Differenz erscheint ein Hinweis */
const TEMPO_HINT = 3
/** Ab dieser (gelernten) Stärke gilt ein Feldspieler als Topspieler */
export const STAR_MIN = 4
const MIN_D = 2 // ein Verteidigerpaar pro Team
const MIN_F = 2 // mindestens zwei Stürmer pro Team

/** Optimale Anzahl Feldspieler pro Team (4 Verteidiger + 6 Stürmer) */
export const OPTIMAL_SKATERS = 10

/**
 * Soll-Anzahl Verteidiger bei `skaters` Feldspielern:
 * 4 im Optimalfall, bei weniger Spielern zuerst auf 3 reduzieren.
 */
export const defenseTarget = (skaters: number) => (skaters >= OPTIMAL_SKATERS ? 4 : skaters >= 6 ? 3 : 2)

/** Weniger Verteidiger als das ist ein echter Mangel (3 ist schon die Notlösung) – dann notfalls Stürmer nach hinten */
const minDefense = (skaters: number) => Math.min(MIN_D + 1, defenseTarget(skaters))
const MAX_SWITCH = 2 // höchstens so viele Notfall-Wechsel pro Team prüfen

/**
 * Kosten eines Stürmers als [Center, Flügel]:
 * 1. Position = 0, 2. Position = 1, Position die er nicht spielen kann = 4.
 * Nicht festgelegt = überall 0.
 */
export function roleCosts(p: Player): [number, number] {
  if (p.position !== 'F' || !p.fwd1) return [0, 0]
  const off = p.fwdFlex ? 1 : 4
  return p.fwd1 === 'C' ? [0, off] : [off, 0]
}

/** Benötigte Center: 2 pro Team (bei sehr wenigen Stürmern 1, bei 3 Linien 3) */
export const centersNeeded = (forwards: number) => (forwards === 0 ? 0 : forwards <= 3 ? 1 : Math.max(2, Math.round(forwards / 3)))

/**
 * Optimale Verteilung der Stürmer eines Teams auf Center/Flügel.
 * Gibt die minimalen Kosten und die Indizes der Center zurück.
 */
function bestRoles(costs: [number, number][], strength?: number[], minCenters = 0): { cost: number; centers: number[] } {
  const c = Math.max(centersNeeded(costs.length), minCenters)
  const order = costs
    .map((_, i) => i)
    .sort((a, b) => costs[a][0] - costs[a][1] - (costs[b][0] - costs[b][1]) || (strength ? strength[b] - strength[a] : 0))
  let cost = 0
  order.forEach((i, k) => (cost += k < c ? costs[i][0] : costs[i][1]))
  return { cost, centers: order.slice(0, c) }
}

/* ---------- Aufstellung eines Teams (Verteidiger / Center / Flügel inkl. Notfall) ---------- */

/** Feldspieler, wie ihn die Aufstellungs-Logik braucht */
interface Sk {
  pos: 'D' | 'F'
  canSwitch: boolean
  role: [number, number]
  /** Reihenfolge, in der Stürmer notfalls in die Verteidigung gehen (Flügel zuerst) */
  switchOrder: number
  str: number
  /** manuell festgelegte Position */
  fixed?: Slot
}

const toSk = (p: Player, learned: Learned, fixed?: Slot): Sk => ({
  fixed: fixed === 'G' ? undefined : fixed,
  pos: p.position === 'D' ? 'D' : 'F',
  canSwitch: !!p.canSwitch,
  role: roleCosts(p),
  switchOrder: (p.fwd1 === 'W' ? 0 : p.fwd1 ? 2 : 1) * 100 - effectiveStrength(p, learned),
  str: weightedStrength(p, learned),
})

interface TeamPlan {
  cost: number
  /** Anzahl Verteidiger inkl. Notfall */
  d: number
  /** Stärken der Verteidiger (absteigend) und Summe der Stürmer */
  dStr: number[]
  fSum: number
  /** spielt Verteidigung? (pro Index) */
  asD: boolean[]
  centers: Set<number>
}

/** k > 0: k Stürmer gehen notfalls in die Verteidigung, k < 0: |k| Verteidiger stürmen notfalls */
function teamPlan(sk: Sk[], k: number): TeamPlan | null {
  const asD = sk.map((x) => (x.fixed ? x.fixed === 'D' : x.pos === 'D'))
  if (k !== 0) {
    const from = k > 0 ? 'F' : 'D'
    const cand = sk
      .map((_, i) => i)
      .filter((i) => !sk[i].fixed && sk[i].pos === from && sk[i].canSwitch)
      .sort((a, b) => (k > 0 ? sk[a].switchOrder - sk[b].switchOrder : sk[a].str - sk[b].str))
    if (cand.length < Math.abs(k)) return null
    cand.slice(0, Math.abs(k)).forEach((i) => (asD[i] = k > 0))
  }
  const fw = sk.map((_, i) => i).filter((i) => !asD[i])
  const FIX = 100 // manuell gesetzte Center/Flügel werden nie umgestellt
  const r = bestRoles(
    fw.map((i): [number, number] => (sk[i].fixed === 'C' ? [0, FIX] : sk[i].fixed === 'W' ? [FIX, 0] : sk[i].pos === 'F' ? sk[i].role : [0, 0])),
    fw.map((i) => sk[i].str),
    fw.filter((i) => sk[i].fixed === 'C').length,
  )
  const d = asD.filter(Boolean).length
  const short = sk.length >= 4 ? Math.max(0, minDefense(sk.length) - d) + Math.max(0, MIN_F - (sk.length - d)) : 0
  const gap = Math.abs(d - defenseTarget(sk.length))
  return {
    cost: W_EMERGENCY * Math.abs(k) + W_SHORT * short + W_DGAP * gap + W_ROLE * r.cost,
    d,
    dStr: sk
      .filter((_, i) => asD[i])
      .map((x) => x.str)
      .sort((x, y) => y - x),
    fSum: fw.reduce((sum, i) => sum + sk[i].str, 0),
    asD,
    centers: new Set(r.centers.map((j) => fw[j])),
  }
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
/** z. B. «+2», «−1», «0» */
const signed = (x: number) => (x > 0 ? `+${x}` : x < 0 ? `−${-x}` : '0')

/** Paare: stärkste zwei = Paar 1, nächste zwei = Paar 2 … */
const pairs = (dStr: number[]) => {
  const out: number[] = []
  for (let i = 0; i < dStr.length; i += 2) out.push((dStr[i] + (dStr[i + 1] ?? dStr[i])) / 2)
  return out
}

/** Vergleich der Positionen: Verteidigung, Sturm und Verteidigungspaare einzeln */
function positionBalance(a: TeamPlan, b: TeamPlan): number {
  const pa = pairs(a.dStr)
  const pb = pairs(b.dStr)
  let pairDiff = 0
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) pairDiff += Math.abs(pa[i] - pb[i])
  // Durchschnitt statt Summe, damit 4 vs. 3 Verteidiger fair verglichen werden
  const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0)
  const dDiff = Math.abs(avg(a.dStr) - avg(b.dStr)) * Math.max(a.dStr.length, b.dStr.length)
  return W_POS_D * dDiff + W_POS_F * Math.abs(a.fSum - b.fSum) + W_PAIR * pairDiff
}

/** Beste Aufstellung beider Teams zusammen (Notfall-Wechsel nur, wenn sie sich lohnen) */
function planBoth(a: Sk[], b: Sk[]): { cost: number; plans: [TeamPlan, TeamPlan] } {
  const range = (sk: Sk[]) => {
    const f = Math.min(MAX_SWITCH, sk.filter((x) => !x.fixed && x.pos === 'F' && x.canSwitch).length)
    const d = Math.min(MAX_SWITCH, sk.filter((x) => !x.fixed && x.pos === 'D' && x.canSwitch).length)
    const out: number[] = []
    for (let k = -d; k <= f; k++) out.push(k)
    return out
  }
  let best: { cost: number; plans: [TeamPlan, TeamPlan] } | null = null
  for (const ka of range(a)) {
    const pa = teamPlan(a, ka)
    if (!pa) continue
    for (const kb of range(b)) {
      const pb = teamPlan(b, kb)
      if (!pb) continue
      const c = pa.cost + pb.cost + W_DEFENSE * excess(pa.d, pb.d) + positionBalance(pa, pb)
      if (!best || c < best.cost - 1e-9) best = { cost: c, plans: [pa, pb] }
    }
  }
  return best!
}

export interface Lineup {
  slot: Map<string, Slot>
  /** spielt nicht auf seiner Hauptposition (Notfall) */
  emergency: Set<string>
  /** Position wurde manuell festgelegt */
  manual: Set<string>
  /** pro Team [Weiss, Schwarz]: Stärke Verteidigung (Ø) und Sturm (Σ) */
  dAvg: [number, number]
  fSum: [number, number]
}

/** Aufstellung beider Teams für Anzeige und Hinweise */
export function lineup(teams: Teams, byId: Map<string, Player>, learned: Learned): Lineup {
  const side = (ids: string[]) => ids.map((id) => byId.get(id)).filter((p): p is Player => !!p)
  const pl = [side(teams.light), side(teams.dark)]
  const sk = pl.map((list) => list.filter((p) => p.position !== 'G'))
  const fixed = teams.slots ?? {}
  const { plans } = planBoth(
    sk[0].map((p) => toSk(p, learned, fixed[p.id])),
    sk[1].map((p) => toSk(p, learned, fixed[p.id])),
  )
  const slot = new Map<string, Slot>()
  const emergency = new Set<string>()
  const manual = new Set(Object.keys(fixed).filter((id) => byId.get(id)?.position !== 'G'))
  pl.forEach((list) => list.filter((p) => p.position === 'G').forEach((p) => slot.set(p.id, 'G')))
  sk.forEach((list, t) =>
    list.forEach((p, i) => {
      const s: Slot = plans[t].asD[i] ? 'D' : plans[t].centers.has(i) ? 'C' : 'W'
      slot.set(p.id, s)
      if ((s === 'D') !== (p.position === 'D')) emergency.add(p.id)
    }),
  )
  // Anzeige in der vertrauten Skala (Bewertung + gelernte Korrektur, ungewichtet)
  const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0)
  const str = (t: number, d: boolean) => sk[t].filter((p) => (slot.get(p.id) === 'D') === d).map((p) => effectiveStrength(p, learned))
  return {
    slot,
    emergency,
    manual,
    dAvg: [avg(str(0, true)), avg(str(1, true))],
    fSum: [sum(str(0, false)), sum(str(1, false))],
  }
}

export interface Issue {
  kind: 'rule' | 'goalie' | 'defense' | 'skaters' | 'role' | 'emergency'
  text: string
}

interface Ctx {
  players: Player[]
  eff: number[]
  /** Topspieler (Feldspieler ab STAR_MIN) */
  star: boolean[]
  /** Tempo-Abweichung vom Standard (z. B. +2 = sehr schnell); Goalies 0 */
  tempo: number[]
  pos: Position[]
  sk: (Sk | null)[]
  rules: [number, number, PairRule['type']][]
}

function makeCtx(players: Player[], rules: PairRule[], learned: Learned): Ctx {
  const idx = new Map(players.map((p, i) => [p.id, i]))
  return {
    players,
    eff: players.map((p) => weightedStrength(p, learned)),
    star: players.map((p) => isStar(p, learned)),
    tempo: players.map((p) => (p.position === 'G' ? 0 : tempoOf(p) - DEFAULT_TEMPO)),
    pos: players.map((p) => p.position),
    sk: players.map((p) => (p.position === 'G' ? null : toSk(p, learned))),
    rules: rules
      .filter((r) => idx.has(r.a) && idx.has(r.b))
      .map((r) => [idx.get(r.a)!, idx.get(r.b)!, r.type]),
  }
}

const isStar = (p: Player, learned: Learned) => p.position !== 'G' && effectiveStrength(p, learned) >= STAR_MIN

/** Überschuss über die unvermeidbare Differenz (bei ungerader Anzahl ist 1 ok) */
const excess = (a: number, b: number) => Math.max(0, Math.abs(a - b) - ((a + b) % 2))

/** side[i] = 0 → Weiss, 1 → Schwarz */
function cost(ctx: Ctx, side: Uint8Array): number {
  let diff = 0
  const g = [0, 0]
  const stars = [0, 0]
  let tempoDiff = 0
  const sk: Sk[][] = [[], []]
  for (let i = 0; i < side.length; i++) {
    diff += side[i] ? -ctx.eff[i] : ctx.eff[i]
    if (ctx.star[i]) stars[side[i]]++
    tempoDiff += side[i] ? -ctx.tempo[i] : ctx.tempo[i]
    const x = ctx.sk[i]
    if (x) sk[side[i]].push(x)
    else g[side[i]]++
  }
  let c = Math.abs(diff)
  c += W_GOALIE * excess(g[0], g[1])
  c += W_SKATERS * excess(sk[0].length, sk[1].length)
  c += W_STAR * excess(stars[0], stars[1])
  c += W_TEMPO * Math.abs(tempoDiff)
  c += planBoth(sk[0], sk[1]).cost
  for (const [a, b, type] of ctx.rules) {
    const same = side[a] === side[b]
    if ((type === 'apart' && same) || (type === 'together' && !same)) c += W_RULE
  }
  return c
}

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function hillClimb(ctx: Ctx, side: Uint8Array): number {
  let best = cost(ctx, side)
  const n = side.length
  let improved = true
  while (improved) {
    improved = false
    // einzelne Spieler verschieben
    for (const i of shuffle([...Array(n).keys()])) {
      side[i] ^= 1
      const c = cost(ctx, side)
      if (c < best - 1e-9) {
        best = c
        improved = true
      } else side[i] ^= 1
    }
    // zwei Spieler tauschen
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (side[i] === side[j]) continue
        side[i] ^= 1
        side[j] ^= 1
        const c = cost(ctx, side)
        if (c < best - 1e-9) {
          best = c
          improved = true
        } else {
          side[i] ^= 1
          side[j] ^= 1
        }
      }
    }
  }
  return best
}

export function autoAssign(players: Player[], rules: PairRule[], learned: Learned): Teams {
  const n = players.length
  if (n === 0) return { light: [], dark: [] }
  const ctx = makeCtx(players, rules, learned)
  const results: { side: Uint8Array; cost: number }[] = []

  const restarts = Math.min(60, 10 + n * 2)
  for (let r = 0; r < restarts; r++) {
    // Start: pro Position zufällig abwechselnd verteilen
    const side = new Uint8Array(n)
    let toggle = Math.random() < 0.5 ? 0 : 1
    for (const p of ['G', 'D', 'F'] as Position[]) {
      for (const i of shuffle([...Array(n).keys()].filter((i) => ctx.pos[i] === p))) {
        side[i] = toggle
        toggle ^= 1
      }
    }
    results.push({ side, cost: hillClimb(ctx, side) })
  }

  const best = Math.min(...results.map((r) => r.cost))
  const good = results.filter((r) => r.cost <= best + 0.3)
  const pick = good[Math.floor(Math.random() * good.length)]
  return {
    light: players.filter((_, i) => pick.side[i] === 0).map((p) => p.id),
    dark: players.filter((_, i) => pick.side[i] === 1).map((p) => p.id),
  }
}

/** Hinweise zu einer (evtl. manuell angepassten) Einteilung */
export function findIssues(teams: Teams, players: Player[], rules: PairRule[], learned: Learned = {}): Issue[] {
  const byId = new Map(players.map((p) => [p.id, p]))
  const sideOf = new Map<string, 0 | 1>()
  teams.light.forEach((id) => sideOf.set(id, 0))
  teams.dark.forEach((id) => sideOf.set(id, 1))
  const issues: Issue[] = []
  const lu = lineup(teams, byId, learned)

  const count = (ids: string[], f: (id: string, p: Player) => boolean) =>
    ids.filter((id) => byId.get(id) && f(id, byId.get(id)!)).length
  // Reihenfolge Schwarz : Weiss
  const t = [teams.dark, teams.light]
  const g = t.map((ids) => count(ids, (_, p) => p.position === 'G'))
  const d = t.map((ids) => count(ids, (id) => lu.slot.get(id) === 'D'))
  const s = t.map((ids) => count(ids, (_, p) => p.position !== 'G'))
  const st = t.map((ids) => count(ids, (_, p) => isStar(p, learned)))
  const tempo = t.map((ids) => sum(ids.map((id) => byId.get(id)).filter((p): p is Player => !!p && p.position !== 'G').map((p) => tempoOf(p) - DEFAULT_TEMPO)))

  if (excess(g[0], g[1]) > 0) issues.push({ kind: 'goalie', text: `Goalies ungleich verteilt (${g[0]} : ${g[1]})` })
  if (g[0] + g[1] === 1) issues.push({ kind: 'goalie', text: 'Nur ein Goalie anwesend' })
  if (excess(d[0], d[1]) > 0) issues.push({ kind: 'defense', text: `Verteidiger ungleich verteilt (${d[0]} : ${d[1]})` })
  if (excess(s[0], s[1]) > 0) issues.push({ kind: 'skaters', text: `Feldspieler ungleich verteilt (${s[0]} : ${s[1]})` })
  if (Math.abs(tempo[0] - tempo[1]) >= TEMPO_HINT) {
    issues.push({ kind: 'skaters', text: `Tempo ungleich verteilt (${signed(tempo[0])} : ${signed(tempo[1])})` })
  }
  if (excess(st[0], st[1]) > 0) issues.push({ kind: 'skaters', text: `Topspieler (Stärke ab ${STAR_MIN}) ungleich verteilt (${st[0]} : ${st[1]})` })
  // lu.dAvg ist [Weiss, Schwarz]
  if (Math.abs(lu.dAvg[0] - lu.dAvg[1]) >= 0.75 && d[0] > 0 && d[1] > 0) {
    issues.push({ kind: 'defense', text: `Verteidigung ungleich stark (Ø ${lu.dAvg[1].toFixed(1)} : ${lu.dAvg[0].toFixed(1)})` })
  }

  for (const [key, label] of [['dark', 'Schwarz'], ['light', 'Weiss']] as const) {
    const ids = teams[key]
    const dCount = count(ids, (id) => lu.slot.get(id) === 'D')
    const skaters = count(ids, (_, p) => p.position !== 'G')
    const target = defenseTarget(skaters)
    if (skaters >= 4 && dCount < minDefense(skaters)) issues.push({ kind: 'defense', text: `${label}: nur ${dCount} Verteidiger` })
    else if (dCount < target) issues.push({ kind: 'emergency', text: `${label}: spielt mit ${dCount} statt ${target} Verteidigern` })
    const fCount = skaters - dCount
    const centersOk = count(ids, (id, p) => lu.slot.get(id) === 'C' && (!p.fwd1 || p.fwd1 === 'C' || !!p.fwdFlex || p.position === 'D'))
    if (fCount >= 4 && centersOk < centersNeeded(fCount)) {
      issues.push({ kind: 'role', text: `${label}: nur ${centersOk} Spieler, die Center spielen können (Soll ${centersNeeded(fCount)})` })
    }
    if (skaters >= 4 && skaters - dCount < MIN_F) issues.push({ kind: 'skaters', text: `${label}: nur ${skaters - dCount} Stürmer` })
    for (const id of ids) {
      const p = byId.get(id)
      const sl = lu.slot.get(id)
      if (!p || !sl) continue
      if (lu.emergency.has(id)) {
        const as = sl === 'D' ? 'Verteidiger' : 'Stürmer'
        issues.push({
          kind: 'emergency',
          text: lu.manual.has(id) ? `${label}: ${lineupName(p)} spielt als ${as} (manuell)` : `${label}: ${lineupName(p)} spielt notfalls ${as}`,
        })
      } else if (p.position === 'F' && p.fwd1 && (sl === 'C' || sl === 'W') && sl !== p.fwd1 && !p.fwdFlex) {
        issues.push({ kind: 'role', text: `${label}: ${lineupName(p)} muss ${sl === 'C' ? 'Center' : 'Flügel'} spielen (kann nur ${p.fwd1 === 'C' ? 'Center' : 'Flügel'})` })
      }
    }
  }

  for (const r of rules) {
    const a = sideOf.get(r.a)
    const b = sideOf.get(r.b)
    if (a === undefined || b === undefined) continue
    const na = byId.get(r.a)?.name
    const nb = byId.get(r.b)?.name
    if (r.type === 'apart' && a === b) issues.push({ kind: 'rule', text: `${na} und ${nb} sollten nicht zusammen spielen` })
    if (r.type === 'together' && a !== b) issues.push({ kind: 'rule', text: `${na} und ${nb} sollten zusammen spielen` })
  }
  return issues
}
