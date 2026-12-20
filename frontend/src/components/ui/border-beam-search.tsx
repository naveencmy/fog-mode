import { Search, X } from "lucide-react";
import { useState, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface BorderBeamSearchProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  value: string;
  onChange: (value: string) => void;
  shortcutHint?: string;
  containerClassName?: string;
}

export function BorderBeamSearch({
  value,
  onChange,
  placeholder = "Search train number, corridor, or station...",
  shortcutHint,
  containerClassName,
  className,
  ...props
}: BorderBeamSearchProps) {
  const [focused, setFocused] = useState(false);

  return (
    <div
      className={cn(
        "relative box-border flex min-h-11 w-full min-w-0 max-w-full items-center gap-2.5 overflow-hidden rounded-[10px] border bg-[var(--surface)] px-3.5 transition-colors duration-150",
        focused
          ? "border-[var(--accent)] outline-2 outline-offset-2 outline-[var(--ring)]"
          : "border-[var(--border)] hover:border-[var(--text-muted)]",
        containerClassName,
      )}
    >
      <Search
        className={cn(
          "h-4 w-4 shrink-0 transition-colors",
          focused ? "text-[var(--action)]" : "text-[var(--text-muted)]",
        )}
        aria-hidden="true"
      />

      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        placeholder={placeholder}
        className={cn(
          "min-w-0 w-full bg-transparent text-[15px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden",
          className,
        )}
        {...props}
      />

      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-mist)] hover:text-[var(--text)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : shortcutHint ? (
        <kbd className="hidden shrink-0 rounded-md border border-[var(--border)] bg-[var(--surface-mist)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)] sm:inline-block">
          {shortcutHint}
        </kbd>
      ) : null}

      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden transition-opacity duration-200",
          focused ? "opacity-100" : "opacity-0",
        )}
      >
        <span className="kr-beam-sweep block h-full w-2/5 bg-gradient-to-r from-transparent via-[var(--accent)] to-transparent" />
      </span>
    </div>
  );
}
