import { OrthographicCamera, useGLTF } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import * as THREE from "three";
import { cn } from "@/lib/utils";

export type SignalAspect = "clear" | "caution" | "danger";

export interface LocomotiveCanvasProps {
  /** Normalized position 0 -> 1 along the isometric rail spline */
  progress?: number;
  /** Live train speed in km/h (drives wheel rotation, rail sway, and steam puffs) */
  speedKmh?: number | null;
  /** Signal aspect syncing the track glow spline and lamp color */
  aspect?: SignalAspect;
  /** Visual height class (Tailwind) */
  className?: string;
  /** Optional custom 2D SVG fallback if WebGL is unavailable */
  fallback?: ReactNode;
  /** Accessible label for the 3D scene */
  ariaLabel?: string;
  /** Optional GLB URL override (defaults to /models/locomotive.glb) */
  modelUrl?: string;
}

const DEFAULT_MODEL_URL = "/models/locomotive.glb";

const ASPECT_HEX: Record<SignalAspect, string> = {
  clear: "#10b981",
  caution: "#f59e0b",
  danger: "#ef4444",
};

function DefaultSvgFallback({ aspect = "clear" }: { aspect?: SignalAspect }) {
  const lamp = ASPECT_HEX[aspect];
  return (
    <svg
      viewBox="0 0 180 64"
      className="h-full w-full"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <line x1="12" y1="50" x2="168" y2="50" stroke="#005B7F" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="12" y1="50" x2="168" y2="50" stroke={lamp} strokeWidth="2" strokeDasharray="8 8" strokeOpacity="0.65" />
      <g transform="translate(52, 16)">
        <rect x="0" y="10" width="54" height="20" rx="5" fill="#0E7490" stroke="#005B7F" strokeWidth="1.8" />
        <rect x="42" y="2" width="16" height="28" rx="3" fill="#005B7F" />
        <rect x="46" y="6" width="8" height="7" rx="1.5" fill="#DDF3F8" />
        <rect x="10" y="3" width="8" height="8" rx="2" fill="#0B3547" />
        <circle cx="14" cy="31" r="4" fill="#0B3547" />
        <circle cx="28" cy="31" r="4" fill="#0B3547" />
        <circle cx="42" cy="31" r="4" fill="#0B3547" />
        <circle cx="52" cy="31" r="4" fill="#0B3547" />
      </g>
    </svg>
  );
}

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Gracefully degrade to 2D SVG fallback without crashing the dashboard.
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function SteamPuffs({
  speedKmh,
  anchorRef,
}: {
  speedKmh: number;
  anchorRef: React.RefObject<THREE.Group | null>;
}) {
  const puffsRef = useRef<Array<THREE.Mesh | null>>([]);
  const geom = useMemo(() => new THREE.SphereGeometry(0.18, 10, 10), []);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#e6f4f8",
        transparent: true,
        opacity: 0.38,
        roughness: 1,
        metalness: 0,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      geom.dispose();
      mat.dispose();
    };
  }, [geom, mat]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const rate = Math.max(0.4, Math.min(2.6, speedKmh / 40));
    const base = anchorRef.current?.position;
    if (!base) return;
    puffsRef.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const phase = ((t * rate * 0.55 + idx * 0.25) % 1);
      mesh.position.set(
        base.x - 0.55 - phase * 1.4,
        base.y + 0.95 + phase * 1.15,
        base.z + Math.sin(t * 2 + idx) * 0.08,
      );
      const scale = 0.55 + phase * 1.45;
      mesh.scale.setScalar(scale);
      mesh.rotation.y = phase * 1.2;
    });
  });

  return (
    <group>
      {[0, 1, 2, 3].map((i) => (
        <mesh
          key={i}
          ref={(el) => {
            puffsRef.current[i] = el;
          }}
          geometry={geom}
          material={mat}
        />
      ))}
    </group>
  );
}

