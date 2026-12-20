import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  ConsistVariant,
  createLhbCorrugatedTextures,
  createWap7LiveryTextures,
} from "./railTextures";

export interface IndianRailConsistProps {
  variant: ConsistVariant;
  trainNo: string;
  coachCode?: string;
  speedMsRef: React.MutableRefObject<number>;
  doorsOpen?: boolean;
  headlightOn?: boolean;
}

const WHEEL_RADIUS = 0.545;
const RAIL_HALF_GAUGE = 0.875;
const LOCO_LEN = 20.5;
const COACH_LEN = 23.5;
const COUPLER_GAP = 0.75;

function createWap7BodyGeometry(): THREE.ExtrudeGeometry {
  const half = LOCO_LEN / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half + 0.35, 1.05);
  shape.lineTo(half - 0.35, 1.05);
  shape.lineTo(half, 1.35);
  shape.lineTo(half, 2.15);
  shape.lineTo(half - 1.15, 3.85);
  shape.quadraticCurveTo(half - 1.45, 4.18, half - 2.1, 4.18);
  shape.lineTo(-half + 2.1, 4.18);
  shape.quadraticCurveTo(-half + 1.45, 4.18, -half + 1.15, 3.85);
  shape.lineTo(-half, 2.15);
  shape.lineTo(-half, 1.35);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 3.06,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -1.53);

  // Normalize planar UVs so the 512x160 WAP-7 livery texture maps 1:1 across X & Y
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      uv.setXY(i, (x + half) / LOCO_LEN, (y - 1.05) / 3.13);
    }
    uv.needsUpdate = true;
  }

  geo.computeVertexNormals();
  return geo;
}

function createFlangedWheelGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.12, -0.075),
    new THREE.Vector2(0.42, -0.075),
    new THREE.Vector2(0.44, -0.05),
    new THREE.Vector2(0.545, -0.05),
    new THREE.Vector2(0.545, 0.045),
    new THREE.Vector2(0.595, 0.06),
    new THREE.Vector2(0.595, 0.075),
    new THREE.Vector2(0.42, 0.075),
    new THREE.Vector2(0.12, 0.075),
  ];
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createCeramicInsulatorGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.05, 0),
    new THREE.Vector2(0.085, 0.03),
    new THREE.Vector2(0.045, 0.06),
    new THREE.Vector2(0.085, 0.09),
    new THREE.Vector2(0.045, 0.12),
    new THREE.Vector2(0.085, 0.15),
    new THREE.Vector2(0.045, 0.18),
    new THREE.Vector2(0.06, 0.22),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

interface PantographProps {
  xOffset: number;
  raised: boolean;
  insulatorGeo: THREE.LatheGeometry;
}

const Pantograph: React.FC<PantographProps> = ({
  xOffset,
  raised,
  insulatorGeo,
}) => {
  const baseHeight = 4.24;
  const targetHeight = raised ? 5.48 : 4.55;
  const span = targetHeight - baseHeight - 0.24;
  const lowerAngle = raised ? 0.58 : 0.16;

  return (
    <group position={[xOffset, baseHeight, 0]}>
      {[
        [-0.55, -0.45],
        [-0.55, 0.45],
        [0.55, 0],
      ].map(([ix, iz], idx) => (
        <mesh
          key={idx}
          geometry={insulatorGeo}
          position={[ix, 0, iz]}
          castShadow
        >
          <meshStandardMaterial color="#78350F" roughness={0.28} metalness={0.1} />
        </mesh>
      ))}
      <mesh position={[0, 0.22, 0]} castShadow>
        <boxGeometry args={[1.3, 0.06, 1.0]} />
        <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh
        position={[-0.15, 0.24 + span * 0.28, 0]}
        rotation={[0, 0, -lowerAngle]}
        castShadow
      >
        <boxGeometry args={[0.95, 0.045, 0.06]} />
        <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.25} />
      </mesh>
      <mesh
        position={[-0.08, 0.24 + span * 0.72, 0]}
        rotation={[0, 0, lowerAngle * 0.95]}
        castShadow
      >
        <boxGeometry args={[0.95, 0.04, 0.05]} />
        <meshStandardMaterial color="#CBD5E1" metalness={0.85} roughness={0.25} />
      </mesh>
      <mesh position={[0.1, targetHeight - baseHeight, 0]} castShadow>
        <boxGeometry args={[0.18, 0.035, 1.38]} />
        <meshStandardMaterial color="#334155" metalness={0.9} roughness={0.2} />
      </mesh>
    </group>
  );
};

