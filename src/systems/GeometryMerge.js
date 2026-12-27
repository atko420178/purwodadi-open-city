import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * Menggabungkan banyak geometri statis menjadi sedikit mesh.
 * Pengelompokan: sel grid (x,z) x material. Grid dipertahankan (bukan satu mesh raksasa)
 * supaya frustum culling tetap bekerja dan tahap berikutnya bisa menambah LOD per chunk.
 *
 * entries: [{ geometry, x, z, material }]  (x,z = titik pusat geometri, untuk penentuan sel)
 */
export function mergeIntoChunks(entries, { cellSize, name, castShadow = false, receiveShadow = true }) {
  const buckets = new Map()

  for (const { geometry, x, z, material } of entries) {
    const key = `${Math.floor(x / cellSize)}_${Math.floor(z / cellSize)}_${material.uuid}`
    let bucket = buckets.get(key)

    if (!bucket) {
      bucket = { material, geometries: [] }
      buckets.set(key, bucket)
    }

    bucket.geometries.push(geometry)
  }

  const group = new THREE.Group()
  group.name = name

  for (const [key, { material, geometries }] of buckets) {
    let merged = geometries[0]

    if (geometries.length > 1) {
      merged = mergeGeometries(geometries, false)

      if (!merged) {
        throw new Error(`Gagal menggabungkan geometri "${name}": atribut tidak seragam.`)
      }

      for (const g of geometries) g.dispose() // bebaskan memori geometri sumber
    }

    merged.computeBoundingBox()
    merged.computeBoundingSphere()

    const mesh = new THREE.Mesh(merged, material)
    mesh.name = `${name}:${key}`
    mesh.castShadow = castShadow
    mesh.receiveShadow = receiveShadow
    mesh.matrixAutoUpdate = false // statis: matriks dihitung sekali
    mesh.updateMatrix()

    group.add(mesh)
  }

  return group
}
