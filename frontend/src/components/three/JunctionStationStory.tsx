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
  Html,
  Lightformer,
  OrbitControls,
} from "@react-three/drei";
import * as THREE from "three";
import { Pause, Play, RotateCcw } from "lucide-react";
import { CityEnvironment } from "./CityEnvironment";
import { IndianRailConsist } from "./IndianRailConsist";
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

const PASSENGER_COUNT = 12;

interface StoryTelemetry {
  caption: string;
  stepTag: string;
  signal1: SignalAspect;
  signal2: SignalAspect;
  signal3: SignalAspect;
  t1Doors: boolean;
  t2Doors: boolean;
  fbDoors: boolean;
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

interface SceneProps {
  mode: StoryMode;
  playing: boolean;
  replayNonce: number;
  train1: string;
  train2: string;
  fallbackTrain: string;
  station: string;
  onTelemetryChange: (t: StoryTelemetry) => void;
}

const BoundedCameraControls: React.FC = () => {
  const { camera, size } = useThree();
  const minSafeZoom = Math.max(size.width / 130, 8.0);
  const initialZoom = Math.min(Math.max(size.width / 115, minSafeZoom), 11.5);

  useEffect(() => {
    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = Math.max(initialZoom, minSafeZoom);
      camera.updateProjectionMatrix();
    }
  }, [camera, initialZoom, minSafeZoom]);

  return (
    <OrbitControls
      target={[0, 1.5, 0]}
      enableRotate
      enablePan
      minPolarAngle={0.45}
      maxPolarAngle={1.08}
      minZoom={minSafeZoom}
      maxZoom={22}
      onChange={(e) => {
        const ctrl = e?.target;
        if (!ctrl) return;
        ctrl.target.x = THREE.MathUtils.clamp(ctrl.target.x, -28, 28);
        ctrl.target.y = 1.5;
        ctrl.target.z = THREE.MathUtils.clamp(ctrl.target.z, -14, 14);
        if (camera instanceof THREE.OrthographicCamera && camera.zoom < minSafeZoom) {
          camera.zoom = minSafeZoom;
          camera.updateProjectionMatrix();
        }
      }}
    />
  );
};

