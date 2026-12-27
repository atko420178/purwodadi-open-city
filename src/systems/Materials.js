import * as THREE from 'three'

// Semua material dibuat satu kali dan dibagi pakai (shared) oleh seluruh geometri.
// Tahap berikutnya (fasad/PBR bertekstur) cukup mengganti isi fungsi ini.

const BUILDING_COLORS = [0xb9b2a5, 0xc8c0b1, 0xa69f94, 0xd0c9b9, 0x99958e]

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

  const buildings = BUILDING_COLORS.map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 })
  )

  return { ground, road, buildings }
}
