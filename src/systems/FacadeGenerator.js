import { SHUTTER_COLORS, createLook } from './LocalStyle.js'
import {
  Parts,
  at,
  addWindow,
  addDoor,
  addBand,
  addStorefront,
  addUpperStorefront,
  panelTris
} from './BuildingDetails.js'

/**
 * Dinding bangunan dibangun langsung dari sisi-sisi footprint (tinggi puncak dinding per titik
 * mengikuti atap), lalu fasad diberi detail sesuai gaya (rumah / ruko / massa besar).
 *
 * Konvensi: cincin luar berorientasi area > 0, lubang area < 0; normal luar sisi = (dz, 0, -dx) / panjang.
 */

const SHARED_DISTANCE = 0.9 // m: dinding sedekat ini dengan bangunan lain dianggap dinding bersama
const MIN_RUN = 1.2 // m: sisi lebih pendek tidak diberi detail
const MAIN_ROADS = new Set(['primary', 'secondary', 'tertiary'])

/**
 * @returns segitiga { p, n, uv } ; uv = [jarak sepanjang sisi (m), tinggi (m)]
 */
export function buildWalls(ring, topHeights) {
  const tris = []
  const count = ring.length
  let along = 0

  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count
    const a = ring[i]
    const b = ring[j]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len = Math.hypot(dx, dz)

    if (len < 1e-6) continue

    const n = [dz / len, 0, -dx / len]
    const ha = topHeights[i]
    const hb = topHeights[j]
    const u0 = along
    const u1 = along + len
    along = u1

    const b0 = [a.x, 0, a.z]
    const b1 = [b.x, 0, b.z]
    const t1 = [b.x, hb, b.z]
    const t0 = [a.x, ha, a.z]

    tris.push(
      { p: [b0, b1, t1], n, uv: [[u0, 0], [u1, 0], [u1, hb]] },
      { p: [b0, t1, t0], n, uv: [[u0, 0], [u1, hb], [u0, ha]] }
    )
  }

  return tris
}

/** Sisi-sisi dinding lurus (sisi sejajar berurutan digabung) beserta penanda dinding bersama. */
export function makeRuns(ring, topHeights, neighbors, selfIndex) {
  const runs = []

  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length
    const a = ring[i]
    const b = ring[j]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len = Math.hypot(dx, dz)
    if (len < 1e-6) continue

    const t = [dx / len, dz / len]
    const last = runs[runs.length - 1]

    if (last && last.endIndex === i && last.t[0] * t[0] + last.t[1] * t[1] > 0.9995) {
      last.b = b
      last.len += len
      last.top = Math.min(last.top, topHeights[i], topHeights[j])
      last.endIndex = j
    } else {
      runs.push({
        a, b, len, t,
        n: [dz / len, -dx / len],
        top: Math.min(topHeights[i], topHeights[j]),
        endIndex: j,
        shared: false
      })
    }
  }

  for (const run of runs) {
    for (const f of [0.2, 0.5, 0.8]) {
      const p = at(run, run.len * f, 0, 0.02)
      if (neighbors.nearOther(p[0], p[2], selfIndex, SHARED_DISTANCE)) {
        run.shared = true
        break
      }
    }
  }

  return runs
}

function pickFront(runs, roadIndex) {
  let best = null
  let bestScore = 0

  for (const run of runs) {
    if (run.shared || run.len < 2.5) continue

    const mid = at(run, run.len / 2, 0, 0)
    const road = roadIndex.nearest(mid[0], mid[2], 40)
    if (!road) continue

    const dx = road.x - mid[0]
    const dz = road.z - mid[2]
    const d = Math.hypot(dx, dz) || 1
    const facing = (run.n[0] * dx + run.n[1] * dz) / d
    if (facing < 0.55) continue

    const score = facing * Math.min(run.len, 14)
    if (score > bestScore) {
      bestScore = score
      best = { run, road }
    }
  }

  return best
}

function addHouseFront(ctx, run, levels) {
  const { rng, look, G, U, rich } = ctx
  const usable = run.len - 0.8
  const slots = Math.max(1, Math.floor(usable / 3.2))
  const slotW = usable / slots
  const centers = Array.from({ length: slots }, (_, i) => 0.4 + slotW * (i + 0.5))
  const wWidth = Math.min(1.5, Math.max(0.8, slotW * 0.45))

  if (slots === 1 && run.len >= 3.4) {
    const doorLeft = rng() < 0.5
    addDoor(ctx, run, run.len * (doorLeft ? 0.3 : 0.7))
    addWindow(ctx, run, run.len * (doorLeft ? 0.72 : 0.28), wWidth, 0.95, 1.3)
  } else if (slots === 1) {
    addDoor(ctx, run, run.len / 2)
  } else {
    const doorSlot = rng() < 0.5 ? Math.floor((slots - 1) / 2) : Math.ceil((slots - 1) / 2)
    centers.forEach((c, i) => {
      if (i === doorSlot) addDoor(ctx, run, c)
      else addWindow(ctx, run, c, wWidth, 0.95, 1.3)
    })
  }

  for (let k = 1; k < levels; k++) {
    const base = G + (k - 1) * U
    if (rich) addBand(ctx, run, base - 0.08, base + 0.1, look.trim)
    for (const c of centers) {
      if (rng() < 0.15) continue
      addWindow(ctx, run, c, wWidth, base + 0.9, 1.3)
    }
  }
}

