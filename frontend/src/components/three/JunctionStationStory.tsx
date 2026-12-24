import React, {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Environment,
  Lightformer,
  OrbitControls,
} from "@react-three/drei";
import * as THREE from "three";
import { Pause, Play, RotateCcw } from "lucide-react";
import { resolveStationDisplayName, resolveTrainName } from "@/lib/railCopy";
import { CityEnvironment } from "./CityEnvironment";
import { resolveCorridorTheme } from "./cityThemes";
import { ElevatedMetroConsist } from "./ElevatedMetroConsist";
import { IndianRailConsist } from "./IndianRailConsist";
import {
  createMetroViaductCurve,
} from "./metroViaductCurve";
import {
  SignalAspect,
  StationInfrastructure,
} from "./StationInfrastructure";

export type StoryMode = "normal" | "fallback";

export interface JunctionStationStoryProps {
  train1?: string;
  train2?: string;
  fallbackTrainNo?: string | null;
  station?: string;
  status?: string;
  fogVelocityKmh?: number | null;
  transferMinutes?: number | null;
  className?: string;
}

const PASSENGER_COUNT = 28;
const TRANSFER_COUNT = 14;

interface StoryTelemetry {
  caption: string;
  stepTag: string;
  signal1: SignalAspect;
  signal2: SignalAspect;
  signal3: SignalAspect;
  t1Doors: boolean;
  t2Doors: boolean;
  fbDoors: boolean;
  fallbackActive: boolean;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInQuad(t: number): number {
  const x = clamp01(t);
  return x * x;
}

const SkyGradientDome: React.FC = () => {
  const skyShader = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color("#8EC5F0") },
          uMid: { value: new THREE.Color("#CFE8FA") },
          uHorizon: { value: new THREE.Color("#F4F7F9") },
        },
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uTop;
          uniform vec3 uMid;
          uniform vec3 uHorizon;
          varying vec3 vWorldPos;
          void main() {
            float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
            vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
            col = mix(col, uTop, smoothstep(0.28, 0.85, h));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    []
  );

  useEffect(() => {
    return () => skyShader.dispose();
  }, [skyShader]);

  return (
    <mesh material={skyShader}>
      <sphereGeometry args={[280, 28, 18]} />
    </mesh>
  );
};

const SunHaloSprite: React.FC = () => {
  const sunTex = useMemo(() => {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, "rgba(255, 252, 240, 0.95)");
    grad.addColorStop(0.22, "rgba(255, 243, 212, 0.55)");
    grad.addColorStop(0.6, "rgba(255, 238, 200, 0.14)");
    grad.addColorStop(1, "rgba(255, 238, 200, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => {
    return () => sunTex.dispose();
  }, [sunTex]);

  return (
    <sprite position={[95, 78, -95]} scale={[68, 68, 1]}>
      <spriteMaterial
        map={sunTex}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </sprite>
  );
};

