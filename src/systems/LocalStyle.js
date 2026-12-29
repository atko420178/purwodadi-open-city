import * as THREE from 'three'

/**
 * Data gaya visual lokal (estimasi) yang disimpulkan dari foto jalan (Jl. R. Suprapto,
 * Jl. Purwodadi-Sukolilo-Pati) dan citra satelit sekitar Simpang Lima. Bukan data resmi:
 * semua nilai di sini adalah pendekatan visual dan bisa dikalibrasi ulang.
 *
 * Pengamatan acuan:
 * - Permukiman padat berhalaman kecil; atap genteng terakota/cokelat dominan (pelana & limas),
 *   sebagian atap seng abu-abu/datar, dan beberapa atap besar abu-abu atau biru.
 * - Ruko 1-3 lantai berderet; bukaan depan berupa pintu lipat/rolling door berwarna cerah
 *   (merah, tosca, ungu, kuning) atau kaca, dengan kanopi, papan nama, dan lis horizontal.
 * - Rumah lama: dinding krem/peach, pintu dan jendela kayu berkisi, atap genteng; rumah baru:
 *   atap genteng metal cokelat tua/ungu kecokelatan.
 * - Showroom/dealer: dua lantai, panel abu-putih atau merah, kanopi lebar.
 */

const colorCache = new Map()

export function hex(value) {
  if (!colorCache.has(value)) colorCache.set(value, new THREE.Color(value))
  return colorCache.get(value)
}

/** table: [[nilai, bobot], ...] */
export function pickWeighted(table, rng) {
  let total = 0
  for (const [, weight] of table) total += weight

  let r = rng() * total
  for (const [value, weight] of table) {
    r -= weight
    if (r <= 0) return value
  }
  return table[table.length - 1][0]
}

export function pickOne(list, rng) {
  return list[Math.floor(rng() * list.length) % list.length]
}

export function jitterColor(color, rng, amount) {
  return color.clone().multiplyScalar(1 + (rng() * 2 - 1) * amount)
}

// ---- Dinding -------------------------------------------------------------------------------
export const WALL_PALETTES = {
  residential: [
    0xd9d0bf, 0xe8e2d4, 0xc9c2b2, 0xd6c7a1, 0xbfc8bd, 0xcfb9a5, 0xa9a49a, 0xb9b2a5,
    0xe3c9a8, 0xf0ebe0, 0xb7c4cf, 0xc8d3b0
  ],
  shophouse: [0xe6e0d2, 0xd8cdb4, 0xbdb5a6, 0xc5b49a, 0xe9d9c2, 0xd0d0c8, 0xf0ede6, 0xa9a8a2],
  commercial: [0xcfcfc9, 0xbab6ac, 0xdad3c4, 0x9f9c94, 0xe0e5e8, 0x9fb7c6, 0xd9c3a5],
  large: [0xb8b5ad, 0xa5a39d, 0xcbc7bb, 0xaeb0ab, 0xd8dde0, 0xd8dde0, 0xc23b3b],
  religious: [0xe9e4d6, 0xd9d3c3, 0xcfd8cf]
}

export function wallColor(paletteName, rng, amount = 0.05) {
  const list = WALL_PALETTES[paletteName]
  return jitterColor(hex(list[Math.floor(rng() * list.length)]), rng, amount)
}

// ---- Atap ----------------------------------------------------------------------------------
// Tampilan atap miring: [{ material, colors }, bobot]
const RESIDENTIAL_ROOFS = [
  [{ material: 'tile', colors: [0xb5603b, 0xa8552f, 0xc2703f, 0x9c4a2e, 0xb86b45] }, 0.55],
  [{ material: 'tile', colors: [0x6b3b2a, 0x7a4632, 0x5f3626] }, 0.13],
  [{ material: 'tile', colors: [0x5e2f3d, 0x6b3340, 0x54303a] }, 0.08],
  [{ material: 'tile', colors: [0xc98a55, 0xd09a62] }, 0.04],
  [{ material: 'metal', colors: [0x8f9498, 0x7d8387, 0x9ea4a7] }, 0.14],
  [{ material: 'metal', colors: [0x8a3b32, 0x7a3a30, 0x4f6f8f] }, 0.06]
]

