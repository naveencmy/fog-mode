import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

interface BuildingSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
}

const BUILDING_PALETTE = [
  "#F8FAFC",
  "#F1F5F9",
  "#E2E8F0",
  "#E0F2FE",
  "#CBD5E1",
];

function buildCityLayout(): {
  buildings: BuildingSpec[];
  trees: Array<[number, number, number]>;
  laneDashes: Array<[number, number]>;
} {
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const buildings: BuildingSpec[] = [];

  // North city blocks (behind Track 1 & North Boulevard: Z = -34 to -82)
  for (let gx = -120; gx <= 120; gx += 22) {
    for (const gz of [-38, -58, -78]) {
      const jitterX = (rand() - 0.5) * 4;
      const jitterZ = (rand() - 0.5) * 3;
      const w = 11 + rand() * 7;
      const d = 10 + rand() * 6;
      const h = 8 + rand() * 20;
      const color =
        BUILDING_PALETTE[Math.floor(rand() * BUILDING_PALETTE.length)];
      buildings.push({
        x: gx + jitterX,
        z: gz + jitterZ,
        w,
        h,
        d,
        color,
      });
    }
  }

  // South city blocks (beyond Track 3 & South Boulevard: Z = +31 to +78)
  for (let gx = -120; gx <= 120; gx += 22) {
    for (const gz of [34, 54, 74]) {
      const jitterX = (rand() - 0.5) * 4;
      const jitterZ = (rand() - 0.5) * 3;
      const w = 11 + rand() * 7;
      const d = 10 + rand() * 6;
      const h = 7 + rand() * 19;
      const color =
        BUILDING_PALETTE[Math.floor(rand() * BUILDING_PALETTE.length)];
      buildings.push({
        x: gx + jitterX,
        z: gz + jitterZ,
        w,
        h,
        d,
        color,
      });
    }
  }

  // Boulevard trees lining North (-19.5, -28.5) & South (+17.5, +26.5) avenues
  const trees: Array<[number, number, number]> = [];
  for (let tx = -110; tx <= 110; tx += 12) {
    // Leave clear forecourt in front of North Concourse (-16..+16)
    if (Math.abs(tx) > 17) {
      trees.push([tx, -19.2, 0.85 + rand() * 0.35]);
    }
    trees.push([tx + 3, -28.5, 0.85 + rand() * 0.35]);
    trees.push([tx, 17.2, 0.85 + rand() * 0.35]);
    trees.push([tx + 4, 26.5, 0.85 + rand() * 0.35]);
  }

  // Dashed road centerlines along North (Z = -24) and South (Z = +22) boulevards
  const laneDashes: Array<[number, number]> = [];
  for (let dx = -140; dx <= 140; dx += 6) {
    laneDashes.push([dx, -24]);
    laneDashes.push([dx, 22]);
  }

  return { buildings, trees, laneDashes };
}