export const IndianRailConsist: React.FC<IndianRailConsistProps> = ({
  variant,
  trainNo,
  coachCode = "B1",
  speedMsRef,
  doorsOpen = false,
  headlightOn = true,
}) => {
  const wheelsRef = useRef<THREE.InstancedMesh>(null);
  const wheelAngleRef = useRef(0);
  const doorSlideRefs = useRef<Array<THREE.Mesh | null>>([]);
  const doorOffsetRef = useRef(0);

  const wap7Geo = useMemo(() => createWap7BodyGeometry(), []);
  const wheelGeo = useMemo(() => createFlangedWheelGeometry(), []);
  const insulatorGeo = useMemo(() => createCeramicInsulatorGeometry(), []);

  const wap7Tex = useMemo(
    () => createWap7LiveryTextures(variant, trainNo),
    [variant, trainNo]
  );
  const lhbTex = useMemo(
    () => createLhbCorrugatedTextures(variant, `${trainNo} • ${coachCode}`),
    [variant, trainNo, coachCode]
  );

  useEffect(() => {
    return () => {
      wap7Geo.dispose();
      wheelGeo.dispose();
      insulatorGeo.dispose();
      wap7Tex.map.dispose();
      wap7Tex.bumpMap.dispose();
      lhbTex.map.dispose();
      lhbTex.bumpMap.dispose();
    };
  }, [wap7Geo, wheelGeo, insulatorGeo, wap7Tex, lhbTex]);

  const wheelPositions = useMemo(() => {
    const positions: Array<[number, number]> = [];
    const locoCenter = -LOCO_LEN / 2;
    for (const bogieX of [-5.6, 5.6]) {
      for (const axle of [-1.85, 0, 1.85]) {
        const wx = locoCenter + bogieX + axle;
        positions.push([wx, -RAIL_HALF_GAUGE], [wx, RAIL_HALF_GAUGE]);
      }
    }
    for (let c = 0; c < 3; c++) {
      const coachCenter =
        -(LOCO_LEN + COUPLER_GAP + COACH_LEN / 2 + c * (COACH_LEN + COUPLER_GAP));
      for (const bogieX of [-7.45, 7.45]) {
        for (const axle of [-1.28, 1.28]) {
          const wx = coachCenter + bogieX + axle;
          positions.push([wx, -RAIL_HALF_GAUGE], [wx, RAIL_HALF_GAUGE]);
        }
      }
    }
    return positions;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const v = speedMsRef.current;
    if (Math.abs(v) > 0.001) {
      wheelAngleRef.current -= (v / WHEEL_RADIUS) * dt;
    }

    if (wheelsRef.current) {
      const rotZ = wheelAngleRef.current;
      for (let i = 0; i < wheelPositions.length; i++) {
        const [wx, wz] = wheelPositions[i];
        dummy.position.set(wx, WHEEL_RADIUS, wz);
        dummy.rotation.set(0, 0, rotZ);
        dummy.updateMatrix();
        wheelsRef.current.setMatrixAt(i, dummy.matrix);
      }
      wheelsRef.current.instanceMatrix.needsUpdate = true;
    }

    const targetDoor = doorsOpen ? 0.85 : 0;
    doorOffsetRef.current +=
      (targetDoor - doorOffsetRef.current) * Math.min(1, dt * 6);
    for (let i = 0; i < doorSlideRefs.current.length; i++) {
      const mesh = doorSlideRefs.current[i];
      if (mesh) {
        mesh.position.x =
          mesh.userData.baseX + doorOffsetRef.current * mesh.userData.dir;
      }
    }
  });

  const locoCenter = -LOCO_LEN / 2;

  return (
    <group>
      {/* Instanced Flanged Steel Wheels */}
      <instancedMesh
        ref={wheelsRef}
        args={[wheelGeo, undefined, wheelPositions.length]}
        castShadow
      >
        <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.28} />
      </instancedMesh>

      {/* ==================== WAP-7 ELECTRIC LOCOMOTIVE ==================== */}
      <group position={[locoCenter, 0, 0]}>
        <mesh geometry={wap7Geo} castShadow receiveShadow>
          <meshStandardMaterial
            map={wap7Tex.map}
            bumpMap={wap7Tex.bumpMap}
            bumpScale={0.015}
            roughness={0.36}
            metalness={0.24}
          />
        </mesh>

        {/* Dark Charcoal Roof Cap & Underframe (#2A2D34) */}
        <mesh position={[0, 4.18, 0]} castShadow>
          <boxGeometry args={[LOCO_LEN - 4.4, 0.1, 2.75]} />
          <meshStandardMaterial color="#2A2D34" roughness={0.55} metalness={0.35} />
        </mesh>
        <mesh position={[0, 0.96, 0]} castShadow receiveShadow>
          <boxGeometry args={[LOCO_LEN - 0.8, 0.28, 2.75]} />
          <meshStandardMaterial color="#2A2D34" roughness={0.65} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0.62, 0]} castShadow>
          <boxGeometry args={[4.4, 0.56, 2.3]} />
          <meshStandardMaterial color="#1B1E24" roughness={0.6} metalness={0.5} />
        </mesh>

        {/* Co-Co Bogie frames */}
        {[-5.6, 5.6].map((bx, idx) => (
          <mesh key={idx} position={[bx, 0.62, 0]} castShadow>
            <boxGeometry args={[4.8, 0.34, 2.15]} />
            <meshStandardMaterial color="#2A2D34" roughness={0.55} metalness={0.55} />
          </mesh>
        ))}

        {/* Front & Rear Sloped Windshields (MeshPhysicalMaterial clearcoat: 1.0) */}
        {[1, -1].map((dir) => (
          <group
            key={dir}
            position={[dir * (LOCO_LEN / 2 - 0.64), 3.04, 0]}
            rotation={[0, 0, dir * -0.58]}
          >
            <mesh position={[0, 0, -0.58]}>
              <boxGeometry args={[0.05, 0.86, 0.96]} />
              <meshPhysicalMaterial
                color="#0B192C"
                roughness={0.08}
                metalness={0.1}
                clearcoat={1.0}
                clearcoatRoughness={0.05}
                reflectivity={0.95}
              />
            </mesh>
            <mesh position={[0, 0, 0.58]}>
              <boxGeometry args={[0.05, 0.86, 0.96]} />
              <meshPhysicalMaterial
                color="#0B192C"
                roughness={0.08}
                metalness={0.1}
                clearcoat={1.0}
                clearcoatRoughness={0.05}
                reflectivity={0.95}
              />
            </mesh>
            <mesh position={[dir * 0.04, -0.1, -0.58]} rotation={[0.35, 0, 0]}>
              <boxGeometry args={[0.02, 0.52, 0.03]} />
              <meshStandardMaterial color="#0F172A" />
            </mesh>
            <mesh position={[dir * 0.04, -0.1, 0.58]} rotation={[-0.35, 0, 0]}>
              <boxGeometry args={[0.02, 0.52, 0.03]} />
              <meshStandardMaterial color="#0F172A" />
            </mesh>
          </group>
        ))}

        {/* Front Headlight Cluster + Fog Beam */}
        <group position={[LOCO_LEN / 2 + 0.02, 2.02, 0]}>
          {[-0.65, 0.65].map((mz, idx) => (
            <mesh key={idx} position={[-0.08, -0.15, mz]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.13, 0.13, 0.08, 12]} />
              <meshStandardMaterial
                color={headlightOn ? "#FEF9C3" : "#475569"}
                emissive={headlightOn ? "#FDE047" : "#000000"}
                emissiveIntensity={headlightOn ? 2.2 : 0}
              />
            </mesh>
          ))}
          <mesh position={[-1.08, 1.82, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.16, 0.16, 0.1, 14]} />
            <meshStandardMaterial
              color={headlightOn ? "#FEF08A" : "#334155"}
              emissive={headlightOn ? "#FACC15" : "#000000"}
              emissiveIntensity={headlightOn ? 2.6 : 0}
            />
          </mesh>
          {headlightOn && (
            <mesh position={[6.2, -0.45, 0]} rotation={[0, 0, -Math.PI / 2 + 0.06]}>
              <coneGeometry args={[2.1, 12.2, 20, 1, true]} />
              <meshBasicMaterial
                color="#FEF08A"
                transparent
                opacity={0.14}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
        </group>

        {/* Front 6-bar Cowcatcher, Buffers, CBC Coupler & Brake Hoses */}
        <group position={[LOCO_LEN / 2 - 0.1, 0.68, 0]}>
          <mesh position={[0.25, -0.18, 0]} rotation={[0, 0, -0.35]} castShadow>
            <boxGeometry args={[0.45, 0.52, 2.55]} />
            <meshStandardMaterial color="#2A2D34" roughness={0.6} metalness={0.5} />
          </mesh>
          {[-0.95, -0.57, -0.19, 0.19, 0.57, 0.95].map((bz, idx) => (
            <mesh key={idx} position={[0.45, -0.18, bz]} rotation={[0, 0, -0.35]}>
              <boxGeometry args={[0.08, 0.54, 0.06]} />
              <meshStandardMaterial color="#C0392B" roughness={0.45} />
            </mesh>
          ))}
          {[-0.97, 0.97].map((bz, idx) => (
            <mesh key={idx} position={[0.32, 0.34, bz]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.14, 0.11, 0.42, 12]} />
              <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.3} />
            </mesh>
          ))}
          <mesh position={[0.42, 0.28, 0]} castShadow>
            <boxGeometry args={[0.52, 0.22, 0.28]} />
            <meshStandardMaterial color="#1E293B" metalness={0.85} roughness={0.3} />
          </mesh>
          {[-0.36, 0.36].map((hz, idx) => (
            <mesh key={idx} position={[0.36, 0.08, hz]} rotation={[0.15, 0, 0.25]}>
              <cylinderGeometry args={[0.03, 0.03, 0.42, 8]} />
              <meshStandardMaterial color="#09090B" roughness={0.9} />
            </mesh>
          ))}
        </group>

        {/* Roof Equipment */}
        <Pantograph xOffset={5.8} raised={false} insulatorGeo={insulatorGeo} />
        <Pantograph xOffset={-5.8} raised={true} insulatorGeo={insulatorGeo} />
        <mesh position={[0, 4.26, 0]} castShadow>
          <boxGeometry args={[4.6, 0.2, 1.9]} />
          <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.38} />
        </mesh>
        {[-0.32, 0.32].map((hz, idx) => (
          <mesh key={idx} position={[7.4, 4.28, hz]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.08, 0.42, 10]} />
            <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.2} />
          </mesh>
        ))}
        <mesh position={[6.8, 4.46, 0]}>
          <cylinderGeometry args={[0.025, 0.035, 0.48, 8]} />
          <meshStandardMaterial color="#0F172A" metalness={0.7} />
        </mesh>
      </group>

      {/* ==================== 3 LHB PASSENGER COACHES ==================== */}
      {[0, 1, 2].map((cIdx) => {
        const coachCenter =
          -(LOCO_LEN + COUPLER_GAP + COACH_LEN / 2 + cIdx * (COACH_LEN + COUPLER_GAP));
        const doorXs = [-COACH_LEN / 2 + 1.5, COACH_LEN / 2 - 1.5];

        return (
          <group key={cIdx} position={[coachCenter, 0, 0]}>
            <mesh position={[COACH_LEN / 2 + COUPLER_GAP / 2, 2.55, 0]} castShadow>
              <boxGeometry args={[COUPLER_GAP + 0.16, 2.45, 1.48]} />
              <meshStandardMaterial color="#1E293B" roughness={0.85} />
            </mesh>

            <mesh position={[0, 2.56, 0]} castShadow receiveShadow>
              <boxGeometry args={[COACH_LEN, 2.94, 3.04]} />
              <meshStandardMaterial
                map={lhbTex.map}
                bumpMap={lhbTex.bumpMap}
                bumpScale={0.025}
                roughness={0.35}
                metalness={0.34}
              />
            </mesh>

            {/* Cream LHB Roofline (#EAECEF) */}
            <mesh
              position={[0, 4.04, 0]}
              rotation={[0, 0, Math.PI / 2]}
              scale={[0.35, 1, 1.52]}
              castShadow
            >
              <cylinderGeometry
                args={[1, 1, COACH_LEN - 0.1, 14, 1, false, 0, Math.PI]}
              />
              <meshStandardMaterial color="#EAECEF" roughness={0.38} metalness={0.35} />
            </mesh>

            {[-7.2, 7.2].map((ax, idx) => (
              <mesh key={idx} position={[ax, 4.26, 0]} castShadow>
                <boxGeometry args={[2.9, 0.24, 1.95]} />
                <meshStandardMaterial color="#94A3B8" roughness={0.42} metalness={0.45} />
              </mesh>
            ))}

            <mesh position={[0, 0.96, 0]} castShadow>
              <boxGeometry args={[COACH_LEN - 0.6, 0.24, 2.7]} />
              <meshStandardMaterial color="#2A2D34" roughness={0.7} />
            </mesh>
            {[-7.45, 7.45].map((bx, idx) => (
              <mesh key={idx} position={[bx, 0.62, 0]} castShadow>
                <boxGeometry args={[3.5, 0.3, 2.1]} />
                <meshStandardMaterial color="#1E293B" roughness={0.55} metalness={0.5} />
              </mesh>
            ))}

            {doorXs.map((dx, dIdx) =>
              [-1.53, 1.53].map((dz, sIdx) => {
                const refIdx = cIdx * 4 + dIdx * 2 + sIdx;
                return (
                  <group key={`${dIdx}-${sIdx}`}>
                    <mesh position={[dx, 2.25, dz * 0.97]}>
                      <planeGeometry args={[0.92, 1.9]} />
                      <meshBasicMaterial color="#FDE68A" side={THREE.DoubleSide} />
                    </mesh>
                    <mesh
                      ref={(el) => {
                        if (el) {
                          el.userData.baseX = dx;
                          el.userData.dir = dx < 0 ? 1 : -1;
                          doorSlideRefs.current[refIdx] = el;
                        }
                      }}
                      position={[dx, 2.25, dz]}
                    >
                      <boxGeometry args={[0.94, 1.96, 0.05]} />
                      <meshStandardMaterial
                        color="#C0392B"
                        roughness={0.35}
                        metalness={0.25}
                      />
                    </mesh>
                  </group>
                );
              })
            )}
          </group>
        );
      })}
    </group>
  );
};
