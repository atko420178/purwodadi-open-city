import * as THREE from 'three'

// Semua material dibuat satu kali dan dibagi pakai (shared) oleh seluruh geometri.
// Warna bangunan berasal dari vertex color, sehingga variasi warna tidak menambah material/draw call.

export function createMaterials() {
  const ground = new THREE.MeshStandardMaterial({
    color: 0x78866c,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1
  })

  const road = new THREE.MeshStandardMaterial({
    color: 0x35383a,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  })

  const building = {
    wall: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }),
    tile: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 }),
    concrete: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
    // metalness sedang: tanpa environment map, logam penuh akan tampak hampir hitam
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 })
  }

  return { ground, road, building }
}
