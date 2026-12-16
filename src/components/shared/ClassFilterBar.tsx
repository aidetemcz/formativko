import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Link } from "react-router-dom";
import { FilterChip } from "@/components/shared/FilterChip";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface FilterGroup {
  label: string;
  options: string[];
}

interface ClassFilterBarProps {
  groups: FilterGroup[];
  selectedValues?: Record<string, string[]>;
  onToggle?: (groupLabel: string, option: string) => void;
  vertical?: boolean;
  addHref?: Record<string, string>;
}

export function ClassFilterBar({ groups, selectedValues = {}, onToggle, vertical = false, addHref = {} }: ClassFilterBarProps) {
  const [addSearch, setAddSearch] = useState<Record<string, string>>({});
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  return (
    <div className={`${vertical ? "flex flex-col gap-3" : "flex flex-wrap gap-4"} mb-4`}>
      {groups.map((group) => (
        <div key={group.label} className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-muted-foreground">{group.label}:</span>
          {group.options.map((option) => {
            const isSelected = selectedValues[group.label]?.includes(option);
            return (
              <FilterChip key={option} label={option} active={!!isSelected} onToggle={() => onToggle?.(group.label, option)} />
            );
          })}
          {addHref[group.label] ? (
            <Link
              to={addHref[group.label]}
              className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border px-3.5 py-1 text-sm text-sidebar-foreground transition-colors hover:border-foreground hover:text-foreground"
            >
              <Plus className="h-3 w-3" />
              Přidat
            </Link>
          ) : (
            <Popover
              open={openGroup === group.label}
              onOpenChange={(open) => {
                setOpenGroup(open ? group.label : null);
                if (!open) setAddSearch((prev) => ({ ...prev, [group.label]: "" }));
              }}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border px-3.5 py-1 text-sm text-sidebar-foreground transition-colors hover:border-foreground hover:text-foreground"
                >
                  <Plus className="h-3 w-3" />
                  Přidat
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-56 p-2" align="start">
                <Input
                  placeholder={`Hledat ${group.label.toLowerCase()}...`}
                  value={addSearch[group.label] || ""}
                  onChange={(e) =>
                    setAddSearch((prev) => ({ ...prev, [group.label]: e.target.value }))
                  }
                  className="mb-2 h-8 text-sm"
                  autoFocus
                />
                <div className="max-h-48 overflow-auto space-y-0.5">
                  {group.options
                    .filter((o) =>
                      !addSearch[group.label] ||
                      o.toLowerCase().includes((addSearch[group.label] || "").toLowerCase())
                    )
                    .map((option) => {
                      const isSelected = selectedValues[group.label]?.includes(option);
                      return (
                        <button
                          key={option}
                          onClick={() => {
                            onToggle?.(group.label, option);
                          }}
                          className={`w-full text-left px-2 py-1.5 rounded text-sm transition-colors ${
                            isSelected
                              ? "bg-primary/10 text-primary font-medium"
                              : "hover:bg-accent text-foreground"
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                </div>
              </PopoverContent>
            </Popover>
          )}
        </div>
      ))}
    </div>
  );
}
