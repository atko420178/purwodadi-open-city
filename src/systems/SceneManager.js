import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

// Preset kualitas. Pilih lewat URL: ?quality=low | medium (default: medium = tampilan tahap 1).
export const QUALITY_PRESETS = {
  low: {
    antialias: false,
    maxPixelRatio: 1,
    shadowMapSize: 1024,
    shadowType: THREE.PCFShadowMap,
    detailDistance: 250, // detail fasad hanya digambar dalam jarak ini dari kamera (m)
    richDetails: false // tanpa balkon, lis, jendela sisi, kisi/palang kecil
  },
  medium: {
    antialias: true,
    maxPixelRatio: 1.5,
    shadowMapSize: 2048,
    shadowType: THREE.PCFSoftShadowMap,
    detailDistance: 450,
    richDetails: true
  }
}

export function getQualityName() {
  const requested = new URLSearchParams(window.location.search).get('quality')
  return requested && requested in QUALITY_PRESETS ? requested : 'medium'
}

const FOG_COLOR = 0x9eb5c1

/**
 * Mengelola scene, kamera, renderer, kontrol, pencahayaan, resize dan render loop.
 */
export function createSceneManager() {
  const qualityName = getQualityName()
  const quality = QUALITY_PRESETS[qualityName]

  document.body.style.margin = '0'
  document.body.style.overflow = 'hidden'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(FOG_COLOR)
  scene.fog = new THREE.Fog(FOG_COLOR, 500, 2500)

  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1, 8000)

  const renderer = new THREE.WebGLRenderer({
    antialias: quality.antialias,
    powerPreference: 'high-performance'
  })
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = quality.shadowType
  // Kota statis & matahari tetap: peta bayangan cukup dirender sekali (lihat refreshShadows).
  // Tahap gameplay (pemain bergerak) harus mengaktifkan kembali autoUpdate atau memanggil refreshShadows().
  renderer.shadowMap.autoUpdate = false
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
  sunlight.castShadow = true
  sunlight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize)
  sunlight.shadow.bias = -0.0004
  sunlight.shadow.normalBias = 0.6
  scene.add(sunlight)
  scene.add(sunlight.target)

  const city = new THREE.Group()
  city.name = 'city'
  scene.add(city)

  const frameCallbacks = []

  function animate() {
    requestAnimationFrame(animate)
    controls.update()
    renderer.render(scene, camera)
    for (const callback of frameCallbacks) callback()
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  return {
    scene,
    camera,
    renderer,
    controls,
    city,
    qualityName,
    quality,

    onFrame(callback) {
      frameCallbacks.push(callback)
    },

    start() {
      animate()
    },

    /** Mengatur kamera, kabut, kontrol dan area bayangan agar sesuai dengan sebaran kota. */
    frameCity({ centerX, centerZ, radius, maxDimension }) {
      sunlight.target.position.set(centerX, 0, centerZ)
      sunlight.position.set(centerX + 300, 500, centerZ + 200)

      const shadowCamera = sunlight.shadow.camera
      shadowCamera.left = -radius
      shadowCamera.right = radius
      shadowCamera.top = radius
      shadowCamera.bottom = -radius
      shadowCamera.near = 10
      shadowCamera.far = 1500
      shadowCamera.updateProjectionMatrix()

      camera.position.set(centerX + radius * 0.9, radius * 0.9, centerZ + radius * 1.3)

      scene.fog.near = radius * 3
      scene.fog.far = radius * 10

      controls.target.set(centerX, 0, centerZ)
      controls.maxDistance = maxDimension * 2
      controls.update()
    },

    /** Minta peta bayangan dirender ulang pada frame berikutnya. */
    refreshShadows() {
      renderer.shadowMap.needsUpdate = true
    }
  }
}
