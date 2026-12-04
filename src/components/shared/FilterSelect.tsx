import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Value that means "no filter". */
export const ALL = "vse";

/** A compact select for a list filter; `allLabel` adds the "no filter" option. */
export function FilterSelect({
  label,
  value,
  onChange,
  allLabel,
  options,
  className = "sm:w-44",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  allLabel?: string;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={`w-full ${className} bg-card`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {allLabel && <SelectItem value={ALL}>{allLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
