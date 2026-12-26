import * as THREE from 'three';

export function createRoad(scene, points, width = 6) {
  const curve = new THREE.CatmullRomCurve3(
    points.map(p => new THREE.Vector3(p.x, 0.03, p.z))
  );

  const geometry = new THREE.TubeGeometry(
    curve,
    Math.max(32, points.length * 12),
    width / 2,
    8,
    false
  );

  const material = new THREE.MeshStandardMaterial({
    color: 0x292929,
    roughness: 0.95
  });

  const road = new THREE.Mesh(geometry, material);
  road.receiveShadow = true;
  scene.add(road);

  return road;
}