const LARGE_ROOFS = [
  [{ material: 'metal', colors: [0x8e9296, 0x7d8387, 0x9aa0a3] }, 0.66],
  [{ material: 'metal', colors: [0x3f5f9a, 0x4b6ea8] }, 0.12],
  [{ material: 'metal', colors: [0x8a3b32, 0x9a4a3a] }, 0.1],
  [{ material: 'metal', colors: [0xcfd3d6, 0xd8dcde] }, 0.12]
]

const FLAT_ROOF_COLORS = {
  concrete: [0x9a9992, 0x8f8e88, 0xa7a59c, 0xb4b2aa],
  metal: [0x8e9296, 0x7d8387, 0x9aa0a3]
}

export function chooseRoofLook(kit, rng) {
  return pickWeighted(kit.metalRoof ? LARGE_ROOFS : RESIDENTIAL_ROOFS, rng)
}

export function roofColor(look, material, flat, rng) {
  const list = flat ? FLAT_ROOF_COLORS[material] : look.colors
  return jitterColor(hex(list[Math.floor(rng() * list.length)]), rng, 0.07)
}

// ---- Detail fasad --------------------------------------------------------------------------
export const SHUTTER_COLORS = [
  [0xb3262e, 0.15], [0x2f8f9a, 0.1], [0x7e3a86, 0.1], [0xd9a826, 0.1], [0x4b6b84, 0.1],
  [0x57a03a, 0.05], [0x5a636b, 0.15], [0x8a8f94, 0.25]
]
export const SIGN_COLORS = [[0xc62828, 3], [0x1e5aa8, 3], [0xf2c200, 2], [0x2e7d32, 2], [0xf5f5f5, 2], [0xe65100, 1]]
export const FRAME_COLORS = [[0xf2efe6, 4], [0x5a4a3a, 3], [0x4a4f55, 3], [0x8a6a4a, 2]]
export const DOOR_COLORS = [[0x6b4a2f, 3], [0x7a5232, 3], [0x5c3b25, 2], [0x4a4f55, 1], [0x8a8f94, 1]]
export const GLASS_COLORS = [0x3d5566, 0x4a6a7a, 0x2f4452]
export const CANOPY_COLORS = [[0x3f5f4a, 2], [0x6c6f73, 3], [0x8a2b2b, 1], [0x2f3a45, 2]]
export const TRIM_COLORS = [0xe8e3d6, 0xd0cabb, 0xf2efe6]
export const WOOD_DARK = 0x3d2a1b
export const RAILING_COLOR = 0x333a40

/** Warna inti detail untuk satu bangunan (dipakai ulang di seluruh sisi bangunan itu). */
export function createLook(rng) {
  const shutter = hex(pickWeighted(SHUTTER_COLORS, rng))
  const sign = pickWeighted(SIGN_COLORS, rng)
  const darkSign = sign === 0xc62828 || sign === 0x1e5aa8 || sign === 0x2e7d32 || sign === 0xe65100

  return {
    shutter,
    sign: hex(sign),
    signInner: hex(darkSign ? 0xf4f0e6 : 0x8c1c1c),
    frame: hex(pickWeighted(FRAME_COLORS, rng)),
    door: hex(pickWeighted(DOOR_COLORS, rng)),
    glass: hex(pickOne(GLASS_COLORS, rng)),
    canopy: hex(pickWeighted(CANOPY_COLORS, rng)),
    trim: hex(pickOne(TRIM_COLORS, rng)),
    wood: hex(0x7a5232),
    woodDark: hex(WOOD_DARK),
    railing: hex(RAILING_COLOR),
    windowType: rng() < 0.55 ? 'glass' : 'louver',
    shopType: rng() < 0.7 ? 'shutter' : 'glass'
  }
}
