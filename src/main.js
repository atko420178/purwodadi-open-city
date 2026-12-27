
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

document.body.style.margin = '0'
document.body.style.overflow = 'hidden'

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9eb5c1)
scene.fog = new THREE.Fog(0x9eb5c1, 500, 2500)

const camera = new THREE.PerspectiveCamera(
  55,
  window.innerWidth / window.innerHeight,
  0.1,
  10000
)

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
})

renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace

document.body.appendChild(renderer.domElement)

const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.dampingFactor = 0.06
controls.maxPolarAngle = Math.PI / 2.05
controls.minDistance = 10
controls.maxDistance = 2000

scene.add(new THREE.HemisphereLight(0xdcecff, 0x77705e, 2))

const sunlight = new THREE.DirectionalLight(0xffedcf, 2.2)
sunlight.position.set(300, 500, 200)
scene.add(sunlight)

const groundMaterial = new THREE.MeshStandardMaterial({
  color: 0x78866c,
  roughness: 1
})

const roadMaterial = new THREE.MeshStandardMaterial({
  color: 0x35383a,
  roughness: 0.95
})

const buildingMaterials = [
  new THREE.MeshStandardMaterial({ color: 0xb9b2a5, roughness: 0.9 }),
  new THREE.MeshStandardMaterial({ color: 0xc8c0b1, roughness: 0.9 }),
  new THREE.MeshStandardMaterial({ color: 0xa69f94, roughness: 0.9 }),
  new THREE.MeshStandardMaterial({ color: 0xd0c9b9, roughness: 0.9 }),
  new THREE.MeshStandardMaterial({ color: 0x99958e, roughness: 0.9 })
]

const city = new THREE.Group()
scene.add(city)

function getTags(feature) {
  return feature.properties?.tags || feature.properties || {}
}

function getCoordinates(geometry) {
  if (!geometry) return []

  if (geometry.type === 'Polygon') {
    return geometry.coordinates.flat()
  }

  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.flat(2)
  }

  if (geometry.type === 'LineString') {
    return geometry.coordinates
  }

  if (geometry.type === 'MultiLineString') {
    return geometry.coordinates.flat()
  }

  return []
}

function collectBounds(features) {
  let minLon = Infinity
  let maxLon = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity

  for (const feature of features) {
    for (const coord of getCoordinates(feature.geometry)) {
      const [lon, lat] = coord

      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue

      minLon = Math.min(minLon, lon)
      maxLon = Math.max(maxLon, lon)
      minLat = Math.min(minLat, lat)
      maxLat = Math.max(maxLat, lat)
    }
  }

  if (!Number.isFinite(minLon)) {
    throw new Error('Tidak ditemukan koordinat GeoJSON yang valid.')
  }

  return { minLon, maxLon, minLat, maxLat }
}

let projection

function project(coord) {
  const [lon, lat] = coord

  return {
    x: (lon - projection.centerLon) * projection.scaleX,
    z: -(lat - projection.centerLat) * projection.scaleY
  }
}

function createBuilding(feature) {
  const geometry = feature.geometry
  const tags = getTags(feature)

  const polygons = geometry.type === 'Polygon'
    ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon'
      ? geometry.coordinates
      : []

  const group = new THREE.Group()

  for (const polygon of polygons) {
    if (!polygon?.[0] || polygon[0].length < 4) continue

    const shape = new THREE.Shape()

    polygon[0].forEach((coord, index) => {
      const p = project(coord)

      if (index === 0) shape.moveTo(p.x, -p.z)
      else shape.lineTo(p.x, -p.z)
    })

    shape.closePath()

    for (const hole of polygon.slice(1)) {
      if (!hole || hole.length < 4) continue

      const path = new THREE.Path()

      hole.forEach((coord, index) => {
        const p = project(coord)

        if (index === 0) path.moveTo(p.x, -p.z)
        else path.lineTo(p.x, -p.z)
      })

      path.closePath()
      shape.holes.push(path)
    }

    const parsedHeight = parseFloat(tags.height)
    const levels = parseFloat(tags['building:levels'])

    const height = Number.isFinite(parsedHeight)
      ? Math.max(3, parsedHeight)
      : Number.isFinite(levels)
        ? Math.max(3, levels * 3)
        : 7.5

    const buildingGeometry = new THREE.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: false,
      curveSegments: 1
    })

    buildingGeometry.rotateX(-Math.PI / 2)

    const material = buildingMaterials[
      Math.floor(Math.random() * buildingMaterials.length)
    ]

    const mesh = new THREE.Mesh(buildingGeometry, material)
    mesh.position.y = 0
    mesh.castShadow = true
    mesh.receiveShadow = true

    group.add(mesh)
  }

  return group
}

