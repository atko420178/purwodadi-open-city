import { getTags, hashString } from './GeoUtils.js'
import { ChunkedMeshBuilder } from './GeometryMerge.js'
import {
  cleanRing,
  orientRing,
  signedArea,
  analyzeRing,
  findTouchingClusters,
  RoadIndex,
  NeighborIndex
} from './BuildingFootprint.js'
import { classifyBuilding, STYLE_KITS } from './BuildingClassifier.js'
import { resolveHeight, createRng } from './BuildingHeight.js'
import { planRoof } from './RoofGenerator.js'
import { buildWalls, buildFacade } from './FacadeGenerator.js'
import { wallColor, chooseRoofLook, roofColor, hex } from './LocalStyle.js'
import { matchOverrides } from './BuildingOverrides.js'

const CHUNK_SIZE = 250 // meter
const MIN_AREA = 0.25 // m²: footprint lebih kecil dianggap rusak
const OVERRIDE_CATEGORIES = new Set(Object.keys(STYLE_KITS))

function overrideHeight(override, kit) {
  if (Number.isFinite(override.height)) {
    return { value: Math.min(60, Math.max(3, override.height)), kind: 'eave', levels: null, source: 'override' }
  }

  const levels = Math.max(1, Math.round(override.levels))
  const value = kit.single ? kit.single[0] : kit.ground + (levels - 1) * kit.upper
  return { value: Math.min(60, Math.max(3, value)), kind: 'eave', levels: kit.single ? 1 : levels, source: 'override' }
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
export function buildBuildings(
  features,
  project,
  materials,
  { roads = [], inspect = null, rich = true, overrides = [] } = {}
) {
  const { items, skipped } = collectPolygons(features, project)
  const { clusterOf, attached } = findTouchingClusters(items.map((i) => i.metrics), items.map((i) => i.ring))
  const roadIndex = new RoadIndex(roads)
  const neighbors = new NeighborIndex(items.map((i) => i.ring), items.map((i) => i.metrics))
  const matched = matchOverrides(overrides, items, project)
  const builder = new ChunkedMeshBuilder({ cellSize: CHUNK_SIZE, name: 'buildings', castShadow: true, receiveShadow: true })
  const detailBuilder = new ChunkedMeshBuilder({ cellSize: CHUNK_SIZE, name: 'buildingDetails', castShadow: false, receiveShadow: true })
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
    styles: {},
    overrides: matched.size,
    height: { min: Infinity, max: -Infinity, sum: 0 },
    triangles: 0,
    detailTriangles: 0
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
    const override = matched.get(index) || null
    const classification = classifyBuilding(tags, metrics, road, isAttached)

    if (override?.category && OVERRIDE_CATEGORIES.has(override.category)) {
      classification.category = override.category
      classification.source = 'override'
    }

    const kit = STYLE_KITS[classification.category]
    let height = resolveHeight({ tags, kit, rng, clusterU: clusterU.get(root), attached: isAttached })

    if (override && (Number.isFinite(override.height) || Number.isFinite(override.levels))) {
      height = overrideHeight(override, kit)
    }

    const look = chooseRoofLook(kit, rng)
    const roof = planRoof({
      ring, holes, metrics, kit, height, rng,
      pitchedMaterial: look.material,
      prefer: ['gable', 'hip', 'flat'].includes(override?.roof) ? override.roof : null
    })

    const levels = height.levels ?? (kit.single ? 1 : Math.max(1, Math.round(roof.eave / 3.2)))
    const wallTris = buildWalls(roof.ring, roof.topHeights)
    for (const hole of holes) wallTris.push(...buildWalls(hole, hole.map(() => roof.eave)))
    wallTris.push(...roof.parapetTris)

    const wColor = override?.wallColor ? hex(override.wallColor).clone() : wallColor(kit.palette, rng)
    const rColor = override?.roofColor
      ? hex(override.roofColor).clone()
      : roofColor(look, roof.roofMaterial, roof.type === 'flat', rng)

    emit(builder.buffer(cx, cz, materials.building.wall), wallTris, wColor)
    emit(builder.buffer(cx, cz, materials.building[roof.roofMaterial]), roof.roofTris, rColor)

    const parts = buildFacade({
      roof, kit, levels, rng, neighbors, selfIndex: index, roadIndex, rich, eave: roof.eave,
      looksOverride: override?.shutterColor ? { shutter: hex(override.shutterColor) } : null
    })

    for (const part of parts) {
      emit(detailBuilder.buffer(cx, cz, materials.building[part.mat]), part.tris, part.color)
      stats.detailTriangles += part.tris.length
    }

    if (inspect) inspect({ item, classification, height, roof, wallTris, parts, levels })

    for (const p of ring) {
      extent.minX = Math.min(extent.minX, p.x); extent.maxX = Math.max(extent.maxX, p.x)
      extent.minZ = Math.min(extent.minZ, p.z); extent.maxZ = Math.max(extent.maxZ, p.z)
    }

    featuresWithGeometry.add(item.featureIndex)
    footprints.push({
      id,
      category: classification.category,
      estimated: {
        category: classification.source === 'estimasi',
        height: !height.source.startsWith('tag') && height.source !== 'override'
      },
      levels,
      height: roof.eave,
      roofType: roof.type,
      attached: isAttached,
      polygons: [{ outer: toFlat(ring), holes: holes.map(toFlat) }]
    })

    bump(stats.categories, classification.category)
    bump(stats.categorySources, classification.source)
    bump(stats.roofs, `${roof.type}/${roof.roofMaterial}`)
    bump(stats.styles, kit.style)
    bump(stats.heightSources, height.source)
    bump(stats.levels, String(height.levels ?? '-'))
    stats.height.min = Math.min(stats.height.min, roof.eave)
    stats.height.max = Math.max(stats.height.max, roof.eave)
    stats.height.sum += roof.eave
  })

  const group = builder.build()
  const detailGroup = detailBuilder.build()
  for (const mesh of group.children) stats.triangles += mesh.geometry.attributes.position.count / 3
  stats.detailTriangles = 0
  for (const mesh of detailGroup.children) stats.detailTriangles += mesh.geometry.attributes.position.count / 3
  stats.height.mean = stats.height.sum / Math.max(1, footprints.length)

  return { group, detailGroup, footprints, extent, count: featuresWithGeometry.size, stats }
}
