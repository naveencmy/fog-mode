import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

export interface ElevatedMetroConsistProps {
  trainNo: string;
  speedMsRef: React.MutableRefObject<number>;
  fallbackActive?: boolean;
  doorsOpen?: boolean;
  viaductCurve?: THREE.CatmullRomCurve3;
  curveProgressRef?: React.MutableRefObject<number>;
  badgeSlot?: React.ReactNode;
}

const WHEEL_RADIUS = 0.44;
const RAIL_HALF_GAUGE = 0.78;
const LEAD_LEN = 22.0;
const MID_LEN = 21.0;
const GAP = 0.45;

function createMetroCabGeometry(facePositiveX: boolean): THREE.ExtrudeGeometry {
  const half = LEAD_LEN / 2;
  const shape = new THREE.Shape();
  if (facePositiveX) {
    shape.moveTo(-half + 0.1, 0.85);
    shape.lineTo(half - 0.45, 0.85);
    shape.quadraticCurveTo(half + 0.55, 0.96, half + 0.42, 1.58);
    shape.quadraticCurveTo(half - 0.48, 3.35, half - 3.35, 3.88);
    shape.lineTo(-half + 0.2, 3.88);
    shape.quadraticCurveTo(-half, 3.88, -half, 3.58);
    shape.lineTo(-half, 0.85);
  } else {
    shape.moveTo(half - 0.1, 0.85);
    shape.lineTo(-half + 0.45, 0.85);
    shape.quadraticCurveTo(-half - 0.55, 0.96, -half - 0.42, 1.58);
    shape.quadraticCurveTo(-half + 0.48, 3.35, -half + 3.35, 3.88);
    shape.lineTo(half - 0.2, 3.88);
    shape.quadraticCurveTo(half, 3.88, half, 3.58);
    shape.lineTo(half, 0.85);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 2.9,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.translate(0, 0, -1.45);
  geo.computeVertexNormals();
  return geo;
}

function createFlangedMetroWheelGeo(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.1, -0.065),
    new THREE.Vector2(0.36, -0.065),
    new THREE.Vector2(0.38, -0.045),
    new THREE.Vector2(WHEEL_RADIUS, -0.045),
    new THREE.Vector2(WHEEL_RADIUS, 0.04),
    new THREE.Vector2(WHEEL_RADIUS + 0.045, 0.055),
    new THREE.Vector2(WHEEL_RADIUS + 0.045, 0.065),
    new THREE.Vector2(0.1, 0.065),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

const MetroHvacPod: React.FC<{ x: number }> = ({ x }) => (
  <group position={[x, 3.98, 0]}>
    <mesh castShadow>
      <boxGeometry args={[2.7, 0.24, 1.72]} />
      <meshStandardMaterial color="#CBD5E1" metalness={0.45} roughness={0.34} />
    </mesh>
    {[-0.65, 0.65].map((fx, idx) => (
      <mesh key={idx} position={[fx, 0.13, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.16, 0.42, 14]} />
        <meshStandardMaterial color="#1E293B" roughness={0.7} />
      </mesh>
    ))}
  </group>
);

const MetroSingleArmPantograph: React.FC = () => (
  <group position={[0, 3.92, 0]}>
    {[-0.45, 0.45].map((iz, idx) => (
      <mesh key={idx} position={[0, 0.12, iz]}>
        <cylinderGeometry args={[0.07, 0.09, 0.24, 10]} />
        <meshStandardMaterial color="#78350F" roughness={0.3} />
      </mesh>
    ))}
    <mesh position={[-0.2, 0.55, 0]} rotation={[0, 0, -0.58]} castShadow>
      <boxGeometry args={[1.05, 0.045, 0.06]} />
      <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.25} />
    </mesh>
    <mesh position={[-0.08, 0.96, 0]} rotation={[0, 0, 0.55]} castShadow>
      <boxGeometry args={[1.05, 0.04, 0.05]} />
      <meshStandardMaterial color="#CBD5E1" metalness={0.85} roughness={0.25} />
    </mesh>
    <mesh position={[0.15, 1.18, 0]}>
      <boxGeometry args={[0.16, 0.04, 1.32]} />
      <meshStandardMaterial color="#334155" metalness={0.9} roughness={0.2} />
    </mesh>
  </group>
);

