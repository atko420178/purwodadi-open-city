import { hex, pickWeighted } from './LocalStyle.js'

/**
 * Primitif dan elemen detail fasad: panel, kanopi, papan nama, pilaster, lis, balkon, etalase.
 * Semua detail menempel pada sebuah "run" (sisi dinding lurus):
 *   run = { a:{x,z}, b:{x,z}, len, t:[tx,tz], n:[nx,nz] (normal luar), top, shared }
 * Koordinat lokal: s = jarak sepanjang run dari titik a (m), y = tinggi (m), off = jarak keluar dari dinding (m).
 */

const UP = [0, 1, 0]
const DOWN = [0, -1, 0]

export class Parts {
  constructor() {
    this.items = []
  }

  add(material, color, tris) {
    if (tris && tris.length) this.items.push({ mat: material, color, tris })
  }
}

export function at(run, s, y, off) {
  return [run.a.x + run.t[0] * s + run.n[0] * off, y, run.a.z + run.t[1] * s + run.n[1] * off]
}

function quad(a, b, c, d, n) {
  return [{ p: [a, b, c], n }, { p: [a, c, d], n }]
}

/** Panel datar sejajar dinding, menghadap keluar. */
export function panelTris(run, s0, s1, y0, y1, off) {
  const n = [run.n[0], 0, run.n[1]]
  return quad(at(run, s0, y0, off), at(run, s1, y0, off), at(run, s1, y1, off), at(run, s0, y1, off), n)
}

/** Lempeng horizontal menjorok dari dinding (kanopi, lantai balkon): sisi atas, bawah, dan depan. */
export function slabTris(run, s0, s1, y, thick, depth) {
  const n = [run.n[0], 0, run.n[1]]
  const p = (s, d, yy) => at(run, s, yy, d)

  return [
    ...quad(p(s0, 0, y + thick), p(s1, 0, y + thick), p(s1, depth, y + thick), p(s0, depth, y + thick), UP),
    ...quad(p(s0, 0, y), p(s1, 0, y), p(s1, depth, y), p(s0, depth, y), DOWN),
    ...quad(p(s0, depth, y), p(s1, depth, y), p(s1, depth, y + thick), p(s0, depth, y + thick), n)
  ]
}

/** Ruang di depan dinding (sampai `depth` m) bebas dari bangunan lain? */
export function isClear(ctx, run, s0, s1, depth) {
  for (const s of [s0, (s0 + s1) / 2, s1]) {
    for (const d of [0.1, depth * 0.5, depth + 0.1]) {
      const p = at(run, s, 0, d)
      if (ctx.neighbors.insideOther(p[0], p[2], ctx.selfIndex)) return false
    }
  }
  return true
}

/** Lis/garis horizontal fasad di sepanjang run. */
export function addBand(ctx, run, y0, y1, color, off = 0.05) {
  if (run.len < 1.5) return
  ctx.parts.add('detail', color, panelTris(run, 0.04, run.len - 0.04, y0, y1, off))
}

// ---- Jendela & pintu -------------------------------------------------------------------------
export function addWindow(ctx, run, center, width, y0, height, type = ctx.look.windowType) {
  const s0 = center - width / 2
  const s1 = center + width / 2

  if (s0 < 0.3 || s1 > run.len - 0.3) return false
  if (y0 + height > Math.min(run.top, ctx.eave) - 0.25) return false
  if (!isClear(ctx, run, s0, s1, 0.12)) return false

  const { parts, look } = ctx
  parts.add('detail', look.frame, panelTris(run, s0 - 0.07, s1 + 0.07, y0 - 0.07, y0 + height + 0.07, 0.035))

  if (type === 'louver') {
    parts.add('detail', look.wood, panelTris(run, s0, s1, y0, y0 + height, 0.05))
    if (ctx.rich) {
      for (let i = 1; i <= 3; i++) {
        const y = y0 + (height * i) / 4
        parts.add('detail', look.woodDark, panelTris(run, s0, s1, y - 0.025, y + 0.025, 0.065))
      }
    }
  } else {
    parts.add('glass', look.glass, panelTris(run, s0, s1, y0, y0 + height, 0.055))
  }

  return true
}

export function addDoor(ctx, run, center, width = 0.95, height = 2.1) {
  const s0 = center - width / 2
  const s1 = center + width / 2

  if (s0 < 0.3 || s1 > run.len - 0.3) return false
  if (height > Math.min(run.top, ctx.eave) - 0.3) return false
  if (!isClear(ctx, run, s0, s1, 0.12)) return false

  const { parts, look } = ctx
  parts.add('detail', look.frame, panelTris(run, s0 - 0.08, s1 + 0.08, 0, height + 0.1, 0.035))
  parts.add('detail', look.door, panelTris(run, s0, s1, 0.02, height, 0.05))
  return true
}

