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
  allowCustomValue?: boolean;
  customValuePrefix?: string;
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
  allowCustomValue = false,
  customValuePrefix = "Use train",
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = options.find((opt) => opt.value === value);
  const customCandidate = search.trim();

  return (
    <div className={cn("flex min-w-0 w-full max-w-full flex-col gap-1.5", className)}>
      {label ? (
        <label htmlFor={id} className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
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
              "box-border flex min-h-11 w-full min-w-0 max-w-full cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-[10px] border bg-[var(--surface)] px-3.5 py-2 text-left text-sm transition-colors",
              "hover:border-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
              "disabled:cursor-not-allowed disabled:opacity-50",
              error ? "border-[var(--kr-critical)]" : "border-[var(--border)]",
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              {icon ? <span className="shrink-0 text-[var(--text-muted)]">{icon}</span> : null}
              {selected ? (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium text-[var(--text)]">
                    {selected.label}
                  </span>
                  {selected.sublabel ? (
                    <span className="truncate text-xs text-[var(--text-muted)]">
                      {selected.sublabel}
                    </span>
                  ) : null}
                </span>
              ) : value ? (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-mono font-medium text-[var(--text)]">
                    Train {value}
                  </span>
                  <span className="truncate text-xs text-[var(--text-muted)]">
                    Custom train number
                  </span>
                </span>
              ) : (
                <span className="truncate text-[var(--text-muted)]">{placeholder}</span>
              )}
            </span>

            <ChevronsUpDown className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
        </PopoverPrimitive.Trigger>

        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            align="start"
            sideOffset={6}
            className="z-50 w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-2rem)] min-w-0 overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[var(--kr-shadow-elevated)]"
          >
            <Command
              className="flex flex-col"
              filter={(itemValue, search, keywords) => {
                const haystack = `${itemValue} ${(keywords ?? []).join(" ")}`.toLowerCase();
                return haystack.includes(search.trim().toLowerCase()) ? 1 : 0;
              }}
            >
              <div className="relative flex items-center gap-2 border-b border-[var(--border)] px-3 py-2.5">
                <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                <Command.Input
                  value={search}
                  onValueChange={setSearch}
                  placeholder={searchPlaceholder}
                  className="w-full bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
                >
                  <span className="kr-beam-sweep block h-full w-2/5 bg-gradient-to-r from-transparent via-[var(--accent)] to-transparent" />
                </span>
              </div>

              <Command.List className="max-h-60 overflow-y-auto p-1.5">
                <Command.Empty className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                  {allowCustomValue && customCandidate.length >= 3 ? (
                    <button
                      type="button"
                      onClick={() => {
                        onChange(customCandidate);
                        setSearch("");
                        setOpen(false);
                      }}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[var(--action)] bg-[var(--surface-mist)] px-3 py-2 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-subtle)]"
                    >
                      <span>{customValuePrefix}</span>
                      <span className="font-mono font-bold text-[var(--action)]">{customCandidate}</span>
                      <span>&rarr;</span>
                    </button>
                  ) : (
                    emptyText
                  )}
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
                        "group flex cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-sm transition-colors select-none",
                        "aria-selected:bg-[var(--surface-mist)] aria-selected:text-[var(--text)]",
                        isSelected && "bg-[var(--surface-subtle)]",
                      )}
                    >
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate font-medium text-[var(--text)]">
                          {opt.label}
                        </span>
                        {opt.sublabel ? (
                          <span className="truncate text-xs text-[var(--text-muted)]">
                            {opt.sublabel}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {opt.badge ? (
                          <span className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-telemetry">
                            {opt.badge}
                          </span>
                        ) : null}
                        <Check
                          className={cn(
                            "h-4 w-4 text-[var(--action)] transition-opacity",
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
        <p role="alert" className="text-xs text-[var(--kr-critical)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