export const ElevatedMetroConsist: React.FC<ElevatedMetroConsistProps> = ({
  speedMsRef,
  fallbackActive = false,
  doorsOpen = false,
  viaductCurve,
  curveProgressRef,
  badgeSlot,
}) => {
  const wheelsRef = useRef<THREE.InstancedMesh>(null);
  const wheelAngleRef = useRef(0);
  const doorGlowRef = useRef<THREE.MeshBasicMaterial>(null);
  const leadCarRef = useRef<THREE.Group>(null);
  const midCarRef = useRef<THREE.Group>(null);
  const rearCarRef = useRef<THREE.Group>(null);

  const frontCabGeo = useMemo(() => createMetroCabGeometry(true), []);
  const rearCabGeo = useMemo(() => createMetroCabGeometry(false), []);
  const wheelGeo = useMemo(() => createFlangedMetroWheelGeo(), []);

  useEffect(() => {
    return () => {
      frontCabGeo.dispose();
      rearCabGeo.dispose();
      wheelGeo.dispose();
    };
  }, [frontCabGeo, rearCabGeo, wheelGeo]);

  const wheelPositions = useMemo(() => {
    const list: Array<[number, number]> = [];
    const c1 = -LEAD_LEN / 2;
    const c2 = -(LEAD_LEN + GAP + MID_LEN / 2);
    const c3 = -(LEAD_LEN + GAP + MID_LEN + GAP + LEAD_LEN / 2);
    for (const cx of [c1, c2, c3]) {
      for (const bx of [-6.8, 6.8]) {
        for (const ax of [-1.05, 1.05]) {
          list.push([cx + bx + ax, -RAIL_HALF_GAUGE], [cx + bx + ax, RAIL_HALF_GAUGE]);
        }
      }
    }
    return list;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const rightVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const v = speedMsRef.current;
    if (Math.abs(v) > 0.001) {
      wheelAngleRef.current -= (v / WHEEL_RADIUS) * dt;
    }

    const leadCenter = -LEAD_LEN / 2;
    const midCenter = -(LEAD_LEN + GAP + MID_LEN / 2);
    const rearCenter = -(LEAD_LEN + GAP + MID_LEN + GAP + LEAD_LEN / 2);

    if (viaductCurve && curveProgressRef) {
      const totalLen = viaductCurve.getLength();
      const baseU = curveProgressRef.current;

      const placeCar = (ref: React.RefObject<THREE.Group | null>, offsetM: number) => {
        if (!ref.current) return;
        const cu = Math.max(0, Math.min(1, baseU + offsetM / totalLen));
        const p = viaductCurve.getPointAt(cu);
        const t = viaductCurve.getTangentAt(cu);
        ref.current.position.copy(p);
        ref.current.rotation.y = Math.atan2(-t.z, t.x);
      };

      placeCar(leadCarRef, leadCenter);
      placeCar(midCarRef, midCenter);
      placeCar(rearCarRef, rearCenter);

      if (wheelsRef.current) {
        for (let i = 0; i < wheelPositions.length; i++) {
          const [wx, wz] = wheelPositions[i];
          const wu = Math.max(0, Math.min(1, baseU + wx / totalLen));
          const wp = viaductCurve.getPointAt(wu);
          const wt = viaductCurve.getTangentAt(wu).normalize();
          rightVec.crossVectors(wt, upVec).normalize();
          dummy.position.set(
            wp.x + rightVec.x * wz,
            wp.y + WHEEL_RADIUS,
            wp.z + rightVec.z * wz
          );
          dummy.rotation.set(0, Math.atan2(-wt.z, wt.x), wheelAngleRef.current);
          dummy.updateMatrix();
          wheelsRef.current.setMatrixAt(i, dummy.matrix);
        }
        wheelsRef.current.instanceMatrix.needsUpdate = true;
      }
    } else if (wheelsRef.current) {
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
      doorGlowRef.current.opacity = doorsOpen ? 0.88 : 0.16;
    }
  });

  const leadCenter = -LEAD_LEN / 2;
  const midCenter = -(LEAD_LEN + GAP + MID_LEN / 2);
  const rearCenter = -(LEAD_LEN + GAP + MID_LEN + GAP + LEAD_LEN / 2);
  const doorOffsets = [-7.2, -2.4, 2.4, 7.2];

  return (
    <group>
      <instancedMesh
        ref={wheelsRef}
        args={[wheelGeo, undefined, wheelPositions.length]}
        castShadow
      >
        <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.28} />
      </instancedMesh>

      {/* ==================== LEAD STAINLESS METRO CAR ==================== */}
      <group ref={leadCarRef} position={[leadCenter, 0, 0]}>
        {badgeSlot}
        <mesh geometry={frontCabGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#E2E8F0" metalness={0.65} roughness={0.28} />
        </mesh>

        {/* Wrap-around dark windshield (#0B1220) + wiper blade + amber headcode display */}
        <mesh position={[LEAD_LEN / 2 - 1.75, 2.74, 0]} rotation={[0, 0, -0.56]}>
          <boxGeometry args={[0.1, 1.56, 2.52]} />
          <meshPhysicalMaterial
            color="#0B1220"
            roughness={0.08}
            metalness={0.12}
            clearcoat={1.0}
          />
        </mesh>
        <mesh position={[LEAD_LEN / 2 - 1.48, 2.48, 0]} rotation={[0.32, 0, -0.56]}>
          <boxGeometry args={[0.04, 0.72, 0.04]} />
          <meshStandardMaterial color="#0F172A" />
        </mesh>
        <mesh position={[LEAD_LEN / 2 - 2.38, 3.48, 0]} rotation={[0, 0, -0.56]}>
          <boxGeometry args={[0.08, 0.24, 1.55]} />
          <meshStandardMaterial
            color="#F59E0B"
            emissive="#F59E0B"
            emissiveIntensity={1.9}
          />
        </mesh>

        {/* Continuous flush dark-tinted side windows (outside +-1.53 bevel) */}
        {[-1.545, 1.545].map((sz, idx) => (
          <mesh key={idx} position={[-1.4, 2.66, sz]}>
            <boxGeometry args={[LEAD_LEN - 4.4, 0.88, 0.04]} />
            <meshPhysicalMaterial
              color="#0F172A"
              roughness={0.08}
              metalness={0.15}
              clearcoat={1.0}
            />
          </mesh>
        ))}

        {/* Bold cyan-teal (#0EA5B7) + amber (#F59E0B) waist accent stripes */}
        {[-1.55, 1.55].map((sz, idx) => (
          <group key={idx}>
            <mesh position={[-0.8, 2.04, sz]}>
              <boxGeometry args={[LEAD_LEN - 2.6, 0.2, 0.04]} />
              <meshStandardMaterial color="#0EA5B7" roughness={0.3} />
            </mesh>
            <mesh position={[-0.8, 1.84, sz]}>
              <boxGeometry args={[LEAD_LEN - 2.6, 0.12, 0.04]} />
              <meshStandardMaterial
                color="#F59E0B"
                emissive={fallbackActive ? "#F59E0B" : "#000000"}
                emissiveIntensity={fallbackActive ? 0.65 : 0}
                roughness={0.3}
              />
            </mesh>
          </group>
        ))}

        {/* 4 distinct recessed sliding passenger doors + yellow safety edge ticks */}
        {[-7.2, -2.6, 2.0, 6.2].map((dx, dIdx) =>
          [-1.56, 1.56].map((sz, sIdx) => (
            <group key={`${dIdx}-${sIdx}`}>
              <mesh position={[dx - 0.62, 2.2, sz]}>
                <boxGeometry args={[0.05, 2.1, 0.04]} />
                <meshStandardMaterial color="#64748B" />
              </mesh>
              <mesh position={[dx + 0.62, 2.2, sz]}>
                <boxGeometry args={[0.05, 2.1, 0.04]} />
                <meshStandardMaterial color="#64748B" />
              </mesh>
              <mesh position={[dx, 2.2, sz]}>
                <boxGeometry args={[0.03, 2.08, 0.04]} />
                <meshStandardMaterial color="#334155" />
              </mesh>
              <mesh position={[dx, 1.04, sz]}>
                <boxGeometry args={[1.24, 0.06, 0.05]} />
                <meshStandardMaterial color="#F5B700" />
              </mesh>
            </group>
          ))
        )}

        {/* Rooftop HVAC pods, antenna fin, walkway strip & bogie side skirts */}
        <MetroHvacPod x={-6.5} />
        <MetroHvacPod x={-1.0} />
        <mesh position={[-2.0, 3.9, 0]}>
          <boxGeometry args={[LEAD_LEN - 5.0, 0.03, 0.42]} />
          <meshStandardMaterial color="#64748B" roughness={0.6} />
        </mesh>
        <mesh position={[4.2, 4.06, 0]}>
          <boxGeometry args={[0.35, 0.24, 0.06]} />
          <meshStandardMaterial color="#1E293B" />
        </mesh>
        <mesh position={[0, 0.72, 0]}>
          <boxGeometry args={[LEAD_LEN - 1.2, 0.36, 2.74]} />
          <meshStandardMaterial color="#1E293B" roughness={0.6} />
        </mesh>

        {/* Emergency coupler skirt & glowing white LED twin headlights */}
        <mesh position={[LEAD_LEN / 2 + 0.18, 1.0, 0]}>
          <boxGeometry args={[0.45, 0.32, 1.4]} />
          <meshStandardMaterial color="#1E293B" roughness={0.65} />
        </mesh>
        {[-0.85, 0.85].map((hz, idx) => (
          <mesh key={idx} position={[LEAD_LEN / 2 + 0.2, 1.44, hz]}>
            <sphereGeometry args={[0.14, 10, 10]} />
            <meshStandardMaterial
              color="#FFFFFF"
              emissive="#F8FAFC"
              emissiveIntensity={2.8}
            />
          </mesh>
        ))}
      </group>

      {/* ==================== MIDDLE STAINLESS METRO CAR ==================== */}
      <group ref={midCarRef} position={[midCenter, 0, 0]}>
        {/* Ribbed black rubber gangway */}
        <mesh position={[MID_LEN / 2 + GAP / 2, 2.36, 0]}>
          <boxGeometry args={[GAP + 0.22, 2.65, 2.42]} />
          <meshStandardMaterial color="#18181B" roughness={0.9} />
        </mesh>
        <mesh position={[0, 2.38, 0]} castShadow receiveShadow>
          <boxGeometry args={[MID_LEN, 2.98, 2.96]} />
          <meshStandardMaterial color="#E2E8F0" metalness={0.65} roughness={0.28} />
        </mesh>
        {[-1.49, 1.49].map((sz, idx) => (
          <mesh key={idx} position={[0, 2.66, sz]}>
            <boxGeometry args={[MID_LEN - 0.5, 0.88, 0.05]} />
            <meshPhysicalMaterial
              color="#0F172A"
              roughness={0.08}
              metalness={0.15}
              clearcoat={1.0}
            />
          </mesh>
        ))}
        {[-1.5, 1.5].map((sz, idx) => (
          <group key={idx}>
            <mesh position={[0, 2.04, sz]}>
              <boxGeometry args={[MID_LEN - 0.3, 0.2, 0.05]} />
              <meshStandardMaterial color="#0EA5B7" roughness={0.3} />
            </mesh>
            <mesh position={[0, 1.84, sz]}>
              <boxGeometry args={[MID_LEN - 0.3, 0.12, 0.05]} />
              <meshStandardMaterial
                color="#F59E0B"
                emissive={fallbackActive ? "#F59E0B" : "#000000"}
                emissiveIntensity={fallbackActive ? 0.65 : 0}
                roughness={0.3}
              />
            </mesh>
          </group>
        ))}
        {doorOffsets.map((dx, dIdx) =>
          [-1.51, 1.51].map((sz, sIdx) => (
            <group key={`${dIdx}-${sIdx}`}>
              <mesh position={[dx - 0.62, 2.2, sz]}>
                <boxGeometry args={[0.05, 2.1, 0.04]} />
                <meshStandardMaterial color="#64748B" />
              </mesh>
              <mesh position={[dx + 0.62, 2.2, sz]}>
                <boxGeometry args={[0.05, 2.1, 0.04]} />
                <meshStandardMaterial color="#64748B" />
              </mesh>
              <mesh position={[dx, 2.2, sz]}>
                <boxGeometry args={[0.03, 2.08, 0.04]} />
                <meshStandardMaterial color="#334155" />
              </mesh>
            </group>
          ))
        )}
        <mesh position={[-7.2, 2.2, 1.52]}>
          <planeGeometry args={[1.2, 1.95]} />
          <meshBasicMaterial
            ref={doorGlowRef}
            color={doorsOpen ? "#FEF08A" : "#0EA5B7"}
            transparent
            opacity={doorsOpen ? 0.88 : 0.16}
          />
        </mesh>
        <MetroHvacPod x={-5.5} />
        <MetroHvacPod x={5.5} />
        <MetroSingleArmPantograph />
        <mesh position={[0, 3.9, 0]}>
          <boxGeometry args={[MID_LEN - 0.8, 0.03, 0.42]} />
          <meshStandardMaterial color="#64748B" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.72, 0]}>
          <boxGeometry args={[MID_LEN - 0.5, 0.36, 2.74]} />
          <meshStandardMaterial color="#1E293B" roughness={0.6} />
        </mesh>
      </group>

      {/* ==================== REAR STAINLESS METRO CAR ==================== */}
      <group ref={rearCarRef} position={[rearCenter, 0, 0]}>
        <mesh position={[LEAD_LEN / 2 + GAP / 2, 2.36, 0]}>
          <boxGeometry args={[GAP + 0.22, 2.65, 2.42]} />
          <meshStandardMaterial color="#18181B" roughness={0.9} />
        </mesh>
        <mesh geometry={rearCabGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#E2E8F0" metalness={0.65} roughness={0.28} />
        </mesh>
        <mesh position={[-LEAD_LEN / 2 + 1.75, 2.74, 0]} rotation={[0, 0, 0.56]}>
          <boxGeometry args={[0.1, 1.56, 2.52]} />
          <meshPhysicalMaterial
            color="#0F172A"
            roughness={0.08}
            metalness={0.12}
            clearcoat={1.0}
          />
        </mesh>
        {[-1.545, 1.545].map((sz, idx) => (
          <mesh key={idx} position={[1.4, 2.66, sz]}>
            <boxGeometry args={[LEAD_LEN - 4.4, 0.88, 0.04]} />
            <meshPhysicalMaterial
              color="#0F172A"
              roughness={0.08}
              metalness={0.15}
              clearcoat={1.0}
            />
          </mesh>
        ))}
        {[-1.55, 1.55].map((sz, idx) => (
          <group key={idx}>
            <mesh position={[0.8, 2.04, sz]}>
              <boxGeometry args={[LEAD_LEN - 2.6, 0.2, 0.04]} />
              <meshStandardMaterial color="#0EA5B7" roughness={0.3} />
            </mesh>
            <mesh position={[0.8, 1.84, sz]}>
              <boxGeometry args={[LEAD_LEN - 2.6, 0.12, 0.04]} />
              <meshStandardMaterial
                color="#F59E0B"
                emissive={fallbackActive ? "#F59E0B" : "#000000"}
                emissiveIntensity={fallbackActive ? 0.65 : 0}
                roughness={0.3}
              />
            </mesh>
          </group>
        ))}
        {/* 4 distinct recessed doors + yellow floor edge ticks + rooftop HVAC pods on rear car */}
        {[-6.2, -1.8, 2.6, 7.2].map((dx, dIdx) =>
          [-1.56, 1.56].map((sz, sIdx) => (
            <group key={`rc-${dIdx}-${sIdx}`}>
              <mesh position={[dx - 0.62, 2.2, sz]}>
                <boxGeometry args={[0.05, 2.1, 0.04]} />
                <meshStandardMaterial color="#64748B" />
              </mesh>
              <mesh position={[dx + 0.62, 2.2, sz]}>
                <boxGeometry args={[0.05, 2.1, 0.04]} />
                <meshStandardMaterial color="#64748B" />
              </mesh>
              <mesh position={[dx, 2.2, sz]}>
                <boxGeometry args={[0.03, 2.08, 0.04]} />
                <meshStandardMaterial color="#334155" />
              </mesh>
              <mesh position={[dx, 1.04, sz]}>
                <boxGeometry args={[1.24, 0.06, 0.05]} />
                <meshStandardMaterial color="#F5B700" />
              </mesh>
            </group>
          ))
        )}
        <MetroHvacPod x={1.0} />
        <MetroHvacPod x={6.5} />
        <mesh position={[2.0, 3.9, 0]}>
          <boxGeometry args={[LEAD_LEN - 5.0, 0.03, 0.42]} />
          <meshStandardMaterial color="#64748B" roughness={0.6} />
        </mesh>
        <mesh position={[-LEAD_LEN / 2 + 1.48, 2.48, 0]} rotation={[0.32, 0, 0.56]}>
          <boxGeometry args={[0.04, 0.72, 0.04]} />
          <meshStandardMaterial color="#0F172A" />
        </mesh>
        <mesh position={[0, 0.72, 0]}>
          <boxGeometry args={[LEAD_LEN - 1.2, 0.36, 2.74]} />
          <meshStandardMaterial color="#1E293B" roughness={0.6} />
        </mesh>
        {/* Red tail bar */}
        <mesh position={[-LEAD_LEN / 2 - 0.18, 1.44, 0]}>
          <boxGeometry args={[0.12, 0.16, 1.85]} />
          <meshStandardMaterial
            color="#EF4444"
            emissive="#EF4444"
            emissiveIntensity={2.4}
          />
        </mesh>
      </group>
    </group>
  );
};

