// Analisis bentuk footprint bangunan (murni geometri 2D pada bidang XZ, satuan meter).
// Tidak mengubah koordinat: semua fungsi hanya membaca cincin titik hasil proyeksi.

/** Buang titik kembar berurutan dan titik penutup; kembalikan null bila < 3 titik. */
export function cleanRing(points, minGap = 0.01) {
  const out = []

  for (const p of points) {
    const last = out[out.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) >= minGap) out.push(p)
  }

  while (out.length > 1) {
    const first = out[0]
    const last = out[out.length - 1]
    if (Math.hypot(first.x - last.x, first.z - last.z) < minGap) out.pop()
    else break
  }

  return out.length >= 3 ? out : null
}

export function signedArea(ring) {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    sum += a.x * b.z - b.x * a.z
  }
  return sum / 2
}

/** positive=true: luar (area>0). positive=false: lubang (area<0). */
export function orientRing(ring, positive) {
  return (signedArea(ring) > 0) === positive ? ring : ring.slice().reverse()
}

function convexHull(points) {
  const pts = points.slice().sort((a, b) => a.x - b.x || a.z - b.z)
  if (pts.length < 3) return pts

  const cross = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x)
  const lower = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

/**
 * Ukuran dan bentuk dasar footprint.
 * rectangularity = luas / luas persegi panjang terkecil yang berputar mengikuti arah sisi (1 = persegi panjang).
 * convexity = luas / luas cembung (1 = cembung sempurna).
 */
export function analyzeRing(ring) {
  const area = Math.abs(signedArea(ring))

  let cx = 0
  let cz = 0
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const p of ring) {
    cx += p.x
    cz += p.z
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z)
  }
  cx /= ring.length
  cz /= ring.length

  let best = null

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len < 1e-6) continue

    const ux = (b.x - a.x) / len
    const uz = (b.z - a.z) / len
    const nx = -uz
    const nz = ux
    let minU = Infinity, maxU = -Infinity, minN = Infinity, maxN = -Infinity

    for (const p of ring) {
      const u = p.x * ux + p.z * uz
      const n = p.x * nx + p.z * nz
      minU = Math.min(minU, u); maxU = Math.max(maxU, u)
      minN = Math.min(minN, n); maxN = Math.max(maxN, n)
    }

    const rectArea = (maxU - minU) * (maxN - minN)
    if (!best || rectArea < best.rectArea) best = { rectArea, ux, uz, nx, nz, minU, maxU, minN, maxN }
  }

  // sumbu panjang = u bila rentang u >= rentang n, bila tidak, tukar
  let { ux, uz, nx, nz, minU, maxU, minN, maxN } = best
  if (maxU - minU < maxN - minN) {
    ;[ux, uz, nx, nz] = [nx, nz, -ux, -uz]
    const tmp = [minU, maxU, minN, maxN]
    // setelah tukar: u' = n lama; n' = -u lama
    minU = tmp[2]; maxU = tmp[3]; minN = -tmp[1]; maxN = -tmp[0]
  }

  const hull = convexHull(ring)
  const hullArea = Math.abs(signedArea(hull)) || area

  return {
    area,
    centroid: { x: cx, z: cz },
    bbox: { minX, maxX, minZ, maxZ },
    rect: { ux, uz, nx, nz, minU, maxU, minN, maxN, long: maxU - minU, short: maxN - minN },
    rectangularity: Math.min(1, area / best.rectArea),
    convexity: Math.min(1, area / hullArea)
  }
}

function closestOnSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax
  const dz = bz - az
  const len2 = dx * dx + dz * dz
  let t = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0
  t = Math.max(0, Math.min(1, t))
  return { x: ax + t * dx, z: az + t * dz }
}

function pointSegmentDistance(px, pz, ax, az, bx, bz) {
  const c = closestOnSegment(px, pz, ax, az, bx, bz)
  return Math.hypot(px - c.x, pz - c.z)
}

function segmentsIntersect(a, b, c, d) {
  const o = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)
  const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b)
  return d1 * d2 < 0 && d3 * d4 < 0
}

function segmentDistance(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0
  return Math.min(
    pointSegmentDistance(a.x, a.z, c.x, c.z, d.x, d.z),
    pointSegmentDistance(b.x, b.z, c.x, c.z, d.x, d.z),
    pointSegmentDistance(c.x, c.z, a.x, a.z, b.x, b.z),
    pointSegmentDistance(d.x, d.z, a.x, a.z, b.x, b.z)
  )
}

/** Apakah dua cincin berjarak kurang dari `limit` meter satu sama lain (batas ke batas)? */
export function ringsWithin(ringA, ringB, limit) {
  for (let i = 0; i < ringA.length; i++) {
    const a = ringA[i]
    const b = ringA[(i + 1) % ringA.length]
    for (let j = 0; j < ringB.length; j++) {
      const c = ringB[j]
      const d = ringB[(j + 1) % ringB.length]
      if (segmentDistance(a, b, c, d) < limit) return true
    }
  }
  return false
}

/**
 * Mengelompokkan bangunan yang saling menempel (jarak < touchDistance) menjadi klaster (deret).
 * Mengembalikan { clusterOf: Int32Array, attached: Uint8Array, clusterCount }.
 */
