"use client";

import { useId, type ComponentProps, type FormEventHandler, type ReactNode } from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { ChevronDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface SearchOption {
  id: string;
  label: string;
  disabled?: boolean;
}

interface SearchInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  embedded?: boolean;
}

export function SearchInput({ label, value, onChange, placeholder, autoFocus, embedded }: SearchInputProps) {
  const id = useId();

  return (
    <div className="grid min-w-0 content-start gap-2">
      <label className={embedded ? "sr-only" : "field-label"} htmlFor={id}>{label}</label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input id={id} type="search" density="search" value={value} onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder} autoFocus={autoFocus}
          className={cn("pl-12", embedded && "h-touch rounded-md border-0 bg-transparent")} />
      </div>
    </div>
  );
}

interface SearchBarProps {
  children: ReactNode;
  onSubmit: FormEventHandler<HTMLFormElement>;
  label?: string;
  submitLabel?: string;
  loading?: boolean;
  className?: string;
}

export function SearchBar({
  children, onSubmit, label = "Search the marketplace", submitLabel = "Search Nepal", loading, className,
}: SearchBarProps) {
  return (
    <form role="search" aria-label={label} onSubmit={onSubmit} aria-busy={loading}
      className={cn("grid max-w-(--container-search) gap-3 rounded-xl border bg-card p-3 sm:p-4", className)}>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">{children}</div>
      <Button className="sm:justify-self-end" type="submit" disabled={loading}>
        <Search aria-hidden /> {loading ? "Searching…" : submitLabel}
      </Button>
    </form>
  );
}

interface PickerButtonProps extends Omit<ComponentProps<typeof Button>, "value"> {
  value: string;
  labelId: string;
  icon?: ReactNode;
}

export function PickerButton({ value, labelId, className, icon, ...props }: PickerButtonProps) {
  const valueId = useId();

  return (
    <Button type="button" variant="outline" aria-labelledby={`${labelId} ${valueId}`}
      className={cn("h-search w-full min-w-0 justify-between px-4 text-left font-regular", className)} {...props}>
      {icon}
      <span id={valueId} className={cn("min-w-0 truncate", icon && "flex-1")}>{value}</span>
      <ChevronDown className="text-muted-foreground" aria-hidden />
    </Button>
  );
}

interface SearchPickerProps {
  label: string;
  value: string;
  children: ReactNode;
  className?: string;
  compact?: boolean;
  icon?: ReactNode;
  hideChevron?: boolean;
  wrapValue?: boolean;
  accommodation?: boolean;
  transport?: boolean;
}

export function SearchPicker({ label, value, children, className, compact, icon, accommodation, transport, hideChevron, wrapValue }: SearchPickerProps) {
  const id = useId();
  const embeddedLabel = accommodation || transport;

  return (
    <div className="grid min-w-0 content-start gap-2">
      {!embeddedLabel && <label id={`${id}-label`} className={compact ? "sr-only" : "field-label"} htmlFor={id}>{label}</label>}
      <Popover>
        <PopoverTrigger asChild>
          {embeddedLabel ? (
            <Button id={id} type="button" variant="outline"
              className={cn("h-14 w-full min-w-0 justify-start gap-2 border-transparent bg-muted px-3 text-left hover:border-input",
                transport && "border-border bg-background px-2.5 sm:px-3", wrapValue && "min-h-14")}>
              {icon}
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="text-meta leading-tight text-muted-foreground">{label}</span>
                <span className={cn("font-semibold text-foreground", wrapValue ? "text-(length:--text-label) leading-4 whitespace-normal" : "truncate text-label leading-tight")}>{value}</span>
              </span>
              {!hideChevron && <ChevronDown className={cn("size-4 text-muted-foreground", transport && "max-sm:hidden")} aria-hidden />}
            </Button>
          ) : <PickerButton id={id} labelId={`${id}-label`} value={value} icon={icon}
            className={compact ? "h-touch rounded-pill px-3 text-(length:--text-label)" : undefined} />}
        </PopoverTrigger>
        <PopoverContent aria-label={label} align="start" collisionPadding={12}
          className={cn("w-84 max-h-(--radix-popover-content-available-height) overflow-auto", className)}>
          {children}
          {accommodation && (
            <PopoverPrimitive.Close asChild>
              <Button type="button" size="sm" className="min-h-touch self-end">Done</Button>
            </PopoverPrimitive.Close>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

interface OptionSelectProps {
  label: string;
  options: readonly SearchOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchDensity?: boolean;
}

function OptionSelect({ label, options, value, onChange, placeholder, searchDensity }: OptionSelectProps) {
  const id = useId();

  return (
    <div className="grid min-w-0 content-start gap-2">
      <label className="field-label" htmlFor={id}>{label}</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className={cn("w-full", searchDensity && "data-[size=default]:h-search")}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent position="popper">
          {options.map(({ id: optionId, label: optionLabel, disabled }) => (
            <SelectItem key={optionId} value={optionId} disabled={disabled}>{optionLabel}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function CategorySelector(props: Omit<OptionSelectProps, "label" | "searchDensity">) {
  return <OptionSelect label="Category" searchDensity {...props} />;
}

export function SortDropdown(props: Omit<OptionSelectProps, "label" | "searchDensity">) {
  return <OptionSelect label="Sort by" {...props} />;
}
