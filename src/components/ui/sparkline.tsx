import {
  animate,
  motion,
  motionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from "motion/react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
} from "react";
import { cn } from "@/lib/utils";

/**
 * Sparkline integrated from 21st.dev (starc007/beui-sparkline, id 50393)
 * and adapted to Kernelraise Winter Intelligence tokens.
 */

const SPRING_LAYOUT = {
  type: "spring",
  stiffness: 360,
  damping: 32,
  mass: 0.6,
} as const;

type XYCurve = "monotone" | "linear";
type XYPathPoint = { x: number; y: number } | null;

const roundCoord = (value: number) => Math.round(value * 100) / 100;

function runs(points: readonly XYPathPoint[]) {
  const out: { x: number; y: number }[][] = [];
  let run: { x: number; y: number }[] = [];
  for (const point of points) {
    if (point) run.push(point);
    else if (run.length) {
      out.push(run);
      run = [];
    }
  }
  if (run.length) out.push(run);
  return out;
}

function tangents(run: { x: number; y: number }[]) {
  const n = run.length;
  const t = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = run[i].x - run[i - 1].x;
    const h1 = run[i + 1].x - run[i].x;
    const s0 = h0 ? (run[i].y - run[i - 1].y) / h0 : 0;
    const s1 = h1 ? (run[i + 1].y - run[i].y) / h1 : 0;
    const p = h0 + h1 ? (s0 * h1 + s1 * h0) / (h0 + h1) : 0;
    t[i] =
      (Math.sign(s0) + Math.sign(s1)) *
      Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p));
  }
  const end = (a: number, b: number, neighbour: number) => {
    const h = run[b].x - run[a].x;
    return h ? (3 * (run[b].y - run[a].y)) / h / 2 - neighbour / 2 : neighbour;
  };
  t[0] = end(0, 1, t[1]);
  t[n - 1] = end(n - 2, n - 1, t[n - 2]);
  return t;
}

function segment(run: { x: number; y: number }[], curve: XYCurve) {
  const [first, ...rest] = run;
  let d = `M${roundCoord(first.x)},${roundCoord(first.y)}`;
  if (!rest.length) return `${d}h0`;
  if (curve === "linear" || run.length === 2) {
    for (const p of rest) d += `L${roundCoord(p.x)},${roundCoord(p.y)}`;
    return d;
  }
  const t = tangents(run);
  for (let i = 1; i < run.length; i++) {
    const a = run[i - 1];
    const b = run[i];
    const dx = (b.x - a.x) / 3;
    d += `C${roundCoord(a.x + dx)},${roundCoord(a.y + dx * t[i - 1])},${roundCoord(b.x - dx)},${roundCoord(b.y - dx * t[i])},${roundCoord(b.x)},${roundCoord(b.y)}`;
  }
  return d;
}

function linePath(points: readonly XYPathPoint[], curve: XYCurve = "monotone") {
  return runs(points)
    .map((run) => segment(run, curve))
    .join("");
}

function areaPath(points: readonly XYPathPoint[], baseline: number, curve: XYCurve = "monotone") {
  return runs(points)
    .filter((run) => run.length > 1)
    .map(
      (run) =>
        `${segment(run, curve)}L${roundCoord(run[run.length - 1].x)},${roundCoord(baseline)}L${roundCoord(run[0].x)},${roundCoord(baseline)}Z`,
    )
    .join("");
}

type XYAnimatedPoint = { x: MotionValue<number>; y: MotionValue<number> };
type XYPointTarget = { key: string; x: number; y: number };

