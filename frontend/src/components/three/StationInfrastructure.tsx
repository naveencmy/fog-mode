import React, { useEffect, useMemo, useRef } from "react";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import {
  createBallastTextures,
  createPlatformTileTextures,
} from "./railTextures";

export type SignalAspect = "green" | "amber" | "red";

export interface StationInfrastructureProps {
  signal1Aspect: SignalAspect;
  signal2Aspect: SignalAspect;
  signal3Aspect: SignalAspect;
}

const TRACK_ZS = [-10, 0, 9.5] as const;
const TRACK_LEN = 150; // -75m to +75m
const RAIL_HALF_GAUGE = 0.875;
const SLEEPER_SPACING = 0.65;

function createRailProfileGeometry(): THREE.ExtrudeGeometry {
  // I-profile rail cross-section in YZ plane, extruded along X
  const shape = new THREE.Shape();
  shape.moveTo(-0.075, -0.16);
  shape.lineTo(0.075, -0.16);
  shape.lineTo(0.075, -0.13);
  shape.lineTo(0.02, -0.11);
  shape.lineTo(0.02, -0.04);
  shape.lineTo(0.042, -0.03);
  shape.lineTo(0.042, 0.0);
  shape.lineTo(-0.042, 0.0);
  shape.lineTo(-0.042, -0.03);
  shape.lineTo(-0.02, -0.04);
  shape.lineTo(-0.02, -0.11);
  shape.lineTo(-0.075, -0.13);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: TRACK_LEN,
    bevelEnabled: false,
    steps: 1,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-TRACK_LEN / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

function createSleeperGeometry(): THREE.BoxGeometry {
  return new THREE.BoxGeometry(0.24, 0.14, 2.55);
}

function createMastGeometry(): THREE.BoxGeometry {
  return new THREE.BoxGeometry(0.22, 6.8, 0.22);
}

function createInsulatorGeo(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.04, 0),
    new THREE.Vector2(0.075, 0.04),
    new THREE.Vector2(0.04, 0.08),
    new THREE.Vector2(0.075, 0.12),
    new THREE.Vector2(0.04, 0.16),
    new THREE.Vector2(0.06, 0.2),
  ];
  const geo = new THREE.LatheGeometry(pts, 10);
  geo.computeVertexNormals();
  return geo;
}

interface ColorLightSignalProps {
  position: [number, number, number];
  aspect: SignalAspect;
}

const ColorLightSignal: React.FC<ColorLightSignalProps> = ({
  position,
  aspect,
}) => {
  return (
    <group position={position}>
      {/* Steel post */}
      <mesh position={[0, 2.25, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.12, 4.5, 10]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
      </mesh>
      {/* Signal ladder */}
      <mesh position={[-0.14, 2.1, 0]}>
        <boxGeometry args={[0.04, 4.0, 0.28]} />
        <meshStandardMaterial color="#64748B" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* 3-aspect hood housing */}
      <mesh position={[0.12, 4.25, 0]} castShadow>
        <boxGeometry args={[0.38, 1.35, 0.42]} />
        <meshStandardMaterial color="#0F172A" roughness={0.5} metalness={0.3} />
      </mesh>
      {/* White/black marker stripe */}
      <mesh position={[0, 1.6, 0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.35, 10]} />
        <meshStandardMaterial color="#F8FAFC" />
      </mesh>
      {/* Top: Green */}
      <mesh position={[0.32, 4.65, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.11, 0.11, 0.06, 12]} />
        <meshStandardMaterial
          color={aspect === "green" ? "#10B981" : "#064E3B"}
          emissive={aspect === "green" ? "#10B981" : "#000000"}
          emissiveIntensity={aspect === "green" ? 2.6 : 0}
        />
      </mesh>
      {/* Middle: Amber */}
      <mesh position={[0.32, 4.25, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.11, 0.11, 0.06, 12]} />
        <meshStandardMaterial
          color={aspect === "amber" ? "#F59E0B" : "#451A03"}
          emissive={aspect === "amber" ? "#F59E0B" : "#000000"}
          emissiveIntensity={aspect === "amber" ? 2.6 : 0}
        />
      </mesh>
      {/* Bottom: Red */}
      <mesh position={[0.32, 3.85, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.11, 0.11, 0.06, 12]} />
        <meshStandardMaterial
          color={aspect === "red" ? "#EF4444" : "#450A0A"}
          emissive={aspect === "red" ? "#EF4444" : "#000000"}
          emissiveIntensity={aspect === "red" ? 2.6 : 0}
        />
      </mesh>
    </group>
  );
};

