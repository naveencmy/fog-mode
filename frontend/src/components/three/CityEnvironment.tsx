import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { resolveCorridorTheme } from "./cityThemes";
import { createMetroViaductCurve } from "./metroViaductCurve";
import { createCityFacadeTexture } from "./railTextures";

interface BuildingSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  stepped: boolean;
}

export interface CityEnvironmentProps {
  stationCode?: string;
}

function buildUrbanWorld(palette: string[]) {
  let seed = 5813;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const buildings: BuildingSpec[] = [];
  const glassTowers: Array<{ x: number; z: number; w: number; h: number; d: number }> = [];
  const stationOffices: Array<{ x: number; z: number; w: number; h: number; d: number }> = [];

  const viaductPts = createMetroViaductCurve().getPoints(90);
  const nearViaduct = (bx: number, bz: number) =>
    viaductPts.some((p) => Math.hypot(p.x - bx, p.z - bz) < 26.0) ||
    Math.hypot(bx - 138, bz + 76) < 34.0;

  // Low-rise heritage/concrete station offices & arches along the approach road
  for (const ox of [-58, -22, 24, 62]) {
    if (!nearViaduct(ox, -24.5)) {
      stationOffices.push({
        x: ox,
        z: -24.5,
        w: 14 + rand() * 4,
        h: 4.5 + rand() * 2.2,
        d: 6.5,
      });
    }
  }

  // Varied mid-rise stepped terraces & glass commercial towers (full horizon span)
  for (let gx = -220; gx <= 220; gx += 18) {
    for (const gz of [-40, -58, -78, -96, -116]) {
      const bx = gx + (rand() - 0.5) * 4;
      const bz = gz + (rand() - 0.5) * 4;
      if (nearViaduct(bx, bz)) continue;
      if (gz <= -58 && rand() > 0.72) {
        glassTowers.push({
          x: bx,
          z: bz,
          w: 11 + rand() * 5,
          h: 26 + rand() * 16,
          d: 10 + rand() * 4,
        });
      } else {
        buildings.push({
          x: bx,
          z: bz,
          w: 11 + rand() * 6,
          h: 11 + rand() * 13,
          d: 9 + rand() * 5,
          color: palette[Math.floor(rand() * palette.length)],
          stepped: rand() > 0.42,
        });
      }
    }
  }

  // Perimeter trees & avenue streetlamps
  const trees: Array<[number, number, number]> = [];
  for (let tx = -240; tx <= 240; tx += 10) {
    trees.push([tx + (rand() - 0.5) * 2, -31.8 + (rand() - 0.5) * 1.4, 0.8 + rand() * 0.45]);
  }

  const lamps: number[] = [];
  for (let lx = -242; lx <= 242; lx += 22) {
    lamps.push(lx);
  }

  return { buildings, glassTowers, stationOffices, trees, lamps };
}

