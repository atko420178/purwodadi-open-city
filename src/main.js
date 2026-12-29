import { createSceneManager } from './systems/SceneManager.js'
import { createMaterials } from './systems/Materials.js'
import { createProjection } from './systems/GeoUtils.js'
import { buildBuildings } from './systems/BuildingGenerator.js'
import { buildRoads } from './systems/RoadGenerator.js'
import { createGround } from './systems/EnvironmentGenerator.js'
import { showInfo, showError, createDebugPanel } from './systems/Hud.js'
import { createDistanceCuller } from './systems/GeometryMerge.js'
import { loadOverrides } from './systems/BuildingOverrides.js'

async function loadFeatures() {
  const response = await fetch(`${import.meta.env.BASE_URL}data/osm_extract.geojson`)

  if (!response.ok) {
    throw new Error(`GeoJSON gagal dimuat: ${response.status}`)
  }

  const data = await response.json()
  const features = data.features || []

  if (!features.length) {
    throw new Error('GeoJSON tidak memiliki fitur.')
  }

  return features
}

async function loadCity(manager) {
  const features = await loadFeatures()
  const materials = createMaterials()
  const geo = createProjection(features)

  manager.city.add(createGround(geo.width, geo.depth, materials.ground))

  // Jalan dibangun lebih dulu: garis tengahnya dipakai untuk klasifikasi bangunan berdasarkan lokasi.
  const roads = buildRoads(features, geo.project, materials.road)
  const overrides = await loadOverrides()
  const buildings = buildBuildings(features, geo.project, materials, {
    roads: roads.centerlines,
    rich: manager.quality.richDetails,
    overrides
  })

  manager.city.add(buildings.group)
  manager.city.add(buildings.detailGroup)
  manager.city.add(roads.group)

  // Detail fasad kecil hanya digambar bila kamera cukup dekat.
  const detailCuller = createDistanceCuller(buildings.detailGroup, manager.quality.detailDistance)
  manager.detailStats = { visible: 0, total: detailCuller.total }
  manager.onFrame(() => {
    manager.detailStats.visible = detailCuller.update(manager.camera.position)
  })

  // Bingkai kamera mengikuti sebaran bangunan (jalan membentang lebih luas dari bangunan).
  const { minX, maxX, minZ, maxZ } = buildings.extent
  manager.frameCity({
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    radius: Math.max(maxX - minX, maxZ - minZ, 100) / 2,
    maxDimension: Math.max(geo.width, geo.depth, 100)
  })
  manager.refreshShadows()

  // Data hasil proyeksi disimpan untuk tahap berikutnya (tabrakan, trotoar, lampu, dsb.)
  manager.cityData = {
    projection: geo,
    buildings: buildings.footprints,
    roads: roads.centerlines
  }

  console.log('PURWODADI OPEN CITY')
  console.log('Total fitur:', features.length)
  console.log('Bangunan:', buildings.count)
  console.log('Jalan:', roads.count)
  console.log('Ukuran kawasan:', geo.width, geo.depth)
  console.log(
    'Mesh bangunan:', buildings.group.children.length,
    '| mesh detail:', buildings.detailGroup.children.length,
    '| mesh jalan:', roads.group.children.length
  )
  console.log('Statistik bangunan (estimasi):', buildings.stats)

  showInfo(`PURWODADI | ${buildings.count} bangunan | ${roads.count} jalan`)
}

const manager = createSceneManager()

if (new URLSearchParams(window.location.search).has('debug')) {
  manager.detailStats = { visible: 0, total: 0 }
  manager.onFrame(
    createDebugPanel(manager.renderer, manager.qualityName, () => [
      `mesh detail: ${manager.detailStats.visible}/${manager.detailStats.total}`
    ])
  )
  window.purwodadi = manager // akses konsol untuk pengujian (kamera, data kota)
}

manager.start()

loadCity(manager).catch((error) => {
  console.error(error)
  showError(error.message)
})