function useAnimatedPoints(targets: XYPointTarget[], reduce: boolean, width: number) {
  const shape = targets.map((target) => target.key).join("\n");
  const create = (previous?: Map<string, XYAnimatedPoint>) =>
    new Map(
      targets.map((target) => [
        target.key,
        previous?.get(target.key) ?? { x: motionValue(target.x), y: motionValue(target.y) },
      ]),
    );
  const [stored, setStored] = useState(() => ({ shape, points: create() }));
  let points = stored.points;
  if (stored.shape !== shape) {
    points = create(stored.points);
    setStored({ shape, points });
  }
  const lastWidth = useRef(width);
  const snapshot = JSON.stringify(targets);

  useLayoutEffect(() => {
    const resized = lastWidth.current !== width;
    lastWidth.current = width;
    const next: XYPointTarget[] = JSON.parse(snapshot);
    const controls: ReturnType<typeof animate>[] = [];
    for (const target of next) {
      const point = points.get(target.key);
      if (!point) continue;
      for (const axis of ["x", "y"] as const) {
        if (reduce || resized) point[axis].jump(target[axis]);
        else controls.push(animate(point[axis], target[axis], SPRING_LAYOUT));
      }
    }
    return () => {
      for (const control of controls) control.stop();
    };
  }, [snapshot, reduce, points, width]);

  return points;
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => setWidth(node.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return { ref, width };
}

function useHoverCapable() {
  const [canHover, setCanHover] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setCanHover(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  return canHover;
}

export interface SparklineProps extends Omit<ComponentProps<"div">, "children"> {
  data: readonly (number | null)[];
  labels?: readonly string[];
  label: string;
  variant?: "line" | "area";
  curve?: XYCurve;
  color?: string;
  height?: number;
  strokeWidth?: number;
  interactive?: boolean;
  formatValue?: (value: number) => string;
}

const DEFAULT_FORMAT = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const PAD = 4;

export function Sparkline({
  data,
  labels,
  label,
  variant = "area",
  curve = "monotone",
  color = "#c34a31",
  height = 56,
  strokeWidth = 2,
  interactive = true,
  formatValue = (value) => DEFAULT_FORMAT.format(value),
  className,
  ...props
}: SparklineProps) {
  const reduce = useReducedMotion() ?? false;
  const canHover = useHoverCapable();
  const gradientId = useId();
  const tooltipId = useId();
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const pointerDriven = useRef(false);

  const values = data.map((value) =>
    typeof value === "number" && Number.isFinite(value) ? value : null,
  );
  const present = values.filter((v): v is number => v !== null);
  const active = activeIndex !== null && activeIndex < values.length ? activeIndex : null;

  const lo = present.length ? Math.min(...present) : 0;
  const hi = present.length ? Math.max(...present) : 1;
  const range = hi - lo || 1;
  const n = values.length;

  const x = (i: number) =>
    PAD + (n <= 1 ? Math.max(0, width - PAD * 2) / 2 : (i / (n - 1)) * Math.max(0, width - PAD * 2));
  const y = (value: number) =>
    hi === lo ? height / 2 : PAD + ((hi - value) / range) * (height - PAD * 2);

  const targets: XYPointTarget[] = [];
  if (width > 0) {
    targets.push({ key: "baseline", x: 0, y: height });
    values.forEach((value, i) => {
      if (value !== null) targets.push({ key: String(i), x: x(i), y: y(value) });
    });
  }

  const points = useAnimatedPoints(targets, reduce, width);
  const ordered = values.map((value, i) => (value === null ? null : (points.get(String(i)) ?? null)));
  const baseline = points.get("baseline");

  const motionValues = [
    ...(baseline ? [baseline.y] : []),
    ...ordered.flatMap((point) => (point ? [point.x, point.y] : [])),
  ];

  const read = (coordinates: number[]) => {
    let cursor = 1;
    return ordered.map((point) =>
      point ? { x: coordinates[cursor++], y: coordinates[cursor++] } : null,
    );
  };

  const line = useTransform(motionValues, (c: number[]) => (baseline ? linePath(read(c), curve) : ""));
  const fill = useTransform(motionValues, (c: number[]) =>
    baseline ? areaPath(read(c), c[0], curve) : "",
  );

  const lastIndex = values.findLastIndex((v) => v !== null);
  const inspecting = interactive && open && active !== null && values[active] !== null;
  const dotIndex = inspecting ? (active as number) : lastIndex;
  const dotValue = dotIndex >= 0 ? values[dotIndex] : null;
  const sampleLabel = (i: number) => labels?.[i] ?? `Point ${i + 1}`;

  const inspectPointer = (event: PointerEvent<HTMLInputElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !n) return;
    const fraction = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    const next = Math.round(fraction * (n - 1));
    setActiveIndex(next);
    setOpen(true);
  };

  return (
    <div
      {...props}
      className={cn("flex w-full min-w-0 items-center gap-3", className)}
    >
      <div ref={ref} className="relative min-w-0 flex-1" style={{ height, color }}>
        <svg
          role="img"
          aria-label={label}
          width={width || undefined}
          height={height}
          className="absolute inset-0 overflow-visible"
        >
          {variant === "area" ? (
            <>
              <defs>
                <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="currentColor" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
                </linearGradient>
              </defs>
              <motion.path d={fill} fill={`url(#${gradientId})`} />
            </>
          ) : null}

          <motion.path
            d={line}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {width > 0 && dotValue !== null && dotValue !== undefined ? (
            <motion.circle
              r={inspecting ? 4 : 3}
              cx={0}
              cy={0}
              fill="currentColor"
              stroke="#1e1810"
              strokeWidth={2}
              initial={false}
              animate={{ x: x(dotIndex), y: y(dotValue) }}
              transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
            />
          ) : null}
        </svg>

        {interactive && present.length > 0 ? (
          <input
            type="range"
            aria-label={`${label}: inspect samples`}
            min={0}
            max={Math.max(0, n - 1)}
            step={1}
            value={dotIndex >= 0 ? dotIndex : 0}
            aria-valuetext={
              dotValue !== null && dotValue !== undefined
                ? `${sampleLabel(dotIndex)}: ${formatValue(dotValue)}`
                : "No data"
            }
            aria-describedby={inspecting ? tooltipId : undefined}
            className="absolute inset-0 m-0 size-full cursor-crosshair opacity-0"
            onPointerEnter={(e) => {
              if (canHover && e.pointerType !== "touch") inspectPointer(e);
            }}
            onPointerMove={(e) => {
              if (canHover || e.buttons === 1) inspectPointer(e);
            }}
            onPointerLeave={() => {
              pointerDriven.current = false;
              setOpen(false);
            }}
            onPointerDown={(e) => {
              pointerDriven.current = true;
              inspectPointer(e);
            }}
            onBlur={() => {
              pointerDriven.current = false;
              setOpen(false);
            }}
            onChange={(e) => {
              if (pointerDriven.current) return;
              setActiveIndex(Number(e.target.value));
              setOpen(true);
            }}
          />
        ) : null}
      </div>

      {interactive && present.length > 0 ? (
        <div
          id={tooltipId}
          className="min-w-[84px] shrink-0 text-right tabular-telemetry"
        >
          <div className="font-mono text-sm font-semibold text-foreground">
            {dotValue !== null && dotValue !== undefined ? formatValue(dotValue) : "—"}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {inspecting && active !== null ? sampleLabel(active) : "Latest"}
          </div>
        </div>
      ) : null}
    </div>
  );
}
