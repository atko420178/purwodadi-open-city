import * as THREE from 'three'

/**
 * Klasifikasi bangunan.
 * 1) Bila tag OSM mengenali jenis bangunan -> source: 'tag'.
 * 2) Bila tidak (data saat ini: semua hanya building=yes) -> perkiraan dari bentuk dan lokasi
 *    -> source: 'estimasi'. Ini BUKAN identitas bangunan, hanya kit gaya visual yang masuk akal.
 */

// ---- Kit gaya per kategori (nilai estimasi gaya umum kota kecil di Jawa) ----------------------
const PALETTES = {
  residential: [0xd9d0bf, 0xe8e2d4, 0xc9c2b2, 0xd6c7a1, 0xbfc8bd, 0xcfb9a5, 0xa9a49a, 0xb9b2a5, 0xc8c0b1],
  shophouse: [0xe6e0d2, 0xd8cdb4, 0xbdb5a6, 0xc5b49a, 0xe9d9c2, 0xd0d0c8],
  commercial: [0xcfcfc9, 0xbab6ac, 0xdad3c4, 0x9f9c94, 0xc8c2b4],
  large: [0xb8b5ad, 0xa5a39d, 0xcbc7bb, 0xaeb0ab],
  religious: [0xe9e4d6, 0xd9d3c3, 0xcfd8cf]
}

const RESIDENTIAL = {
  palette: 'residential',
  levels: [[1, 0.6], [2, 0.35], [3, 0.05]],
  ground: 3.3,
  upper: 3.0,
  roof: 'gable',
  gableChance: 0.85,
  pitch: 28,
  maxRise: 3.2,
  flatMaterial: 'concrete',
  parapet: 0.3
}

const SHOPHOUSE = {
  palette: 'shophouse',
  levels: [[1, 0.1], [2, 0.5], [3, 0.4]],
  ground: 3.9,
  upper: 3.3,
  roof: 'flat',
  gableChance: 0.2,
  pitch: 20,
  maxRise: 2.5,
  flatMaterial: 'concrete',
  parapet: 0.45
}

const COMMERCIAL = {
  palette: 'commercial',
  levels: [[1, 0.2], [2, 0.45], [3, 0.35]],
  ground: 3.9,
  upper: 3.4,
  roof: 'flat',
  gableChance: 0,
  pitch: 15,
  maxRise: 2.5,
  flatMaterial: 'concrete',
  parapet: 0.5
}

const LARGE = {
  palette: 'large',
  single: [6, 10],
  roof: 'gable',
  gableChance: 0.7,
  pitch: 10,
  maxRise: 4,
  metalRoof: true,
  flatMaterial: 'metal',
  parapet: 0.35
}

export const STYLE_KITS = {
  residential: RESIDENTIAL,
  shophouse: SHOPHOUSE,
  retail: SHOPHOUSE,
  commercial: COMMERCIAL,
  office: { ...COMMERCIAL, levels: [[2, 0.4], [3, 0.4], [4, 0.2]] },
  public: { ...COMMERCIAL, levels: [[1, 0.3], [2, 0.5], [3, 0.2]], roof: 'gable', gableChance: 0.5 },
  education: { ...COMMERCIAL, levels: [[1, 0.4], [2, 0.5], [3, 0.1]], roof: 'gable', gableChance: 0.5 },
  religious: { palette: 'religious', single: [6, 9], roof: 'gable', gableChance: 0.8, pitch: 25, maxRise: 4, flatMaterial: 'concrete', parapet: 0.3 },
  industrial: LARGE,
  large: LARGE
}

const colorCache = new Map()

/** Warna palet (ruang linear, siap untuk vertex color). */
export function paletteColors(name) {
  if (!colorCache.has(name)) {
    colorCache.set(name, PALETTES[name].map((hex) => new THREE.Color(hex)))
  }
  return colorCache.get(name)
}

// ---- Pemetaan tag OSM -----------------------------------------------------------------------
const BUILDING_VALUE = {
  house: 'residential', residential: 'residential', detached: 'residential', semidetached_house: 'residential',
  terrace: 'residential', bungalow: 'residential', apartments: 'residential', dormitory: 'residential',
  retail: 'retail', commercial: 'commercial', office: 'office',
  industrial: 'industrial', warehouse: 'industrial', factory: 'industrial',
  school: 'education', kindergarten: 'education', university: 'education', college: 'education',
  church: 'religious', mosque: 'religious', temple: 'religious', chapel: 'religious', cathedral: 'religious',
  synagogue: 'religious', shrine: 'religious',
  public: 'public', civic: 'public', government: 'public', hospital: 'public', train_station: 'public'
}

const AMENITY_VALUE = {
  place_of_worship: 'religious',
  school: 'education', kindergarten: 'education', college: 'education', university: 'education',
  hospital: 'public', clinic: 'public', townhall: 'public', police: 'public', fire_station: 'public',
  community_centre: 'public', library: 'public',
  restaurant: 'commercial', cafe: 'commercial', fast_food: 'commercial', bank: 'commercial',
  marketplace: 'retail', fuel: 'commercial'
}

function classifyByTags(tags) {
  if (AMENITY_VALUE[tags.amenity]) return AMENITY_VALUE[tags.amenity]
  if (tags.shop) return 'retail'
  if (tags.office) return 'office'
  if (BUILDING_VALUE[tags.building]) return BUILDING_VALUE[tags.building]
  return null
}

// ---- Heuristik cadangan ---------------------------------------------------------------------
const MAIN_ROADS = new Set(['primary', 'secondary', 'tertiary'])
const LARGE_AREA = 600 // m²
const MEDIUM_AREA = 250 // m²
const FRONT_DISTANCE = 25 // m dari jalan utama

/**
 * @param tags     tag OSM
 * @param metrics  hasil analyzeRing (area, ...)
 * @param road     hasil RoadIndex.nearest (atau null)
 * @param attached apakah menempel bangunan lain
 */
export function classifyBuilding(tags, metrics, road, attached) {
  const tagged = classifyByTags(tags)
  if (tagged) return { category: tagged, source: 'tag' }

  const onMainRoad = !!road && MAIN_ROADS.has(road.highway) && road.dist <= FRONT_DISTANCE
  const area = metrics.area

  if (area >= LARGE_AREA) return { category: 'large', source: 'estimasi' }
  if (attached && onMainRoad && area <= MEDIUM_AREA) return { category: 'shophouse', source: 'estimasi' }
  if (onMainRoad && area >= MEDIUM_AREA) return { category: 'commercial', source: 'estimasi' }
  return { category: 'residential', source: 'estimasi' }
}