export const CityEnvironment: React.FC = () => {
  const buildingsRef = useRef<THREE.InstancedMesh>(null);
  const roofsRef = useRef<THREE.InstancedMesh>(null);
  const trunksRef = useRef<THREE.InstancedMesh>(null);
  const canopiesRef = useRef<THREE.InstancedMesh>(null);
  const dashesRef = useRef<THREE.InstancedMesh>(null);

  const { buildings, trees, laneDashes } = useMemo(() => buildCityLayout(), []);

  const unitBoxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const trunkGeo = useMemo(
    () => new THREE.CylinderGeometry(0.16, 0.22, 1.8, 7),
    []
  );
  const canopyGeo = useMemo(() => new THREE.DodecahedronGeometry(1.45, 1), []);
  const dashGeo = useMemo(() => new THREE.PlaneGeometry(2.8, 0.22), []);

  useEffect(() => {
    return () => {
      unitBoxGeo.dispose();
      trunkGeo.dispose();
      canopyGeo.dispose();
      dashGeo.dispose();
    };
  }, [unitBoxGeo, trunkGeo, canopyGeo, dashGeo]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (buildingsRef.current && roofsRef.current) {
      buildings.forEach((b, i) => {
        dummy.position.set(b.x, b.h / 2 - 0.25, b.z);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        buildingsRef.current!.setMatrixAt(i, dummy.matrix);
        buildingsRef.current!.setColorAt(i, color.set(b.color));

        // Rooftop parapet / mechanical cap
        dummy.position.set(b.x, b.h - 0.1, b.z);
        dummy.scale.set(b.w * 0.65, 0.55, b.d * 0.65);
        dummy.updateMatrix();
        roofsRef.current!.setMatrixAt(i, dummy.matrix);
      });
      buildingsRef.current.instanceMatrix.needsUpdate = true;
      if (buildingsRef.current.instanceColor) {
        buildingsRef.current.instanceColor.needsUpdate = true;
      }
      roofsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (trunksRef.current && canopiesRef.current) {
      trees.forEach(([tx, tz, sc], i) => {
        dummy.position.set(tx, 0.65, tz);
        dummy.scale.set(sc, sc, sc);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        trunksRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tx, 2.35 * sc, tz);
        dummy.scale.set(sc, sc * 1.1, sc);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.updateMatrix();
        canopiesRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunksRef.current.instanceMatrix.needsUpdate = true;
      canopiesRef.current.instanceMatrix.needsUpdate = true;
    }

    if (dashesRef.current) {
      laneDashes.forEach(([dx, dz], i) => {
        dummy.position.set(dx, -0.21, dz);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.updateMatrix();
        dashesRef.current!.setMatrixAt(i, dummy.matrix);
      });
      dashesRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [buildings, trees, laneDashes]);

  return (
    <group>
      {/* Vast Urban Ground Plane (360m x 260m) preventing any empty void */}
      <mesh position={[0, -0.26, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[360, 260]} />
        <meshStandardMaterial color="#E2EDF4" roughness={0.96} />
      </mesh>

      {/* North & South Urban Boulevards */}
      <mesh position={[0, -0.23, -24]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[320, 7.6]} />
        <meshStandardMaterial color="#64748B" roughness={0.88} />
      </mesh>
      <mesh position={[0, -0.23, 22]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[320, 7.6]} />
        <meshStandardMaterial color="#64748B" roughness={0.88} />
      </mesh>

      {/* Sidewalks & Station Forecourt Apron */}
      <mesh position={[0, -0.24, -18.2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[320, 4.0]} />
        <meshStandardMaterial color="#F1F5F9" roughness={0.85} />
      </mesh>
      <mesh position={[0, -0.24, 16.2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[320, 4.0]} />
        <meshStandardMaterial color="#F1F5F9" roughness={0.85} />
      </mesh>

      {/* Boulevard Centerline Dashes */}
      <instancedMesh ref={dashesRef} args={[dashGeo, undefined, laneDashes.length]}>
        <meshStandardMaterial color="#F8FAFC" roughness={0.6} />
      </instancedMesh>

      {/* ==================== STATION CONCOURSE / BOOKING HALL ==================== */}
      <group position={[0, 0, -16.8]}>
        {/* Main concourse hall */}
        <mesh position={[0, 3.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[28, 6.4, 5.2]} />
          <meshStandardMaterial color="#F8FAFC" roughness={0.55} />
        </mesh>
        {/* Frosted Aqua Curtain-Wall Glass */}
        <mesh position={[0, 2.8, -2.62]}>
          <planeGeometry args={[22, 4.2]} />
          <meshPhysicalMaterial
            color="#BAE6FD"
            roughness={0.12}
            metalness={0.15}
            clearcoat={0.9}
          />
        </mesh>
        {/* Curved Teal Canopy */}
        <mesh position={[0, 6.45, -0.4]} castShadow>
          <boxGeometry args={[30.5, 0.45, 7.2]} />
          <meshStandardMaterial color="#0E7490" roughness={0.4} metalness={0.25} />
        </mesh>
        {/* Entrance Portico */}
        <mesh position={[0, 1.8, -3.4]} castShadow>
          <boxGeometry args={[9.5, 0.3, 2.6]} />
          <meshStandardMaterial color="#005B7F" roughness={0.45} />
        </mesh>
      </group>

      {/* ==================== SURROUNDING CITY BUILDINGS ==================== */}
      <instancedMesh
        ref={buildingsRef}
        args={[unitBoxGeo, undefined, buildings.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial roughness={0.75} metalness={0.08} />
      </instancedMesh>

      <instancedMesh
        ref={roofsRef}
        args={[unitBoxGeo, undefined, buildings.length]}
        castShadow
      >
        <meshStandardMaterial color="#94A3B8" roughness={0.6} metalness={0.2} />
      </instancedMesh>

      {/* ==================== URBAN BOULEVARD TREES ==================== */}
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
        <meshStandardMaterial color="#34D399" roughness={0.75} />
      </instancedMesh>
    </group>
  );
};