export function findTouchingClusters(infos, rings, touchDistance = 1.0) {
  const n = infos.length
  const parent = Array.from({ length: n }, (_, i) => i)
  const attached = new Uint8Array(n)
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }

  const CELL = 30
  const grid = new Map()

  for (let i = 0; i < n; i++) {
    const { minX, maxX, minZ, maxZ } = infos[i].bbox
    for (let gx = Math.floor((minX - touchDistance) / CELL); gx <= Math.floor((maxX + touchDistance) / CELL); gx++) {
      for (let gz = Math.floor((minZ - touchDistance) / CELL); gz <= Math.floor((maxZ + touchDistance) / CELL); gz++) {
        const key = `${gx}_${gz}`
        const cell = grid.get(key)
        if (cell) cell.push(i)
        else grid.set(key, [i])
      }
    }
  }

  const checked = new Set()

  for (const cell of grid.values()) {
    for (let a = 0; a < cell.length; a++) {
      for (let b = a + 1; b < cell.length; b++) {
        const i = cell[a]
        const j = cell[b]
        const key = i * n + j
        if (checked.has(key)) continue
        checked.add(key)

        const A = infos[i].bbox
        const B = infos[j].bbox
        if (A.maxX + touchDistance < B.minX || B.maxX + touchDistance < A.minX) continue
        if (A.maxZ + touchDistance < B.minZ || B.maxZ + touchDistance < A.minZ) continue

        if (ringsWithin(rings[i], rings[j], touchDistance)) {
          attached[i] = 1
          attached[j] = 1
          parent[find(i)] = find(j)
        }
      }
    }
  }

  const clusterOf = new Int32Array(n)
  for (let i = 0; i < n; i++) clusterOf[i] = find(i)

  return { clusterOf, attached }
}

/** Indeks spasial garis tengah jalan untuk mencari jalan terdekat dari sebuah titik. */
export class RoadIndex {
  constructor(centerlines, cell = 40) {
    this.cell = cell
    this.grid = new Map()
    this.segments = []

    for (const road of centerlines) {
      for (const line of road.lines) {
        for (let i = 0; i + 3 < line.length; i += 2) {
          const seg = { ax: line[i], az: line[i + 1], bx: line[i + 2], bz: line[i + 3], highway: road.highway, width: road.width }
          const index = this.segments.push(seg) - 1
          const x0 = Math.floor(Math.min(seg.ax, seg.bx) / cell)
          const x1 = Math.floor(Math.max(seg.ax, seg.bx) / cell)
          const z0 = Math.floor(Math.min(seg.az, seg.bz) / cell)
          const z1 = Math.floor(Math.max(seg.az, seg.bz) / cell)

          for (let gx = x0; gx <= x1; gx++) {
            for (let gz = z0; gz <= z1; gz++) {
              const key = `${gx}_${gz}`
              const list = this.grid.get(key)
              if (list) list.push(index)
              else this.grid.set(key, [index])
            }
          }
        }
      }
    }
  }

  /** Jalan terdekat dalam radius maxDistance, atau null. */
  nearest(x, z, maxDistance = 60) {
    const range = Math.ceil(maxDistance / this.cell)
    const cx = Math.floor(x / this.cell)
    const cz = Math.floor(z / this.cell)
    let best = null

    for (let gx = cx - range; gx <= cx + range; gx++) {
      for (let gz = cz - range; gz <= cz + range; gz++) {
        const list = this.grid.get(`${gx}_${gz}`)
        if (!list) continue

        for (const index of list) {
          const s = this.segments[index]
          const c = closestOnSegment(x, z, s.ax, s.az, s.bx, s.bz)
          const dist = Math.hypot(x - c.x, z - c.z)
          if (dist <= maxDistance && (!best || dist < best.dist)) {
            best = { dist, highway: s.highway, width: s.width, x: c.x, z: c.z }
          }
        }
      }
    }

    return best
  }
}

export function pointInRing(x, z, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]
    const b = ring[j]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

function pointRingDistance(x, z, ring) {
  let best = Infinity
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    best = Math.min(best, pointSegmentDistance(x, z, a.x, a.z, b.x, b.z))
  }
  return best
}

/**
 * Pencarian tetangga: apakah sebuah titik berada di dalam / dekat bangunan LAIN.
 * Dipakai agar detail fasad tidak menembus atau menempel pada bangunan sebelah.
 */
export class NeighborIndex {
  constructor(rings, infos, cell = 30, pad = 1.5) {
    this.rings = rings
    this.infos = infos
    this.cell = cell
    this.grid = new Map()

    infos.forEach((info, i) => {
      const { minX, maxX, minZ, maxZ } = info.bbox
      for (let gx = Math.floor((minX - pad) / cell); gx <= Math.floor((maxX + pad) / cell); gx++) {
        for (let gz = Math.floor((minZ - pad) / cell); gz <= Math.floor((maxZ + pad) / cell); gz++) {
          const key = `${gx}_${gz}`
          const list = this.grid.get(key)
          if (list) list.push(i)
          else this.grid.set(key, [i])
        }
      }
    })
  }

  candidates(x, z) {
    return this.grid.get(`${Math.floor(x / this.cell)}_${Math.floor(z / this.cell)}`) || []
  }

  insideOther(x, z, self) {
    for (const i of this.candidates(x, z)) {
      if (i === self) continue
      const b = this.infos[i].bbox
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue
      if (pointInRing(x, z, this.rings[i])) return true
    }
    return false
  }

  nearOther(x, z, self, limit) {
    for (const i of this.candidates(x, z)) {
      if (i === self) continue
      const b = this.infos[i].bbox
      if (x < b.minX - limit || x > b.maxX + limit || z < b.minZ - limit || z > b.maxZ + limit) continue
      if (pointRingDistance(x, z, this.rings[i]) < limit) return true
    }
    return false
  }
}
