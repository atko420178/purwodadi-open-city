
import * as THREE from 'three';

export function createFacadeMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0xc5b9a5,
    roughness: 0.85,
    metalness: 0.05
  });
}

export function createWindow(scene, x, y, z, width = 1.2, height = 1.5) {
  const geometry = new THREE.PlaneGeometry(width, height);

  const material = new THREE.MeshStandardMaterial({
    color: 0x263b4b,
    roughness: 0.25,
    metalness: 0.35
  });

  const windowMesh = new THREE.Mesh(geometry, material);

  windowMesh.position.set(x, y, z);
  scene.add(windowMesh);

  return windowMesh;
}