interface SteppedStairProps {
  x: number;
  zStart: number;
  zEnd: number;
  yBottom: number;
  yTop: number;
}

const SteppedStair: React.FC<SteppedStairProps> = ({
  x,
  zStart,
  zEnd,
  yBottom,
  yTop,
}) => {
  const steps = 14;
  const dz = (zEnd - zStart) / steps;
  const dy = (yTop - yBottom) / steps;

  return (
    <group>
      {Array.from({ length: steps }).map((_, i) => (
        <mesh
          key={i}
          position={[x, yBottom + (i + 0.5) * dy, zStart + (i + 0.5) * dz]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[2.1, dy + 0.04, Math.abs(dz) + 0.08]} />
          <meshStandardMaterial color="#CBD5E1" roughness={0.75} />
        </mesh>
      ))}
      {/* Side handrails */}
      {[-1.02, 1.02].map((hx, idx) => {
        const len = Math.hypot(zEnd - zStart, yTop - yBottom);
        const angle = Math.atan2(yTop - yBottom, zEnd - zStart);
        return (
          <mesh
            key={idx}
            position={[x + hx, (yBottom + yTop) / 2 + 0.55, (zStart + zEnd) / 2]}
            rotation={[angle, 0, 0]}
          >
            <boxGeometry args={[0.06, 0.06, len]} />
            <meshStandardMaterial color="#0E7490" metalness={0.5} roughness={0.4} />
          </mesh>
        );
      })}
    </group>
  );
};

