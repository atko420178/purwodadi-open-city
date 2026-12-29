import * as THREE from 'three'

/**
 * Perencanaan atap. Atap selalu mengikuti footprint asli (tanpa tritisan di luar footprint):
 * - Pelana (gable): bidang atap dibelah garis bubungan sepanjang sumbu panjang persegi panjang footprint.
 *   Hanya dipakai untuk footprint yang hampir persegi panjang dan cembung. Titik potong bubungan disisipkan
 *   ke cincin footprint, sehingga dinding ujung (gable end) menyatu dengan atap.
 * - Limas (hip): empat bidang miring ke bubungan pendek; alas atap rata (tinggi dinding seragam).
 *   Dibangun dari sisi-sisi footprint ke bubungan, dan diperiksa: luas proyeksi harus sama dengan footprint.
 * - Datar: penutup atas + parapet rendah di sekeliling.
 *
 * Titik berformat [x, y, z]. Segitiga: { p: [a, b, c], n: [nx, ny, nz] } (n = arah hadap yang diinginkan).
 */

const UP = [0, 1, 0]
const RIDGE_EPS = 0.02 // m: titik sedekat ini dengan bubungan dianggap tepat di bubungan
const PARAPET_INSET = 0.12 // m
const MIN_GABLE_SHORT = 3.0 // m
const MAX_GABLE_SHORT_SMALL = 14 // m (untuk atap genteng; atap logam bentang besar tidak dibatasi)
const MIN_GABLE_RISE = 0.4 // m

function quad(a, b, c, d, n) {
  return [{ p: [a, b, c], n }, { p: [a, c, d], n }]
}

function triangulate(points2D, holes2D = []) {
  const contour = points2D.map((p) => new THREE.Vector2(p.x, p.z))
  const holes = holes2D.map((h) => h.map((p) => new THREE.Vector2(p.x, p.z)))
  return THREE.ShapeUtils.triangulateShape(contour, holes)
}

function insetRing(ring, distance) {
  const n = ring.length
  const normals = []

  for (let i = 0; i < n; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % n]
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
    normals.push({ x: (b.z - a.z) / len, z: -(b.x - a.x) / len }) // luar (cincin A>0)
  }

  const out = []

  for (let i = 0; i < n; i++) {
    const n1 = normals[(i + n - 1) % n]
    const n2 = normals[i]
    const mx = n1.x + n2.x
    const mz = n1.z + n2.z
    const denom = 1 + n1.x * n2.x + n1.z * n2.z
    if (denom < 0.2) return null // sudut terlalu tajam

    const scale = distance / denom
    out.push({ x: ring[i].x - mx * scale, z: ring[i].z - mz * scale })
  }

  return out
}

function signedArea(ring) {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    sum += a.x * b.z - b.x * a.z
  }
  return sum / 2
}

function planGable({ ring, metrics, kit, height, pitchedMaterial }) {
  const { nx, nz, minN, maxN, short } = metrics.rect
  const mid = (minN + maxN) / 2
  const ext = (maxN - minN) / 2
  const rise = Math.min(ext * Math.tan((kit.pitch * Math.PI) / 180), kit.maxRise)

  if (rise < MIN_GABLE_RISE) return null

  const eave = height.kind === 'total' ? Math.max(3, height.value - rise) : height.value
  const dOf = (p) => {
    const d = p.x * nx + p.z * nz - mid
    return Math.abs(d) < RIDGE_EPS ? 0 : d
  }

  // sisipkan titik potong bubungan pada sisi yang melintasi bubungan
  const ring2 = []
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const da = dOf(a)
    const db = dOf(b)

    ring2.push({ x: a.x, z: a.z, d: da })

    if (da * db < 0) {
      const t = da / (da - db)
      ring2.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, d: 0 })
    }
  }

  for (const v of ring2) v.y = eave + rise * (1 - Math.min(1, Math.abs(v.d) / ext))

  const roofTris = []

  for (const side of [ring2.filter((v) => v.d >= 0), ring2.filter((v) => v.d <= 0)]) {
    if (side.length < 3) continue

    for (const [i, j, k] of triangulate(side)) {
      roofTris.push({
        p: [[side[i].x, side[i].y, side[i].z], [side[j].x, side[j].y, side[j].z], [side[k].x, side[k].y, side[k].z]],
        n: UP
      })
    }
  }

  if (!roofTris.length) return null

  return {
    type: 'gable',
    eave,
    rise,
    ring: ring2.map((v) => ({ x: v.x, z: v.z })),
    topHeights: ring2.map((v) => v.y),
    roofTris,
    parapetTris: [],
    roofMaterial: pitchedMaterial
  }
}

function triArea2D(p) {
  return Math.abs((p[1][0] - p[0][0]) * (p[2][2] - p[0][2]) - (p[2][0] - p[0][0]) * (p[1][2] - p[0][2])) / 2
}

