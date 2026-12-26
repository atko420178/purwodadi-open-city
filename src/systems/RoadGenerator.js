
import * as THREE from 'three';

export function createRoad(scene, points, width = 6) {
  const shape = new THREE.Shape();

  const half = width / 2;
  const first = points[0];

  shape.moveTo(first.x, first.z - half);

  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i].x, points[i].z - half);
  }

  for (let i = points.length - 1; i >= 0; i--) {
    shape.lineTo(points[i].x, points[i].z + half);
  }

  shape.closePath();

  const geometry = new THREE.ShapeGeometry(shape);

  const material = new THREE.MeshStandardMaterial({
    color: 0x292929,
    roughness: 0.95,
    side: THREE.DoubleSide
  });

  const road = new THREE.Mesh(geometry, material);

  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.04;
  road.receiveShadow = true;

  scene.add(road);

  return road;
}
