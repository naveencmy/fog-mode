import * as THREE from "three";

export const VIADUCT_Y = 11.2;
export const VIADUCT_Z = -14.2;

/**
 * Shared elevated metro viaduct centerline curve:
 * - u = 0.0: off-screen left (-150, 11.2, -14.2)
 * - u = 0.5: stopped centered inside arched Metro station (+26, 11.2, -14.2)
 * - u = 1.0: off-screen deep inside city skyline (+162, 11.2, -134)
 */
export function createMetroViaductCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-550, VIADUCT_Y, VIADUCT_Z),
      new THREE.Vector3(-220, VIADUCT_Y, VIADUCT_Z),
      new THREE.Vector3(-90, VIADUCT_Y, VIADUCT_Z),
      new THREE.Vector3(26, VIADUCT_Y, VIADUCT_Z),
      new THREE.Vector3(44, VIADUCT_Y, VIADUCT_Z),
      new THREE.Vector3(74, VIADUCT_Y, -19.5),
      new THREE.Vector3(102, VIADUCT_Y, -33.0),
      new THREE.Vector3(126, VIADUCT_Y, -54.0),
      new THREE.Vector3(144, VIADUCT_Y, -84.0),
      new THREE.Vector3(162, VIADUCT_Y, -134.0),
      new THREE.Vector3(186, VIADUCT_Y, -186.0),
      new THREE.Vector3(215, VIADUCT_Y, -245.0),
    ],
    false,
    "catmullrom",
    0.35
  );
}