const MorningMistRibbons: React.FC<{ fogVelocityKmh?: number | null; reducedMotion?: boolean }> = ({
  fogVelocityKmh,
  reducedMotion = false,
}) => {
  const ribbonRefs = useRef<Array<THREE.Mesh | null>>([]);
  const mistTex = useMemo(() => {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, "rgba(244, 247, 249, 0.85)");
    grad.addColorStop(0.55, "rgba(232, 241, 248, 0.38)");
    grad.addColorStop(1, "rgba(232, 241, 248, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => () => mistTex.dispose(), [mistTex]);

  // Scale mist density from corridor velocity (lower speed = denser ground-hugging mist)
  const vel = typeof fogVelocityKmh === "number" ? fogVelocityKmh : 65;
  const densityScale = THREE.MathUtils.clamp(1.65 - vel / 90, 0.65, 1.55);

  useFrame((state) => {
    if (reducedMotion) return;
    const t = state.clock.elapsedTime;
    const offsets = [0, 18, -22, 12];
    const speeds = [1.1, -0.9, 0.75, -1.0];
    for (let i = 0; i < 4; i++) {
      const m = ribbonRefs.current[i];
      if (m) {
        m.position.x = offsets[i] + Math.sin(t * 0.06 * speeds[i] + i) * 16;
      }
    }
  });

  return (
    <group>
      {[
        { y: 1.4, z: -24, w: 190, h: 12, op: 0.14 },
        { y: 2.0, z: -52, w: 240, h: 16, op: 0.16 },
        { y: 1.2, z: 38, w: 210, h: 12, op: 0.12 },
        { y: 1.6, z: 76, w: 240, h: 14, op: 0.15 },
      ].map((r, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            ribbonRefs.current[idx] = el;
          }}
          position={[0, r.y, r.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[r.w, r.h]} />
          <meshBasicMaterial
            map={mistTex}
            transparent
            opacity={Math.min(0.28, r.op * densityScale)}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
};

const BoundedCameraControls: React.FC = () => {
  const { camera, size } = useThree();
  const isCompact = size.width < 520;
  const minSafeZoom = isCompact
    ? Math.max(4.4, Math.min(size.width / 84, 5.4))
    : Math.max(8.5, Math.min(size.width / 115, 12.5));
  const dynamicZoom = isCompact
    ? Math.max(4.6, Math.min(size.width / 80, 5.6))
    : Math.max(minSafeZoom, Math.min(size.width / 110, 14.0));

  useEffect(() => {
    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = dynamicZoom;
      camera.updateProjectionMatrix();
    }
  }, [camera, dynamicZoom]);

  return (
    <OrbitControls
      target={[0, 3.0, -2]}
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2.25}
      minPolarAngle={0.45}
      minZoom={minSafeZoom}
      maxZoom={22}
      onChange={(e) => {
        const ctrl = e?.target;
        if (!ctrl) return;
        ctrl.target.x = THREE.MathUtils.clamp(ctrl.target.x, -22, 22);
        ctrl.target.y = THREE.MathUtils.clamp(ctrl.target.y, 1.5, 7.5);
        ctrl.target.z = THREE.MathUtils.clamp(ctrl.target.z, -10, 12);
        if (camera instanceof THREE.OrthographicCamera && camera.zoom < minSafeZoom) {
          camera.zoom = minSafeZoom;
          camera.updateProjectionMatrix();
        }
      }}
    />
  );
};

type OverlayLabelKey = "t1" | "t2" | "t3";
type LabelRefMap = React.MutableRefObject<Record<OverlayLabelKey, HTMLDivElement | null>>;

class SceneErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

interface SceneProps {
  mode: StoryMode;
  playing: boolean;
  replayNonce: number;
  train1: string;
  train2: string;
  fallbackTrain: string;
  station: string;
  fogVelocityKmh?: number | null;
  reducedMotion?: boolean;
  onTelemetryChange: (t: StoryTelemetry) => void;
  labelRefs: LabelRefMap;
}

const JunctionSceneContent: React.FC<SceneProps> = ({
  mode,
  playing,
  replayNonce,
  train1,
  train2,
  fallbackTrain,
  station,
  fogVelocityKmh,
  reducedMotion,
  onTelemetryChange,
  labelRefs,
}) => {
  const { camera, size } = useThree();
  const projVecRef = useRef(new THREE.Vector3());
  const t1GroupRef = useRef<THREE.Group>(null);
  const t2GroupRef = useRef<THREE.Group>(null);
  const t3GroupRef = useRef<THREE.Group>(null);
  const fbGroupRef = useRef<THREE.Group>(null);

  const t1SpeedRef = useRef(0);
  const t2SpeedRef = useRef(0);
  const t3SpeedRef = useRef(0);
  const fbSpeedRef = useRef(0);
  const fbProgressRef = useRef(0);

  const prevPosRef = useRef({ t1: -165, t2: 28, t3: -165, fbU: 0 });
  const clockRef = useRef(0);
  const lastPhaseRef = useRef("");

  const [telemetry, setTelemetry] = useState<StoryTelemetry>({
    caption: `${resolveTrainName(train1)} approaching ${resolveStationDisplayName(station)}...`,
    stepTag: "1/3 • ARRIVAL",
    signal1: "amber",
    signal2: "amber",
    signal3: "amber",
    t1Doors: false,
    t2Doors: true,
    fbDoors: false,
    fallbackActive: mode === "fallback",
  });

  const passengersRef = useRef<THREE.InstancedMesh>(null);
  const headsRef = useRef<THREE.InstancedMesh>(null);
  const luggageRef = useRef<THREE.InstancedMesh>(null);

  const bodyGeo = useMemo(
    () => new THREE.CapsuleGeometry(0.24, 0.85, 6, 10),
    []
  );
  const headGeo = useMemo(() => new THREE.SphereGeometry(0.19, 10, 10), []);
  const luggageGeo = useMemo(() => new THREE.BoxGeometry(0.32, 0.46, 0.2), []);

  useEffect(() => {
    if (passengersRef.current) {
      const shirtPalette = ["#334155", "#0E7490", "#E2E8F0", "#D97706", "#881337"];
      const c = new THREE.Color();
      for (let i = 0; i < PASSENGER_COUNT; i++) {
        passengersRef.current.setColorAt(i, c.set(shirtPalette[i % shirtPalette.length]));
      }
      if (passengersRef.current.instanceColor) {
        passengersRef.current.instanceColor.needsUpdate = true;
      }
    }
    return () => {
      bodyGeo.dispose();
      headGeo.dispose();
      luggageGeo.dispose();
    };
  }, [bodyGeo, headGeo, luggageGeo]);

  // Normal Transfer: Track 1 (PF 1/2 Z=-3.5) -> Concourse Stair (X=-17..-7.5, Y=6.7) -> Bridge (Z=-0.5..+15.6) -> PF 3 Stair (X=13.5..23, Y=0.84) -> Track 3 (Z=+5.2)
  const normalCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-18, 0.84, -3.5),
        new THREE.Vector3(-16.5, 0.84, -0.5),
        new THREE.Vector3(-12, 3.8, -0.5),
        new THREE.Vector3(-7.0, 6.8, -0.5),
        new THREE.Vector3(3.0, 6.8, 3.8),
        new THREE.Vector3(12.5, 6.8, 12.2),
        new THREE.Vector3(13.5, 6.5, 15.6),
        new THREE.Vector3(18.0, 3.7, 15.6),
        new THREE.Vector3(23.0, 0.84, 15.6),
        new THREE.Vector3(16.0, 0.84, 12.8),
      ]),
    []
  );

  // Fallback Transfer: Track 1 (PF 1/2) -> Concourse -> PF 3 Stair -> Fallback Express T3 on Track 3
  const fallbackCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-18, 0.84, -3.5),
        new THREE.Vector3(-16.5, 0.84, -0.5),
        new THREE.Vector3(-12, 3.8, -0.5),
        new THREE.Vector3(-7.0, 6.8, -0.5),
        new THREE.Vector3(3.0, 6.8, 4.2),
        new THREE.Vector3(12.5, 6.8, 12.2),
        new THREE.Vector3(13.5, 6.5, 15.6),
        new THREE.Vector3(18.0, 3.7, 15.6),
        new THREE.Vector3(23.0, 0.84, 15.6),
        new THREE.Vector3(16.0, 0.84, 12.4),
      ]),
    []
  );

  useEffect(() => {
    clockRef.current = 0;
    lastPhaseRef.current = "";
    prevPosRef.current = {
      t1: -115,
      t2: 28,
      t3: 18,
      fbU: 0,
    };
    fbProgressRef.current = 0;
    t1SpeedRef.current = 0;
    t2SpeedRef.current = 0;
    t3SpeedRef.current = 0;
    fbSpeedRef.current = 0;
  }, [mode, replayNonce]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpPos = useMemo(() => new THREE.Vector3(), []);
  const metroViaductCurve = useMemo(() => createMetroViaductCurve(), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (playing) {
      clockRef.current += dt;
    }

    const OFFSCREEN_START = -310;
    const OFFSCREEN_END = 320;
    const duration = mode === "normal" ? 28 : 32;
    const t = clockRef.current % duration;

    let t1X = OFFSCREEN_START;
    let t2X = 28;
    let t3X = OFFSCREEN_START;
    let fbU = 0;
    let phaseKey = "";
    let nextTelemetry: StoryTelemetry;
    let passengerProgress = -1;

    // Independent Intercity Metro service running normally along viaductCurve in ALL modes
    const metroCycle = (clockRef.current % 24) / 24;
    if (metroCycle < 0.28) {
      fbU = easeOutCubic(metroCycle / 0.28) * 0.5;
    } else if (metroCycle < 0.62) {
      fbU = 0.5;
    } else {
      fbU = 0.5 + easeInQuad((metroCycle - 0.62) / 0.38) * 0.5;
    }
    const metroDoorsOpen = metroCycle >= 0.28 && metroCycle <= 0.60;

    if (mode === "normal") {
      // T3 (16160) arrives smoothly (0-8s), holds on PF 3 (8-20s), departs off-screen (20-28s)
      if (t < 8) {
        t3X = OFFSCREEN_START + easeOutCubic(t / 8) * (18 - OFFSCREEN_START);
      } else if (t < 20) {
        t3X = 18;
      } else {
        t3X = 18 + easeInQuad((t - 20) / 8) * (OFFSCREEN_END - 18);
      }

      // Mode A — Normal Transfer (0s-28s Sequenced Loop)
      if (t < 6) {
        const p = easeOutCubic(t / 6);
        t1X = OFFSCREEN_START + p * (28 - OFFSCREEN_START);
        t2X = 28;
        phaseKey = "n1";
        nextTelemetry = {
          caption: `${resolveTrainName(train1)} arriving onto Platform 1 at ${resolveStationDisplayName(station)}`,
          stepTag: "1/4 • ARRIVAL",
          signal1: "amber",
          signal2: "amber",
          signal3: "amber",
          t1Doors: false,
          t2Doors: true,
          fbDoors: metroDoorsOpen,
          fallbackActive: false,
        };
      } else if (t < 13) {
        t1X = 28;
        t2X = 28;
        passengerProgress = clamp01((t - 6.3) / 6.4);
        phaseKey = "n2";
        nextTelemetry = {
          caption: `Passengers transferring via concourse bridge to ${resolveTrainName(train2)}`,
          stepTag: "2/4 • TRANSFER",
          signal1: "red",
          signal2: "amber",
          signal3: "amber",
          t1Doors: true,
          t2Doors: true,
          fbDoors: metroDoorsOpen,
          fallbackActive: false,
        };
      } else if (t < 16) {
        t1X = 28;
        t2X = 28;
        phaseKey = "n3";
        nextTelemetry = {
          caption: `Boarding complete • Clear signal for ${resolveTrainName(train2)}`,
          stepTag: "3/4 • CLEARANCE",
          signal1: "red",
          signal2: "green",
          signal3: "amber",
          t1Doors: false,
          t2Doors: false,
          fbDoors: metroDoorsOpen,
          fallbackActive: false,
        };
      } else if (t < 23) {
        const p = easeInQuad((t - 16) / 7);
        t1X = 28;
        t2X = 28 + p * (OFFSCREEN_END - 28);
        phaseKey = "n4";
        nextTelemetry = {
          caption: `${resolveTrainName(train2)} departing platform`,
          stepTag: "4/4 • T2 DEPARTED",
          signal1: "green",
          signal2: "green",
          signal3: "amber",
          t1Doors: false,
          t2Doors: false,
          fbDoors: metroDoorsOpen,
          fallbackActive: false,
        };
      } else {
        const p = easeInQuad((t - 23) / 5);
        t1X = 28 + p * (OFFSCREEN_END - 28);
        t2X = OFFSCREEN_END;
        phaseKey = "n5";
        nextTelemetry = {
          caption: `${resolveTrainName(train1)} clearing station • Next cycle ready`,
          stepTag: "4/4 • CLEAR",
          signal1: "green",
          signal2: "red",
          signal3: "amber",
          t1Doors: false,
          t2Doors: false,
          fbDoors: metroDoorsOpen,
          fallbackActive: false,
        };
      }
    } else {
      // Mode B — Missed Train → Fallback (0s-32s Sequenced Loop: T3 on Track 3 is the Fallback Express)
      if (t < 9) {
        // 0-9s: T1 arrives late (-165 -> +28); T2 departs completely off-screen (0.5-7.5s); T3 enters smoothly from off-screen (-165 -> +18)
        const p1 = easeOutCubic(t / 7.5);
        t1X = OFFSCREEN_START + p1 * (28 - OFFSCREEN_START);

        const p2 = easeInQuad(clamp01((t - 0.5) / 7.0));
        t2X = 28 + p2 * (OFFSCREEN_END - 28);
        t3X = OFFSCREEN_START + easeOutCubic(t / 8.5) * (18 - OFFSCREEN_START);
        phaseKey = "f1";
        nextTelemetry = {
          caption: `Fog delay: ${resolveTrainName(train2)} departed early • ${resolveTrainName(fallbackTrain)} holding on Platform 3`,
          stepTag: "1/5 • MISSED",
          signal1: "amber",
          signal2: "red",
          signal3: "amber",
          t1Doors: t > 7.5,
          t2Doors: false,
          fbDoors: metroDoorsOpen,
          fallbackActive: true,
        };
      } else if (t < 17) {
        // 9-17s: Amber reroute lit across concourse down to PF 3 Fallback Express T3
        t1X = 28;
        t2X = OFFSCREEN_END;
        t3X = 18;
        passengerProgress = clamp01((t - 9.5) / 7.0) * 0.85;
        phaseKey = "f2";
        nextTelemetry = {
          caption: `Backup route active • Passengers crossing concourse to ${resolveTrainName(fallbackTrain)} (Platform 3)`,
          stepTag: "2/5 • PF 3 REROUTE",
          signal1: "red",
          signal2: "red",
          signal3: "amber",
          t1Doors: true,
          t2Doors: false,
          fbDoors: metroDoorsOpen,
          fallbackActive: true,
        };
      } else if (t < 21) {
        // 17-21s: Passengers board T3 (Fallback) on PF 3; T3 doors close & signal clears
        t1X = 28;
        t2X = OFFSCREEN_END;
        t3X = 18;
        passengerProgress = 0.85 + clamp01((t - 17) / 2.6) * 0.15;
        phaseKey = "f3";
        nextTelemetry = {
          caption: `Passengers boarding ${resolveTrainName(fallbackTrain)} on Platform 3 • Signal clearing`,
          stepTag: "3/5 • BOARDING",
          signal1: "red",
          signal2: "red",
          signal3: t > 19.8 ? "green" : "amber",
          t1Doors: true,
          t2Doors: false,
          fbDoors: metroDoorsOpen,
          fallbackActive: true,
        };
      } else if (t < 28) {
        // 21-28s: T3 (Fallback Express) accelerates completely off-screen (+18 -> +265)
        t1X = 28;
        t2X = OFFSCREEN_END;
        const p3 = easeInQuad((t - 21) / 7);
        t3X = 18 + p3 * (OFFSCREEN_END - 18);
        phaseKey = "f4";
        nextTelemetry = {
          caption: `${resolveTrainName(fallbackTrain)} departing Platform 3 • Intercity Metro running on schedule`,
          stepTag: "4/5 • RECOVERED",
          signal1: "green",
          signal2: "red",
          signal3: "green",
          t1Doors: false,
          t2Doors: false,
          fbDoors: metroDoorsOpen,
          fallbackActive: true,
        };
      } else {
        // 28-32s: T1 clears completely off-screen (+28 -> +265) before reset
        const p1 = easeInQuad((t - 28) / 4);
        t1X = 28 + p1 * (OFFSCREEN_END - 28);
        t2X = OFFSCREEN_END;
        t3X = OFFSCREEN_END;
        phaseKey = "f5";
        nextTelemetry = {
          caption: `Corridor cleared • Next cycle ready`,
          stepTag: "5/5 • CLEAR",
          signal1: "green",
          signal2: "red",
          signal3: "amber",
          t1Doors: false,
          t2Doors: false,
          fbDoors: metroDoorsOpen,
          fallbackActive: true,
        };
      }
    }

    if (t1GroupRef.current) t1GroupRef.current.position.x = t1X;
    if (t2GroupRef.current) t2GroupRef.current.position.x = t2X;
    if (t3GroupRef.current) t3GroupRef.current.position.x = t3X;
    fbProgressRef.current = fbU;

    // Derive exact wheel speed from frame-to-frame delta displacement (ignore wrap reset jumps)
    const safeDt = Math.max(dt, 0.001);
    const totalViaductLen = metroViaductCurve.getLength();
    const dT1 = Math.abs(t1X - prevPosRef.current.t1);
    const dT2 = Math.abs(t2X - prevPosRef.current.t2);
    const dT3 = Math.abs(t3X - prevPosRef.current.t3);
    const dFb = Math.abs(fbU - prevPosRef.current.fbU) * totalViaductLen;

    t1SpeedRef.current = dT1 > 40 ? 0 : dT1 / safeDt;
    t2SpeedRef.current = dT2 > 40 ? 0 : dT2 / safeDt;
    t3SpeedRef.current = dT3 > 40 ? 0 : dT3 / safeDt;
    fbSpeedRef.current = dFb > 40 ? 0 : dFb / safeDt;

    prevPosRef.current = { t1: t1X, t2: t2X, t3: t3X, fbU };

    if (passengersRef.current && headsRef.current) {
      const curve = mode === "normal" ? normalCurve : fallbackCurve;
      for (let i = 0; i < PASSENGER_COUNT; i++) {
        if (i < TRANSFER_COUNT) {
          if (passengerProgress < 0) {
            dummy.scale.set(0, 0, 0);
            dummy.position.set(0, -10, 0);
            dummy.updateMatrix();
            passengersRef.current.setMatrixAt(i, dummy.matrix);
            headsRef.current.setMatrixAt(i, dummy.matrix);
          } else {
            const stagger = (i / TRANSFER_COUNT) * 0.28;
            const u = clamp01(passengerProgress * 1.28 - stagger);
            curve.getPointAt(u, tmpPos);
            const lateral = ((i % 3) - 1) * 0.45;
            const strideBob = Math.abs(Math.sin(clockRef.current * 9 + i * 1.3)) * 0.08;

            dummy.scale.set(1, 1, 1);
            dummy.position.set(tmpPos.x + lateral, tmpPos.y + 0.62 + strideBob, tmpPos.z);
            dummy.updateMatrix();
            passengersRef.current.setMatrixAt(i, dummy.matrix);

            dummy.position.set(tmpPos.x + lateral, tmpPos.y + 1.36 + strideBob, tmpPos.z);
            dummy.updateMatrix();
            headsRef.current.setMatrixAt(i, dummy.matrix);

            if (luggageRef.current) {
              if (i % 3 === 0) {
                dummy.position.set(tmpPos.x + lateral + 0.36, tmpPos.y + 0.26, tmpPos.z);
                dummy.scale.set(1, 1, 1);
              } else {
                dummy.position.set(0, -10, 0);
                dummy.scale.set(0, 0, 0);
              }
              dummy.updateMatrix();
              luggageRef.current.setMatrixAt(i, dummy.matrix);
            }
          }
        } else {
          // Continuous platform commuters walking along PF 1/2 and PF 3
          const idx = i - TRANSFER_COUNT;
          const isPf3 = idx >= 7;
          const laneZ = isPf3 ? 15.2 + (idx % 2) * 1.2 : -1.2 + (idx % 3) * 0.9;
          const dir = idx % 2 === 0 ? 1 : -1;
          const walkSpan = 88;
          const phase = ((clockRef.current * (2.6 + (idx % 3) * 0.4) + idx * 11) % walkSpan);
          const wx = dir > 0 ? -44 + phase : 44 - phase;
          const strideBob = Math.abs(Math.sin(clockRef.current * 8.5 + idx)) * 0.07;

          dummy.scale.set(1, 1, 1);
          dummy.position.set(wx, 0.84 + 0.62 + strideBob, laneZ);
          dummy.updateMatrix();
          passengersRef.current.setMatrixAt(i, dummy.matrix);

          dummy.position.set(wx, 0.84 + 1.36 + strideBob, laneZ);
          dummy.updateMatrix();
          headsRef.current.setMatrixAt(i, dummy.matrix);

          if (luggageRef.current) {
            if (idx % 4 === 0) {
              dummy.position.set(wx + dir * 0.35, 0.84 + 0.26, laneZ);
              dummy.scale.set(1, 1, 1);
            } else {
              dummy.position.set(0, -10, 0);
              dummy.scale.set(0, 0, 0);
            }
            dummy.updateMatrix();
            luggageRef.current.setMatrixAt(i, dummy.matrix);
          }
        }
      }
      passengersRef.current.instanceMatrix.needsUpdate = true;
      headsRef.current.instanceMatrix.needsUpdate = true;
      if (luggageRef.current) luggageRef.current.instanceMatrix.needsUpdate = true;
    }

    if (phaseKey !== lastPhaseRef.current) {
      lastPhaseRef.current = phaseKey;
      setTelemetry(nextTelemetry);
      onTelemetryChange(nextTelemetry);
    }

    // Project 3D anchor coordinates to 3 clean staggered platform/train pills
    const activeLane: OverlayLabelKey =
      mode === "fallback"
        ? phaseKey === "f1"
          ? "t1"
          : "t3"
        : phaseKey === "n3" || phaseKey === "n4"
          ? "t2"
          : "t1";

    const projectToOverlay = (
      key: OverlayLabelKey,
      wx: number,
      wy: number,
      wz: number
    ) => {
      const el = labelRefs.current[key];
      if (!el) return;
      const v = projVecRef.current.set(wx, wy, wz).project(camera);
      const visible = v.z >= -1 && v.z <= 1;
      const px = (v.x * 0.5 + 0.5) * size.width;
      const py = (-v.y * 0.5 + 0.5) * size.height;
      const inBounds =
        visible &&
        px > 24 &&
        px < size.width - 24 &&
        py > 16 &&
        py < size.height - 16;
      el.style.opacity = inBounds ? (key === activeLane ? "1" : "0.6") : "0";
      if (inBounds) {
        el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
    };

    // Stagger 3 platform/train pills at separated coordinates so they never pile up
    projectToOverlay("t1", -34, 4.8, -11.0);
    projectToOverlay("t2", 0, 6.4, -0.5);
    projectToOverlay("t3", 32, 4.8, 14.5);
  });

  const corridorTheme = useMemo(() => resolveCorridorTheme(station), [station]);

  return (
    <>
      <color attach="background" args={[corridorTheme.weatherAtmosphere.skyHorizon]} />
      <fog
        attach="fog"
        args={[
          corridorTheme.weatherAtmosphere.skyHorizon,
          corridorTheme.weatherAtmosphere.fogNear,
          corridorTheme.weatherAtmosphere.fogFar,
        ]}
      />
      <SkyGradientDome />
      <SunHaloSprite />
      <MorningMistRibbons fogVelocityKmh={fogVelocityKmh} reducedMotion={reducedMotion} />
      <BoundedCameraControls />

      {/* Warm Morning Sun & Cool Sky Fill Lighting */}
      <ambientLight intensity={0.45} color="#FFFFFF" />
      <hemisphereLight args={["#BCE0FD", "#A69E92", 0.72]} />
      <directionalLight
        position={[95, 78, -95]}
        intensity={2.1}
        color="#FFF3DC"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-65}
        shadow-camera-right={65}
        shadow-camera-top={55}
        shadow-camera-bottom={-55}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
      />
      <directionalLight position={[-40, 25, 45]} intensity={0.45} color="#DCEEFF" />

      <Suspense fallback={null}>
        <Environment resolution={256} frames={1}>
          <Lightformer
            form="rect"
            intensity={2.1}
            position={[0, 24, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[65, 24, 1]}
            color="#FFFDF8"
          />
          <Lightformer
            form="rect"
            intensity={1.2}
            position={[-35, 16, 30]}
            scale={[30, 12, 1]}
            color="#BAE6FD"
          />
        </Environment>
      </Suspense>

      <CityEnvironment stationCode={station} />

      <StationInfrastructure
        signal1Aspect={telemetry.signal1}
        signal2Aspect={telemetry.signal2}
        signal3Aspect={telemetry.signal3}
        fallbackActive={telemetry.fallbackActive}
      />

      {/* Ground Express Train 1 (Track 1 / PF 1: Z = -11.0) */}
      <group ref={t1GroupRef} position={[-92, 0, -11.0]}>
        <IndianRailConsist
          variant="primary"
          trainNo={train1}
          coachCode="B1"
          speedMsRef={t1SpeedRef}
          doorsOpen={telemetry.t1Doors}
          headlightOn
        />
      </group>

      {/* Connecting Express Train 2 (Track 2 / PF 2: Z = -6.2) */}
      <group ref={t2GroupRef} position={[28, 0, -6.2]}>
        <IndianRailConsist
          variant="connecting"
          trainNo={train2}
          coachCode="A1"
          speedMsRef={t2SpeedRef}
          doorsOpen={telemetry.t2Doors}
          headlightOn
        />
      </group>

      {/* Lower-Level Fallback Express Train 3 (Track 3 / PF 3: Z = +5.2 — Classic Maroon/Cream) */}
      <group ref={t3GroupRef} position={[18, 0, 5.2]}>
        <IndianRailConsist
          variant="fallback"
          trainNo={fallbackTrain}
          coachCode="S4"
          speedMsRef={t3SpeedRef}
          doorsOpen={telemetry.fallbackActive && clockRef.current % 32 >= 9 && clockRef.current % 32 < 20}
          headlightOn
        />
      </group>

      {/* Elevated Intercity Metro Consist (Normal Intercity Service along viaductCurve) */}
      <group ref={fbGroupRef}>
        <ElevatedMetroConsist
          trainNo={fallbackTrain}
          speedMsRef={fbSpeedRef}
          fallbackActive={false}
          doorsOpen={telemetry.fbDoors}
          viaductCurve={metroViaductCurve}
          curveProgressRef={fbProgressRef}
        />
      </group>

      {/* Instanced Passenger Agents + Wheeled Trolley Bags */}
      <instancedMesh
        ref={passengersRef}
        args={[bodyGeo, undefined, PASSENGER_COUNT]}
        castShadow
      >
        <meshStandardMaterial roughness={0.62} />
      </instancedMesh>
      <instancedMesh
        ref={headsRef}
        args={[headGeo, undefined, PASSENGER_COUNT]}
        castShadow
      >
        <meshStandardMaterial color="#F1C27D" roughness={0.65} />
      </instancedMesh>
      <instancedMesh
        ref={luggageRef}
        args={[luggageGeo, undefined, PASSENGER_COUNT]}
        castShadow
      >
        <meshStandardMaterial color="#1E293B" roughness={0.5} metalness={0.25} />
      </instancedMesh>
    </>
  );
};