function planHip({ ring, metrics, kit, height, pitchedMaterial }) {
  const { ux, uz, nx, nz, minU, maxU, minN, maxN } = metrics.rect
  const cU = (minU + maxU) / 2
  const cN = (minN + maxN) / 2
  const l = (maxU - minU) / 2
  const w = (maxN - minN) / 2
  const rise = Math.min(w * Math.tan((kit.pitch * Math.PI) / 180), kit.maxRise)

  if (rise < MIN_GABLE_RISE) return null

  const eave = height.kind === 'total' ? Math.max(3, height.value - rise) : height.value
  const top = eave + rise
  const ridgeHalf = Math.max(0, l - w)
  const uOf = (x, z) => x * ux + z * uz - cU
  const nOf = (x, z) => x * nx + z * nz - cN
  const ridgeAt = (u) => {
    const clamped = Math.max(-ridgeHalf, Math.min(ridgeHalf, u))
    return [ux * (cU + clamped) + nx * cN, top, uz * (cU + clamped) + nz * cN]
  }

  const roofTris = []

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const um = uOf((a.x + b.x) / 2, (a.z + b.z) / 2)
    const nm = nOf((a.x + b.x) / 2, (a.z + b.z) / 2)
    const pa = [a.x, eave, a.z]
    const pb = [b.x, eave, b.z]

    if (w - Math.abs(nm) <= l - Math.abs(um)) {
      // bidang panjang: dari sisi footprint ke garis bubungan
      const qa = ridgeAt(uOf(a.x, a.z))
      const qb = ridgeAt(uOf(b.x, b.z))
      roofTris.push({ p: [pa, pb, qb], n: UP }, { p: [pa, qb, qa], n: UP })
    } else {
      // bidang ujung (segitiga ke ujung bubungan)
      roofTris.push({ p: [pa, pb, ridgeAt(Math.sign(um) * (ridgeHalf + 1e-6))], n: UP })
    }
  }

  // validasi: luas proyeksi atap harus sama dengan luas footprint (tanpa celah / tumpang tindih)
  const covered = roofTris.reduce((sum, t) => sum + triArea2D(t.p), 0)
  if (Math.abs(covered - metrics.area) / metrics.area > 0.03) return null

  return {
    type: 'hip',
    eave,
    rise,
    ring,
    topHeights: ring.map(() => eave),
    roofTris,
    parapetTris: [],
    roofMaterial: pitchedMaterial
  }
}

function planFlat({ ring, holes, metrics, kit, height, rng }) {
  const eave = height.value
  const all = ring.concat(...holes)
  const roofTris = []

  for (const [i, j, k] of triangulate(ring, holes)) {
    roofTris.push({ p: [[all[i].x, eave, all[i].z], [all[j].x, eave, all[j].z], [all[k].x, eave, all[k].z]], n: UP })
  }

  const parapetTris = []
  const parapetOn = rng() < (kit.parapetChance ?? 1)

  if (parapetOn && kit.parapet > 0 && !holes.length && metrics.area >= 12) {
    const inner = insetRing(ring, PARAPET_INSET)

    if (inner && signedArea(inner) > metrics.area * 0.5) {
      const top = eave + kit.parapet

      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length
        const a = ring[i], b = ring[j], ia = inner[i], ib = inner[j]
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
        const out = [(b.z - a.z) / len, 0, -(b.x - a.x) / len]
        const inn = [-out[0], 0, -out[2]]

        parapetTris.push(
          ...quad([a.x, eave, a.z], [b.x, eave, b.z], [b.x, top, b.z], [a.x, top, a.z], out),
          ...quad([a.x, top, a.z], [b.x, top, b.z], [ib.x, top, ib.z], [ia.x, top, ia.z], UP),
          ...quad([ia.x, top, ia.z], [ib.x, top, ib.z], [ib.x, eave, ib.z], [ia.x, eave, ia.z], inn)
        )
      }
    }
  }

  return {
    type: 'flat',
    eave,
    rise: 0,
    ring,
    topHeights: ring.map(() => eave),
    roofTris,
    parapetTris,
    roofMaterial: kit.flatMaterial
  }
}

function gableEligible(metrics, ring, holes, kit) {
  if (holes.length || ring.length > 8) return false
  if (metrics.rectangularity < 0.9 || metrics.convexity < 0.97) return false
  if (metrics.rect.short < MIN_GABLE_SHORT) return false
  if (!kit.metalRoof && metrics.rect.short > MAX_GABLE_SHORT_SMALL) return false
  return true
}

function hipEligible(metrics, ring, holes, kit) {
  return gableEligible(metrics, ring, holes, kit) && metrics.rectangularity >= 0.93 && metrics.convexity >= 0.98
}

/**
 * @param ring            cincin luar (area > 0), tanpa titik penutup
 * @param holes           cincin lubang (area < 0)
 * @param metrics         hasil analyzeRing(ring)
 * @param kit             kit gaya dari BuildingClassifier
 * @param height          hasil resolveHeight
 * @param pitchedMaterial material atap miring terpilih ('tile' | 'metal')
 * @param prefer          opsional: 'gable' | 'hip' | 'flat' (misalnya dari override)
 */
export function planRoof({ ring, holes, metrics, kit, height, rng, pitchedMaterial = 'tile', prefer = null }) {
  // dua angka acak selalu diambil agar urutan acak per bangunan tetap stabil
  const pitchedRoll = rng()
  const shapeRoll = rng()

  let want = 'flat'
  if (prefer) want = prefer
  else if (pitchedRoll < kit.gableChance) want = shapeRoll < (kit.hipShare ?? 0.4) ? 'hip' : 'gable'

  if (want === 'hip' && hipEligible(metrics, ring, holes, kit)) {
    const hip = planHip({ ring, metrics, kit, height, pitchedMaterial })
    if (hip) return hip
    want = 'gable'
  }

  if ((want === 'gable' || want === 'hip') && gableEligible(metrics, ring, holes, kit)) {
    const gable = planGable({ ring, metrics, kit, height, pitchedMaterial })
    if (gable) return gable
  }

  return planFlat({ ring, holes, metrics, kit, height, rng })
}