function addSideWindows(ctx, run, levels) {
  const { rng, G, U } = ctx
  if (run.len < 2.4) return

  const slots = Math.max(1, Math.floor((run.len - 0.8) / 3.8))
  const slotW = (run.len - 0.8) / slots

  for (let k = 0; k < levels; k++) {
    const base = k === 0 ? 0 : G + (k - 1) * U
    for (let i = 0; i < slots; i++) {
      if (rng() < 0.2) continue
      addWindow(ctx, run, 0.4 + slotW * (i + 0.5), 1.0, base + 1.05, 1.1)
    }
  }
}

function addLargeBand(ctx, run, zone) {
  const y0 = zone.signY1 + 0.35
  const y1 = ctx.eave - 0.5
  if (y1 - y0 < 0.8 || run.len < 4) return

  const { look, rich } = ctx
  ctx.parts.add('detail', look.frame, panelTris(run, 0.5, run.len - 0.5, y0, y1, 0.045))
  if (rich) {
    for (let y = y0 + 0.15; y < y1 - 0.1; y += 0.3) {
      ctx.parts.add('detail', look.woodDark, panelTris(run, 0.55, run.len - 0.55, y, y + 0.08, 0.06))
    }
  }
}

function addIndustrialFront(ctx, run) {
  const { rng, look } = ctx
  if (run.len >= 6) {
    const c = run.len * (0.3 + rng() * 0.4)
    const s0 = c - 2
    const s1 = c + 2
    if (Math.min(run.top, ctx.eave) > 3.8) {
      ctx.parts.add('detail', look.frame, panelTris(run, s0 - 0.1, s1 + 0.1, 0, 3.6, 0.035))
      ctx.parts.add('detail', look.shutter, panelTris(run, s0, s1, 0.02, 3.5, 0.05))
    }
  }

  const high = Math.min(run.top, ctx.eave) - 1.8
  if (high > 2.5) {
    for (let s = 2; s < run.len - 2; s += 5) addWindow(ctx, run, s, 1.6, high, 0.8, 'glass')
  }
}

/**
 * Detail fasad satu bangunan.
 * @returns daftar { mat, color, tris } untuk material 'glass' dan 'detail'
 */
export function buildFacade({ roof, kit, levels, rng, neighbors, selfIndex, roadIndex, rich, eave, looksOverride }) {
  const parts = new Parts()
  const look = createLook(rng)
  if (looksOverride?.shutter) look.shutter = looksOverride.shutter

  const single = !!kit.single
  const G = single ? eave : kit.ground
  const U = single ? eave : kit.upper
  const ctx = {
    parts, look, rng, rich, neighbors, selfIndex, eave, G, U,
    shutterTable: SHUTTER_COLORS
  }

  const runs = makeRuns(roof.ring, roof.topHeights, neighbors, selfIndex).filter((r) => r.len >= MIN_RUN)
  const exposed = runs.filter((r) => !r.shared)
  const frontPick = pickFront(runs, roadIndex)
  let front = frontPick?.run ?? null

  // tanpa jalan di dekatnya: sisi terbuka terpanjang dianggap sisi depan
  if (!front && exposed.length) front = exposed.reduce((best, r) => (r.len > best.len ? r : best))

  const onMainRoad = !!frontPick && MAIN_ROADS.has(frontPick.road.highway)
  let style = kit.style
  if (style === 'large') style = onMainRoad ? 'storefront' : 'industrial'
  if (style === 'storefront' && front && front.len < 3) style = 'house'

  if (front) {
    if (style === 'storefront') {
      const groundH = single ? Math.min(eave, 4.8) : G
      const shutterH = groundH * 0.64
      const zone = {
        bay: single ? 5 : 4,
        groundH,
        upperH: U,
        shutterH,
        canopyY: shutterH + 0.25,
        canopyDepth: single ? 1.4 : 1.0,
        signY0: shutterH + 0.45,
        signY1: groundH - 0.15
      }
      addStorefront(ctx, front, zone)

      if (single) addLargeBand(ctx, front, zone)
      else addUpperStorefront(ctx, front, zone, levels)

      if (rich && roof.type === 'flat' && !single) {
        addBand(ctx, front, eave - 0.35, eave - 0.05, look.trim, 0.06)
      }
    } else if (style === 'industrial') {
      addIndustrialFront(ctx, front)
    } else {
      addHouseFront(ctx, front, levels)
    }
  }

  if (rich) {
    for (const run of exposed) {
      if (run === front) continue
      if (style === 'industrial' || kit.single) {
        const high = Math.min(run.top, eave) - 1.8
        if (high > 2.5) for (let s = 2; s < run.len - 2; s += 5) addWindow(ctx, run, s, 1.6, high, 0.8, 'glass')
      } else {
        addSideWindows(ctx, run, levels)
      }
    }
  }

  return parts.items
}
