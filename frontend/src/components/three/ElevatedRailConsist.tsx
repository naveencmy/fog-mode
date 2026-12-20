import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

export interface ElevatedRailConsistProps {
  trainNo: string;
  speedMsRef: React.MutableRefObject<number>;
  fallbackActive?: boolean;
  doorsOpen?: boolean;
}

const WHEEL_RADIUS = 0.44;
const RAIL_HALF_GAUGE = 0.78;
const LEAD_CAR_LEN = 22.0;
const MID_CAR_LEN = 21.0;
const GAP = 0.45;

function createAerodynamicCabGeometry(facePositiveX: boolean): THREE.ExtrudeGeometry {
  const half = LEAD_CAR_LEN / 2;
  const shape = new THREE.Shape();
  if (facePositiveX) {
    shape.moveTo(-half + 0.1, 0.85);
    shape.lineTo(half - 0.5, 0.85);
    shape.quadraticCurveTo(half + 0.55, 0.98, half + 0.4, 1.62);
    shape.quadraticCurveTo(half - 0.55, 3.38, half - 3.6, 3.88);
    shape.lineTo(-half + 0.25, 3.88);
    shape.quadraticCurveTo(-half, 3.88, -half, 3.55);
    shape.lineTo(-half, 0.85);
  } else {
    shape.moveTo(half - 0.1, 0.85);
    shape.lineTo(-half + 0.5, 0.85);
    shape.quadraticCurveTo(-half - 0.55, 0.98, -half - 0.4, 1.62);
    shape.quadraticCurveTo(-half + 0.55, 3.38, -half + 3.6, 3.88);
    shape.lineTo(half - 0.25, 3.88);
    shape.quadraticCurveTo(half, 3.88, half, 3.55);
    shape.lineTo(half, 0.85);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 2.86,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.translate(0, 0, -1.43);
  geo.computeVertexNormals();
  return geo;
}

function createWheelGeo(): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.12, 16);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export const ElevatedRailConsist: React.FC<ElevatedRailConsistProps> = ({
  speedMsRef,
  fallbackActive = false,
  doorsOpen = false,
}) => {
  const wheelsRef = useRef<THREE.InstancedMesh>(null);
  const wheelAngleRef = useRef(0);
  const doorGlowRef = useRef<THREE.MeshBasicMaterial>(null);

  const frontCabGeo = useMemo(() => createAerodynamicCabGeometry(true), []);
  const rearCabGeo = useMemo(() => createAerodynamicCabGeometry(false), []);
  const wheelGeo = useMemo(() => createWheelGeo(), []);

  useEffect(() => {
    return () => {
      frontCabGeo.dispose();
      rearCabGeo.dispose();
      wheelGeo.dispose();
    };
  }, [frontCabGeo, rearCabGeo, wheelGeo]);

  const wheelPositions = useMemo(() => {
    const list: Array<[number, number]> = [];
    const leadCenter = -LEAD_CAR_LEN / 2;
    for (const bx of [-7.0, 6.2]) {
      for (const ax of [-1.1, 1.1]) {
        list.push(
          [leadCenter + bx + ax, -RAIL_HALF_GAUGE],
          [leadCenter + bx + ax, RAIL_HALF_GAUGE]
        );
      }
    }
    for (let c = 0; c < 2; c++) {
      const carCenter = -(
        LEAD_CAR_LEN +
        GAP +
        MID_CAR_LEN / 2 +
        c * (MID_CAR_LEN + GAP)
      );
      for (const bx of [-6.8, 6.8]) {
        for (const ax of [-1.1, 1.1]) {
          list.push(
            [carCenter + bx + ax, -RAIL_HALF_GAUGE],
            [carCenter + bx + ax, RAIL_HALF_GAUGE]
          );
        }
      }
    }
    return list;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const v = speedMsRef.current;
    if (Math.abs(v) > 0.001) {
      wheelAngleRef.current -= (v / WHEEL_RADIUS) * dt;
    }

    if (wheelsRef.current) {
      for (let i = 0; i < wheelPositions.length; i++) {
        const [wx, wz] = wheelPositions[i];
        dummy.position.set(wx, WHEEL_RADIUS, wz);
        dummy.rotation.set(0, 0, wheelAngleRef.current);
        dummy.updateMatrix();
        wheelsRef.current.setMatrixAt(i, dummy.matrix);
      }
      wheelsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (doorGlowRef.current) {
      doorGlowRef.current.opacity = doorsOpen ? 0.9 : 0.2;
    }
  });

  const leadCenter = -LEAD_CAR_LEN / 2;
  const midCenter = -(LEAD_CAR_LEN + GAP + MID_CAR_LEN / 2);
  const rearCenter = -(LEAD_CAR_LEN + GAP + MID_CAR_LEN + GAP + LEAD_CAR_LEN / 2);
  const skirtColor = fallbackActive ? "#F59E0B" : "#D97706";

  return (
    <group>
      <instancedMesh
        ref={wheelsRef}
        args={[wheelGeo, undefined, wheelPositions.length]}
        castShadow
      >
        <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.3} />
      </instancedMesh>

      {/* ==================== FRONT AERODYNAMIC LEAD CAR ==================== */}
      <group position={[leadCenter, 0, 0]}>
        <mesh geometry={frontCabGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#1FA2B0" roughness={0.26} metalness={0.22} />
        </mesh>

        {/* Crisp silver/white roof fairing & AC pods */}
        <mesh position={[-1.4, 3.94, 0]} castShadow>
          <boxGeometry args={[LEAD_CAR_LEN - 4.4, 0.14, 2.25]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.32} metalness={0.45} />
        </mesh>
        {[-6.5, -1.0].map((ax, idx) => (
          <mesh key={idx} position={[ax, 4.1, 0]} castShadow>
            <boxGeometry args={[2.4, 0.18, 1.55]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.35} metalness={0.4} />
          </mesh>
        ))}

        {/* Dark recessed wrap-around windshield (#0F172A, clearcoat: 1.0) */}
        <mesh position={[LEAD_CAR_LEN / 2 - 1.85, 2.75, 0]} rotation={[0, 0, -0.58]}>
          <boxGeometry args={[0.1, 1.55, 2.48]} />
          <meshPhysicalMaterial
            color="#0F172A"
            roughness={0.08}
            metalness={0.12}
            clearcoat={1.0}
            clearcoatRoughness={0.04}
          />
        </mesh>

        {/* Continuous flush dark-tinted side window band */}
        {[-1.48, 1.48].map((sz, idx) => (
          <mesh key={idx} position={[-1.4, 2.58, sz]}>
            <boxGeometry args={[LEAD_CAR_LEN - 4.6, 0.88, 0.05]} />
            <meshPhysicalMaterial
              color="#0F172A"
              roughness={0.08}
              metalness={0.15}
              clearcoat={1.0}
            />
          </mesh>
        ))}

        {/* Door seam lines */}
        {[-6.0, 2.0].map((dx, idx) =>
          [-1.49, 1.49].map((sz, sIdx) => (
            <mesh key={`${idx}-${sIdx}`} position={[dx, 2.15, sz]}>
              <boxGeometry args={[0.06, 2.15, 0.04]} />
              <meshStandardMaterial color="#0F766E" roughness={0.4} />
            </mesh>
          ))
        )}

        {/* Lower-skirt amber-gold accent stripe (#F59E0B) */}
        {[-1.48, 1.48].map((sz, idx) => (
          <mesh key={idx} position={[-0.6, 1.16, sz]}>
            <boxGeometry args={[LEAD_CAR_LEN - 2.2, 0.22, 0.05]} />
            <meshStandardMaterial
              color={skirtColor}
              emissive={fallbackActive ? "#F59E0B" : "#000000"}
              emissiveIntensity={fallbackActive ? 0.55 : 0}
              roughness={0.3}
            />
          </mesh>
        ))}

        <mesh position={[0, 0.72, 0]}>
          <boxGeometry args={[LEAD_CAR_LEN - 1.2, 0.32, 2.65]} />
          <meshStandardMaterial color="#1E293B" roughness={0.65} />
        </mesh>

        {/* Glowing white/amber headlights */}
        {[-0.85, 0.85].map((hz, idx) => (
          <mesh key={idx} position={[LEAD_CAR_LEN / 2 + 0.18, 1.42, hz]}>
            <sphereGeometry args={[0.14, 10, 10]} />
            <meshStandardMaterial
              color="#FEF9C3"
              emissive={fallbackActive ? "#F59E0B" : "#FEF08A"}
              emissiveIntensity={2.6}
            />
          </mesh>
        ))}

        {/* Pantograph */}
        <mesh position={[-5.8, 4.38, 0]} castShadow>
          <boxGeometry args={[1.4, 0.6, 1.25]} />
          <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.3} />
        </mesh>
      </group>

      {/* ==================== MIDDLE ARTICULATED COACH ==================== */}
      <group position={[midCenter, 0, 0]}>
        <mesh position={[MID_CAR_LEN / 2 + GAP / 2, 2.35, 0]}>
          <boxGeometry args={[GAP + 0.2, 2.55, 2.35]} />
          <meshStandardMaterial color="#1E293B" roughness={0.85} />
        </mesh>
        <mesh position={[0, 2.38, 0]} castShadow receiveShadow>
          <boxGeometry args={[MID_CAR_LEN, 2.95, 2.92]} />
          <meshStandardMaterial color="#1FA2B0" roughness={0.26} metalness={0.2} />
        </mesh>
        <mesh position={[0, 3.94, 0]} castShadow>
          <boxGeometry args={[MID_CAR_LEN - 0.15, 0.16, 2.35]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.32} metalness={0.45} />
        </mesh>
        {[-5.5, 5.5].map((ax, idx) => (
          <mesh key={idx} position={[ax, 4.1, 0]} castShadow>
            <boxGeometry args={[2.4, 0.18, 1.55]} />
            <meshStandardMaterial color="#CBD5E1" roughness={0.35} metalness={0.4} />
          </mesh>
        ))}
        {[-1.47, 1.47].map((sz, idx) => (
          <mesh key={idx} position={[0, 2.58, sz]}>
            <boxGeometry args={[MID_CAR_LEN - 0.6, 0.88, 0.05]} />
            <meshPhysicalMaterial
              color="#0F172A"
              roughness={0.08}
              metalness={0.15}
              clearcoat={1.0}
            />
          </mesh>
        ))}
        {[-6.2, 0, 6.2].map((dx, dIdx) =>
          [-1.48, 1.48].map((sz, sIdx) => (
            <mesh key={`${dIdx}-${sIdx}`} position={[dx, 2.15, sz]}>
              <boxGeometry args={[0.06, 2.15, 0.04]} />
              <meshStandardMaterial color="#0F766E" roughness={0.4} />
            </mesh>
          ))
        )}
        {[-1.48, 1.48].map((sz, idx) => (
          <mesh key={idx} position={[0, 1.16, sz]}>
            <boxGeometry args={[MID_CAR_LEN - 0.4, 0.22, 0.05]} />
            <meshStandardMaterial
              color={skirtColor}
              emissive={fallbackActive ? "#F59E0B" : "#000000"}
              emissiveIntensity={fallbackActive ? 0.55 : 0}
              roughness={0.3}
            />
          </mesh>
        ))}
        <mesh position={[-6.2, 2.15, 1.49]}>
          <planeGeometry args={[1.35, 1.85]} />
          <meshBasicMaterial
            ref={doorGlowRef}
            color={doorsOpen ? "#FEF08A" : "#0F766E"}
            transparent
            opacity={doorsOpen ? 0.85 : 0.2}
          />
        </mesh>
        <mesh position={[0, 0.72, 0]}>
          <boxGeometry args={[MID_CAR_LEN - 0.5, 0.32, 2.6]} />
          <meshStandardMaterial color="#1E293B" roughness={0.65} />
        </mesh>
      </group>

      {/* ==================== REAR AERODYNAMIC TAIL CAR ==================== */}
      <group position={[rearCenter, 0, 0]}>
        <mesh position={[LEAD_CAR_LEN / 2 + GAP / 2, 2.35, 0]}>
          <boxGeometry args={[GAP + 0.2, 2.55, 2.35]} />
          <meshStandardMaterial color="#1E293B" roughness={0.85} />
        </mesh>
        <mesh geometry={rearCabGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#1FA2B0" roughness={0.26} metalness={0.22} />
        </mesh>
        <mesh position={[1.4, 3.94, 0]} castShadow>
          <boxGeometry args={[LEAD_CAR_LEN - 4.4, 0.14, 2.25]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.32} metalness={0.45} />
        </mesh>
        <mesh position={[-LEAD_CAR_LEN / 2 + 1.85, 2.75, 0]} rotation={[0, 0, 0.58]}>
          <boxGeometry args={[0.1, 1.55, 2.48]} />
          <meshPhysicalMaterial
            color="#0F172A"
            roughness={0.08}
            metalness={0.12}
            clearcoat={1.0}
          />
        </mesh>
        {[-1.48, 1.48].map((sz, idx) => (
          <mesh key={idx} position={[1.4, 2.58, sz]}>
            <boxGeometry args={[LEAD_CAR_LEN - 4.6, 0.88, 0.05]} />
            <meshPhysicalMaterial
              color="#0F172A"
              roughness={0.08}
              metalness={0.15}
              clearcoat={1.0}
            />
          </mesh>
        ))}
        {[-1.48, 1.48].map((sz, idx) => (
          <mesh key={idx} position={[0.6, 1.16, sz]}>
            <boxGeometry args={[LEAD_CAR_LEN - 2.2, 0.22, 0.05]} />
            <meshStandardMaterial
              color={skirtColor}
              emissive={fallbackActive ? "#F59E0B" : "#000000"}
              emissiveIntensity={fallbackActive ? 0.55 : 0}
              roughness={0.3}
            />
          </mesh>
        ))}
        <mesh position={[0, 0.72, 0]}>
          <boxGeometry args={[LEAD_CAR_LEN - 1.2, 0.32, 2.65]} />
          <meshStandardMaterial color="#1E293B" roughness={0.65} />
        </mesh>
        {/* Red tail lamps */}
        {[-0.85, 0.85].map((hz, idx) => (
          <mesh key={idx} position={[-LEAD_CAR_LEN / 2 - 0.16, 1.42, hz]}>
            <sphereGeometry args={[0.13, 10, 10]} />
            <meshStandardMaterial
              color="#EF4444"
              emissive="#EF4444"
              emissiveIntensity={2.2}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
};