export const StationInfrastructure: React.FC<StationInfrastructureProps> = ({
  signal1Aspect,
  signal2Aspect,
  signal3Aspect,
}) => {
  const sleepersRef = useRef<THREE.InstancedMesh>(null);
  const mastsRef = useRef<THREE.InstancedMesh>(null);

  const railGeo = useMemo(() => createRailProfileGeometry(), []);
  const sleeperGeo = useMemo(() => createSleeperGeometry(), []);
  const mastGeo = useMemo(() => createMastGeometry(), []);
  const insulatorGeo = useMemo(() => createInsulatorGeo(), []);

  const stdBallastTex = useMemo(() => createBallastTextures(false), []);
  const warmBallastTex = useMemo(() => createBallastTextures(true), []);
  const platformTex = useMemo(() => createPlatformTileTextures(), []);

  useEffect(() => {
    return () => {
      railGeo.dispose();
      sleeperGeo.dispose();
      mastGeo.dispose();
      insulatorGeo.dispose();
      stdBallastTex.map.dispose();
      stdBallastTex.bumpMap.dispose();
      warmBallastTex.map.dispose();
      warmBallastTex.bumpMap.dispose();
      platformTex.map.dispose();
      platformTex.bumpMap.dispose();
    };
  }, [
    railGeo,
    sleeperGeo,
    mastGeo,
    insulatorGeo,
    stdBallastTex,
    warmBallastTex,
    platformTex,
  ]);

  const sleeperTransforms = useMemo(() => {
    const list: Array<[number, number]> = [];
    for (const tz of TRACK_ZS) {
      for (let x = -74; x <= 74; x += SLEEPER_SPACING) {
        list.push([x, tz]);
      }
    }
    return list;
  }, []);

  const mastPositions = useMemo(() => {
    const list: Array<[number, number, number]> = [];
    // OHE masts every 18m along outer edges + island center
    for (let x = -63; x <= 63; x += 18) {
      list.push([x, -12.4, 1]); // North of Track 1
      list.push([x, -5.0, 0]); // Island center serving Track 1 & 2
      list.push([x, 11.9, -1]); // South of Track 3
    }
    return list;
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (sleepersRef.current) {
      sleeperTransforms.forEach(([sx, sz], i) => {
        dummy.position.set(sx, -0.08, sz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        sleepersRef.current!.setMatrixAt(i, dummy.matrix);
      });
      sleepersRef.current.instanceMatrix.needsUpdate = true;
    }
    if (mastsRef.current) {
      mastPositions.forEach(([mx, mz], i) => {
        dummy.position.set(mx, 3.2, mz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        mastsRef.current!.setMatrixAt(i, dummy.matrix);
      });
      mastsRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [sleeperTransforms, mastPositions]);

  // Precompute catenary + contact wire points for each track
  const oheWires = useMemo(() => {
    const lines: Array<{ contact: [number, number, number][]; catenary: [number, number, number][] }> = [];
    for (const tz of TRACK_ZS) {
      const contact: [number, number, number][] = [
        [-75, 5.5, tz],
        [75, 5.5, tz],
      ];
      const catenary: [number, number, number][] = [];
      for (let x = -72; x <= 72; x += 3) {
        const spanPos = ((x + 72) % 18) / 18;
        const sag = 4 * spanPos * (1 - spanPos) * 0.55;
        catenary.push([x, 6.45 - sag, tz]);
      }
      lines.push({ contact, catenary });
    }
    return lines;
  }, []);

  return (
    <group>
      {/* Ground Base Plane (y = -0.25) */}
      <mesh position={[0, -0.25, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[170, 50]} />
        <meshStandardMaterial color="#E2EDF4" roughness={0.95} />
      </mesh>

      {/* ==================== 3 BROAD-GAUGE TRACKS ==================== */}
      {TRACK_ZS.map((tz, tIdx) => {
        const tex = tIdx === 2 ? warmBallastTex : stdBallastTex;
        return (
          <group key={tz}>
            {/* Gravel Ballast Bed (y = -0.18) */}
            <mesh position={[0, -0.18, tz]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[TRACK_LEN, 3.6]} />
              <meshStandardMaterial
                map={tex.map}
                bumpMap={tex.bumpMap}
                bumpScale={0.04}
                roughness={0.92}
              />
            </mesh>
            {/* Amber standby border strips on Track 3 */}
            {tIdx === 2 && (
              <>
                <mesh position={[0, -0.17, tz - 1.72]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[TRACK_LEN, 0.12]} />
                  <meshStandardMaterial color="#F59E0B" roughness={0.5} />
                </mesh>
                <mesh position={[0, -0.17, tz + 1.72]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[TRACK_LEN, 0.12]} />
                  <meshStandardMaterial color="#F59E0B" roughness={0.5} />
                </mesh>
              </>
            )}
            {/* Twin Extruded Steel Rails */}
            <mesh
              geometry={railGeo}
              position={[0, 0, tz - RAIL_HALF_GAUGE]}
              castShadow
            >
              <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.3} />
            </mesh>
            <mesh
              geometry={railGeo}
              position={[0, 0, tz + RAIL_HALF_GAUGE]}
              castShadow
            >
              <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.3} />
            </mesh>
          </group>
        );
      })}

      {/* Instanced Concrete Sleepers across all 3 tracks */}
      <instancedMesh
        ref={sleepersRef}
        args={[sleeperGeo, undefined, sleeperTransforms.length]}
        receiveShadow
      >
        <meshStandardMaterial color="#94A3B8" roughness={0.85} />
      </instancedMesh>

      {/* ==================== PLATFORMS (Y = 0.84m) ==================== */}
      {/* PF 1 & 2 Island Platform: Z = -8.0 to -2.0 (width 6.0m, center Z = -5.0) */}
      <group>
        <mesh position={[0, 0.28, -5.0]} castShadow receiveShadow>
          <boxGeometry args={[124, 1.12, 6.0]} />
          <meshStandardMaterial
            map={platformTex.map}
            bumpMap={platformTex.bumpMap}
            bumpScale={0.015}
            roughness={0.78}
          />
        </mesh>
        {/* Yellow tactile safety strips along both edges */}
        <mesh position={[0, 0.85, -7.75]}>
          <boxGeometry args={[124, 0.02, 0.35]} />
          <meshStandardMaterial color="#FACC15" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.85, -2.25]}>
          <boxGeometry args={[124, 0.02, 0.35]} />
          <meshStandardMaterial color="#FACC15" roughness={0.6} />
        </mesh>

        {/* Platform Shelters (left & right of FOB) */}
        {[-24, 24].map((sx) => (
          <group key={sx} position={[sx, 0.84, -5.0]}>
            {[-7, 7].map((px) => (
              <mesh key={px} position={[px, 1.9, 0]} castShadow>
                <cylinderGeometry args={[0.14, 0.14, 3.8, 10]} />
                <meshStandardMaterial color="#0E7490" metalness={0.5} roughness={0.4} />
              </mesh>
            ))}
            <mesh position={[0, 3.85, 0]} castShadow>
              <boxGeometry args={[19, 0.14, 5.2]} />
              <meshStandardMaterial color="#F8FAFC" roughness={0.45} metalness={0.2} />
            </mesh>
            {/* Teal LED under-canopy strip */}
            <mesh position={[0, 3.76, 0]}>
              <boxGeometry args={[17.5, 0.04, 0.25]} />
              <meshStandardMaterial
                color="#E0F2FE"
                emissive="#38BDF8"
                emissiveIntensity={0.8}
              />
            </mesh>
            {/* Passenger benches */}
            {[-4, 4].map((bx) => (
              <mesh key={bx} position={[bx, 0.28, 0]} castShadow>
                <boxGeometry args={[2.2, 0.45, 0.7]} />
                <meshStandardMaterial color="#005B7F" roughness={0.5} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Digital Coach-Guidance Boards PF 1 / PF 2 */}
        {[-18, 18].map((bx) => (
          <mesh key={bx} position={[bx, 3.4, -5.0]} castShadow>
            <boxGeometry args={[2.4, 0.65, 0.22]} />
            <meshStandardMaterial color="#0F172A" roughness={0.4} />
          </mesh>
        ))}
      </group>

      {/* PF 3 Fallback Platform: Z = +2.0 to +7.5 (width 5.5m, center Z = +4.75) */}
      <group>
        <mesh position={[0, 0.28, 4.75]} castShadow receiveShadow>
          <boxGeometry args={[124, 1.12, 5.5]} />
          <meshStandardMaterial
            map={platformTex.map}
            bumpMap={platformTex.bumpMap}
            bumpScale={0.015}
            roughness={0.78}
          />
        </mesh>
        {/* Amber-accented edge lines */}
        <mesh position={[0, 0.85, 2.25]}>
          <boxGeometry args={[124, 0.02, 0.32]} />
          <meshStandardMaterial color="#FACC15" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.85, 7.25]}>
          <boxGeometry args={[124, 0.02, 0.38]} />
          <meshStandardMaterial color="#F59E0B" roughness={0.5} />
        </mesh>
        {/* PF 3 Fallback Shelter */}
        {[-24, 24].map((sx) => (
          <group key={sx} position={[sx, 0.84, 4.75]}>
            {[-6, 6].map((px) => (
              <mesh key={px} position={[px, 1.9, 0]} castShadow>
                <cylinderGeometry args={[0.14, 0.14, 3.8, 10]} />
                <meshStandardMaterial color="#D97706" metalness={0.45} roughness={0.4} />
              </mesh>
            ))}
            <mesh position={[0, 3.85, 0]} castShadow>
              <boxGeometry args={[17, 0.14, 4.6]} />
              <meshStandardMaterial color="#FEF3C7" roughness={0.5} />
            </mesh>
          </group>
        ))}
      </group>

      {/* ==================== FOOT OVERBRIDGE (X = 0, Y = 6.2m) ==================== */}
      <group>
        {/* Main skybridge span across all tracks & platforms (Z: -12 to +11) */}
        <mesh position={[0, 6.2, -0.5]} castShadow receiveShadow>
          <boxGeometry args={[3.2, 0.28, 22.5]} />
          <meshStandardMaterial color="#F1F5F9" roughness={0.55} metalness={0.2} />
        </mesh>
        {/* FOB Side Safety Railings */}
        {[-1.54, 1.54].map((rx, idx) => (
          <mesh key={idx} position={[rx, 6.85, -0.5]} castShadow>
            <boxGeometry args={[0.08, 1.05, 22.5]} />
            <meshStandardMaterial color="#0E7490" metalness={0.4} roughness={0.4} />
          </mesh>
        ))}
        {/* FOB Roof Canopy */}
        <mesh position={[0, 8.2, -0.5]} castShadow>
          <boxGeometry args={[3.6, 0.12, 23.0]} />
          <meshStandardMaterial color="#E0F2FE" roughness={0.45} />
        </mesh>
        {/* Support columns on PF 1/2 and PF 3 */}
        {[
          [-1.3, -5.0],
          [1.3, -5.0],
          [-1.3, 4.75],
          [1.3, 4.75],
        ].map(([cx, cz], idx) => (
          <mesh key={idx} position={[cx, 3.5, cz]} castShadow>
            <boxGeometry args={[0.24, 5.4, 0.24]} />
            <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.35} />
          </mesh>
        ))}

        {/* 3 Stepped Staircases descending onto PF 1 (Z=-6.5), PF 2 (Z=-3.5), PF 3 (Z=+7.0) */}
        <SteppedStair x={0} zStart={-6.5} zEnd={-2.5} yBottom={0.84} yTop={6.2} />
        <SteppedStair x={3.0} zStart={-3.5} zEnd={0.5} yBottom={0.84} yTop={6.2} />
        <SteppedStair x={0} zStart={7.0} zEnd={3.0} yBottom={0.84} yTop={6.2} />
      </group>

      {/* ==================== OHE MASTS, INSULATORS & WIRES ==================== */}
      <instancedMesh
        ref={mastsRef}
        args={[mastGeo, undefined, mastPositions.length]}
        castShadow
      >
        <meshStandardMaterial color="#64748B" metalness={0.75} roughness={0.35} />
      </instancedMesh>

      {/* Cantilever arms & insulators at every mast */}
      {mastPositions.map(([mx, mz, dir], idx) => (
        <group key={idx} position={[mx, 5.5, mz]}>
          {dir !== 0 ? (
            <>
              <mesh position={[0, 0.45, dir * 1.25]}>
                <boxGeometry args={[0.08, 0.08, 2.5]} />
                <meshStandardMaterial color="#94A3B8" metalness={0.8} roughness={0.3} />
              </mesh>
              <mesh geometry={insulatorGeo} position={[0, 0.45, dir * 0.4]} rotation={[Math.PI / 2, 0, 0]}>
                <meshStandardMaterial color="#78350F" roughness={0.3} />
              </mesh>
            </>
          ) : (
            <>
              <mesh position={[0, 0.45, 0]}>
                <boxGeometry args={[0.08, 0.08, 10.2]} />
                <meshStandardMaterial color="#94A3B8" metalness={0.8} roughness={0.3} />
              </mesh>
              <mesh geometry={insulatorGeo} position={[0, 0.45, -4.6]} rotation={[Math.PI / 2, 0, 0]}>
                <meshStandardMaterial color="#78350F" roughness={0.3} />
              </mesh>
              <mesh geometry={insulatorGeo} position={[0, 0.45, 4.6]} rotation={[Math.PI / 2, 0, 0]}>
                <meshStandardMaterial color="#78350F" roughness={0.3} />
              </mesh>
            </>
          )}
        </group>
      ))}

      {/* Contact & Catenary OHE Wires */}
      {oheWires.map((w, idx) => (
        <group key={idx}>
          <Line
            points={w.contact}
            color="#475569"
            lineWidth={1.2}
          />
          <Line
            points={w.catenary}
            color="#64748B"
            lineWidth={0.9}
          />
        </group>
      ))}

      {/* ==================== 3-ASPECT COLOR-LIGHT SIGNALS ==================== */}
      <ColorLightSignal position={[35, 0, -12.0]} aspect={signal1Aspect} />
      <ColorLightSignal position={[35, 0, -1.9]} aspect={signal2Aspect} />
      <ColorLightSignal position={[35, 0, 11.4]} aspect={signal3Aspect} />
    </group>
  );
};
