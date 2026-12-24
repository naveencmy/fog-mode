"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import * as LabelPrimitive from "@radix-ui/react-label";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Command as CommandPrimitive } from "cmdk";
import { Check, ChevronsUpDown, Search } from "lucide-react";

/* Layro System · Combobox. Composed from the Layro UI source into one file.
   Themed with FogLine Aquafresh tokens; follows your globals.css in light and dark. */

const SQUIRCLE = "[corner-shape:squircle]";

const CONTROL = {
  sm: "h-8 rounded-[9px] px-2.5 text-[12.5px]",
  md: "h-9 rounded-[10px] px-3 text-[13px]",
  lg: "h-11 rounded-[11px] px-3.5 text-[13.5px]",
} as const;

type ControlSize = keyof typeof CONTROL;

const FIELD =
  "bg-white text-slate-900 ring-1 ring-inset ring-slate-200 outline-none transition-[box-shadow,background-color] " +
  "placeholder:text-slate-400 hover:ring-slate-300 " +
  "focus-visible:ring-2 focus-visible:ring-[#00B4D8] " +
  "aria-invalid:ring-[#E63946]/60 aria-invalid:focus-visible:ring-[#E63946]/50 " +
  "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:ring-slate-200";

const LAYER = {
  popover: 60,
  dialog: 70,
  toast: 80,
} as const;

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export const PopoverContent = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(function PopoverContent({ className, align = "center", sideOffset = 6, style, ...props }, ref) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        ref={ref}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        style={{ zIndex: LAYER.popover, ...style }}
        className={cn(
          "w-72 max-w-[calc(100vw-16px)] rounded-[14px] bg-white/95 p-3.5 text-slate-900 shadow-[0_16px_40px_rgba(15,23,42,0.16)] ring-1 ring-slate-200/90 backdrop-blur-xl outline-none",
          "motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95 motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=closed]:zoom-out-95",
          "data-[side=top]:[--pop-y:4px]",
          SQUIRCLE,
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
});

export const Label = React.forwardRef<
  React.ComponentRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(function Label({ className, ...props }, ref) {
  return (
    <LabelPrimitive.Root
      ref={ref}
      className={cn(
        "text-[12.5px] leading-none font-semibold text-slate-700 select-none",
        "peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
});

interface FieldContextValue {
  id: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
}

const FieldContext = React.createContext<FieldContextValue | null>(null);

export function useFieldProps<
  T extends { id?: string; "aria-describedby"?: string; "aria-invalid"?: unknown; required?: boolean },
>(props: T): T {
  const field = React.useContext(FieldContext);
  if (!field) return props;
  return {
    ...props,
    id: props.id ?? field.id,
    "aria-describedby":
      [field.describedBy, props["aria-describedby"]].filter(Boolean).join(" ") || undefined,
    "aria-invalid": props["aria-invalid"] ?? (field.invalid || undefined),
    required: props.required ?? (field.required || undefined),
  };
}

export interface FieldProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  optional?: boolean;
  required?: boolean;
  inline?: boolean;
  children: React.ReactNode;
}

export function Field({
  label,
  hint,
  error,
  optional,
  required = false,
  inline = false,
  className,
  children,
  ...rest
}: FieldProps) {
  const id = React.useId();
  const msgId = `${id}-msg`;
  const message = error ?? hint;
  const value = React.useMemo<FieldContextValue>(
    () => ({ id, describedBy: message ? msgId : undefined, invalid: Boolean(error), required }),
    [id, msgId, message, error, required],
  );

  const labelEl = (
    <Label htmlFor={id} className="flex items-center gap-1.5">
      {label}
      {optional && <span className="font-normal text-slate-400">Optional</span>}
    </Label>
  );

  return (
    <FieldContext.Provider value={value}>
      {inline ? (
        <div
          className={cn(
            "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1",
            className,
          )}
          {...rest}
        >
          {children}
          {labelEl}
          {message && (
            <p
              id={msgId}
              className={cn(
                "col-start-2 text-[12px] leading-snug",
                error ? "text-[#E63946]" : "text-slate-500",
              )}
            >
              {message}
            </p>
          )}
        </div>
      ) : (
        <div className={cn("grid min-w-0 gap-1.5", className)} {...rest}>
          {labelEl}
          {children}
          {message && (
            <p
              id={msgId}
              className={cn(
                "text-[12px] leading-snug",
                error ? "text-[#E63946]" : "text-slate-500",
              )}
            >
              {message}
            </p>
          )}
        </div>
      )}
    </FieldContext.Provider>
  );
}

export interface ComboboxOption {
  value: string;
  label: string;
  hint?: string;
  keywords?: string[];
  icon?: React.ReactNode;
  disabled?: boolean;
}

interface Base {
  options: ComboboxOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  size?: ControlSize;
  disabled?: boolean;
  onCreate?: (text: string) => void;
  className?: string;
  id?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

export type ComboboxProps = Base &
  (
    | {
        multiple?: false;
        value?: string;
        defaultValue?: string;
        onValueChange?: (value: string | undefined) => void;
      }
    | {
        multiple: true;
        value?: string[];
        defaultValue?: string[];
        onValueChange?: (value: string[]) => void;
      }
  );

export function Combobox(props: ComboboxProps) {
  const {
    options,
    placeholder = "Select…",
    searchPlaceholder = "Search",
    emptyText = "Nothing matches.",
    size = "md",
    disabled,
    onCreate,
    className,
    id,
    "aria-label": ariaLabel,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
  } = props;
  const field = useFieldProps({ id, "aria-describedby": describedBy, "aria-invalid": invalid });
  const multiple = props.multiple === true;
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [inner, setInner] = React.useState<string[]>(() => {
    const d = props.defaultValue;
    return d === undefined ? [] : Array.isArray(d) ? d : [d];
  });
  const selected: string[] =
    props.value === undefined
      ? inner
      : Array.isArray(props.value)
        ? props.value
        : props.value
          ? [props.value]
          : [];

  const commit = (next: string[]) => {
    if (props.value === undefined) setInner(next);
    if (props.multiple) props.onValueChange?.(next);
    else (props.onValueChange as ((v: string | undefined) => void) | undefined)?.(next[0]);
  };

  const pick = (v: string) => {
    if (multiple) {
      commit(selected.includes(v) ? selected.filter((s) => s !== v) : [...selected, v]);
      setQuery("");
    } else {
      commit(selected[0] === v ? [] : [v]);
      setOpen(false);
    }
  };

  const byValue = React.useMemo(() => new Map(options.map((o) => [o.value, o])), [options]);
  const exact = options.some((o) => o.label.toLowerCase() === query.trim().toLowerCase());

  const triggerText = multiple
    ? null
    : selected[0]
      ? (byValue.get(selected[0])?.label ?? selected[0])
      : placeholder;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn(
            "flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 text-left",
            multiple && selected.length > 0 ? "h-auto! min-h-10 flex-wrap py-1.5 pl-2" : "",
            CONTROL[size],
            FIELD,
            SQUIRCLE,
            !multiple && !selected[0] && "text-slate-400",
            className,
          )}
          {...field}
        >
          {multiple ? (
            selected.length === 0 ? (
              <span className="text-slate-400">{placeholder}</span>
            ) : (
              <span className="flex flex-1 flex-wrap gap-1">
                {selected.map((v) => (
                  <span
                    key={v}
                    className="inline-flex h-6 items-center rounded-[7px] bg-[#00B4D8]/12 px-2 text-[12px] font-semibold text-[#007CA6]"
                  >
                    {byValue.get(v)?.label ?? v}
                  </span>
                ))}
              </span>
            )
          ) : (
            <span className="truncate font-medium">{triggerText}</span>
          )}
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-slate-400" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={ariaLabel ?? searchPlaceholder}
        className="w-[max(var(--radix-popover-trigger-width),220px)] max-w-[calc(100vw-16px)] p-0"
      >
        <CommandPrimitive
          className="flex flex-col"
          filter={(value, search, keywords) => {
            const hay = `${value} ${(keywords ?? []).join(" ")}`.toLowerCase();
            return search
              .toLowerCase()
              .split(/\s+/)
              .every((w) => hay.includes(w))
              ? 1
              : 0;
          }}
        >
          <div className="flex items-center gap-2 border-b border-slate-200/80 px-3">
            <Search aria-hidden className="size-4 shrink-0 text-slate-400" />
            <CommandPrimitive.Input
              value={query}
              onValueChange={setQuery}
              placeholder={searchPlaceholder}
              onKeyDown={(e) => {
                if (multiple && e.key === "Backspace" && !query && selected.length) {
                  commit(selected.slice(0, -1));
                }
              }}
              className="h-10 w-full bg-transparent text-[13px] text-slate-900 outline-none placeholder:text-slate-400"
            />
          </div>
          <CommandPrimitive.List className="max-h-64 overflow-y-auto p-1">
            {!(onCreate && query.trim()) && (
              <CommandPrimitive.Empty className="px-3 py-6 text-center text-[12.5px] text-slate-500">
                {emptyText}
              </CommandPrimitive.Empty>
            )}
            {options.map((o) => {
              const on = selected.includes(o.value);
              return (
                <CommandPrimitive.Item
                  key={o.value}
                  value={o.label}
                  keywords={[o.value, ...(o.keywords ?? []), o.hint ?? ""]}
                  disabled={o.disabled}
                  onSelect={() => pick(o.value)}
                  className={cn(
                    "relative flex cursor-pointer items-center gap-2.5 rounded-[8px] py-1.5 pr-8 pl-2.5 text-[13px] outline-none select-none",
                    "data-[selected=true]:bg-[#00B4D8]/10 hover:bg-[#00B4D8]/10 data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50",
                  )}
                >
                  {o.icon && <span className="flex shrink-0 [&_svg]:size-4">{o.icon}</span>}
                  <span className="grid min-w-0 gap-0.5">
                    <span className="truncate font-medium text-slate-900">{o.label}</span>
                    {o.hint && <span className="truncate text-[11.5px] text-slate-500">{o.hint}</span>}
                  </span>
                  {on && <Check aria-hidden className="absolute right-2.5 size-4 text-[#00B4D8]" />}
                </CommandPrimitive.Item>
              );
            })}
            {onCreate && query.trim() && !exact && (
              <CommandPrimitive.Item
                value={`__create__${query}`}
                forceMount
                onSelect={() => {
                  onCreate(query.trim());
                  setQuery("");
                }}
                className="flex cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[13px] font-medium text-[#0096C7] outline-none data-[selected=true]:bg-[#00B4D8]/10 hover:bg-[#00B4D8]/10"
              >
                Use <span className="font-semibold">“{query.trim()}”</span>
              </CommandPrimitive.Item>
            )}
          </CommandPrimitive.List>
        </CommandPrimitive>
      </PopoverContent>
    </Popover>
  );
}

export { Combobox as Component };