// ---- Ruko / toko / showroom ------------------------------------------------------------------
/**
 * Etalase sisi depan: pilaster antar bay, pintu lipat/rolling door atau kaca, kanopi, papan nama.
 * zone: { shutterH, canopyY, signY0, signY1 }
 */
export function addStorefront(ctx, run, zone) {
  const { parts, look, rng, rich } = ctx
  const baySize = zone.bay
  const bays = Math.max(1, Math.round(run.len / baySize))
  const width = run.len / bays
  const lowFront = run.top < zone.canopyY + 0.4

  // pilaster
  for (let i = 0; i <= bays; i++) {
    const s = i * width
    const s0 = Math.max(0.02, s - 0.14)
    const s1 = Math.min(run.len - 0.02, s + 0.14)
    if (s1 - s0 > 0.1) parts.add('detail', look.trim, panelTris(run, s0, s1, 0, zone.canopyY, 0.06))
  }

  // bukaan tiap bay
  for (let i = 0; i < bays; i++) {
    const open = Math.max(1.2, width - 0.55)
    const c = (i + 0.5) * width
    const s0 = c - open / 2
    const s1 = c + open / 2
    const glass = rng() < 0.2 ? look.shopType !== 'glass' : look.shopType === 'glass'

    if (glass) {
      parts.add('detail', look.frame, panelTris(run, s0 - 0.06, s1 + 0.06, 0.15, zone.shutterH + 0.05, 0.04))
      parts.add('glass', look.glass, panelTris(run, s0, s1, 0.3, zone.shutterH - 0.1, 0.055))
      if (rich) parts.add('detail', look.frame, panelTris(run, c - 0.03, c + 0.03, 0.3, zone.shutterH - 0.1, 0.07))
    } else {
      const color = rng() < 0.25 ? hex(pickWeighted(ctx.shutterTable, rng)) : look.shutter
      parts.add('detail', color, panelTris(run, s0, s1, 0.04, zone.shutterH, 0.05))
      if (rich) parts.add('detail', look.woodDark, panelTris(run, s0, s1, zone.shutterH - 0.18, zone.shutterH, 0.06))
    }
  }

  // kanopi
  const canopyDepth = zone.canopyDepth
  if (run.len >= 3 && isClear(ctx, run, 0.3, run.len - 0.3, canopyDepth)) {
    parts.add('detail', look.canopy, slabTris(run, 0.3, run.len - 0.3, zone.canopyY, 0.09, canopyDepth))
  }

  // papan nama generik (tanpa teks)
  if (!lowFront && zone.signY1 - zone.signY0 >= 0.5) {
    const s0 = run.len * 0.08
    const s1 = run.len * 0.92
    parts.add('detail', look.sign, panelTris(run, s0, s1, zone.signY0, zone.signY1, 0.05))
    if (rich) {
      const h = zone.signY1 - zone.signY0
      parts.add('detail', look.signInner, panelTris(run, run.len * 0.2, run.len * 0.8, zone.signY0 + h * 0.3, zone.signY1 - h * 0.3, 0.065))
    }
  }
}

/** Jendela lantai atas untuk fasad ruko, lis pembagi lantai, dan (kadang) balkon. */
export function addUpperStorefront(ctx, run, zone, levels) {
  const { rng, rich, look } = ctx
  const bays = Math.max(1, Math.round(run.len / zone.bay))
  const width = run.len / bays

  for (let k = 1; k < levels; k++) {
    const base = zone.groundH + (k - 1) * zone.upperH
    if (rich) addBand(ctx, run, base - 0.1, base + 0.12, look.trim)

    for (let i = 0; i < bays; i++) {
      if (rng() < 0.12) continue
      const w = Math.min(2.6, Math.max(1.2, width * 0.62))
      addWindow(ctx, run, (i + 0.5) * width, w, base + 0.85, 1.5, 'glass')
    }
  }

  // balkon pada lantai 2
  if (rich && levels >= 2 && run.len >= 5 && rng() < 0.18) {
    const s0 = run.len * 0.2
    const s1 = run.len * 0.8
    const y = zone.groundH
    if (isClear(ctx, run, s0, s1, 1.2) && run.top > y + 1.2) {
      ctx.parts.add('detail', look.trim, slabTris(run, s0, s1, y - 0.14, 0.14, 1.1))
      ctx.parts.add('detail', look.railing, panelTris(run, s0, s1, y, y + 0.95, 1.08))
    }
  }
}
