import { type AppState, type ForwardRole, newId, type Player, type Position } from './types'

const raw: [string, Position, number, ForwardRole?, boolean?, boolean?][] = [
  ['Luca Meier', 'G', 4],
  ['Noah Keller', 'G', 3],
  ['Jonas Brunner', 'D', 5],
  ['Elias Frei', 'D', 3],
  ['Levin Huber', 'D', 4],
  ['Nico Baumann', 'D', 2],
  ['Tim Schmid', 'D', 3, undefined, undefined, true],
  ['Leon Gerber', 'F', 5, 'C', true],
  ['Finn Steiner', 'F', 4, 'C', false],
  ['Mattia Rossi', 'F', 3, 'W', true, true],
  ['Julian Weber', 'F', 2, 'W', false],
  ['Ben Fischer', 'F', 4, 'C', true],
  ['Samuel Graf', 'F', 3, 'W', false],
  ['David Moser', 'F', 1, 'W', false],
  ['Lars Zimmermann', 'F', 3, 'W', true, true],
  ['Aaron Wyss', 'F', 2, 'C', false],
]

/** Aushilfen: nicht im fixen Kader, standardmässig nicht anwesend */
const guests: [string, Position, number, ForwardRole?, boolean?][] = [
  ['Marco Bianchi', 'F', 3, 'W', true],
  ['Dario Schneider', 'D', 3],
]

export function sampleState(): AppState {
  const players: Player[] = raw.map(([name, position, rating, fwd1, fwdFlex, canSwitch]) => ({ id: newId(), name, position, rating, fwd1, fwdFlex, canSwitch }))
  players.push(...guests.map(([name, position, rating, fwd1, fwdFlex]) => ({ id: newId(), name, position, rating, fwd1, fwdFlex, guest: true })))
  const nick: Record<string, string> = { 'Leon Gerber': 'Gerbi', 'Jonas Brunner': 'Brunni' }
  players.forEach((p) => nick[p.name] && (p.nickname = nick[p.name]))
  // Tempo nur dort, wo es vom Standard (3) abweicht
  const tempo: Record<string, number> = { 'Mattia Rossi': 5, 'Lars Zimmermann': 4, 'Finn Steiner': 2, 'Jonas Brunner': 4, 'David Moser': 2 }
  players.forEach((p) => tempo[p.name] && (p.tempo = tempo[p.name]))
  const id = (name: string) => players.find((p) => p.name.startsWith(name))!.id
  return {
    version: 1,
    players,
    rules: [
      { id: newId(), a: id('Jonas'), b: id('Leon'), type: 'apart' },
      { id: newId(), a: id('Julian'), b: id('Aaron'), type: 'together' },
    ],
    matches: [],
    present: players.filter((p) => !p.guest).map((p) => p.id),
  }
}