function ProceduralLocomotive({
  wheelRefs,
  aspectColor,
}: {
  wheelRefs: React.MutableRefObject<Array<THREE.Mesh | null>>;
  aspectColor: string;
}) {
  const wheelPositions = [-1.45, -1.0, -0.5, -0.05, 0.45, 0.9];
  return (
    <group>
      {/* Main boiler barrel */}
      <mesh position={[0.15, 0.62, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.3, 0.3, 2.0, 18]} />
        <meshStandardMaterial color="#183847" metalness={0.55} roughness={0.38} />
      </mesh>
      {/* Front smokebox cap */}
      <mesh position={[1.18, 0.62, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.29, 0.31, 0.14, 18]} />
        <meshStandardMaterial color="#0b2530" metalness={0.65} roughness={0.35} />
      </mesh>
      {/* Smokestack */}
      <mesh position={[0.92, 1.0, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.12, 0.28, 12]} />
        <meshStandardMaterial color="#0b2530" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Teal livery stripe */}
      <mesh position={[0.15, 0.44, 0]}>
        <boxGeometry args={[2.25, 0.08, 0.66]} />
        <meshStandardMaterial color="#0E7490" metalness={0.25} roughness={0.45} />
      </mesh>
      {/* Cab */}
      <mesh position={[-0.75, 0.72, 0]} castShadow>
        <boxGeometry args={[0.72, 0.72, 0.72]} />
        <meshStandardMaterial color="#005B7F" metalness={0.3} roughness={0.42} />
      </mesh>
      {/* Cab roof */}
      <mesh position={[-0.75, 1.12, 0]}>
        <boxGeometry args={[0.84, 0.08, 0.84]} />
        <meshStandardMaterial color="#0e2c38" metalness={0.5} roughness={0.45} />
      </mesh>
      {/* Cab window */}
      <mesh position={[-0.75, 0.82, 0.37]}>
        <boxGeometry args={[0.38, 0.26, 0.02]} />
        <meshStandardMaterial color="#bae6fd" emissive="#14B8C4" emissiveIntensity={0.25} />
      </mesh>
      {/* Tender */}
      <mesh position={[-1.62, 0.56, 0]} castShadow>
        <boxGeometry args={[0.86, 0.56, 0.66]} />
        <meshStandardMaterial color="#12303e" metalness={0.4} roughness={0.48} />
      </mesh>
      {/* Chassis frame */}
      <mesh position={[-0.3, 0.32, 0]}>
        <boxGeometry args={[3.15, 0.14, 0.62]} />
        <meshStandardMaterial color="#091f28" metalness={0.5} roughness={0.5} />
      </mesh>
      {/* Headlight lamp synced to aspect */}
      <mesh position={[1.26, 0.74, 0]}>
        <sphereGeometry args={[0.075, 12, 12]} />
        <meshStandardMaterial color={aspectColor} emissive={aspectColor} emissiveIntensity={1.6} />
      </mesh>
      {/* Wheels */}
      {wheelPositions.map((wx, idx) => (
        <group key={wx}>
          <mesh
            ref={(el) => {
              wheelRefs.current[idx * 2] = el;
            }}
            position={[wx, 0.2, 0.32]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[0.17, 0.17, 0.08, 16]} />
            <meshStandardMaterial color="#274754" metalness={0.7} roughness={0.35} />
          </mesh>
          <mesh
            ref={(el) => {
              wheelRefs.current[idx * 2 + 1] = el;
            }}
            position={[wx, 0.2, -0.32]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[0.17, 0.17, 0.08, 16]} />
            <meshStandardMaterial color="#274754" metalness={0.7} roughness={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function GltfLocomotive({ url }: { url: string }) {
  const gltf = useGLTF(url, true);
  const cloned = useMemo(() => {
    const c = gltf.scene.clone(true);
    c.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        obj.material = obj.material.clone();
        obj.material.envMapIntensity = 0.9;
      }
    });
    return c;
  }, [gltf.scene]);

  useEffect(() => {
    return () => {
      cloned.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
    };
  }, [cloned]);

  return <primitive object={cloned} scale={0.42} position={[0, 0.1, 0]} />;
}

function RailScene({
  progress,
  speedKmh,
  aspect,
  modelUrl,
  hasGlb,
}: {
  progress: number;
  speedKmh: number;
  aspect: SignalAspect;
  modelUrl: string;
  hasGlb: boolean;
}) {
  const locoRef = useRef<THREE.Group | null>(null);
  const wheelRefs = useRef<Array<THREE.Mesh | null>>([]);
  const smoothProgressRef = useRef(progress);
  const aspectColor = ASPECT_HEX[aspect];

  const trackCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-4.2, 0, -0.3),
        new THREE.Vector3(-1.4, 0, 0),
        new THREE.Vector3(1.4, 0, 0.25),
        new THREE.Vector3(4.2, 0, 0.5),
      ]),
    [],
  );

  const glowGeometry = useMemo(() => new THREE.TubeGeometry(trackCurve, 48, 0.045, 8, false), [trackCurve]);

  useEffect(() => {
    return () => {
      glowGeometry.dispose();
    };
  }, [glowGeometry]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    smoothProgressRef.current = THREE.MathUtils.lerp(
      smoothProgressRef.current,
      Math.max(0.08, Math.min(0.92, progress)),
      1 - Math.exp(-dt * 4.5),
    );
    const group = locoRef.current;
    if (group) {
      const p = trackCurve.getPointAt(smoothProgressRef.current);
      const tangent = trackCurve.getTangentAt(smoothProgressRef.current);
      const sway = Math.sin(state.clock.getElapsedTime() * 3.8) * Math.min(0.025, speedKmh / 2400);
      group.position.set(p.x, p.y + Math.abs(sway) * 0.35, p.z);
      group.rotation.y = -Math.atan2(tangent.z, tangent.x);
      group.rotation.z = sway;
    }
    const spin = dt * Math.max(0.2, speedKmh / 14);
    for (const w of wheelRefs.current) {
      if (w) w.rotation.y += spin;
    }
  });

  return (
    <>
      <OrthographicCamera
        makeDefault
        position={[5.5, 4.8, 6.2]}
        zoom={62}
        near={0.1}
        far={60}
        onUpdate={(cam) => cam.lookAt(0, 0.35, 0)}
      />

      {/* Soft studio + cool teal rim lighting */}
      <ambientLight intensity={0.82} color="#eef8fc" />
      <directionalLight position={[6, 10, 5]} intensity={1.35} color="#ffffff" />
      <directionalLight position={[-6, 4, -5]} intensity={0.65} color="#7dd3fc" />

      {/* Parallel rail track + glowing aspect spline */}
      <mesh geometry={glowGeometry} position={[0, 0.02, 0]}>
        <meshStandardMaterial
          color={aspectColor}
          emissive={aspectColor}
          emissiveIntensity={0.65}
          transparent
          opacity={0.78}
        />
      </mesh>
      <mesh position={[0, -0.02, 0.1]} rotation={[0, -0.095, 0]}>
        <boxGeometry args={[9.2, 0.06, 0.92]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.9} metalness={0.05} transparent opacity={0.55} />
      </mesh>

      {/* Articulated Locomotive */}
      <group ref={locoRef}>
        {hasGlb ? (
          <GltfLocomotive url={modelUrl} />
        ) : (
          <ProceduralLocomotive wheelRefs={wheelRefs} aspectColor={aspectColor} />
        )}
      </group>

      {/* Subtle translucent winter-fog/steam puffs */}
      <SteamPuffs speedKmh={speedKmh} anchorRef={locoRef} />
    </>
  );
}

