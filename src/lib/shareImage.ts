import { lineup } from './balance'
import type { Learned } from './learning'
import { lineupName, type Player, type Slot, type Teams } from './types'

/**
 * Zeichnet das Lineup als Bild (PNG) zum Teilen, z. B. per WhatsApp.
 * Bewusst OHNE Stärke-Angaben: keine Bewertungen, keine Summen, keine Siegchance.
 * Innerhalb einer Position alphabetisch sortiert, damit die Reihenfolge nichts verrät.
 */

const W = 1080
const PAD = 40
const GAP = 24
const COL_W = (W - 2 * PAD - GAP) / 2
const ROW_H = 66
const HEADER_H = 190
const COL_HEAD_H = 120

const YELLOW = '#ffc700'
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

// Im Bild nur G / D / F – Center und Flügel werden zu «F» zusammengefasst
type Group = 'G' | 'D' | 'F'
const GROUP_ORDER: Group[] = ['G', 'D', 'F']
const toGroup = (s: Slot): Group => (s === 'C' || s === 'W' ? 'F' : s)
const BADGE: Record<Group, { label: string; bg: string; fg: string }> = {
  G: { label: 'G', bg: YELLOW, fg: '#111' },
  D: { label: 'D', bg: '#e5e5e5', fg: '#111' },
  F: { label: 'F', bg: '#444', fg: '#fff' },
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  if (ctx.measureText(text).width <= maxW) return text
  let t = text
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1)
  return t + '…'
}

export async function renderLineupImage(teams: Teams, byId: Map<string, Player>, learned: Learned, dateIso?: string): Promise<Blob> {
  const lu = lineup(teams, byId, learned)
  const slotOf = (p: Player): Group => toGroup(lu.slot.get(p.id) ?? (p.position === 'F' ? 'W' : p.position))
  const side = (ids: string[]) =>
    ids
      .map((id) => byId.get(id))
      .filter((p): p is Player => !!p)
      .sort((a, b) => GROUP_ORDER.indexOf(slotOf(a)) - GROUP_ORDER.indexOf(slotOf(b)) || lineupName(a).localeCompare(lineupName(b)))
  const cols = [
    { key: 'dark' as const, title: 'SCHWARZ', list: side(teams.dark) },
    { key: 'light' as const, title: 'WEISS', list: side(teams.light) },
  ]

  // Höhe: Zeilen + kleine Abstände zwischen den Positionsgruppen
  const groupGaps = (list: Player[]) => new Set(list.map(slotOf)).size - 1
  const colBody = Math.max(...cols.map((c) => c.list.length * ROW_H + groupGaps(c.list) * 14))
  const H = HEADER_H + PAD + COL_HEAD_H + colBody + 24 + PAD

  const scale = 1
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)

  const [logo, jerseyW, jerseyB] = await Promise.all([loadImage('./logo.png'), loadImage('./jersey-white.png'), loadImage('./jersey-black.png')])

  // Hintergrund
  ctx.fillStyle = '#0d0d0d'
  ctx.fillRect(0, 0, W, H)

  // Header (gelb) mit Logo
  ctx.fillStyle = YELLOW
  ctx.fillRect(0, 0, W, HEADER_H)
  let tx = PAD
  if (logo) {
    const lh = 130
    const lw = (logo.width / logo.height) * lh
    ctx.drawImage(logo, PAD, (HEADER_H - lh) / 2, lw, lh)
    tx = PAD + lw + 28
  }
  ctx.fillStyle = '#111'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `800 56px ${FONT}`
  ctx.fillText('TRAININGSTEAMS', tx, 92)
  ctx.font = `600 34px ${FONT}`
  const sub = dateIso
    ? `Lakeland Pirates · ${new Date(dateIso).toLocaleDateString('de-CH', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' })}`
    : 'Lakeland Pirates'
  ctx.fillText(sub, tx, 142)

  // Spalten
  cols.forEach((c, ci) => {
    const x = PAD + ci * (COL_W + GAP)
    const y = HEADER_H + PAD
    const h = COL_HEAD_H + colBody + 24
    const dark = c.key === 'dark'
    ctx.fillStyle = dark ? '#000' : '#fff'
    roundRect(ctx, x, y, COL_W, h, 22)
    ctx.fill()
    if (dark) {
      ctx.strokeStyle = '#333'
      ctx.lineWidth = 2
      ctx.stroke()
    }

    // Kopf mit Trikot
    const jersey = dark ? jerseyB : jerseyW
    let hx = x + 24
    if (jersey) {
      const jh = 78
      const jw = (jersey.width / jersey.height) * jh
      ctx.drawImage(jersey, hx, y + (COL_HEAD_H - jh) / 2, jw, jh)
      hx += jw + 18
    }
    const fg = dark ? '#fff' : '#111'
    ctx.fillStyle = fg
    ctx.font = `800 44px ${FONT}`
    ctx.fillText(c.title, hx, y + 62)
    const nD = c.list.filter((p) => slotOf(p) === 'D').length
    const nF = c.list.filter((p) => slotOf(p) === 'F').length
    const nG = c.list.filter((p) => slotOf(p) === 'G').length
    ctx.globalAlpha = 0.65
    ctx.font = `600 28px ${FONT}`
    ctx.fillText(`${nG} G · ${nD} D · ${nF} F`, hx, y + 100)
    ctx.globalAlpha = 1

    // Trennlinie
    ctx.fillStyle = dark ? '#2a2a2a' : '#e5e5e5'
    ctx.fillRect(x + 20, y + COL_HEAD_H, COL_W - 40, 2)

    // Spieler
    let ry = y + COL_HEAD_H + 12
    let prev: Group | null = null
    for (const p of c.list) {
      const sl = slotOf(p)
      if (prev && sl !== prev) ry += 14
      prev = sl
      const b = BADGE[sl]
      const bw = 64
      const bh = 44
      const by = ry + (ROW_H - bh) / 2
      ctx.fillStyle = b.bg
      roundRect(ctx, x + 24, by, bw, bh, 10)
      ctx.fill()
      if (sl === 'D' && !dark) {
        ctx.strokeStyle = 'rgba(0,0,0,0.25)'
        ctx.lineWidth = 2
        ctx.stroke()
      }
      ctx.fillStyle = b.fg
      ctx.font = `800 26px ${FONT}`
      ctx.textAlign = 'center'
      ctx.fillText(b.label, x + 24 + bw / 2, by + 31)
      ctx.textAlign = 'left'

      ctx.fillStyle = fg
      ctx.font = `600 36px ${FONT}`
      const nx = x + 24 + bw + 20
      ctx.fillText(ellipsize(ctx, lineupName(p), x + COL_W - 20 - nx), nx, ry + 45)
      ry += ROW_H
    }
  })

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Bild konnte nicht erstellt werden'))), 'image/png'))
}

/** Teilt das Bild über das Teilen-Menü des Handys (WhatsApp usw.); sonst Download */
export async function shareImage(blob: Blob, filename: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  return shareFile(blob, filename, 'image/png')
}

/**
 * Datei über das Teilen-Menü anbieten (iPhone: «In Dateien sichern», WhatsApp, AirDrop …),
 * sonst herunterladen. In der installierten iPhone-App ist Teilen zuverlässiger als ein Download.
 */
export async function shareFile(blob: Blob, filename: string, type: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  downloadImage(blob, filename)
  return 'downloaded'
}

export function downloadImage(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
