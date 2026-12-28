import * as THREE from 'three'
import { getTags, hashString } from './GeoUtils.js'
import { ChunkedMeshBuilder } from './GeometryMerge.js'
import {
  cleanRing,
  orientRing,
  signedArea,
  analyzeRing,
  findTouchingClusters,
  RoadIndex
} from './BuildingFootprint.js'
import { classifyBuilding, STYLE_KITS, paletteColors } from './BuildingClassifier.js'
import { resolveHeight, createRng } from './BuildingHeight.js'
import { planRoof } from './RoofGenerator.js'
import { buildWalls } from './FacadeGenerator.js'

const CHUNK_SIZE = 250 // meter
const MIN_AREA = 0.25 // m²: footprint lebih kecil dianggap rusak
const WALL_JITTER = 0.06
const ROOF_JITTER = 0.08

// Warna atap (estimasi gaya umum): genteng tanah liat, dak beton, seng/metal.
const ROOF_COLORS = {
  tile: [0x9a5237, 0x8f4a30, 0xa65b3d, 0x84503c],
  concrete: [0x9a9992, 0x8f8e88, 0xa7a59c],
  metal: [0x8e9296, 0x7d8387, 0x9aa0a3]
}
const roofColorCache = {}

function roofPalette(name) {
  if (!roofColorCache[name]) roofColorCache[name] = ROOF_COLORS[name].map((hex) => new THREE.Color(hex))
  return roofColorCache[name]
}

function pickColor(palette, rng, jitter) {
  const base = palette[Math.floor(rng() * palette.length)]
  return base.clone().multiplyScalar(1 + (rng() * 2 - 1) * jitter)
}

function toFlat(points) {
  const flat = new Float32Array(points.length * 2)
  points.forEach((p, i) => {
    flat[i * 2] = p.x
    flat[i * 2 + 1] = p.z
  })
  return flat
}

function collectPolygons(features, project) {
  const items = []
  let skipped = 0

  features.forEach((feature, featureIndex) => {
    const type = feature.geometry?.type
    if (type !== 'Polygon' && type !== 'MultiPolygon') return

    const polygons = type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates
    const tags = getTags(feature)
    const id = String(feature.properties?.['@id'] ?? featureIndex)

    polygons.forEach((polygon, polyIndex) => {
      const outer = polygon?.[0] ? cleanRing(polygon[0].map(project)) : null

      if (!outer || Math.abs(signedArea(outer)) < MIN_AREA) {
        skipped++
        return
      }

      const ring = orientRing(outer, true)
      const holes = []

      for (const hole of polygon.slice(1)) {
        const cleaned = hole ? cleanRing(hole.map(project)) : null
        if (cleaned && Math.abs(signedArea(cleaned)) >= MIN_AREA) holes.push(orientRing(cleaned, false))
      }

      items.push({ featureIndex, polyIndex, id, tags, ring, holes, metrics: analyzeRing(ring) })
    })
  })

  return { items, skipped }
}

function emit(buffer, tris, color) {
  for (const tri of tris) buffer.addTriangle(tri, color)
}

/**
 * Membangun semua bangunan dari fitur Polygon / MultiPolygon.
 * Footprint OSM tidak diubah: dinding berdiri tepat di atas sisi-sisinya, atap mengikuti footprint.
 *
 * @param roads   garis tengah jalan (hasil buildRoads) untuk klasifikasi berdasarkan lokasi
 * @param inspect callback opsional untuk pengujian: menerima geometri per bangunan
 */
export function buildBuildings(features, project, materials, { roads = [], inspect = null } = {}) {
  const { items, skipped } = collectPolygons(features, project)
  const { clusterOf, attached } = findTouchingClusters(items.map((i) => i.metrics), items.map((i) => i.ring))
  const roadIndex = new RoadIndex(roads)
  const builder = new ChunkedMeshBuilder({ cellSize: CHUNK_SIZE, name: 'buildings', castShadow: true, receiveShadow: true })
  const footprints = []
  const extent = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  const clusterU = new Map()
  const featuresWithGeometry = new Set()

  const stats = {
    skipped,
    categories: {},
    categorySources: {},
    roofs: {},
    heightSources: {},
    levels: {},
    height: { min: Infinity, max: -Infinity, sum: 0 },
    triangles: 0
  }
  const bump = (obj, key) => { obj[key] = (obj[key] || 0) + 1 }

  items.forEach((item, index) => {
    const { ring, holes, metrics, tags, id } = item
    const rng = createRng(hashString(`${id}#${item.polyIndex}`))
    const isAttached = attached[index] === 1
    const cx = metrics.centroid.x
    const cz = metrics.centroid.z

    const root = clusterOf[index]
    if (!clusterU.has(root)) clusterU.set(root, createRng(hashString(`cluster:${items[root].id}`))())

    const road = roadIndex.nearest(cx, cz, 60)
    const classification = classifyBuilding(tags, metrics, road, isAttached)
    const kit = STYLE_KITS[classification.category]
    const height = resolveHeight({ tags, kit, rng, clusterU: clusterU.get(root), attached: isAttached })
    const roof = planRoof({ ring, holes, metrics, kit, height, rng })

    const wallTris = buildWalls(roof.ring, roof.topHeights)
    for (const hole of holes) wallTris.push(...buildWalls(hole, hole.map(() => roof.eave)))
    wallTris.push(...roof.parapetTris)

    const wallColor = pickColor(paletteColors(kit.palette), rng, WALL_JITTER)
    const roofColor = pickColor(roofPalette(roof.roofMaterial), rng, ROOF_JITTER)

    emit(builder.buffer(cx, cz, materials.building.wall), wallTris, wallColor)
    emit(builder.buffer(cx, cz, materials.building[roof.roofMaterial]), roof.roofTris, roofColor)

    if (inspect) inspect({ item, classification, height, roof, wallTris })

    for (const p of ring) {
      extent.minX = Math.min(extent.minX, p.x); extent.maxX = Math.max(extent.maxX, p.x)
      extent.minZ = Math.min(extent.minZ, p.z); extent.maxZ = Math.max(extent.maxZ, p.z)
    }

    featuresWithGeometry.add(item.featureIndex)
    footprints.push({
      id,
      category: classification.category,
      estimated: { category: classification.source !== 'tag', height: !height.source.startsWith('tag') },
      levels: height.levels,
      height: roof.eave,
      roofType: roof.type,
      attached: isAttached,
      polygons: [{ outer: toFlat(ring), holes: holes.map(toFlat) }]
    })

    bump(stats.categories, classification.category)
    bump(stats.categorySources, classification.source)
    bump(stats.roofs, `${roof.type}/${roof.roofMaterial}`)
    bump(stats.heightSources, height.source)
    bump(stats.levels, String(height.levels ?? '-'))
    stats.height.min = Math.min(stats.height.min, roof.eave)
    stats.height.max = Math.max(stats.height.max, roof.eave)
    stats.height.sum += roof.eave
  })

  const group = builder.build()
  for (const mesh of group.children) stats.triangles += mesh.geometry.attributes.position.count / 3
  stats.height.mean = stats.height.sum / Math.max(1, footprints.length)

  return { group, footprints, extent, count: featuresWithGeometry.size, stats }
}