export const JunctionStationStory: React.FC<JunctionStationStoryProps> = ({
  train1 = "--",
  train2 = "--",
  fallbackTrainNo,
  station = "HUB",
  status = "SAFE",
  fogVelocityKmh,
  transferMinutes,
  className = "",
}) => {
  const defaultMode: StoryMode =
    status === "CRITICAL" || status === "AT_RISK" ? "fallback" : "normal";

  const [mode, setMode] = useState<StoryMode>(defaultMode);
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [playing, setPlaying] = useState(!prefersReducedMotion);
  const [replayNonce, setReplayNonce] = useState(0);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        setPlaying(false);
      } else if (!prefersReducedMotion) {
        setPlaying(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [prefersReducedMotion]);
  const labelRefs = useRef<Record<OverlayLabelKey, HTMLDivElement | null>>({
    t1: null,
    t2: null,
    t3: null,
  });
  const [hudTelemetry, setHudTelemetry] = useState<StoryTelemetry>({
    caption: `${resolveTrainName(train1)} approaching ${resolveStationDisplayName(station)}...`,
    stepTag: "1/3 • ARRIVAL",
    signal1: "amber",
    signal2: "amber",
    signal3: "amber",
    t1Doors: false,
    t2Doors: true,
    fbDoors: false,
    fallbackActive: defaultMode === "fallback",
  });

  useEffect(() => {
    setMode(status === "CRITICAL" ? "fallback" : "normal");
  }, [status]);

  const resolvedFallback =
    fallbackTrainNo && fallbackTrainNo.trim() ? fallbackTrainNo : "ALT";

  const statusPills = (
    <>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#005B7F]/20 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#005B7F] shadow-sm backdrop-blur-md sm:text-xs">
        <span
          className={`h-2 w-2 rounded-full ${
            mode === "fallback" ? "bg-amber-500" : "bg-emerald-500"
          }`}
        />
        {hudTelemetry.stepTag}
      </span>
      {typeof fogVelocityKmh === "number" && (
        <span className="rounded-full border border-slate-200 bg-white/95 px-2.5 py-1 font-mono text-[11px] tabular-nums text-slate-700 shadow-sm backdrop-blur-md sm:text-xs">
          {Math.round(fogVelocityKmh)} km/h
        </span>
      )}
      {typeof transferMinutes === "number" && (
        <span className="rounded-full border border-slate-200 bg-white/95 px-2.5 py-1 font-mono text-[11px] tabular-nums text-slate-700 shadow-sm backdrop-blur-md sm:text-xs">
          {transferMinutes}m buffer
        </span>
      )}
    </>
  );

  return (
    <div className={`flex w-full max-w-full flex-col gap-2.5 ${className}`} data-testid="junction-station-story">
      {/* Mobile (< sm): Status Strip ABOVE 3D Canvas */}
      <div className="flex flex-wrap items-center gap-1.5 sm:hidden">{statusPills}</div>

      {/* 3D Viewport Container — Standing Rectangular Frame */}
      <div className="relative h-[420px] w-full max-w-full overflow-hidden rounded-2xl border border-[#C8DCE5] bg-[#DCECF8] sm:h-[480px] lg:h-[520px]">
        {/* Desktop (>= sm): Overlaid Top-Left Status Pills */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-10 hidden flex-wrap items-center gap-1.5 sm:flex">
          {statusPills}
        </div>

        {/* 3D Isometric WebGL Canvas */}
        <SceneErrorBoundary
          fallback={
            <div className="flex h-full w-full items-center justify-center bg-[#DCECF8] text-xs font-medium text-[#102F46]">
              3D Junction view paused — live telemetry remains active below.
            </div>
          }
        >
          <Canvas
            orthographic
            shadows={{ type: THREE.PCFShadowMap }}
            dpr={[1, 2]}
            gl={{ antialias: true }}
            camera={{ position: [44, 28, 60], zoom: 11, near: -150, far: 400 }}
          >
            <JunctionSceneContent
              mode={mode}
              playing={playing}
              replayNonce={replayNonce}
              train1={train1}
              train2={train2}
              fallbackTrain={resolvedFallback}
              station={station}
              fogVelocityKmh={fogVelocityKmh}
              reducedMotion={prefersReducedMotion}
              onTelemetryChange={setHudTelemetry}
              labelRefs={labelRefs}
            />
          </Canvas>
        </SceneErrorBoundary>

        {/* Projected 2D Platform/Train Pills (3 clean staggered lanes, active=100%, inactive=60%) */}
        <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
          <div
            ref={(el) => {
              labelRefs.current.t1 = el;
            }}
            style={{ opacity: 0 }}
            className="absolute left-0 top-0 whitespace-nowrap rounded-full border border-[#1E6FA8]/40 bg-white/95 px-2 py-0.5 text-[10px] font-semibold tracking-tight text-[#1E6FA8] shadow-sm backdrop-blur-sm transition-opacity duration-200"
          >
            PF 1 · {train1}
          </div>
          <div
            ref={(el) => {
              labelRefs.current.t2 = el;
            }}
            style={{ opacity: 0 }}
            className="absolute left-0 top-0 whitespace-nowrap rounded-full border border-[#0E7490]/40 bg-white/95 px-2 py-0.5 text-[10px] font-semibold tracking-tight text-[#0E7490] shadow-sm backdrop-blur-sm transition-opacity duration-200"
          >
            PF 2 · {train2}
          </div>
          <div
            ref={(el) => {
              labelRefs.current.t3 = el;
            }}
            style={{ opacity: 0 }}
            className={`absolute left-0 top-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-tight shadow-sm backdrop-blur-sm transition-opacity duration-200 ${
              hudTelemetry.fallbackActive
                ? "border border-[#F59E0B]/70 bg-[#FFFBEB]/95 text-[#B45309]"
                : "border border-[#7F1D1D]/40 bg-white/95 text-[#7F1D1D]"
            }`}
          >
            PF 3 · {resolvedFallback}
          </div>
        </div>

        {/* Desktop (>= sm): Bottom Floating Glassmorphic HUD Bar */}
        <div className="absolute inset-x-3 bottom-3 z-20 hidden flex-col gap-2 rounded-xl border border-white/75 bg-white/90 px-3.5 py-2.5 shadow-md backdrop-blur-md sm:flex">
          <p className="px-0.5 text-xs leading-snug font-medium text-[#102F46]">
            {hudTelemetry.caption}
          </p>

          <div className="flex flex-nowrap items-center justify-between gap-2">
            <div
              className="inline-flex shrink-0 flex-nowrap rounded-lg border border-slate-200 bg-slate-100/80 p-0.5"
              role="group"
              aria-label="Junction transfer scenario"
            >
              <button
                type="button"
                onClick={() => setMode("normal")}
                className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  mode === "normal"
                    ? "bg-[#005B7F] text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Normal Transfer
              </button>
              <button
                type="button"
                onClick={() => setMode("fallback")}
                className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  mode === "fallback"
                    ? "bg-[#F59E0B] text-slate-950 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Missed Train → Fallback
              </button>
            </div>

            <div className="flex shrink-0 flex-nowrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                aria-label={playing ? "Pause animation" : "Play animation"}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setReplayNonce((n) => n + 1);
                  setPlaying(true);
                }}
                aria-label="Replay animation"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile (< sm): Unobstructed Story Caption + Controls BELOW Canvas */}
      <div className="flex flex-col gap-2 sm:hidden">
        <p className="text-xs leading-relaxed font-medium text-[#102F46]">
          {hudTelemetry.caption}
        </p>

        <div className="flex flex-nowrap items-center justify-between gap-2">
          <div
            className="inline-flex shrink-0 flex-nowrap rounded-lg border border-slate-200 bg-slate-100/90 p-0.5"
            role="group"
            aria-label="Junction transfer scenario mobile"
          >
            <button
              type="button"
              onClick={() => setMode("normal")}
              className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                mode === "normal"
                  ? "bg-[#005B7F] text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Normal Transfer
            </button>
            <button
              type="button"
              onClick={() => setMode("fallback")}
              className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                mode === "fallback"
                  ? "bg-[#F59E0B] text-slate-950 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Fallback
            </button>
          </div>

          <div className="flex shrink-0 flex-nowrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? "Pause animation" : "Play animation"}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setReplayNonce((n) => n + 1);
                setPlaying(true);
              }}
              aria-label="Replay animation"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
