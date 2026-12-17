import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  keywords?: string[];
}

export interface ComboboxProps {
  id?: string;
  label?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  icon?: ReactNode;
  className?: string;
}

export function Combobox({
  id,
  label,
  placeholder = "Select option...",
  searchPlaceholder = "Search...",
  emptyText = "No matching option found.",
  options,
  value,
  onChange,
  disabled = false,
  error,
  icon,
  className,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find((opt) => opt.value === value);

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label ? (
        <label htmlFor={id} className="font-mono text-xs font-medium tracking-wider text-muted-foreground uppercase">
          {label}
        </label>
      ) : null}

      <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
        <PopoverPrimitive.Trigger asChild>
          <button
            id={id}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-invalid={Boolean(error)}
            disabled={disabled}
            className={cn(
              "flex min-h-11 w-full items-center justify-between gap-2 rounded-[10px] border bg-secondary px-3.5 py-2 text-left text-sm transition-colors",
              "hover:border-muted-foreground/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              "disabled:cursor-not-allowed disabled:opacity-50",
              error ? "border-destructive/70" : "border-input",
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              {icon ? <span className="shrink-0 text-accent">{icon}</span> : null}
              {selected ? (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium text-foreground tabular-telemetry">
                    {selected.label}
                  </span>
                  {selected.sublabel ? (
                    <span className="truncate text-xs text-muted-foreground tabular-telemetry">
                      {selected.sublabel}
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className="truncate text-muted-foreground">{placeholder}</span>
              )}
            </span>

            <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </PopoverPrimitive.Trigger>

        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            align="start"
            sideOffset={6}
            className="z-50 w-[var(--radix-popover-trigger-width)] min-w-[260px] overflow-hidden rounded-[12px] border border-input bg-popover text-popover-foreground shadow-[0_20px_48px_-12px_rgba(0,0,0,0.88)]"
          >
            <Command
              className="flex flex-col"
              filter={(itemValue, search, keywords) => {
                const haystack = `${itemValue} ${(keywords ?? []).join(" ")}`.toLowerCase();
                return haystack.includes(search.trim().toLowerCase()) ? 1 : 0;
              }}
            >
              <div className="relative flex items-center gap-2 border-b border-border px-3 py-2.5">
                <Search className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <Command.Input
                  placeholder={searchPlaceholder}
                  className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
                >
                  <span className="kr-beam-sweep block h-full w-2/5 bg-gradient-to-r from-transparent via-accent to-primary" />
                </span>
              </div>

              <Command.List className="max-h-60 overflow-y-auto p-1.5">
                <Command.Empty className="px-3 py-6 text-center text-xs text-muted-foreground">
                  {emptyText}
                </Command.Empty>

                {options.map((opt) => {
                  const isSelected = opt.value === value;
                  return (
                    <Command.Item
                      key={opt.value}
                      value={`${opt.value} ${opt.label} ${opt.sublabel ?? ""}`}
                      keywords={opt.keywords}
                      onSelect={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-sm transition-colors select-none",
                        "aria-selected:bg-accent/18 aria-selected:text-foreground",
                        isSelected && "bg-card",
                      )}
                    >
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate font-medium text-foreground tabular-telemetry">
                          {opt.label}
                        </span>
                        {opt.sublabel ? (
                          <span className="truncate text-xs text-muted-foreground tabular-telemetry">
                            {opt.sublabel}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {opt.badge ? (
                          <span className="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground tabular-telemetry">
                            {opt.badge}
                          </span>
                        ) : null}
                        <Check
                          className={cn(
                            "h-4 w-4 text-accent transition-opacity",
                            isSelected ? "opacity-100" : "opacity-0",
                          )}
                          aria-hidden="true"
                        />
                      </div>
                    </Command.Item>
                  );
                })}
              </Command.List>
            </Command>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
