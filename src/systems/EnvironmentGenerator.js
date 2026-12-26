import * as THREE from 'three';

export function createEnvironment(scene) {
  const groundGeometry = new THREE.PlaneGeometry(2000, 2000);

  const groundMaterial = new THREE.MeshStandardMaterial({
    color: 0x52634b,
    roughness: 1
  });

  const ground = new THREE.Mesh(
    groundGeometry,
    groundMaterial
  );

  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  return ground;
}