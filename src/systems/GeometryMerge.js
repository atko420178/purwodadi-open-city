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

/**
 * Penampung segitiga datar (flat shading) untuk satu mesh gabungan.
 * Atribut: position, normal, uv, color (vertex color, ruang linear).
 */
export class MeshBuffer {
  constructor() {
    this.positions = []
    this.normals = []
    this.uvs = []
    this.colors = []
  }

  /**
   * @param tri   { p: [[x,y,z]x3], n: [nx,ny,nz] (arah hadap yang diinginkan), uv?: [[u,v]x3] }
   * @param color THREE.Color (linear)
   * @returns false bila segitiga degenerat (diabaikan)
   */
  addTriangle(tri, color) {
    let [a, b, c] = tri.p
    let uv = tri.uv || [[a[0], a[2]], [b[0], b[2]], [c[0], c[2]]]

    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const length = Math.hypot(nx, ny, nz)

    if (length < 1e-9) return false

    nx /= length; ny /= length; nz /= length

    if (nx * tri.n[0] + ny * tri.n[1] + nz * tri.n[2] < 0) {
      ;[b, c] = [c, b]
      uv = [uv[0], uv[2], uv[1]]
      nx = -nx; ny = -ny; nz = -nz
    }

    for (const [p, t] of [[a, uv[0]], [b, uv[1]], [c, uv[2]]]) {
      this.positions.push(p[0], p[1], p[2])
      this.normals.push(nx, ny, nz)
      this.uvs.push(t[0], t[1])
      this.colors.push(color.r, color.g, color.b)
    }

    return true
  }

  get triangleCount() {
    return this.positions.length / 9
  }

  toGeometry() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    return geometry
  }
}

/**
 * Membangun mesh gabungan langsung per (sel grid x material), tanpa membuat geometri per bangunan.
 */
export class ChunkedMeshBuilder {
  constructor({ cellSize, name, castShadow = false, receiveShadow = true }) {
    this.cellSize = cellSize
    this.name = name
    this.castShadow = castShadow
    this.receiveShadow = receiveShadow
    this.buckets = new Map()
  }

  buffer(x, z, material) {
    const key = `${Math.floor(x / this.cellSize)}_${Math.floor(z / this.cellSize)}_${material.uuid}`
    let bucket = this.buckets.get(key)

    if (!bucket) {
      bucket = { material, buffer: new MeshBuffer() }
      this.buckets.set(key, bucket)
    }

    return bucket.buffer
  }

  build() {
    const group = new THREE.Group()
    group.name = this.name

    for (const [key, { material, buffer }] of this.buckets) {
      if (!buffer.positions.length) continue

      const mesh = new THREE.Mesh(buffer.toGeometry(), material)
      mesh.name = `${this.name}:${key}`
      mesh.castShadow = this.castShadow
      mesh.receiveShadow = this.receiveShadow
      mesh.matrixAutoUpdate = false
      mesh.updateMatrix()
      group.add(mesh)
    }

    return group
  }
}

/**
 * Menyembunyikan mesh detail yang jauh dari kamera (detail kecil tidak terlihat dari jarak itu).
 * Mesh statis: pusat/jari-jari diambil dari bounding sphere (koordinat dunia).
 * @returns { update(cameraPosition): jumlah mesh terlihat }
 */
export function createDistanceCuller(group, maxDistance) {
  const spheres = group.children.map((mesh) => mesh.geometry.boundingSphere)

  return {
    total: group.children.length,
    update(camera) {
      let visible = 0

      group.children.forEach((mesh, i) => {
        const { center, radius } = spheres[i]
        const distance = Math.hypot(camera.x - center.x, camera.y - center.y, camera.z - center.z) - radius
        const show = distance < maxDistance
        if (mesh.visible !== show) mesh.visible = show
        if (show) visible++
      })

      return visible
    }
  }
}
