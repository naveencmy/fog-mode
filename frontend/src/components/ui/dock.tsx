import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

interface DockContextValue {
  mouseX: MotionValue<number>;
  magnification: number;
  distance: number;
  spring: { mass: number; stiffness: number; damping: number };
}

const DockContext = createContext<DockContextValue | null>(null);

function useDockContext(): DockContextValue {
  const ctx = useContext(DockContext);
  if (!ctx) throw new Error("DockItem must be rendered inside <Dock>");
  return ctx;
}

export interface DockProps {
  children: ReactNode;
  className?: string;
  magnification?: number;
  distance?: number;
  spring?: { mass: number; stiffness: number; damping: number };
  "aria-label"?: string;
}

export function Dock({
  children,
  className,
  magnification = 1.12,
  distance = 120,
  spring = { mass: 0.12, stiffness: 180, damping: 14 },
  "aria-label": ariaLabel = "Primary navigation",
}: DockProps) {
  const mouseX = useMotionValue(Infinity);

  return (
    <DockContext.Provider value={{ mouseX, magnification, distance, spring }}>
      <motion.nav
        aria-label={ariaLabel}
        onMouseMove={(e) => mouseX.set(e.pageX)}
        onMouseLeave={() => mouseX.set(Infinity)}
        className={cn(
          "inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 p-1 shadow-[var(--kr-shadow-card)] backdrop-blur-md",
          className,
        )}
      >
        {children}
      </motion.nav>
    </DockContext.Provider>
  );
}

export interface DockItemProps {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  ariaCurrent?: "page" | undefined;
  className?: string;
  disableMagnification?: boolean;
}

export function DockItem({
  children,
  active = false,
  onClick,
  ariaLabel,
  ariaCurrent,
  className,
  disableMagnification = false,
}: DockItemProps) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const { mouseX, magnification, distance, spring } = useDockContext();
  const [hovered, setHovered] = useState(false);

  const mouseDistance = useTransform(mouseX, (val) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || !Number.isFinite(val)) return Infinity;
    return val - (rect.left + rect.width / 2);
  });

  const scaleRaw = useTransform(
    mouseDistance,
    [-distance, 0, distance],
    [1, disableMagnification ? 1 : magnification, 1],
  );
  const scale = useSpring(scaleRaw, spring);

  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      aria-label={ariaLabel}
      aria-current={ariaCurrent}
      style={{ scale }}
      className={cn(
        "relative inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
        active
          ? "border border-[var(--accent)]/60 bg-[var(--surface-mist)] text-[var(--action)] shadow-xs"
          : "border border-transparent text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]",
        className,
      )}
      data-hovered={hovered ? "true" : "false"}
    >
      {children}
    </motion.button>
  );
}

export function DockIcon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center", className)}>
      {children}
    </span>
  );
}

export function DockLabel({
  children,
  className,
  tooltipOnly = false,
}: {
  children: ReactNode;
  className?: string;
  tooltipOnly?: boolean;
}) {
  if (!tooltipOnly) {
    return <span className={cn("whitespace-nowrap", className)}>{children}</span>;
  }

  return (
    <AnimatePresence>
      <motion.span
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 4 }}
        className={cn(
          "sr-only pointer-events-none",
          className,
        )}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

