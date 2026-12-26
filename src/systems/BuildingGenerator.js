import * as THREE from 'three';

export function createBuilding(scene, x, z, width, depth, height) {
  const geometry = new THREE.BoxGeometry(width, height, depth);

  const material = new THREE.MeshStandardMaterial({
    color: 0xb8b2a5,
    roughness: 0.85
  });

  const building = new THREE.Mesh(geometry, material);

  building.position.set(x, height / 2, z);
  building.castShadow = true;
  building.receiveShadow = true;

  scene.add(building);

  return building;
}