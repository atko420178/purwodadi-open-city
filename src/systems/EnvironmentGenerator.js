import * as THREE from 'three'

const GROUND_MARGIN = 300
const GROUND_MIN_SIZE = 500

/**
 * Tanah dasar: menutupi seluruh bounding box data (pusat proyeksi = titik asal).
 * Tahap berikutnya: pohon, trotoar, lampu jalan, street furniture ditambahkan di modul ini.
 */
export function createGround(width, depth, material) {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(
      Math.max(width + GROUND_MARGIN, GROUND_MIN_SIZE),
      Math.max(depth + GROUND_MARGIN, GROUND_MIN_SIZE)
    ),
    material
  )

  ground.name = 'ground'
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.05
  ground.receiveShadow = true
  ground.matrixAutoUpdate = false
  ground.updateMatrix()

  return ground
}
