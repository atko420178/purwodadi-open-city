
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { createBuilding } from './systems/BuildingGenerator.js';
import { createRoad } from './systems/RoadGenerator.js';
import { createEnvironment } from './systems/EnvironmentGenerator.js';

// SCENE
const scene = new THREE.Scene();

scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 150, 900);

// CAMERA
const camera = new THREE.PerspectiveCamera(
  65,
  window.innerWidth / window.innerHeight,
  0.1,
  2000
);

camera.position.set(35, 30, 45);

// RENDERER
const renderer = new THREE.WebGLRenderer({
  antialias: true
});

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

document.body.appendChild(renderer.domElement);

// CAMERA CONTROL
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0, 0);

// LIGHTING
const ambient = new THREE.HemisphereLight(
  0xffffff,
  0x667766,
  2
);
scene.add(ambient);

const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.position.set(40, 60, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);

// ENVIRONMENT
createEnvironment(scene);

// BUILDINGS
createBuilding(scene, -15, -10, 12, 10, 18);
createBuilding(scene, 15, -12, 10, 12, 25);
createBuilding(scene, -18, 15, 14, 12, 12);
createBuilding(scene, 18, 15, 12, 10, 20);

// ROADS
createRoad(scene, [
  { x: -100, z: 0 },
  { x: -40, z: 0 },
  { x: 0, z: 0 },
  { x: 40, z: 0 },
  { x: 100, z: 0 }
], 12);

// ANIMATION
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

animate();

// RESPONSIVE
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );
});
