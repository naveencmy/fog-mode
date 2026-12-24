import React, { useEffect, useMemo, useRef } from "react";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { VIADUCT_Y, VIADUCT_Z } from "./metroViaductCurve";
import {
  createBallastTextures,
  createCoachBoardTexture,
  createMetroSignageTexture,
  createPlatformTileTextures,
} from "./railTextures";

export type SignalAspect = "green" | "amber" | "red";

export interface StationInfrastructureProps {
  signal1Aspect: SignalAspect;
  signal2Aspect: SignalAspect;
  signal3Aspect: SignalAspect;
  fallbackActive?: boolean;
}

const GROUND_TRACK_ZS = [-11.0, -6.2, 5.2, 10.0] as const;
const TRACK_LEN = 1100; // -550m to +550m
const RAIL_HALF_GAUGE = 0.875;
const SLEEPER_SPACING = 0.65;

function createViaductTurnCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(
    [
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

/** Twist-free swept rectangular strip along a horizontal XZ curve */
function createSweptStripGeo(
  curve: THREE.CatmullRomCurve3,
  width: number,
  height: number,
  yCenterOffset: number,
  zLatOffset = 0,
  steps = 40
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const hw = width / 2;
  const hh = height / 2;
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(t, up).normalize();

    const cx = p.x + right.x * zLatOffset;
    const cz = p.z + right.z * zLatOffset;
    const cy = p.y + yCenterOffset;

    // 4 corners around cross-section: 0:TL, 1:TR, 2:BR, 3:BL
    positions.push(
      cx - right.x * hw, cy + hh, cz - right.z * hw,
      cx + right.x * hw, cy + hh, cz + right.z * hw,
      cx + right.x * hw, cy - hh, cz + right.z * hw,
      cx - right.x * hw, cy - hh, cz - right.z * hw
    );

    if (i < steps) {
      const a = i * 4;
      const b = (i + 1) * 4;
      // Top, Right, Bottom, Left quads
      indices.push(a + 0, b + 0, b + 1, a + 0, b + 1, a + 1);
      indices.push(a + 1, b + 1, b + 2, a + 1, b + 2, a + 2);
      indices.push(a + 2, b + 2, b + 3, a + 2, b + 3, a + 3);
      indices.push(a + 3, b + 3, b + 0, a + 3, b + 0, a + 0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createRailProfileGeometry(): THREE.ExtrudeGeometry {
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

function createFlaredPierGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.95, -0.3);
  shape.lineTo(0.95, -0.3);
  shape.lineTo(0.85, 6.8);
  shape.quadraticCurveTo(0.95, 9.0, 2.35, 10.5);
  shape.lineTo(-2.35, 10.5);
  shape.quadraticCurveTo(-0.95, 9.0, -0.85, 6.8);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.5,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.1,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-0.75, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

function createMetroCanopyGeometry(): THREE.ExtrudeGeometry {
  // Centered around Z=0 (-3.7..+3.7) so rotateY(+PI/2) keeps Z symmetric
  const shape = new THREE.Shape();
  shape.moveTo(-3.7, 5.12);
  shape.quadraticCurveTo(0, 6.72, 3.7, 5.26);
  shape.lineTo(3.7, 5.1);
  shape.quadraticCurveTo(0, 6.54, -3.7, 4.96);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 49,
    bevelEnabled: false,
    curveSegments: 16,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-22.5, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

function createMetroArchRibGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-3.8, 5.12);
  shape.quadraticCurveTo(0, 6.78, 3.8, 5.26);
  shape.lineTo(3.8, 4.98);
  shape.quadraticCurveTo(0, 6.48, -3.8, 4.86);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    curveSegments: 14,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-0.12, 0, 0);
  geo.computeVertexNormals();
  return geo;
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

const ColorLightSignal: React.FC<{
  position: [number, number, number];
  aspect: SignalAspect;
}> = ({ position, aspect }) => (
  <group position={position}>
    <mesh position={[0, 2.25, 0]} castShadow>
      <cylinderGeometry args={[0.09, 0.12, 4.5, 10]} />
      <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} />
    </mesh>
    <mesh position={[0.12, 4.25, 0]} castShadow>
      <boxGeometry args={[0.38, 1.35, 0.42]} />
      <meshStandardMaterial color="#0F172A" roughness={0.5} metalness={0.3} />
    </mesh>
    <mesh position={[0.32, 4.65, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.11, 0.11, 0.06, 12]} />
      <meshStandardMaterial
        color={aspect === "green" ? "#10B981" : "#064E3B"}
        emissive={aspect === "green" ? "#10B981" : "#000000"}
        emissiveIntensity={aspect === "green" ? 2.8 : 0}
      />
    </mesh>
    <mesh position={[0.32, 4.25, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.11, 0.11, 0.06, 12]} />
      <meshStandardMaterial
        color={aspect === "amber" ? "#F59E0B" : "#451A03"}
        emissive={aspect === "amber" ? "#F59E0B" : "#000000"}
        emissiveIntensity={aspect === "amber" ? 2.8 : 0}
      />
    </mesh>
    <mesh position={[0.32, 3.85, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.11, 0.11, 0.06, 12]} />
      <meshStandardMaterial
        color={aspect === "red" ? "#EF4444" : "#450A0A"}
        emissive={aspect === "red" ? "#EF4444" : "#000000"}
        emissiveIntensity={aspect === "red" ? 2.8 : 0}
      />
    </mesh>
  </group>
);

const SteppedStairWithLanding: React.FC<{
  xStart: number;
  xEnd: number;
  z: number;
  yBottom: number;
  yTop: number;
  amberHighlight?: boolean;
}> = ({ xStart, xEnd, z, yBottom, yTop, amberHighlight = false }) => {
  const steps = 16;
  const dx = (xEnd - xStart) / steps;
  const dy = (yTop - yBottom) / steps;
  const len = Math.hypot(xEnd - xStart, yTop - yBottom);
  const angle = Math.atan2(yTop - yBottom, xEnd - xStart);
  const midX = (xStart + xEnd) / 2;
  const midY = (yBottom + yTop) / 2;

  return (
    <group>
      {/* Concrete stair stringers */}
      {[-1.12, 1.12].map((sz, idx) => (
        <mesh
          key={`str-${idx}`}
          position={[midX, midY - 0.08, z + sz]}
          rotation={[0, 0, angle]}
          castShadow
        >
          <boxGeometry args={[len + 0.2, 0.28, 0.12]} />
          <meshStandardMaterial color="#94A3B8" roughness={0.6} />
        </mesh>
      ))}
      {/* Treads */}
      {Array.from({ length: steps }).map((_, i) => (
        <mesh
          key={i}
          position={[xStart + (i + 0.5) * dx, yBottom + (i + 0.5) * dy, z]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[Math.abs(dx) + 0.1, dy + 0.04, 2.2]} />
          <meshStandardMaterial
            color={amberHighlight ? "#FDE68A" : "#CBD5E1"}
            roughness={0.75}
          />
        </mesh>
      ))}
      {/* Mid-landing deck */}
      <mesh position={[midX, midY, z]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 0.18, 2.32]} />
        <meshStandardMaterial color="#B8C2CC" roughness={0.65} />
      </mesh>
      {/* Chrome side handrails */}
      {[-1.08, 1.08].map((hz, idx) => (
        <mesh
          key={idx}
          position={[midX, midY + 0.65, z + hz]}
          rotation={[0, 0, angle]}
        >
          <boxGeometry args={[len, 0.06, 0.06]} />
          <meshStandardMaterial
            color={amberHighlight ? "#F59E0B" : "#E2E8F0"}
            metalness={0.85}
            roughness={0.22}
          />
        </mesh>
      ))}
    </group>
  );
};

export const StationInfrastructure: React.FC<StationInfrastructureProps> = ({
  signal1Aspect,
  signal2Aspect,
  signal3Aspect,
  fallbackActive = false,
}) => {
  const sleepersRef = useRef<THREE.InstancedMesh>(null);
  const mastsRef = useRef<THREE.InstancedMesh>(null);
  const shrubsRef = useRef<THREE.InstancedMesh>(null);
  const treeTrunksRef = useRef<THREE.InstancedMesh>(null);
  const treeCrownsRef = useRef<THREE.InstancedMesh>(null);

  const railGeo = useMemo(() => createRailProfileGeometry(), []);
  const pierGeo = useMemo(() => createFlaredPierGeometry(), []);
  const sleeperGeo = useMemo(() => new THREE.BoxGeometry(0.24, 0.14, 2.55), []);
  const mastGeo = useMemo(() => new THREE.BoxGeometry(0.24, 6.6, 0.24), []);
  const shrubGeo = useMemo(() => new THREE.DodecahedronGeometry(0.85, 1), []);
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.14, 0.2, 2.2, 7), []);
  const crownGeo = useMemo(() => new THREE.DodecahedronGeometry(1.55, 1), []);
  const psdGlassGeo = useMemo(() => new THREE.BoxGeometry(2.8, 1.35, 0.08), []);
  const metroCanopyGeo = useMemo(() => createMetroCanopyGeometry(), []);
  const metroRibGeo = useMemo(() => createMetroArchRibGeometry(), []);
  const insulatorGeo = useMemo(() => createInsulatorGeo(), []);

  const turnCurve = useMemo(() => createViaductTurnCurve(), []);
  const turnDeckGeo = useMemo(() => createSweptStripGeo(turnCurve, 5.2, 1.1, -0.55, 0), [turnCurve]);
  const turnParapetLGeo = useMemo(() => createSweptStripGeo(turnCurve, 0.24, 0.9, 0.45, -2.48), [turnCurve]);
  const turnParapetRGeo = useMemo(() => createSweptStripGeo(turnCurve, 0.24, 0.9, 0.45, 2.48), [turnCurve]);
  const turnRailLGeo = useMemo(() => createSweptStripGeo(turnCurve, 0.12, 0.16, -0.08, -0.78), [turnCurve]);
  const turnRailRGeo = useMemo(() => createSweptStripGeo(turnCurve, 0.12, 0.16, -0.08, 0.78), [turnCurve]);
  const turnOhePoints = useMemo(
    () =>
      turnCurve
        .getPoints(32)
        .map((p) => [p.x, p.y + 5.1, p.z] as [number, number, number]),
    [turnCurve]
  );
  const turnPiers = useMemo(() => {
    return [0.16, 0.34, 0.52, 0.70, 0.88].map((u) => {
      const p = turnCurve.getPointAt(u);
      const t = turnCurve.getTangentAt(u);
      return { x: p.x, z: p.z, yaw: Math.atan2(-t.z, t.x) };
    });
  }, [turnCurve]);

  const turnTerminal = useMemo(() => {
    const u = 0.62;
    const p = turnCurve.getPointAt(u);
    const t = turnCurve.getTangentAt(u).normalize();
    return { x: p.x, z: p.z, yaw: Math.atan2(-t.z, t.x) };
  }, [turnCurve]);

  const ballastTex = useMemo(() => createBallastTextures(), []);
  const platformTex = useMemo(() => createPlatformTileTextures(), []);
  const board10Tex = useMemo(() => createCoachBoardTexture("10"), []);
  const board12Tex = useMemo(() => createCoachBoardTexture("12"), []);
  const metroSignTex = useMemo(() => createMetroSignageTexture(), []);
  const pidsTex = useMemo(() => createMetroSignageTexture("LINE 2 • 2 MIN"), []);

  const psdRef = useRef<THREE.InstancedMesh>(null);
  const psdXs = useMemo(() => {
    const arr: number[] = [];
    for (let x = -19; x <= 23; x += 3.5) arr.push(x);
    return arr;
  }, []);

  useEffect(() => {
    return () => {
      railGeo.dispose();
      pierGeo.dispose();
      sleeperGeo.dispose();
      mastGeo.dispose();
      shrubGeo.dispose();
      trunkGeo.dispose();
      crownGeo.dispose();
      psdGlassGeo.dispose();
      metroCanopyGeo.dispose();
      metroRibGeo.dispose();
      turnDeckGeo.dispose();
      turnParapetLGeo.dispose();
      turnParapetRGeo.dispose();
      turnRailLGeo.dispose();
      turnRailRGeo.dispose();
      insulatorGeo.dispose();
      ballastTex.map.dispose();
      ballastTex.bumpMap.dispose();
      platformTex.map.dispose();
      platformTex.bumpMap.dispose();
      board10Tex.dispose();
      board12Tex.dispose();
      metroSignTex.dispose();
      pidsTex.dispose();
    };
  }, [
    railGeo,
    pierGeo,
    sleeperGeo,
    mastGeo,
    shrubGeo,
    trunkGeo,
    crownGeo,
    psdGlassGeo,
    metroCanopyGeo,
    metroRibGeo,
    insulatorGeo,
    ballastTex,
    platformTex,
    board10Tex,
    board12Tex,
    metroSignTex,
    pidsTex,
  ]);

  const sleeperTransforms = useMemo(() => {
    const list: Array<[number, number]> = [];
    for (const tz of GROUND_TRACK_ZS) {
      for (let x = -380; x <= 380; x += SLEEPER_SPACING) {
        list.push([x, tz]);
      }
    }
    return list;
  }, []);

  const portalXs = [
    -462, -418, -374, -330, -286, -242, -198, -154, -110, -66, -22, 0, 22, 66, 110, 154, 198, 242, 286, 330, 374, 418, 462,
  ] as const;

  const mastPositions = useMemo(() => {
    const list: Array<[number, number, number]> = [];
    for (const px of portalXs) {
      list.push([px, 3.3, -12.4]);
      list.push([px, 3.3, 11.6]);
    }
    for (let vx = -518; vx <= 38; vx += 20) {
      list.push([vx, VIADUCT_Y + 3.2, VIADUCT_Z - 2.3]);
    }
    return list;
  }, []);

  // Multi-cluster shrubs: 3-4 overlapping blobs per cluster in 3 muted greens
  const shrubClusters = useMemo(() => {
    const palette = ["#3F6B35", "#4F7D3E", "#2D5227"];
    const items: Array<{
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      ry: number;
      color: string;
    }> = [];
    let seed = 913;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let cx = -230; cx <= 230; cx += 11) {
      for (const cz of [35.5, 44.5]) {
        const count = 3 + Math.floor(rand() * 2);
        for (let k = 0; k < count; k++) {
          const ox = (rand() - 0.5) * 2.4;
          const oz = (rand() - 0.5) * 1.8;
          const s = 0.65 + rand() * 0.55;
          items.push({
            x: cx + ox,
            y: 0.25 + s * 0.35,
            z: cz + oz,
            sx: s * (1.0 + rand() * 0.4),
            sy: s * (0.65 + rand() * 0.35),
            sz: s * (0.95 + rand() * 0.35),
            ry: rand() * Math.PI * 2,
            color: palette[Math.floor(rand() * palette.length)],
          });
        }
      }
    }
    return items;
  }, []);

  const parkTrees = useMemo(() => {
    const list: Array<[number, number, number]> = [];
    for (let tx = -220; tx <= 220; tx += 18) {
      list.push([tx + 5, 38.5, 0.9 + ((Math.abs(tx) % 5) * 0.08)]);
      list.push([tx - 4, 47.5, 1.0 + ((Math.abs(tx) % 3) * 0.1)]);
    }
    return list;
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (sleepersRef.current) {
      sleeperTransforms.forEach(([sx, sz], i) => {
        dummy.position.set(sx, -0.08, sz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sleepersRef.current!.setMatrixAt(i, dummy.matrix);
      });
      sleepersRef.current.instanceMatrix.needsUpdate = true;
    }
    if (mastsRef.current) {
      mastPositions.forEach(([mx, my, mz], i) => {
        dummy.position.set(mx, my, mz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mastsRef.current!.setMatrixAt(i, dummy.matrix);
      });
      mastsRef.current.instanceMatrix.needsUpdate = true;
    }
    if (shrubsRef.current) {
      shrubClusters.forEach((sh, i) => {
        dummy.position.set(sh.x, sh.y, sh.z);
        dummy.rotation.set(0, sh.ry, 0);
        dummy.scale.set(sh.sx, sh.sy, sh.sz);
        dummy.updateMatrix();
        shrubsRef.current!.setMatrixAt(i, dummy.matrix);
        shrubsRef.current!.setColorAt(i, color.set(sh.color));
      });
      shrubsRef.current.instanceMatrix.needsUpdate = true;
      if (shrubsRef.current.instanceColor) {
        shrubsRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (treeTrunksRef.current && treeCrownsRef.current) {
      parkTrees.forEach(([tx, tz, sc], i) => {
        dummy.position.set(tx, 0.85, tz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        treeTrunksRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tx, 2.75 * sc, tz);
        dummy.rotation.set(0, i * 1.1, 0);
        dummy.scale.set(sc * 1.05, sc * 1.18, sc);
        dummy.updateMatrix();
        treeCrownsRef.current!.setMatrixAt(i, dummy.matrix);
      });
      treeTrunksRef.current.instanceMatrix.needsUpdate = true;
      treeCrownsRef.current.instanceMatrix.needsUpdate = true;
    }
    if (psdRef.current) {
      psdXs.forEach((px, i) => {
        dummy.position.set(px, VIADUCT_Y + 0.72, -11.45);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        psdRef.current!.setMatrixAt(i, dummy.matrix);
      });
      psdRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [sleeperTransforms, mastPositions, shrubClusters, parkTrees, psdXs]);

  const oheWires = useMemo(() => {
    const lines: Array<{
      contact: [number, number, number][];
      catenary: [number, number, number][];
    }> = [];
    for (const tz of GROUND_TRACK_ZS) {
      const contact: [number, number, number][] = [
        [-550, 5.5, tz],
        [550, 5.5, tz],
      ];
      const catenary: [number, number, number][] = [];
      for (let x = -548; x <= 548; x += 4) {
        const spanPos = ((x + 548) % 22) / 22;
        const sag = 4 * spanPos * (1 - spanPos) * 0.45;
        catenary.push([x, 6.25 - sag, tz]);
      }
      lines.push({ contact, catenary });
    }
    lines.push({
      contact: [
        [-550, VIADUCT_Y + 5.1, VIADUCT_Z],
        [44, VIADUCT_Y + 5.1, VIADUCT_Z],
      ],
      catenary: [
        [-550, VIADUCT_Y + 5.85, VIADUCT_Z],
        [-253, VIADUCT_Y + 5.55, VIADUCT_Z],
        [44, VIADUCT_Y + 5.85, VIADUCT_Z],
      ],
    });
    return lines;
  }, []);

  return (
    <group>
      {/* ==================== GROUND & EXTENDED CORRIDOR ==================== */}
      <mesh position={[0, -0.3, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1400, 1100]} />
        <meshStandardMaterial color="#D8C7B0" roughness={0.94} />
      </mesh>

      {/* Crushed-Stone Rail Corridor Sub-Ballast Shoulder (replaces bare beige between tracks) */}
      <mesh position={[0, -0.24, -1.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1120, 42.4]} />
        <meshStandardMaterial color="#A89F94" roughness={0.92} />
      </mesh>

      {/* Right-Side Station Forecourt Asphalt Roadway (#B5BCC4) */}
      <mesh position={[0, -0.26, 26.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1120, 12.5]} />
        <meshStandardMaterial color="#B5BCC4" roughness={0.86} />
      </mesh>

      {/* Dashed Road Centerline Markings */}
      {Array.from({ length: 44 }, (_, idx) => -215 + idx * 10).map((dx) => (
        <mesh key={`rl-${dx}`} position={[dx, -0.25, 26.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[4.8, 0.24]} />
          <meshBasicMaterial color="#F8FAFC" transparent opacity={0.75} />
        </mesh>
      ))}

      {/* Pedestrian Zebra Crossing near Station Concourse Entrance */}
      {[-3.2, -1.6, 0, 1.6, 3.2, 4.8, 6.4].map((zx) => (
        <mesh key={`zb-${zx}`} position={[zx, -0.245, 26.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.75, 10.2]} />
          <meshBasicMaterial color="#F8FAFC" transparent opacity={0.7} />
        </mesh>
      ))}

      {/* Forecourt Walkway Curbs (inner & outer) & Street-Lamp Poles */}
      <mesh position={[0, -0.22, 19.8]} receiveShadow>
        <boxGeometry args={[1120, 0.12, 1.4]} />
        <meshStandardMaterial color="#CBD5E1" roughness={0.8} />
      </mesh>
      <mesh position={[0, -0.22, 33.0]} receiveShadow>
        <boxGeometry args={[1120, 0.12, 1.6]} />
        <meshStandardMaterial color="#CBD5E1" roughness={0.8} />
      </mesh>
      {[-210, -180, -150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150, 180, 210].map((lx) => (
        <group key={lx} position={[lx, 0, 20.1]}>
          <mesh position={[0, 2.2, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.09, 4.4, 8]} />
            <meshStandardMaterial color="#64748B" metalness={0.7} roughness={0.35} />
          </mesh>
          <mesh position={[0, 4.35, 0.35]}>
            <boxGeometry args={[0.24, 0.1, 0.75]} />
            <meshStandardMaterial
              color="#FEF9C3"
              emissive="#FDE68A"
              emissiveIntensity={1.2}
            />
          </mesh>
        </group>
      ))}

      {/* Parked Indian Auto-Rickshaws & Taxis in Pickup Bay (with wheels & windshields) */}
      {[
        { x: -38, kind: "auto" },
        { x: -27, kind: "auto" },
        { x: -15, kind: "taxi" },
        { x: 18, kind: "auto" },
        { x: 29, kind: "taxi" },
        { x: 41, kind: "auto" },
      ].map(({ x, kind }) =>
        kind === "auto" ? (
          <group key={`veh-${x}`} position={[x, -0.25, 22.4]}>
            {[-0.65, 0.7].map((wx) =>
              [-0.52, 0.52].map((wz) => (
                <mesh
                  key={`aw-${wx}-${wz}`}
                  position={[wx, 0.16, wz]}
                  rotation={[Math.PI / 2, 0, 0]}
                >
                  <cylinderGeometry args={[0.16, 0.16, 0.12, 10]} />
                  <meshStandardMaterial color="#1E293B" roughness={0.85} />
                </mesh>
              ))
            )}
            <mesh position={[0, 0.48, 0]} castShadow>
              <boxGeometry args={[2.0, 0.55, 1.08]} />
              <meshStandardMaterial color="#15803D" roughness={0.55} />
            </mesh>
            <mesh position={[-0.12, 1.02, 0]} castShadow>
              <boxGeometry args={[1.55, 0.56, 1.04]} />
              <meshStandardMaterial color="#FACC15" roughness={0.5} />
            </mesh>
            <mesh position={[0.66, 0.88, 0]}>
              <boxGeometry args={[0.08, 0.36, 0.88]} />
              <meshStandardMaterial color="#334155" roughness={0.25} />
            </mesh>
          </group>
        ) : (
          <group key={`veh-${x}`} position={[x, -0.25, 22.5]}>
            {[-1.05, 1.05].map((wx) =>
              [-0.68, 0.68].map((wz) => (
                <mesh
                  key={`tw-${wx}-${wz}`}
                  position={[wx, 0.2, wz]}
                  rotation={[Math.PI / 2, 0, 0]}
                >
                  <cylinderGeometry args={[0.2, 0.2, 0.14, 10]} />
                  <meshStandardMaterial color="#1E293B" roughness={0.85} />
                </mesh>
              ))
            )}
            <mesh position={[0, 0.46, 0]} castShadow>
              <boxGeometry args={[3.4, 0.52, 1.42]} />
              <meshStandardMaterial color="#E2E8F0" roughness={0.45} metalness={0.2} />
            </mesh>
            <mesh position={[0.1, 0.9, 0]} castShadow>
              <boxGeometry args={[1.85, 0.42, 1.28]} />
              <meshStandardMaterial color="#334155" roughness={0.3} />
            </mesh>
          </group>
        )
      )}

      {/* Detailed Indian Railway Substation Kiosks & Entry Pavilions on Foreground Lawn */}
      {[
        { x: -34, z: 37.5, label: "SUB-STATION • 25kV" },
        { x: 34, z: 37.5, label: "EXIT GATE 2" },
      ].map((kiosk, idx) => (
        <group key={`kiosk-${idx}`} position={[kiosk.x, 0, kiosk.z]}>
          {/* Concrete curb apron */}
          <mesh position={[0, -0.2, 0]} receiveShadow>
            <boxGeometry args={[7.4, 0.16, 4.8]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.85} />
          </mesh>
          {/* Main masonry kiosk body */}
          <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
            <boxGeometry args={[5.8, 2.6, 3.4]} />
            <meshStandardMaterial color="#E5D8C5" roughness={0.8} />
          </mesh>
          {/* Recessed dark metal shutter doors / louvers */}
          {[-1.3, 1.3].map((dx) => (
            <mesh key={`sh-${dx}`} position={[dx, 0.95, -1.72]}>
              <boxGeometry args={[1.8, 1.9, 0.08]} />
              <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
            </mesh>
          ))}
          {/* Roof overhang + outdoor AC condenser unit */}
          <mesh position={[0, 2.55, 0]} castShadow>
            <boxGeometry args={[6.4, 0.22, 4.0]} />
            <meshStandardMaterial color="#64748B" roughness={0.55} />
          </mesh>
          <mesh position={[2.1, 2.95, 0.7]} castShadow>
            <boxGeometry args={[0.9, 0.65, 0.55]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.5} />
          </mesh>
          {/* Signage plate */}
          <mesh position={[0, 2.15, -1.74]}>
            <boxGeometry args={[3.2, 0.36, 0.06]} />
            <meshStandardMaterial color="#0F3D73" roughness={0.35} />
          </mesh>
          {/* Perimeter bollards */}
          {[-3.2, -1.6, 0, 1.6, 3.2].map((bx) => (
            <mesh key={`bol-${bx}`} position={[bx, 0.25, -2.15]} castShadow>
              <cylinderGeometry args={[0.07, 0.08, 0.72, 8]} />
              <meshStandardMaterial color="#F59E0B" roughness={0.45} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Right-Side Manicured Lawn Green (#4A7C3A) */}
      <mesh position={[0, -0.27, 42.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1120, 19]} />
        <meshStandardMaterial color="#4A7C3A" roughness={0.92} />
      </mesh>

      {/* Riverside Promenade Walkway & Low Stone Parapet */}
      <mesh position={[0, -0.24, 51.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1120, 2.4]} />
        <meshStandardMaterial color="#CBD5E1" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.05, 52.6]} receiveShadow>
        <boxGeometry args={[1120, 0.55, 0.32]} />
        <meshStandardMaterial color="#94A3B8" roughness={0.82} />
      </mesh>

      {/* Multi-Cluster Shrubs */}
      <instancedMesh
        ref={shrubsRef}
        args={[shrubGeo, undefined, shrubClusters.length]}
        castShadow
      >
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>

      {/* Slender Park Trees */}
      <instancedMesh
        ref={treeTrunksRef}
        args={[trunkGeo, undefined, parkTrees.length]}
        castShadow
      >
        <meshStandardMaterial color="#78716C" roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={treeCrownsRef}
        args={[crownGeo, undefined, parkTrees.length]}
        castShadow
      >
        <meshStandardMaterial color="#3F6B35" roughness={0.8} />
      </instancedMesh>

      {/* Subtle Distant River Reflection (#9CC3D5) & Far-Bank Waterfront */}
      <mesh position={[0, -0.28, 70]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[760, 42]} />
        <meshStandardMaterial color="#9CC3D5" roughness={0.22} metalness={0.35} />
      </mesh>
      <mesh position={[0, 0.05, 91.2]} receiveShadow>
        <boxGeometry args={[760, 0.6, 0.5]} />
        <meshStandardMaterial color="#94A3B8" roughness={0.85} />
      </mesh>
      <mesh position={[0, -0.26, 118]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[760, 54]} />
        <meshStandardMaterial color="#4A7C3A" roughness={0.92} />
      </mesh>
      {[-150, -105, -60, -15, 30, 75, 120, 165].map((bx) => (
        <group key={`fb-${bx}`} position={[bx, 0, 108]}>
          <mesh position={[0, -0.22, 0]} receiveShadow>
            <boxGeometry args={[20, 0.16, 14]} />
            <meshStandardMaterial color="#94A3B8" roughness={0.88} />
          </mesh>
          <mesh position={[0, 3.6, 0]} castShadow receiveShadow>
            <boxGeometry args={[16, 7.6, 10]} />
            <meshStandardMaterial color="#D6B4A2" roughness={0.85} />
          </mesh>
          <mesh position={[0, 7.7, 0]} castShadow>
            <boxGeometry args={[16.8, 0.6, 10.8]} />
            <meshStandardMaterial color="#64748B" roughness={0.75} />
          </mesh>
        </group>
      ))}

      {/* Colonial-Era Masonry Station Annex & Signal Cabin on Perimeter */}
      {[
        { x: -56, z: -18.2, w: 16, d: 5.4, h: 4.6 },
        { x: 58, z: 16.0, w: 14, d: 5.2, h: 4.2 },
      ].map((annex, idx) => (
        <group key={`annex-${idx}`} position={[annex.x, 0, annex.z]}>
          {/* Sidewalk plinth + soft contact shadow */}
          <mesh position={[0, -0.22, 0]} receiveShadow>
            <boxGeometry args={[annex.w + 2.4, 0.16, annex.d + 2.2]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.84} />
          </mesh>
          <mesh position={[0, annex.h / 2 - 0.14, 0]} castShadow receiveShadow>
            <boxGeometry args={[annex.w, annex.h, annex.d]} />
            <meshStandardMaterial color="#B96B52" roughness={0.82} />
          </mesh>
          {/* Sandstone cornice & pitched roof */}
          <mesh position={[0, annex.h + 0.05, 0]} castShadow>
            <boxGeometry args={[annex.w + 0.8, 0.35, annex.d + 0.8]} />
            <meshStandardMaterial color="#E5D8C5" roughness={0.78} />
          </mesh>
          <mesh position={[0, annex.h + 0.65, 0]} castShadow>
            <boxGeometry args={[annex.w - 0.6, 0.9, annex.d - 0.6]} />
            <meshStandardMaterial color="#475569" roughness={0.72} />
          </mesh>
        </group>
      ))}

      {/* ==================== 4 GROUND BROAD-GAUGE TRACKS ==================== */}
      {GROUND_TRACK_ZS.map((tz) => (
        <group key={tz}>
          <mesh position={[0, -0.18, tz]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[TRACK_LEN, 3.6]} />
            <meshStandardMaterial
              map={ballastTex.map}
              bumpMap={ballastTex.bumpMap}
              bumpScale={0.04}
              roughness={0.92}
            />
          </mesh>
          <mesh geometry={railGeo} position={[0, 0, tz - RAIL_HALF_GAUGE]} castShadow>
            <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.28} />
          </mesh>
          <mesh geometry={railGeo} position={[0, 0, tz + RAIL_HALF_GAUGE]} castShadow>
            <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.28} />
          </mesh>
        </group>
      ))}

      <instancedMesh
        ref={sleepersRef}
        args={[sleeperGeo, undefined, sleeperTransforms.length]}
        receiveShadow
      >
        <meshStandardMaterial color="#8D877F" roughness={0.86} />
      </instancedMesh>

      {/* ==================== PLATFORM 1 & 2 ISLAND (Z: -4.0 to +3.0) ==================== */}
      <group>
        <mesh position={[0, 0.28, -0.5]} castShadow receiveShadow>
          <boxGeometry args={[240, 1.12, 7.0]} />
          <meshStandardMaterial
            map={platformTex.map}
            bumpMap={platformTex.bumpMap}
            bumpScale={0.015}
            roughness={0.78}
          />
        </mesh>
        <mesh position={[0, 0.85, -3.72]}>
          <boxGeometry args={[240, 0.02, 0.36]} />
          <meshStandardMaterial color="#F5B700" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.85, 2.72]}>
          <boxGeometry args={[240, 0.02, 0.36]} />
          <meshStandardMaterial color="#F5B700" roughness={0.55} />
        </mesh>

        {[-32, 34].map((sx) => (
          <group key={sx} position={[sx, 0.84, -0.5]}>
            {[-7, 7].map((px) => (
              <group key={px} position={[px, 0, 0]}>
                <mesh position={[0, 1.9, -0.65]} rotation={[-0.28, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.1, 0.12, 3.9, 8]} />
                  <meshStandardMaterial color="#B8C2CC" metalness={0.6} roughness={0.35} />
                </mesh>
                <mesh position={[0, 1.9, 0.65]} rotation={[0.28, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.1, 0.12, 3.9, 8]} />
                  <meshStandardMaterial color="#B8C2CC" metalness={0.6} roughness={0.35} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 3.78, 0]} castShadow>
              <boxGeometry args={[20, 0.14, 5.6]} />
              <meshStandardMaterial color="#F1F5F9" roughness={0.45} metalness={0.2} />
            </mesh>
            {[-4.5, 4.5].map((bx) => (
              <group key={bx} position={[bx, 0, 0]}>
                {/* Slatted wooden bench with dark metal legs & armrests */}
                <mesh position={[0, 0.34, 0]} castShadow>
                  <boxGeometry args={[2.4, 0.1, 0.68]} />
                  <meshStandardMaterial color="#8B5A3C" roughness={0.72} />
                </mesh>
                <mesh position={[0, 0.62, -0.28]} castShadow>
                  <boxGeometry args={[2.4, 0.36, 0.08]} />
                  <meshStandardMaterial color="#8B5A3C" roughness={0.72} />
                </mesh>
                {[-1.05, 1.05].map((lx) => (
                  <mesh key={`bl-${lx}`} position={[lx, 0.24, 0]} castShadow>
                    <boxGeometry args={[0.1, 0.48, 0.66]} />
                    <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
                  </mesh>
                ))}
              </group>
            ))}
            {/* Stainless-steel trash bin & drinking water cooler */}
            <mesh position={[-8.2, 0.42, 0.6]} castShadow>
              <cylinderGeometry args={[0.22, 0.2, 0.84, 10]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.85} roughness={0.25} />
            </mesh>
            <mesh position={[8.2, 0.55, 0.5]} castShadow>
              <boxGeometry args={[0.9, 1.1, 0.65]} />
              <meshStandardMaterial color="#94A3B8" metalness={0.75} roughness={0.3} />
            </mesh>
          </group>
        ))}

        {[-44, 24].map((bx) => (
          <group key={bx} position={[bx, 0.84, -0.5]}>
            <mesh position={[0, 1.5, 0]} castShadow>
              <cylinderGeometry args={[0.08, 0.08, 3.0, 8]} />
              <meshStandardMaterial color="#64748B" metalness={0.7} />
            </mesh>
            <mesh position={[0, 2.75, -0.8]}>
              <boxGeometry args={[0.18, 0.65, 1.25]} />
              <meshStandardMaterial map={board10Tex} roughness={0.35} />
            </mesh>
            <mesh position={[0, 2.75, 0.8]}>
              <boxGeometry args={[0.18, 0.65, 1.25]} />
              <meshStandardMaterial map={board12Tex} roughness={0.35} />
            </mesh>
          </group>
        ))}
      </group>

      {/* ==================== PLATFORM 3 EAST SIDE (Z: +12.2 to +19.0) ==================== */}
      <group>
        <mesh position={[0, 0.28, 15.6]} castShadow receiveShadow>
          <boxGeometry args={[240, 1.12, 6.8]} />
          <meshStandardMaterial
            map={platformTex.map}
            bumpMap={platformTex.bumpMap}
            bumpScale={0.015}
            roughness={0.78}
          />
        </mesh>
        <mesh position={[0, 0.85, 12.48]}>
          <boxGeometry args={[240, 0.02, 0.36]} />
          <meshStandardMaterial color="#F5B700" roughness={0.55} />
        </mesh>
        {/* Low boundary railings separating PF 3 from road */}
        <mesh position={[0, 1.28, 18.85]} castShadow>
          <boxGeometry args={[240, 0.1, 0.1]} />
          <meshStandardMaterial color="#94A3B8" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.98, 18.85]}>
          <boxGeometry args={[240, 0.08, 0.08]} />
          <meshStandardMaterial color="#94A3B8" metalness={0.7} roughness={0.3} />
        </mesh>
        {[-32, 34].map((sx) => (
          <group key={sx} position={[sx, 0.84, 15.6]}>
            {[-7, 7].map((px) => (
              <mesh key={px} position={[px, 1.85, 0]} castShadow>
                <cylinderGeometry args={[0.12, 0.12, 3.7, 8]} />
                <meshStandardMaterial color="#B8C2CC" metalness={0.6} />
              </mesh>
            ))}
            <mesh position={[0, 3.75, 0]} castShadow>
              <boxGeometry args={[19, 0.14, 5.2]} />
              <meshStandardMaterial color="#F1F5F9" roughness={0.45} />
            </mesh>
            {[-4, 4].map((bx) => (
              <mesh key={bx} position={[bx, 0.28, 0]} castShadow>
                <boxGeometry args={[2.4, 0.48, 0.72]} />
                <meshStandardMaterial color="#8B5A3C" roughness={0.75} />
              </mesh>
            ))}
          </group>
        ))}
        {[40].map((bx) => (
          <group key={bx} position={[bx, 0.84, 15.6]}>
            <mesh position={[0, 1.5, 0]} castShadow>
              <cylinderGeometry args={[0.08, 0.08, 3.0, 8]} />
              <meshStandardMaterial color="#64748B" metalness={0.7} />
            </mesh>
            <mesh position={[0, 2.75, -0.8]}>
              <boxGeometry args={[0.18, 0.65, 1.25]} />
              <meshStandardMaterial map={board10Tex} roughness={0.35} />
            </mesh>
            <mesh position={[0, 2.75, 0.8]}>
              <boxGeometry args={[0.18, 0.65, 1.25]} />
              <meshStandardMaterial map={board12Tex} roughness={0.35} />
            </mesh>
          </group>
        ))}
      </group>

        {/* ==================== ELEVATED CONCRETE VIADUCT (Y = 11.2m, -550..+44 straight, then turning into City) ==================== */}
      <group>
        {[
          -546, -520, -494, -468, -442, -416, -390, -364, -338, -312, -286, -260, -234, -208, -182, -156, -130, -104, -78, -52, -26, 0, 26, 44,
        ].map((px) => (
          <mesh
            key={px}
            geometry={pierGeo}
            position={[px, 0, VIADUCT_Z]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#D8C7B0" roughness={0.82} />
          </mesh>
        ))}
        {/* Straight viaduct section (-550 to +44, len=594, center=-253) */}
        <mesh position={[-253, VIADUCT_Y - 0.55, VIADUCT_Z]} castShadow receiveShadow>
          <boxGeometry args={[594, 1.1, 5.2]} />
          <meshStandardMaterial color="#D8C7B0" roughness={0.8} />
        </mesh>
        <mesh position={[-253, VIADUCT_Y - 1.12, VIADUCT_Z]}>
          <boxGeometry args={[594, 0.08, 4.4]} />
          <meshStandardMaterial color="#807D76" roughness={0.9} />
        </mesh>
        {[-2.48, 2.48].map((pz, idx) => (
          <mesh key={idx} position={[-253, VIADUCT_Y + 0.45, VIADUCT_Z + pz]} castShadow>
            <boxGeometry args={[594, 0.9, 0.24]} />
            <meshStandardMaterial color="#D8C7B0" roughness={0.78} />
          </mesh>
        ))}
        <mesh geometry={railGeo} position={[-506, VIADUCT_Y, VIADUCT_Z - 0.78]} castShadow>
          <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.28} />
        </mesh>
        <mesh geometry={railGeo} position={[-506, VIADUCT_Y, VIADUCT_Z + 0.78]} castShadow>
          <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.28} />
        </mesh>

        {/* Curved viaduct extension turning into the Indian City Skyline (+44 -> +158, Z: -14.2 -> -124) */}
        {turnPiers.map((tp, idx) => (
          <mesh
            key={`tp-${idx}`}
            geometry={pierGeo}
            position={[tp.x, 0, tp.z]}
            rotation={[0, tp.yaw, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#D8C7B0" roughness={0.82} />
          </mesh>
        ))}
        <mesh geometry={turnDeckGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#D8C7B0" roughness={0.8} />
        </mesh>
        <mesh geometry={turnParapetLGeo} castShadow>
          <meshStandardMaterial color="#D8C7B0" roughness={0.78} />
        </mesh>
        <mesh geometry={turnParapetRGeo} castShadow>
          <meshStandardMaterial color="#D8C7B0" roughness={0.78} />
        </mesh>
        <mesh geometry={turnRailLGeo}>
          <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.28} />
        </mesh>
        <mesh geometry={turnRailRGeo}>
          <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.28} />
        </mesh>
        <Line points={turnOhePoints} color="#475569" lineWidth={1.1} />

        {/* Adjacent Urban Metro Interchange Terminal along the curved viaduct */}
        <group
          position={[turnTerminal.x, 0, turnTerminal.z]}
          rotation={[0, turnTerminal.yaw, 0]}
        >
          {/* Ground plaza & glazed concourse core */}
          <mesh position={[0, -0.2, 2.2]} receiveShadow>
            <boxGeometry args={[28, 0.2, 14]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.85} />
          </mesh>
          <mesh position={[0, 5.4, 3.4]} castShadow>
            <boxGeometry args={[10, 11.2, 5.2]} />
            <meshPhysicalMaterial
              color="#5A7684"
              transparent
              opacity={0.72}
              roughness={0.14}
              clearcoat={1.0}
            />
          </mesh>
          {/* Elevated terminal platform & yellow tactile edge */}
          <mesh position={[0, VIADUCT_Y - 0.12, 3.8]} castShadow receiveShadow>
            <boxGeometry args={[26, 0.36, 3.2]} />
            <meshStandardMaterial color="#64748B" roughness={0.72} />
          </mesh>
          <mesh position={[0, VIADUCT_Y + 0.08, 2.35]}>
            <boxGeometry args={[26, 0.02, 0.3]} />
            <meshStandardMaterial color="#F5B700" roughness={0.55} />
          </mesh>
          {/* Terminal canopy roof + fascia + warm LED */}
          <mesh position={[0, VIADUCT_Y + 4.4, 2.0]} castShadow>
            <boxGeometry args={[27, 0.26, 7.8]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.75} roughness={0.28} />
          </mesh>
          <mesh position={[0, VIADUCT_Y + 4.22, 2.0]}>
            <boxGeometry args={[25, 0.08, 0.3]} />
            <meshStandardMaterial
              color="#FEF3C7"
              emissive="#FEF3C7"
              emissiveIntensity={1.6}
            />
          </mesh>
        </group>

        {/* ==================== ELEVATED INDIAN METRO STATION (Y = 11.2m) ==================== */}
        <group>
          {/* Elevated metro platform deck (dark-grey granite tile tone) */}
          <mesh position={[2, VIADUCT_Y - 0.12, -9.9]} castShadow receiveShadow>
            <boxGeometry args={[48, 0.36, 3.4]} />
            <meshStandardMaterial color="#64748B" roughness={0.7} metalness={0.12} />
          </mesh>
          {/* Yellow tactile safety strip */}
          <mesh position={[2, VIADUCT_Y + 0.08, -11.4]}>
            <boxGeometry args={[48, 0.02, 0.32]} />
            <meshStandardMaterial color="#F5B700" roughness={0.5} />
          </mesh>

          {/* Integrated Platform Screen Doors (bottom kick-rail + top header beam + mullions + safety decals + LEDs) */}
          <mesh position={[2, VIADUCT_Y + 0.12, -11.45]} castShadow>
            <boxGeometry args={[45.5, 0.14, 0.16]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.8} roughness={0.28} />
          </mesh>
          <mesh position={[2, VIADUCT_Y + 1.44, -11.45]} castShadow>
            <boxGeometry args={[45.5, 0.14, 0.18]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.8} roughness={0.28} />
          </mesh>
          <mesh position={[2, VIADUCT_Y + 0.72, -11.41]}>
            <boxGeometry args={[45.2, 0.06, 0.02]} />
            <meshStandardMaterial color={fallbackActive ? "#F59E0B" : "#0EA5B7"} />
          </mesh>
          <instancedMesh ref={psdRef} args={[psdGlassGeo, undefined, psdXs.length]}>
            <meshPhysicalMaterial
              color="#BAE6FD"
              transparent
              opacity={0.46}
              roughness={0.1}
              clearcoat={1.0}
            />
          </instancedMesh>
          {psdXs.map((px) => (
            <group key={`psd-m-${px}`} position={[px, VIADUCT_Y, -11.45]}>
              <mesh position={[1.44, 0.78, 0]}>
                <boxGeometry args={[0.08, 1.38, 0.14]} />
                <meshStandardMaterial color="#94A3B8" metalness={0.8} roughness={0.3} />
              </mesh>
              <mesh position={[0, 1.54, 0.05]}>
                <boxGeometry args={[0.24, 0.06, 0.06]} />
                <meshStandardMaterial
                  color={fallbackActive ? "#F59E0B" : "#10B981"}
                  emissive={fallbackActive ? "#F59E0B" : "#10B981"}
                  emissiveIntensity={2.0}
                />
              </mesh>
            </group>
          ))}

          {/* Sleek cantilevered metro benches, PIDS LED display & route map totem */}
          {[-10, 14].map((bx) => (
            <mesh key={`mb-${bx}`} position={[bx, VIADUCT_Y + 0.34, -9.0]} castShadow>
              <boxGeometry args={[2.6, 0.44, 0.65]} />
              <meshStandardMaterial color="#0E7490" metalness={0.35} roughness={0.45} />
            </mesh>
          ))}
          <mesh position={[2, VIADUCT_Y + 2.8, -10.0]} castShadow>
            <boxGeometry args={[4.2, 0.9, 0.24]} />
            <meshStandardMaterial map={pidsTex} roughness={0.3} />
          </mesh>
          <mesh position={[-15, VIADUCT_Y + 1.2, -9.2]} castShadow>
            <boxGeometry args={[0.9, 2.2, 0.18]} />
            <meshStandardMaterial color="#1E293B" roughness={0.4} />
          </mesh>

          {/* Curved Ribbed Polycarbonate Canopy + Structural Arch Ribs every 6m aligned to VIADUCT_Z */}
          {[-19, -13, -7, -1, 5, 11, 17, 23].map((rx) => (
            <group key={rx} position={[rx, VIADUCT_Y, VIADUCT_Z + 2.4]}>
              <mesh position={[0, 2.55, 3.3]} castShadow>
                <boxGeometry args={[0.28, 5.1, 0.28]} />
                <meshStandardMaterial color="#94A3B8" metalness={0.78} roughness={0.28} />
              </mesh>
              <mesh geometry={metroRibGeo} castShadow>
                <meshStandardMaterial color="#CBD5E1" metalness={0.8} roughness={0.26} />
              </mesh>
            </group>
          ))}
          <mesh geometry={metroCanopyGeo} position={[0, VIADUCT_Y, VIADUCT_Z + 2.4]} castShadow>
            <meshPhysicalMaterial
              color="#E0F2FE"
              transparent
              opacity={0.55}
              roughness={0.14}
              clearcoat={0.9}
            />
          </mesh>
          {/* Brushed-silver aluminum fascia beams wrapping both canopy edges */}
          <mesh position={[2, VIADUCT_Y + 5.04, VIADUCT_Z + 2.4 - 3.7]} castShadow>
            <boxGeometry args={[49.2, 0.28, 0.2]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.82} roughness={0.24} />
          </mesh>
          <mesh position={[2, VIADUCT_Y + 5.18, VIADUCT_Z + 2.4 + 3.7]} castShadow>
            <boxGeometry args={[49.2, 0.28, 0.2]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.82} roughness={0.24} />
          </mesh>
          {/* Warm recessed LED strip tubes (#FEF3C7, emissive) */}
          <mesh position={[2, VIADUCT_Y + 6.42, VIADUCT_Z + 2.4]}>
            <boxGeometry args={[46, 0.1, 0.34]} />
            <meshStandardMaterial
              color="#FEF3C7"
              emissive="#FEF3C7"
              emissiveIntensity={1.8}
            />
          </mesh>
          {/* Mounted METRO • CONCOURSE • LINE 2 fascia sign with steel brackets */}
          <group position={[2, VIADUCT_Y + 5.05, VIADUCT_Z + 6.28]}>
            <mesh position={[-5.2, 0.25, -0.15]}>
              <boxGeometry args={[0.16, 0.45, 0.3]} />
              <meshStandardMaterial color="#64748B" metalness={0.8} />
            </mesh>
            <mesh position={[5.2, 0.25, -0.15]}>
              <boxGeometry args={[0.16, 0.45, 0.3]} />
              <meshStandardMaterial color="#64748B" metalness={0.8} />
            </mesh>
            <mesh>
              <boxGeometry args={[12.8, 1.24, 0.22]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.75} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0, 0.04]}>
              <boxGeometry args={[12.4, 1.06, 0.18]} />
              <meshStandardMaterial
                map={metroSignTex}
                emissive="#0EA5B7"
                emissiveIntensity={0.25}
                roughness={0.28}
              />
            </mesh>
          </group>
        </group>
      </group>

      {/* ==================== ELEVATED STATION CONCOURSE (Z: -10.2 to +18.0 — 1.4m CLEAR OF VIADUCT) ==================== */}
      <group>
        {/* Main concourse deck (Y = 6.5m, Z = -10.2 to +18.0, center Z = 3.9, depth = 28.2) */}
        <mesh position={[3, 6.5, 3.9]} castShadow receiveShadow>
          <boxGeometry args={[22, 0.45, 28.2]} />
          <meshStandardMaterial color="#D8C7B0" roughness={0.78} />
        </mesh>

        {/* Concrete/steel H-columns dropping straight from concourse deck onto PF 1&2 and PF 3 */}
        {[-7, 13].map((cx) =>
          [-3.4, 2.4, 13.0, 17.8].map((cz) => (
            <mesh
              key={`col-${cx}-${cz}`}
              position={[cx, 3.67, cz]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.42, 5.66, 0.42]} />
              <meshStandardMaterial color="#94A3B8" metalness={0.55} roughness={0.4} />
            </mesh>
          ))
        )}

        {/* Glazed concourse curtain-wall hall */}
        <mesh position={[3, 9.3, 3.9]} castShadow>
          <boxGeometry args={[20.5, 5.2, 26.8]} />
          <meshPhysicalMaterial
            color="#5A7684"
            transparent
            opacity={0.7}
            roughness={0.12}
            metalness={0.15}
            clearcoat={1.0}
          />
        </mesh>

        {/* Evenly spaced vertical & horizontal silver aluminum mullions */}
        {[-7.25, -2.15, 3.0, 8.15, 13.25].map((mx) =>
          [-9.5, 17.3].map((mz) => (
            <mesh key={`vm-${mx}-${mz}`} position={[mx, 9.3, mz]} castShadow>
              <boxGeometry args={[0.18, 5.3, 0.18]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.75} roughness={0.28} />
            </mesh>
          ))
        )}
        {[-7.4, -2.0, 3.4, 8.8, 14.2].map((mz) =>
          [-7.3, 13.3].map((mx) => (
            <mesh key={`sm-${mx}-${mz}`} position={[mx, 9.3, mz]} castShadow>
              <boxGeometry args={[0.18, 5.3, 0.18]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.75} roughness={0.28} />
            </mesh>
          ))
        )}
        {[8.0, 9.8, 11.4].map((my) => (
          <mesh key={`hm-${my}`} position={[3, my, 17.32]}>
            <boxGeometry args={[20.7, 0.12, 0.14]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.75} roughness={0.28} />
          </mesh>
        ))}

        {/* Warm subtle interior ceiling light strips */}
        {[-4, 3, 10].map((lx) => (
          <mesh key={`cl-${lx}`} position={[lx, 11.7, 3.9]}>
            <boxGeometry args={[1.1, 0.08, 24.5]} />
            <meshBasicMaterial color="#FDE68A" />
          </mesh>
        ))}

        {/* Two-tier sloped/cantilevered roof overhang (dark soffit + fascia trim + upper clerestory) */}
        <mesh position={[3, 11.98, 3.9]} castShadow>
          <boxGeometry args={[24.4, 0.18, 30.8]} />
          <meshStandardMaterial color="#334155" roughness={0.65} />
        </mesh>
        <mesh position={[3, 12.22, 3.9]} rotation={[0, 0, -0.035]} castShadow>
          <boxGeometry args={[24.8, 0.34, 31.2]} />
          <meshStandardMaterial color="#8F99A3" roughness={0.4} metalness={0.55} />
        </mesh>
        <mesh position={[3, 13.05, 3.9]} castShadow>
          <boxGeometry args={[13.5, 0.9, 22.0]} />
          <meshPhysicalMaterial
            color="#5A7684"
            transparent
            opacity={0.75}
            roughness={0.12}
            clearcoat={1.0}
          />
        </mesh>
        <mesh position={[3, 13.62, 3.9]} rotation={[0, 0, -0.035]} castShadow>
          <boxGeometry args={[15.5, 0.28, 24.0]} />
          <meshStandardMaterial color="#B8C2CC" roughness={0.38} metalness={0.6} />
        </mesh>

        {/* Glass Elevator & Staircase Core Tower on Platform 3 side */}
        <group position={[3, 0, 16.5]}>
          <mesh position={[0, 6.0, 0]} castShadow>
            <boxGeometry args={[6.4, 12.0, 4.6]} />
            <meshPhysicalMaterial
              color="#5A7684"
              transparent
              opacity={0.68}
              roughness={0.12}
              clearcoat={1.0}
            />
          </mesh>
          <mesh position={[0, 12.15, 0]} castShadow>
            <boxGeometry args={[7.2, 0.4, 5.2]} />
            <meshStandardMaterial color="#8F99A3" roughness={0.4} metalness={0.5} />
          </mesh>
          {fallbackActive && (
            <mesh position={[0, 6.2, 2.34]}>
              <boxGeometry args={[5.6, 10.6, 0.08]} />
              <meshStandardMaterial
                color="#F59E0B"
                emissive="#F59E0B"
                emissiveIntensity={0.8}
                transparent
                opacity={0.55}
              />
            </mesh>
          )}
        </group>

        {/* Stepped Staircases with Mid-Landings & Chrome Handrails */}
        <SteppedStairWithLanding
          xStart={-17}
          xEnd={-7.5}
          z={-0.5}
          yBottom={0.84}
          yTop={6.5}
          amberHighlight={false}
        />
        <SteppedStairWithLanding
          xStart={23}
          xEnd={13.5}
          z={15.6}
          yBottom={0.84}
          yTop={6.5}
          amberHighlight={fallbackActive}
        />

        {/* Upper Viaduct Skybridge connecting Concourse (Z=-10.2, Y=6.5) -> Viaduct boarding apron (Z=-11.6, Y=11.2) */}
        <mesh position={[3, 11.0, -10.8]} castShadow receiveShadow>
          <boxGeometry args={[6.2, 0.35, 2.0]} />
          <meshStandardMaterial
            color={fallbackActive ? "#FDE68A" : "#D8C7B0"}
            roughness={0.7}
          />
        </mesh>
        <SteppedStairWithLanding
          xStart={-5}
          xEnd={1.5}
          z={-10.8}
          yBottom={6.5}
          yTop={VIADUCT_Y}
          amberHighlight={fallbackActive}
        />
      </group>

      {/* ==================== PORTAL OHE GANTRIES & WIRES ==================== */}
      <instancedMesh
        ref={mastsRef}
        args={[mastGeo, undefined, mastPositions.length]}
        castShadow
      >
        <meshStandardMaterial color="#94A3B8" metalness={0.78} roughness={0.32} />
      </instancedMesh>

      {portalXs.map((px) => (
        <group key={px} position={[px, 6.4, -0.5]}>
          <mesh castShadow>
            <boxGeometry args={[0.26, 0.32, 24.4]} />
            <meshStandardMaterial color="#94A3B8" metalness={0.78} roughness={0.32} />
          </mesh>
          {GROUND_TRACK_ZS.map((tz) => (
            <mesh
              key={tz}
              geometry={insulatorGeo}
              position={[0, -0.45, tz + 0.5]}
              rotation={[Math.PI, 0, 0]}
            >
              <meshStandardMaterial color="#78350F" roughness={0.3} />
            </mesh>
          ))}
        </group>
      ))}

      {oheWires.map((w, idx) => (
        <group key={idx}>
          <Line points={w.contact} color="#475569" lineWidth={1.1} />
          <Line points={w.catenary} color="#64748B" lineWidth={0.85} />
        </group>
      ))}

      {/* ==================== 3-ASPECT COLOR-LIGHT SIGNALS ==================== */}
      <ColorLightSignal position={[36, 0, -12.6]} aspect={signal1Aspect} />
      <ColorLightSignal position={[36, 0, 3.6]} aspect={signal2Aspect} />
      <ColorLightSignal position={[36, VIADUCT_Y, VIADUCT_Z - 2.3]} aspect={signal3Aspect} />
    </group>
  );
};