const JunctionSceneContent: React.FC<SceneProps> = ({
  mode,
  playing,
  replayNonce,
  train1,
  train2,
  fallbackTrain,
  station,
  onTelemetryChange,
}) => {
  const t1GroupRef = useRef<THREE.Group>(null);
  const t2GroupRef = useRef<THREE.Group>(null);
  const fbGroupRef = useRef<THREE.Group>(null);

  const t1SpeedRef = useRef(0);
  const t2SpeedRef = useRef(0);
  const fbSpeedRef = useRef(0);

  const clockRef = useRef(0);
  const lastPhaseRef = useRef("");

  const [telemetry, setTelemetry] = useState<StoryTelemetry>({
    caption: "Train 1 approaching junction...",
    stepTag: "ARRIVAL",
    signal1: "amber",
    signal2: "amber",
    signal3: "amber",
    t1Doors: false,
    t2Doors: true,
    fbDoors: false,
  });

  const passengersRef = useRef<THREE.InstancedMesh>(null);
  const headsRef = useRef<THREE.InstancedMesh>(null);

  const bodyGeo = useMemo(
    () => new THREE.CapsuleGeometry(0.18, 0.72, 6, 10),
    []
  );
  const headGeo = useMemo(() => new THREE.SphereGeometry(0.15, 10, 10), []);

  useEffect(() => {
    return () => {
      bodyGeo.dispose();
      headGeo.dispose();
    };
  }, [bodyGeo, headGeo]);

  // Passenger transfer curves
  // Normal: PF 1 edge (Z = -7.2) -> across island platform -> PF 2 edge (Z = -2.4)
  const normalCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-4, 0.84, -7.2),
        new THREE.Vector3(-2, 0.84, -5.8),
        new THREE.Vector3(0, 0.84, -4.4),
        new THREE.Vector3(2, 0.84, -2.5),
      ]),
    []
  );

  // Fallback: PF 1 (Z = -6.8) -> FOB stair up (X=0, Z=-6.5 -> -2.5, Y=0.84 -> 6.2) -> FOB skybridge (Z=-2.5 -> +3.0, Y=6.2) -> PF 3 stair down (Z=+3.0 -> +7.0, Y=6.2 -> 0.84) -> PF 3 boarding (Z=+7.2)
  const fallbackCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-3, 0.84, -7.0),
        new THREE.Vector3(0, 0.84, -6.5),
        new THREE.Vector3(0, 3.6, -4.5),
        new THREE.Vector3(0, 6.28, -2.2),
        new THREE.Vector3(0, 6.28, 0.5),
        new THREE.Vector3(0, 6.28, 3.0),
        new THREE.Vector3(0, 3.6, 5.0),
        new THREE.Vector3(0, 0.84, 7.0),
        new THREE.Vector3(2.5, 0.84, 7.25),
      ]),
    []
  );

  useEffect(() => {
    clockRef.current = 0;
    lastPhaseRef.current = "";
  }, [mode, replayNonce]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpPos = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (playing) {
      clockRef.current += dt;
    }

    const duration = mode === "normal" ? 24 : 28;
    const t = clockRef.current % duration;

    let t1X = 28;
    let t2X = 28;
    let fbX = 28;
    let t1V = 0;
    let t2V = 0;
    let fbV = 0;
    let phaseKey = "";
    let nextTelemetry: StoryTelemetry;

    let passengerProgress = -1; // < 0 means hidden/inside train

    if (mode === "normal") {
      if (t < 5) {
        // 0-5s: T1 arrives from -92 to +28
        const p = easeOutCubic(t / 5);
        t1X = -92 + p * 120;
        t1V = (1 - p) * 26;
        t2X = 28;
        fbX = 28;
        phaseKey = "n1";
        nextTelemetry = {
          caption: `Train ${train1} arriving on PF 1 (${station})`,
          stepTag: "1/4 • ARRIVAL",
          signal1: "amber",
          signal2: "amber",
          signal3: "amber",
          t1Doors: false,
          t2Doors: true,
          fbDoors: false,
        };
      } else if (t < 11) {
        // 5-11s: T1 doors open, passengers walk PF 1 -> PF 2
        t1X = 28;
        t2X = 28;
        fbX = 28;
        passengerProgress = clamp01((t - 5.5) / 5.0);
        phaseKey = "n2";
        nextTelemetry = {
          caption: `Passengers transferring PF 1 → PF 2 to Train ${train2}`,
          stepTag: "2/4 • TRANSFER",
          signal1: "red",
          signal2: "amber",
          signal3: "amber",
          t1Doors: true,
          t2Doors: true,
          fbDoors: false,
        };
      } else if (t < 14) {
        // 11-14s: Boarding complete, Signal 2 clears to green
        t1X = 28;
        t2X = 28;
        fbX = 28;
        phaseKey = "n3";
        nextTelemetry = {
          caption: `Doors locked • Signal cleared for Train ${train2}`,
          stepTag: "3/4 • CLEARANCE",
          signal1: "red",
          signal2: "green",
          signal3: "amber",
          t1Doors: false,
          t2Doors: false,
          fbDoors: false,
        };
      } else if (t < 21) {
        // 14-21s: T2 accelerates out +28 -> +128
        const p = easeInQuad((t - 14) / 7);
        t1X = 28;
        t2X = 28 + p * 100;
        t2V = p * 30;
        fbX = 28;
        phaseKey = "n4";
        nextTelemetry = {
          caption: `Train ${train2} departed on schedule`,
          stepTag: "4/4 • DEPARTED",
          signal1: "red",
          signal2: "green",
          signal3: "amber",
          t1Doors: false,
          t2Doors: false,
          fbDoors: false,
        };
      } else {
        // 21-24s: Hold before loop
        t1X = 28;
        t2X = 128;
        fbX = 28;
        phaseKey = "n5";
        nextTelemetry = {
          caption: `Connection successful • Next cycle ready`,
          stepTag: "COMPLETE",
          signal1: "amber",
          signal2: "red",
          signal3: "amber",
          t1Doors: false,
          t2Doors: false,
          fbDoors: false,
        };
      }
    } else {
      // FALLBACK SEQUENCE (0-28s)
      if (t < 6) {
        // 0-6s: T1 arrives late while T2 already departs!
        const p1 = easeOutCubic(t / 6);
        t1X = -92 + p1 * 120;
        t1V = (1 - p1) * 20;

        const p2 = easeInQuad(clamp01((t - 1.2) / 4.8));
        t2X = 28 + p2 * 100;
        t2V = p2 * 30;
        fbX = 28;
        phaseKey = "f1";
        nextTelemetry = {
          caption: `Fog delay: Train ${train2} departed before Train ${train1} halted`,
          stepTag: "1/4 • MISSED",
          signal1: "amber",
          signal2: "red",
          signal3: "amber",
          t1Doors: false,
          t2Doors: false,
          fbDoors: false,
        };
      } else if (t < 15.5) {
        // 6-15.5s: Passengers cross Foot Overbridge PF 1 -> PF 3
        t1X = 28;
        t2X = 128;
        fbX = 28;
        passengerProgress = clamp01((t - 6.5) / 8.5);
        phaseKey = "f2";
        nextTelemetry = {
          caption: `Rerouting via Foot Overbridge to Standby Train ${fallbackTrain} (PF 3)`,
          stepTag: "2/4 • FOB REROUTE",
          signal1: "red",
          signal2: "red",
          signal3: "amber",
          t1Doors: true,
          t2Doors: false,
          fbDoors: true,
        };
      } else if (t < 18.5) {
        // 15.5-18.5s: Fallback doors close, PF 3 signal clears
        t1X = 28;
        t2X = 128;
        fbX = 28;
        phaseKey = "f3";
        nextTelemetry = {
          caption: `Fallback boarding complete • PF 3 signal cleared`,
          stepTag: "3/4 • CLEARANCE",
          signal1: "red",
          signal2: "red",
          signal3: "green",
          t1Doors: false,
          t2Doors: false,
          fbDoors: false,
        };
      } else if (t < 25.5) {
        // 18.5-25.5s: Fallback train departs on yellow lane!
        const p3 = easeInQuad((t - 18.5) / 7);
        t1X = 28;
        t2X = 128;
        fbX = 28 + p3 * 100;
        fbV = p3 * 28;
        phaseKey = "f4";
        nextTelemetry = {
          caption: `Fallback Train ${fallbackTrain} departed from PF 3`,
          stepTag: "4/4 • RECOVERED",
          signal1: "red",
          signal2: "red",
          signal3: "green",
          t1Doors: false,
          t2Doors: false,
          fbDoors: false,
        };
      } else {
        t1X = 28;
        t2X = 128;
        fbX = 128;
        phaseKey = "f5";
        nextTelemetry = {
          caption: `Fallback recovery complete • Next cycle ready`,
          stepTag: "COMPLETE",
          signal1: "amber",
          signal2: "red",
          signal3: "amber",
          t1Doors: false,
          t2Doors: false,
          fbDoors: false,
        };
      }
    }

    if (t1GroupRef.current) t1GroupRef.current.position.x = t1X;
    if (t2GroupRef.current) t2GroupRef.current.position.x = t2X;
    if (fbGroupRef.current) fbGroupRef.current.position.x = fbX;

    t1SpeedRef.current = t1V;
    t2SpeedRef.current = t2V;
    fbSpeedRef.current = fbV;

    // Update instanced passenger agents
    if (passengersRef.current && headsRef.current) {
      const curve = mode === "normal" ? normalCurve : fallbackCurve;
      for (let i = 0; i < PASSENGER_COUNT; i++) {
        if (passengerProgress < 0) {
          dummy.scale.set(0, 0, 0);
          dummy.position.set(0, -10, 0);
          dummy.updateMatrix();
          passengersRef.current.setMatrixAt(i, dummy.matrix);
          headsRef.current.setMatrixAt(i, dummy.matrix);
        } else {
          // Stagger each passenger slightly along the curve
          const stagger = (i / PASSENGER_COUNT) * 0.28;
          const u = clamp01(passengerProgress * 1.28 - stagger);
          curve.getPointAt(u, tmpPos);
          const lateral = ((i % 3) - 1) * 0.42;
          const strideBob = Math.abs(Math.sin(clockRef.current * 9 + i * 1.3)) * 0.08;

          dummy.scale.set(1, 1, 1);
          dummy.position.set(tmpPos.x + lateral, tmpPos.y + 0.54 + strideBob, tmpPos.z);
          dummy.updateMatrix();
          passengersRef.current.setMatrixAt(i, dummy.matrix);

          dummy.position.set(tmpPos.x + lateral, tmpPos.y + 1.18 + strideBob, tmpPos.z);
          dummy.updateMatrix();
          headsRef.current.setMatrixAt(i, dummy.matrix);
        }
      }
      passengersRef.current.instanceMatrix.needsUpdate = true;
      headsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (phaseKey !== lastPhaseRef.current) {
      lastPhaseRef.current = phaseKey;
      setTelemetry(nextTelemetry);
      onTelemetryChange(nextTelemetry);
    }
  });

  return (
    <>
      <color attach="background" args={["#F0F9FF"]} />
      <fog attach="fog" args={["#F0F9FF", 95, 225]} />
      <BoundedCameraControls />

      {/* Crisp Daylight & Sky Lighting + Lightformers for Metallic Rails/Glass */}
      <ambientLight intensity={0.72} />
      <hemisphereLight args={["#E0F2FE", "#CBD5E1", 0.65]} />
      <directionalLight
        position={[45, 65, 35]}
        intensity={1.75}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-70}
        shadow-camera-right={70}
        shadow-camera-top={45}
        shadow-camera-bottom={-45}
        shadow-bias={-0.0004}
      />
      <Suspense fallback={null}>
        <Environment frames={1} resolution={256}>
          <Lightformer
            form="rect"
            intensity={2.2}
            position={[0, 18, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[60, 20, 1]}
            color="#FFFFFF"
          />
          <Lightformer
            form="rect"
            intensity={1.1}
            position={[-30, 12, -25]}
            scale={[25, 10, 1]}
            color="#BAE6FD"
          />
        </Environment>
      </Suspense>

      {/* Surrounding Urban City & Station Forecourt */}
      <CityEnvironment />

      {/* Station Infrastructure & 3 Broad-Gauge Tracks */}
      <StationInfrastructure
        signal1Aspect={telemetry.signal1}
        signal2Aspect={telemetry.signal2}
        signal3Aspect={telemetry.signal3}
      />

      {/* Train 1 (Track 1: Z = -10) */}
      <group ref={t1GroupRef} position={[-92, 0, -10]}>
        <IndianRailConsist
          variant="primary"
          trainNo={train1}
          coachCode="B1"
          speedMsRef={t1SpeedRef}
          doorsOpen={telemetry.t1Doors}
          headlightOn
        />
        <Html position={[-8, 5.4, 0]} center zIndexRange={[10, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded-full border border-[#005B7F]/30 bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold tracking-tight text-[#005B7F] shadow-sm backdrop-blur-sm">
            T1 · {train1}
          </div>
        </Html>
      </group>

      {/* Train 2 (Track 2: Z = 0) */}
      <group ref={t2GroupRef} position={[28, 0, 0]}>
        <IndianRailConsist
          variant="connecting"
          trainNo={train2}
          coachCode="A1"
          speedMsRef={t2SpeedRef}
          doorsOpen={telemetry.t2Doors}
          headlightOn
        />
        <Html position={[-8, 5.4, 0]} center zIndexRange={[10, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded-full border border-[#0E7490]/30 bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold tracking-tight text-[#0E7490] shadow-sm backdrop-blur-sm">
            T2 · {train2}
          </div>
        </Html>
      </group>

      {/* Fallback Train (Track 3 Yellow Lane: Z = +9.5) */}
      <group ref={fbGroupRef} position={[28, 0, 9.5]}>
        <IndianRailConsist
          variant="fallback"
          trainNo={fallbackTrain}
          coachCode="S2"
          speedMsRef={fbSpeedRef}
          doorsOpen={telemetry.fbDoors}
          headlightOn={mode === "fallback"}
        />
        <Html position={[-8, 5.4, 0]} center zIndexRange={[10, 0]}>
          <div className="pointer-events-none whitespace-nowrap rounded-full border border-[#F59E0B]/50 bg-[#FFFBEB]/95 px-2.5 py-0.5 text-[11px] font-semibold tracking-tight text-[#B45309] shadow-sm backdrop-blur-sm">
            FB · {fallbackTrain}
          </div>
        </Html>
      </group>

      {/* Animated Passenger Agents (InstancedMesh) */}
      <instancedMesh
        ref={passengersRef}
        args={[bodyGeo, undefined, PASSENGER_COUNT]}
        castShadow
      >
        <meshStandardMaterial color="#005B7F" roughness={0.6} />
      </instancedMesh>
      <instancedMesh
        ref={headsRef}
        args={[headGeo, undefined, PASSENGER_COUNT]}
        castShadow
      >
        <meshStandardMaterial color="#F1C27D" roughness={0.65} />
      </instancedMesh>

      {/* Platform Identification Tags */}
      <Html position={[-22, 5.0, -5.0]} center zIndexRange={[5, 0]}>
        <div className="pointer-events-none whitespace-nowrap rounded-md border border-slate-200 bg-white/90 px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-700 shadow-sm">
          PF 1 &amp; PF 2 · {station}
        </div>
      </Html>
      <Html position={[-22, 5.0, 4.75]} center zIndexRange={[5, 0]}>
        <div className="pointer-events-none whitespace-nowrap rounded-md border border-amber-300 bg-amber-50/95 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-800 shadow-sm">
          PF 3 • FALLBACK
        </div>
      </Html>
    </>
  );
};

export const JunctionStationStory: React.FC<JunctionStationStoryProps> = ({
  train1 = "13352",
  train2 = "12621",
  fallbackTrainNo,
  station = "MAS",
  status = "SAFE",
  fogVelocityKmh,
  transferMinutes,
  className = "",
}) => {
  const defaultMode: StoryMode =
    status === "CRITICAL" || status === "AT_RISK" ? "fallback" : "normal";

  const [mode, setMode] = useState<StoryMode>(defaultMode);
  const [playing, setPlaying] = useState(true);
  const [replayNonce, setReplayNonce] = useState(0);
  const [hudTelemetry, setHudTelemetry] = useState<StoryTelemetry>({
    caption: `Train ${train1} approaching ${station}...`,
    stepTag: "ARRIVAL",
    signal1: "amber",
    signal2: "amber",
    signal3: "amber",
    t1Doors: false,
    t2Doors: true,
    fbDoors: false,
  });

  useEffect(() => {
    setMode(status === "CRITICAL" ? "fallback" : "normal");
  }, [status]);

  const resolvedFallback =
    fallbackTrainNo && fallbackTrainNo.trim() ? fallbackTrainNo : "12418";

  return (
    <div
      className={`relative h-[560px] w-full overflow-hidden rounded-xl border border-[#C8DCE5] bg-[#F0F9FF] sm:h-[620px] lg:h-[680px] ${className}`}
      data-testid="junction-station-story"
    >
      {/* Top-Left Live Status Pill */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#005B7F]/20 bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#005B7F] shadow-sm backdrop-blur-md">
          <span
            className={`h-2 w-2 rounded-full ${
              mode === "fallback" ? "bg-amber-500" : "bg-emerald-500"
            }`}
          />
          {hudTelemetry.stepTag}
        </span>
        {typeof fogVelocityKmh === "number" && (
          <span className="rounded-full border border-slate-200 bg-white/90 px-2.5 py-1 font-mono text-[11px] tabular-nums text-slate-700 shadow-sm backdrop-blur-md">
            {Math.round(fogVelocityKmh)} km/h
          </span>
        )}
        {typeof transferMinutes === "number" && (
          <span className="rounded-full border border-slate-200 bg-white/90 px-2.5 py-1 font-mono text-[11px] tabular-nums text-slate-700 shadow-sm backdrop-blur-md">
            {transferMinutes}m buffer
          </span>
        )}
      </div>

      {/* 3D Isometric WebGL Canvas */}
      <Canvas
        orthographic
        shadows
        dpr={[1, 2]}
        gl={{ antialias: true }}
        camera={{ position: [45, 38, 45], zoom: 9.5, near: -100, far: 300 }}
      >
        <JunctionSceneContent
          mode={mode}
          playing={playing}
          replayNonce={replayNonce}
          train1={train1}
          train2={train2}
          fallbackTrain={resolvedFallback}
          station={station}
          onTelemetryChange={setHudTelemetry}
        />
      </Canvas>

      {/* Bottom Floating Glassmorphic HUD Bar */}
      <div className="absolute inset-x-3 bottom-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/70 bg-white/85 px-3 py-2 shadow-md backdrop-blur-md">
        <p className="min-w-[180px] flex-1 truncate text-xs font-medium text-[#102F46]">
          {hudTelemetry.caption}
        </p>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5"
            role="group"
            aria-label="Junction transfer scenario"
          >
            <button
              type="button"
              onClick={() => setMode("normal")}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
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
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                mode === "fallback"
                  ? "bg-[#F59E0B] text-slate-950 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Missed Train → Fallback
            </button>
          </div>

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
  );
};
