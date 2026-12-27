

import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9bb6c8)
scene.fog = new THREE.Fog(0x9bb6c8, 500, 2500)

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  5000
)

camera.position.set(180, 180, 180)

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
})

renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.1

document.body.appendChild(renderer.domElement)

const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.dampingFactor = 0.06
controls.maxPolarAngle = Math.PI / 2.05
controls.minDistance = 5
controls.maxDistance = 1500

// LIGHTING
scene.add(new THREE.HemisphereLight(0xddeeff, 0x77705f, 2))

const sunlight = new THREE.DirectionalLight(0xffffff, 3)
sunlight.position.set(300, 500, 200)
sunlight.castShadow = true
scene.add(sunlight)

// GROUND
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(5000, 5000),
  new THREE.MeshStandardMaterial({
    color: 0x66745c,
    roughness: 1
  })
)

ground.rotation.x = -Math.PI / 2
ground.position.y = -0.2
ground.receiveShadow = true
scene.add(ground)

// MATERIALS
const buildingMaterial = new THREE.MeshStandardMaterial({
  color: 0xc8bda9,
  roughness: 0.9
})

const roadMaterial = new THREE.MeshStandardMaterial({
  color: 0x34383a,
  roughness: 0.95
})

const sidewalkMaterial = new THREE.MeshStandardMaterial({
  color: 0x999999,
  roughness: 1
})

const city = new THREE.Group()
scene.add(city)

// LOAD GEOJSON
async function loadCity() {
  try {
    const response = await fetch('/data/osm_ekstrak_json.geojson')

    if (!response.ok) {
      throw new Error('File GeoJSON tidak ditemukan: ' + response.status)
    }

    const data = await response.json()

    if (!data.features || data.features.length === 0) {
      throw new Error('GeoJSON tidak memiliki features')
    }

    const features = data.features

    // FIND MAP CENTER
    let minLon = Infinity
    let maxLon = -Infinity
    let minLat = Infinity
    let maxLat = -Infinity

    function scan(coords) {
      if (
        typeof coords[0] === 'number' &&
        typeof coords[1] === 'number'
      ) {
        minLon = Math.min(minLon, coords[0])
        maxLon = Math.max(maxLon, coords[0])
        minLat = Math.min(minLat, coords[1])
        maxLat = Math.max(maxLat, coords[1])
      } else {
        coords.forEach(scan)
      }
    }

    features.forEach(feature => {
      if (feature.geometry) {
        scan(feature.geometry.coordinates)
      }
    })

    const centerLon = (minLon + maxLon) / 2
    const centerLat = (minLat + maxLat) / 2
    const scaleX = 111320 * Math.cos(centerLat * Math.PI / 180)
    const scaleZ = 111320

    function project(coord) {
      return new THREE.Vector2(
        (coord[0] - centerLon) * scaleX,
        -(coord[1] - centerLat) * scaleZ
      )
    }

    // BUILDINGS
    function createBuilding(ring, properties) {
      if (!ring || ring.length < 4) return

      const points = ring.map(project)
      const shape = new THREE.Shape()

      shape.moveTo(points[0].x, points[0].y)

      for (let i = 1; i < points.length; i++) {
        shape.lineTo(points[i].x, points[i].y)
      }

      shape.closePath()

      const levels = Number(properties['building:levels']) || 2
      const height = Number(properties.height) ||
        Math.max(6, levels * 3.2)

      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: false
      })

      const mesh = new THREE.Mesh(geometry, [
        buildingMaterial,
        buildingMaterial
      ])

      mesh.rotation.x = -Math.PI / 2
      mesh.position.y = 0
      mesh.castShadow = true
      mesh.receiveShadow = true

      city.add(mesh)
    }

    // ROADS
    function createRoad(coords, properties) {
      if (!coords || coords.length < 2) return

      let width = 5
      const type = properties.highway

      if (type === 'motorway' || type === 'trunk') width = 12
      else if (type === 'primary') width = 9
      else if (type === 'secondary') width = 7
      else if (type === 'tertiary') width = 6
      else if (type === 'residential') width = 5
      else if (type === 'service') width = 3

      const points = coords.map(coord => {
        const p = project(coord)
        return new THREE.Vector3(p.x, 0.05, p.y)
      })

      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i]
        const b = points[i + 1]

        const direction = new THREE.Vector3().subVectors(b, a)
        const length = direction.length()

        if (length < 0.1) continue

        const angle = Math.atan2(direction.x, direction.z)

        const road = new THREE.Mesh(
          new THREE.PlaneGeometry(width, length),
          roadMaterial
        )

        road.rotation.x = -Math.PI / 2
        road.rotation.z = -angle
        road.position.set(
          (a.x + b.x) / 2,
          0.05,
          (a.z + b.z) / 2
        )

        city.add(road)
      }
    }

    // PROCESS FEATURES
    for (const feature of features) {
      const geometry = feature.geometry
      const properties = feature.properties || {}

      if (!geometry) continue

      if (
        properties.building ||
        properties['building:part']
      ) {
        if (geometry.type === 'Polygon') {
          createBuilding(geometry.coordinates[0], properties)
        }

        if (geometry.type === 'MultiPolygon') {
          geometry.coordinates.forEach(polygon => {
            createBuilding(polygon[0], properties)
          })
        }
      }

      if (properties.highway) {
        if (geometry.type === 'LineString') {
          createRoad(geometry.coordinates, properties)
        }

        if (geometry.type === 'MultiLineString') {
          geometry.coordinates.forEach(line => {
            createRoad(line, properties)
          })
        }
      }
    }

    // CENTER CAMERA
    const totalWidth = (maxLon - minLon) * scaleX
    const totalDepth = (maxLat - minLat) * scaleZ

    camera.position.set(
      totalWidth * 0.45,
      Math.max(totalWidth, totalDepth) * 0.6,
      totalDepth * 0.65
    )

    controls.target.set(0, 0, 0)
    controls.update()

    console.log('Purwodadi berhasil dimuat!')
    console.log('Total objek:', features.length)

  } catch (error) {
    console.error('Gagal memuat peta:', error)
  }
}

loadCity()

// ANIMATION
function animate() {
  requestAnimationFrame(animate)
  controls.update()
  renderer.render(scene, camera)
}

animate()

// RESIZE
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})
