import * as THREE from 'three'
import { getTags } from './GeoUtils.js'
import { mergeIntoChunks } from './GeometryMerge.js'

const CHUNK_SIZE = 500 // meter
const ROAD_Y = 0.08
const DEFAULT_WIDTH = 4 // lebar estimasi bila tag tidak dikenal

// Lebar estimasi per kelas jalan (OSM jarang menyertakan lebar sebenarnya).
const WIDTH_BY_HIGHWAY = {
  motorway: 12,
  trunk: 11,
  primary: 9,
  secondary: 8,
  tertiary: 7,
  residential: 5.5,
  unclassified: 5,
  service: 3.5,
  footway: 1.8,
  path: 1.5
}

export function roadWidth(tags) {
  const width = parseFloat(tags.width)

  if (Number.isFinite(width)) return THREE.MathUtils.clamp(width, 2, 30)
  return WIDTH_BY_HIGHWAY[tags.highway] || DEFAULT_WIDTH
}

/**
 * Pita jalan sepanjang garis tengah. Atribut: position, normal (+Y), uv
 * (u: 0..1 melintang, v: jarak sepanjang jalan dalam meter -> siap untuk marka/tekstur aspal).
 */
export function createRibbonGeometry(rawPoints, width) {
  // buang titik berurutan yang sama (menghindari indeks vertex bergeser)
  const points = []
  for (const p of rawPoints) {
    const last = points[points.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) >= 0.001) points.push(p)
  }

  if (points.length < 2) return null

  const half = width / 2
  const positions = []
  const uvs = []
  const indices = []
  let distance = 0
  let sumX = 0
  let sumZ = 0

  for (let i = 0; i < points.length; i++) {
    const current = points[i]
    const previous = points[Math.max(0, i - 1)]
    const next = points[Math.min(points.length - 1, i + 1)]

    let dx = next.x - previous.x
    let dz = next.z - previous.z
    let length = Math.hypot(dx, dz)

    if (length < 1e-6) {
      // jalan berbalik arah tepat di titik ini: pakai arah segmen sebelumnya
      dx = current.x - previous.x
      dz = current.z - previous.z
      length = Math.hypot(dx, dz) || 1
    }

    const nx = -dz / length
    const nz = dx / length

    if (i > 0) distance += Math.hypot(current.x - points[i - 1].x, current.z - points[i - 1].z)

    positions.push(
      current.x + nx * half, ROAD_Y, current.z + nz * half,
      current.x - nx * half, ROAD_Y, current.z - nz * half
    )
    uvs.push(0, distance, 1, distance)
    sumX += current.x
    sumZ += current.z

    if (i > 0) {
      const a = (i - 1) * 2
      const b = i * 2
      // berlawanan jarum jam dilihat dari atas: normal menghadap +Y
      indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }

  const normals = new Float32Array(positions.length)
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)

  return { geometry, x: sumX / points.length, z: sumZ / points.length }
}

/**
 * Membangun semua jalan dari fitur LineString / MultiLineString.
 * Mengembalikan group mesh gabungan + garis tengah jalan (untuk trotoar, lampu, navigasi nanti).
 */
export function buildRoads(features, project, roadMaterial) {
  const entries = []
  const centerlines = []
  let count = 0

  for (const feature of features) {
    const type = feature.geometry?.type
    if (type !== 'LineString' && type !== 'MultiLineString') continue

    const tags = getTags(feature)
    const width = roadWidth(tags)
    const lines = type === 'LineString' ? [feature.geometry.coordinates] : feature.geometry.coordinates
    const projectedLines = []

    for (const line of lines) {
      if (!line || line.length < 2) continue

      const points = line.map(project)
      const ribbon = createRibbonGeometry(points, width)
      if (!ribbon) continue

      entries.push({ geometry: ribbon.geometry, x: ribbon.x, z: ribbon.z, material: roadMaterial })

      const flat = new Float32Array(points.length * 2)
      points.forEach((p, i) => {
        flat[i * 2] = p.x
        flat[i * 2 + 1] = p.z
      })
      projectedLines.push(flat)
    }

    centerlines.push({
      id: String(feature.properties?.['@id'] ?? ''),
      highway: tags.highway,
      width,
      lines: projectedLines
    })
    count++
  }

  const group = mergeIntoChunks(entries, {
    cellSize: CHUNK_SIZE,
    name: 'roads',
    castShadow: false,
    receiveShadow: true
  })

  return { group, centerlines, count }
}
