import * as THREE from 'three'
import { getTags, hashString } from './GeoUtils.js'
import { mergeIntoChunks } from './GeometryMerge.js'

const CHUNK_SIZE = 250 // meter
const DEFAULT_HEIGHT = 7.5 // OSM tidak punya tinggi untuk bangunan ini: nilai estimasi

function buildingHeight(tags) {
  const height = parseFloat(tags.height)
  const levels = parseFloat(tags['building:levels'])

  if (Number.isFinite(height)) return Math.max(3, height)
  if (Number.isFinite(levels)) return Math.max(3, levels * 3)
  return DEFAULT_HEIGHT
}

function ringToShapePoints(ring, project) {
  return ring.map((coord) => project(coord))
}

function toFlat(points) {
  const flat = new Float32Array(points.length * 2)
  points.forEach((p, i) => {
    flat[i * 2] = p.x
    flat[i * 2 + 1] = p.z
  })
  return flat
}

/**
 * Membangun semua bangunan dari fitur Polygon / MultiPolygon.
 * Mengembalikan group mesh gabungan + data footprint (untuk tabrakan/picking di tahap berikutnya).
 */
export function buildBuildings(features, project, buildingMaterials) {
  const entries = []
  const footprints = []
  const extent = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }

  for (const feature of features) {
    const type = feature.geometry?.type
    if (type !== 'Polygon' && type !== 'MultiPolygon') continue

    const polygons = type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates
    const tags = getTags(feature)
    const height = buildingHeight(tags)
    const id = String(feature.properties?.['@id'] ?? '')
    const materialIndex = Math.abs(hashString(id)) % buildingMaterials.length
    const material = buildingMaterials[materialIndex]
    const footprintPolygons = []

    for (const polygon of polygons) {
      if (!polygon?.[0] || polygon[0].length < 4) continue

      const outer = ringToShapePoints(polygon[0], project)
      const shape = new THREE.Shape()

      outer.forEach((p, i) => {
        if (i === 0) shape.moveTo(p.x, -p.z)
        else shape.lineTo(p.x, -p.z)
      })
      shape.closePath()

      const holes = []

      for (const hole of polygon.slice(1)) {
        if (!hole || hole.length < 4) continue

        const points = ringToShapePoints(hole, project)
        const path = new THREE.Path()

        points.forEach((p, i) => {
          if (i === 0) path.moveTo(p.x, -p.z)
          else path.lineTo(p.x, -p.z)
        })
        path.closePath()
        shape.holes.push(path)
        holes.push(toFlat(points))
      }

      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: false,
        curveSegments: 1
      })
      geometry.rotateX(-Math.PI / 2) // (x, -z) -> bidang tanah XZ, ekstrusi -> +Y

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
      for (const p of outer) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
        minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z)
      }

      extent.minX = Math.min(extent.minX, minX); extent.maxX = Math.max(extent.maxX, maxX)
      extent.minZ = Math.min(extent.minZ, minZ); extent.maxZ = Math.max(extent.maxZ, maxZ)

      entries.push({ geometry, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, material })
      footprintPolygons.push({ outer: toFlat(outer), holes })
    }

    if (footprintPolygons.length) {
      footprints.push({ id, height, materialIndex, polygons: footprintPolygons })
    }
  }

  const group = mergeIntoChunks(entries, {
    cellSize: CHUNK_SIZE,
    name: 'buildings',
    castShadow: true,
    receiveShadow: true
  })

  return { group, footprints, extent, count: footprints.length }
}