function roadWidth(tags) {
  const width = parseFloat(tags.width)

  if (Number.isFinite(width)) {
    return THREE.MathUtils.clamp(width, 2, 30)
  }

  const highway = tags.highway

  const widths = {
    motorway: 12,
    trunk: 11,
    primary: 9,
    secondary: 8,
    tertiary: 7,
    residential: 5.5,
    unclassified: 5,
    service: 3.5,
    footway: 1.8,
    path: 1.5
  }

  return widths[highway] || 4
}

function createRoadLine(coords, width) {
  if (!coords || coords.length < 2) return

  const vertices = []
  const indices = []

  const points = coords.map(project)

  for (let i = 0; i < points.length; i++) {
    const current = points[i]
    const previous = points[Math.max(0, i - 1)]
    const next = points[Math.min(points.length - 1, i + 1)]

    const dx = next.x - previous.x
    const dz = next.z - previous.z
    const length = Math.hypot(dx, dz)

    if (length < 0.001) continue

    const nx = -dz / length
    const nz = dx / length
    const half = width / 2

    vertices.push(
      current.x + nx * half, 0.04, current.z + nz * half,
      current.x - nx * half, 0.04, current.z - nz * half
    )

    if (i > 0) {
      const a = (i - 1) * 2
      const b = i * 2

      indices.push(
        a, a + 1, b,
        a + 1, b + 1, b
      )
    }
  }

  if (vertices.length < 12) return

  const geometry = new THREE.BufferGeometry()

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices, 3)
  )

  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  const mesh = new THREE.Mesh(geometry, roadMaterial)
  mesh.receiveShadow = true
  city.add(mesh)
}

function createRoad(feature) {
  const geometry = feature.geometry
  const tags = getTags(feature)
  const width = roadWidth(tags)

  if (geometry.type === 'LineString') {
    createRoadLine(geometry.coordinates, width)
  }

  if (geometry.type === 'MultiLineString') {
    for (const line of geometry.coordinates) {
      createRoadLine(line, width)
    }
  }
}

async function loadCity() {
  try {
    const response = await fetch(
      `${import.meta.env.BASE_URL}data/osm_extract.geojson`
    )

    if (!response.ok) {
      throw new Error(`GeoJSON gagal dimuat: ${response.status}`)
    }

    const data = await response.json()
    const features = data.features || []

    if (!features.length) {
      throw new Error('GeoJSON tidak memiliki fitur.')
    }

    const bounds = collectBounds(features)

    const centerLat = (bounds.minLat + bounds.maxLat) / 2
    const centerLon = (bounds.minLon + bounds.maxLon) / 2

    const metersPerDegree = 111320

    projection = {
      centerLon,
      centerLat,
      scaleX: metersPerDegree * Math.cos(centerLat * Math.PI / 180),
      scaleY: metersPerDegree
    }

    const width = (bounds.maxLon - bounds.minLon) * projection.scaleX
    const depth = (bounds.maxLat - bounds.minLat) * projection.scaleY

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(
        Math.max(width + 300, 500),
        Math.max(depth + 300, 500)
      ),
      groundMaterial
    )

    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.05
    ground.receiveShadow = true
    city.add(ground)

    let buildings = 0
    let roads = 0

    for (const feature of features) {
      const type = feature.geometry?.type

      if (type === 'Polygon' || type === 'MultiPolygon') {
        const building = createBuilding(feature)

        if (building.children.length) {
          city.add(building)
          buildings++
        }
      }

      if (type === 'LineString' || type === 'MultiLineString') {
        createRoad(feature)
        roads++
      }
    }

    const maxDimension = Math.max(width, depth, 100)

    camera.position.set(
      maxDimension * 0.65,
      maxDimension * 0.65,
      maxDimension * 0.8
    )

    controls.target.set(0, 0, 0)
    controls.maxDistance = maxDimension * 2
    controls.update()

    console.log('PURWODADI OPEN CITY')
    console.log('Total fitur:', features.length)
    console.log('Bangunan:', buildings)
    console.log('Jalan:', roads)
    console.log('Ukuran kawasan:', width, depth)

    const info = document.createElement('div')
    info.style.cssText = `
      position:fixed;
      top:12px;
      left:12px;
      padding:10px 14px;
      color:white;
      background:rgba(0,0,0,.65);
      font:13px Arial;
      border-radius:8px;
      pointer-events:none;
    `

    info.textContent = `PURWODADI | ${buildings} bangunan | ${roads} jalan`
    document.body.appendChild(info)

  } catch (error) {
    console.error(error)

    const errorBox = document.createElement('div')
    errorBox.style.cssText = `
      position:fixed;
      top:20px;
      left:20px;
      right:20px;
      padding:16px;
      background:#401b1b;
      color:white;
      font:14px Arial;
      z-index:10;
    `

    errorBox.textContent = error.message
    document.body.appendChild(errorBox)
  }
}

loadCity()

function animate() {
  requestAnimationFrame(animate)
  controls.update()
  renderer.render(scene, camera)
}

animate()

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})
