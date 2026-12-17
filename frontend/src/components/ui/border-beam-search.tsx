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
        "relative flex min-h-11 items-center gap-2.5 overflow-hidden rounded-[10px] border bg-secondary px-3.5 transition-colors duration-150",
        focused
          ? "border-ring shadow-[0_0_0_1px_rgba(224,87,61,0.3)]"
          : "border-input hover:border-muted-foreground/50",
        containerClassName,
      )}
    >
      <Search
        className={cn(
          "h-4 w-4 shrink-0 transition-colors",
          focused ? "text-accent" : "text-muted-foreground",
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
          "w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none [&::-webkit-search-cancel-button]:hidden",
          className,
        )}
        {...props}
      />

      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : shortcutHint ? (
        <kbd className="hidden shrink-0 rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase sm:inline-block">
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
        <span className="kr-beam-sweep block h-full w-2/5 bg-gradient-to-r from-transparent via-accent to-primary" />
      </span>
    </div>
  );
}