export const CityEnvironment: React.FC<CityEnvironmentProps> = ({ stationCode }) => {
  const theme = useMemo(() => resolveCorridorTheme(stationCode), [stationCode]);
  const aptsRef = useRef<THREE.InstancedMesh>(null);
  const plinthsRef = useRef<THREE.InstancedMesh>(null);
  const shadowsRef = useRef<THREE.InstancedMesh>(null);
  const setbacksRef = useRef<THREE.InstancedMesh>(null);
  const tanksRef = useRef<THREE.InstancedMesh>(null);
  const towersRef = useRef<THREE.InstancedMesh>(null);
  const officesRef = useRef<THREE.InstancedMesh>(null);
  const trunksRef = useRef<THREE.InstancedMesh>(null);
  const canopiesRef = useRef<THREE.InstancedMesh>(null);
  const lampPolesRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadsRef = useRef<THREE.InstancedMesh>(null);

  const { buildings, glassTowers, stationOffices, trees, lamps } = useMemo(
    () => buildUrbanWorld(theme.urbanPerimeter.buildingPalette),
    [theme.urbanPerimeter.buildingPalette],
  );

  const aptTex = useMemo(() => createCityFacadeTexture(false), []);
  const glassTex = useMemo(() => createCityFacadeTexture(true), []);

  const unitBoxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.16, 0.22, 2.0, 7), []);
  const canopyGeo = useMemo(() => new THREE.DodecahedronGeometry(1.5, 1), []);
  const poleGeo = useMemo(() => new THREE.CylinderGeometry(0.08, 0.1, 3.8, 6), []);
  const lampGeo = useMemo(() => new THREE.SphereGeometry(0.26, 8, 8), []);

  useEffect(() => {
    return () => {
      aptTex.dispose();
      glassTex.dispose();
      unitBoxGeo.dispose();
      trunkGeo.dispose();
      canopyGeo.dispose();
      poleGeo.dispose();
      lampGeo.dispose();
    };
  }, [aptTex, glassTex, unitBoxGeo, trunkGeo, canopyGeo, poleGeo, lampGeo]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (aptsRef.current && setbacksRef.current && tanksRef.current) {
      buildings.forEach((b, i) => {
        dummy.position.set(b.x, b.h / 2 - 0.3, b.z);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        aptsRef.current!.setMatrixAt(i, dummy.matrix);
        aptsRef.current!.setColorAt(i, color.set(b.color));

        if (plinthsRef.current) {
          dummy.position.set(b.x, -0.22, b.z);
          dummy.scale.set(b.w + 2.4, 0.16, b.d + 2.4);
          dummy.updateMatrix();
          plinthsRef.current.setMatrixAt(i, dummy.matrix);
        }
        if (shadowsRef.current) {
          dummy.position.set(b.x + 0.8, -0.255, b.z + 0.8);
          dummy.scale.set(b.w + 3.2, 0.04, b.d + 3.2);
          dummy.updateMatrix();
          shadowsRef.current.setMatrixAt(i, dummy.matrix);
        }

        // Stepped terrace upper tier on ~58% of blocks
        if (b.stepped) {
          dummy.position.set(b.x - 0.4, b.h + 1.4, b.z + 0.3);
          dummy.scale.set(b.w * 0.66, 3.4, b.d * 0.66);
        } else {
          dummy.position.set(b.x, -20, b.z);
          dummy.scale.set(0, 0, 0);
        }
        dummy.updateMatrix();
        setbacksRef.current!.setMatrixAt(i, dummy.matrix);
        setbacksRef.current!.setColorAt(i, color.set(b.color));

        // Rooftop AC / water tank
        const roofTop = b.stepped ? b.h + 3.5 : b.h + 0.55;
        dummy.position.set(b.x + 1.0, roofTop, b.z - 0.6);
        dummy.scale.set(b.w * 0.24, 1.3, b.d * 0.24);
        dummy.updateMatrix();
        tanksRef.current!.setMatrixAt(i, dummy.matrix);
      });
      aptsRef.current.instanceMatrix.needsUpdate = true;
      if (aptsRef.current.instanceColor) aptsRef.current.instanceColor.needsUpdate = true;
      if (plinthsRef.current) plinthsRef.current.instanceMatrix.needsUpdate = true;
      if (shadowsRef.current) shadowsRef.current.instanceMatrix.needsUpdate = true;
      setbacksRef.current.instanceMatrix.needsUpdate = true;
      if (setbacksRef.current.instanceColor) setbacksRef.current.instanceColor.needsUpdate = true;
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

    if (officesRef.current && stationOffices.length > 0) {
      stationOffices.forEach((o, i) => {
        dummy.position.set(o.x, o.h / 2 - 0.3, o.z);
        dummy.scale.set(o.w, o.h, o.d);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        officesRef.current!.setMatrixAt(i, dummy.matrix);
      });
      officesRef.current.instanceMatrix.needsUpdate = true;
    }

    if (trunksRef.current && canopiesRef.current) {
      trees.forEach(([tx, tz, sc], i) => {
        dummy.position.set(tx, 0.7, tz);
        dummy.scale.set(sc, sc, sc);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        trunksRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tx, 2.35 * sc, tz);
        dummy.scale.set(sc, sc * 0.9, sc);
        dummy.updateMatrix();
        canopiesRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunksRef.current.instanceMatrix.needsUpdate = true;
      canopiesRef.current.instanceMatrix.needsUpdate = true;
    }

    if (lampPolesRef.current && lampHeadsRef.current) {
      lamps.forEach((lx, i) => {
        dummy.position.set(lx, 1.6, -24.2);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        lampPolesRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(lx, 3.6, -24.2);
        dummy.updateMatrix();
        lampHeadsRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lampPolesRef.current.instanceMatrix.needsUpdate = true;
      lampHeadsRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [buildings, glassTowers, stationOffices, trees, lamps]);

  return (
    <group name="urban-environment">
      {/* Continuous urban concrete/sidewalk ground surface under city blocks (eliminates bare beige) */}
      <mesh position={[0, -0.28, -92]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1120, 128]} />
        <meshStandardMaterial color="#CBD5E1" roughness={0.92} />
      </mesh>
      {/* Paved urban approach avenue behind station (above ground y=-0.30) */}
      <mesh position={[0, -0.26, -27.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1120, 9.2]} />
        <meshStandardMaterial color={theme.trackCorridor.roadSurface} roughness={0.88} />
      </mesh>
      {/* Subtle road centerline */}
      <mesh position={[0, -0.25, -27.5]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[680, 0.24]} />
        <meshBasicMaterial color="#E2E8F0" transparent opacity={0.65} />
      </mesh>
      {/* Cross-streets connecting avenue into the city blocks */}
      {[-108, -36, 36, 108].map((sx) => (
        <group key={`cs-${sx}`}>
          <mesh position={[sx, -0.265, -70]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[7.5, 86]} />
            <meshStandardMaterial color={theme.trackCorridor.roadSurface} roughness={0.9} />
          </mesh>
          <mesh position={[sx, -0.255, -70]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.2, 84]} />
            <meshBasicMaterial color="#E2E8F0" transparent opacity={0.45} />
          </mesh>
        </group>
      ))}
      {/* Low compound boundary wall */}
      <mesh position={[0, 0.35, -22.8]} castShadow receiveShadow>
        <boxGeometry args={[680, 1.1, 0.35]} />
        <meshStandardMaterial color={theme.trackCorridor.curbTint} roughness={0.85} />
      </mesh>

      {/* Sidewalk concrete plinth bases & contact shadow pads grounding every apartment block */}
      <instancedMesh
        ref={shadowsRef}
        args={[unitBoxGeo, undefined, buildings.length]}
      >
        <meshBasicMaterial color="#1E293B" transparent opacity={0.14} depthWrite={false} />
      </instancedMesh>
      <instancedMesh
        ref={plinthsRef}
        args={[unitBoxGeo, undefined, buildings.length]}
        receiveShadow
      >
        <meshStandardMaterial color="#94A3B8" roughness={0.88} />
      </instancedMesh>

      {/* Low-rise heritage/brick station offices */}
      {stationOffices.length > 0 && (
        <instancedMesh
          ref={officesRef}
          args={[unitBoxGeo, undefined, stationOffices.length]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={theme.stationCore.heritageAccent}
            roughness={0.82}
            metalness={0.05}
          />
        </instancedMesh>
      )}

      {/* Mid-rise apartment blocks */}
      <instancedMesh
        ref={aptsRef}
        args={[unitBoxGeo, undefined, buildings.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={aptTex} roughness={0.85} metalness={0.05} />
      </instancedMesh>

      {/* Stepped upper terraces */}
      <instancedMesh
        ref={setbacksRef}
        args={[unitBoxGeo, undefined, buildings.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={aptTex} roughness={0.82} metalness={0.05} />
      </instancedMesh>

      {/* Rooftop stairheads / water tanks */}
      <instancedMesh
        ref={tanksRef}
        args={[unitBoxGeo, undefined, buildings.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#94A3B8" roughness={0.78} />
      </instancedMesh>

      {/* Tall glass commercial towers */}
      {glassTowers.length > 0 && (
        <instancedMesh
          ref={towersRef}
          args={[unitBoxGeo, undefined, glassTowers.length]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={glassTex}
            color={theme.urbanPerimeter.glassTint}
            roughness={0.28}
            metalness={0.35}
          />
        </instancedMesh>
      )}

      {/* Perimeter avenue trees */}
      <instancedMesh ref={trunksRef} args={[trunkGeo, undefined, trees.length]} castShadow>
        <meshStandardMaterial color="#6D4C3D" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={canopiesRef} args={[canopyGeo, undefined, trees.length]} castShadow>
        <meshStandardMaterial color={theme.urbanPerimeter.treeCanopy} roughness={0.82} />
      </instancedMesh>

      {/* Warm streetlamps */}
      <instancedMesh ref={lampPolesRef} args={[poleGeo, undefined, lamps.length]}>
        <meshStandardMaterial color="#475569" roughness={0.6} metalness={0.5} />
      </instancedMesh>
      <instancedMesh ref={lampHeadsRef} args={[lampGeo, undefined, lamps.length]}>
        <meshStandardMaterial color="#FEF3C7" emissive="#FDE68A" emissiveIntensity={1.2} />
      </instancedMesh>
    </group>
  );
};