export function LocomotiveCanvas({
  progress = 0.5,
  speedKmh = 48,
  aspect = "clear",
  className,
  fallback,
  ariaLabel = "Interactive 3D railway locomotive",
  modelUrl = DEFAULT_MODEL_URL,
}: LocomotiveCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(true);
  const [hasGlb, setHasGlb] = useState(false);

  // Pause WebGL loop when offscreen
  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Probe GLB availability once so we avoid noisy 404 console errors when .blend isn't exported yet
  useEffect(() => {
    let active = true;
    fetch(modelUrl, { method: "HEAD" })
      .then((r) => {
        if (active && r.ok && !r.headers.get("content-type")?.includes("text/html")) {
          setHasGlb(true);
        }
      })
      .catch(() => {
        // Stay on procedural 3D locomotive gracefully.
      });
    return () => {
      active = false;
    };
  }, [modelUrl]);

  const fallbackNode = fallback ?? <DefaultSvgFallback aspect={aspect} />;

  return (
    <div
      ref={hostRef}
      role="img"
      aria-label={ariaLabel}
      className={cn("relative h-32 w-full overflow-hidden", className)}
    >
      <WebGLErrorBoundary fallback={fallbackNode}>
        <Suspense fallback={fallbackNode}>
          <Canvas
            dpr={[1, 1.5]}
            frameloop={inView ? "always" : "never"}
            gl={{
              alpha: true,
              antialias: true,
              powerPreference: "high-performance",
            }}
            style={{ background: "transparent" }}
          >
            <RailScene
              progress={progress}
              speedKmh={typeof speedKmh === "number" && Number.isFinite(speedKmh) ? speedKmh : 36}
              aspect={aspect}
              modelUrl={modelUrl}
              hasGlb={hasGlb}
            />
          </Canvas>
        </Suspense>
      </WebGLErrorBoundary>
    </div>
  );
}

export default LocomotiveCanvas;

