import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createMetroViaductCurve } from "./metroViaductCurve";
import { createCityFacadeTexture } from "./railTextures";

interface ApartmentSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
}

const INDIAN_APARTMENT_PALETTE = [
  "#E8DFD1", // warm cream
  "#D6B4A2", // pale terracotta
  "#CBBBA6", // muted sandstone
  "#CBD5E1", // cool concrete
];

function buildIndianSkyline() {
  let seed = 5813;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const apartments: ApartmentSpec[] = [];
  const glassTowers: Array<{ x: number; z: number; w: number; h: number; d: number }> = [];

  const viaductPts = createMetroViaductCurve().getPoints(60);
  const nearViaduct = (bx: number, bz: number) =>
    viaductPts.some((p) => Math.hypot(p.x - bx, p.z - bz) < 12.5);

  for (let gx = -126; gx <= 126; gx += 18) {
    for (const gz of [-38, -56, -76]) {
      const jx = (rand() - 0.5) * 4;
      const jz = (rand() - 0.5) * 4;
      const bx = gx + jx;
      const bz = gz + jz;
      if (nearViaduct(bx, bz)) continue;
      // Occasional tall glass commercial tower
      if (gz <= -56 && rand() > 0.78) {
        glassTowers.push({
          x: bx,
          z: bz,
          w: 11 + rand() * 5,
          h: 28 + rand() * 16,
          d: 10 + rand() * 4,
        });
      } else {
        // 6-12 floor mid-rise Indian apartment block
        apartments.push({
          x: bx,
          z: bz,
          w: 10 + rand() * 6,
          h: 12 + rand() * 14,
          d: 9 + rand() * 5,
          color:
            INDIAN_APARTMENT_PALETTE[
              Math.floor(rand() * INDIAN_APARTMENT_PALETTE.length)
            ],
        });
      }
    }
  }

  // Avenue trees behind the viaduct (Z = -27 to -32)
  const trees: Array<[number, number, number]> = [];
  for (let tx = -122; tx <= 122; tx += 11) {
    trees.push([tx + (rand() - 0.5) * 2, -28.5 + (rand() - 0.5) * 2.2, 0.85 + rand() * 0.4]);
  }

  return { apartments, glassTowers, trees };
}

export const CityEnvironment: React.FC = () => {
  const aptsRef = useRef<THREE.InstancedMesh>(null);
  const tanksRef = useRef<THREE.InstancedMesh>(null);
  const towersRef = useRef<THREE.InstancedMesh>(null);
  const trunksRef = useRef<THREE.InstancedMesh>(null);
  const canopiesRef = useRef<THREE.InstancedMesh>(null);

  const { apartments, glassTowers, trees } = useMemo(() => buildIndianSkyline(), []);

  const aptTex = useMemo(() => createCityFacadeTexture(false), []);
  const glassTex = useMemo(() => createCityFacadeTexture(true), []);

  const unitBoxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.16, 0.22, 2.0, 7), []);
  const canopyGeo = useMemo(() => new THREE.DodecahedronGeometry(1.5, 1), []);

  useEffect(() => {
    return () => {
      aptTex.dispose();
      glassTex.dispose();
      unitBoxGeo.dispose();
      trunkGeo.dispose();
      canopyGeo.dispose();
    };
  }, [aptTex, glassTex, unitBoxGeo, trunkGeo, canopyGeo]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (aptsRef.current && tanksRef.current) {
      apartments.forEach((b, i) => {
        dummy.position.set(b.x, b.h / 2 - 0.3, b.z);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        aptsRef.current!.setMatrixAt(i, dummy.matrix);
        aptsRef.current!.setColorAt(i, color.set(b.color));

        // Rooftop stairhead room / water tank
        dummy.position.set(b.x + 1.2, b.h + 0.55, b.z - 0.8);
        dummy.scale.set(b.w * 0.28, 1.5, b.d * 0.28);
        dummy.updateMatrix();
        tanksRef.current!.setMatrixAt(i, dummy.matrix);
      });
      aptsRef.current.instanceMatrix.needsUpdate = true;
      if (aptsRef.current.instanceColor) {
        aptsRef.current.instanceColor.needsUpdate = true;
      }
      tanksRef.current.instanceMatrix.needsUpdate = true;
    }

    if (towersRef.current && glassTowers.length > 0) {
      glassTowers.forEach((t, i) => {
        dummy.position.set(t.x, t.h / 2 - 0.3, t.z);
        dummy.scale.set(t.w, t.h, t.d);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        towersRef.current!.setMatrixAt(i, dummy.matrix);
      });
      towersRef.current.instanceMatrix.needsUpdate = true;
    }

    if (trunksRef.current && canopiesRef.current) {
      trees.forEach(([tx, tz, sc], i) => {
        dummy.position.set(tx, 0.7, tz);
        dummy.scale.set(sc, sc, sc);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        trunksRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tx, 2.55 * sc, tz);
        dummy.scale.set(sc * 1.1, sc * 1.15, sc);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.updateMatrix();
        canopiesRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunksRef.current.instanceMatrix.needsUpdate = true;
      canopiesRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [apartments, glassTowers, trees]);

  return (
    <group>
      {/* Avenue behind viaduct (Z = -26) & low compound boundary wall */}
      <mesh position={[0, -0.26, -24.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[280, 7.5]} />
        <meshStandardMaterial color="#B5BCC4" roughness={0.88} />
      </mesh>
      <mesh position={[0, 0.45, -19.8]} castShadow>
        <boxGeometry args={[280, 1.5, 0.32]} />
        <meshStandardMaterial color="#D8C7B0" roughness={0.85} />
      </mesh>

      {/* Mid-rise Indian Apartment Blocks + Rooftop Water Tanks */}
      <instancedMesh
        ref={aptsRef}
        args={[unitBoxGeo, undefined, apartments.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={aptTex} roughness={0.8} metalness={0.06} />
      </instancedMesh>
      <instancedMesh
        ref={tanksRef}
        args={[unitBoxGeo, undefined, apartments.length]}
        castShadow
      >
        <meshStandardMaterial color="#94A3B8" roughness={0.75} />
      </instancedMesh>

      {/* Glass Commercial Towers */}
      {glassTowers.length > 0 && (
        <instancedMesh
          ref={towersRef}
          args={[unitBoxGeo, undefined, glassTowers.length]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={glassTex}
            color="#6E8FA0"
            roughness={0.22}
            metalness={0.45}
          />
        </instancedMesh>
      )}

      {/* Avenue Trees lining behind the viaduct */}
      <instancedMesh
        ref={trunksRef}
        args={[trunkGeo, undefined, trees.length]}
        castShadow
      >
        <meshStandardMaterial color="#78716C" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={canopiesRef}
        args={[canopyGeo, undefined, trees.length]}
        castShadow
      >
        <meshStandardMaterial color="#3F6B35" roughness={0.8} />
      </instancedMesh>

      {/* Distant River Bridge / Highway Overpass across the river (Z = +74) */}
      <group position={[0, 4.2, 74]}>
        <mesh castShadow>
          <boxGeometry args={[300, 1.1, 6.5]} />
          <meshStandardMaterial color="#CBD5E1" roughness={0.75} />
        </mesh>
        {[-90, -45, 0, 45, 90].map((px) => (
          <mesh key={px} position={[px, -2.3, 0]}>
            <boxGeometry args={[2.0, 4.6, 4.2]} />
            <meshStandardMaterial color="#94A3B8" roughness={0.8} />
          </mesh>
        ))}
      </group>
    </group>
  );
};
