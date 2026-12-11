import { Badge } from "@/components/ui/badge";
import { needsTag, type PupilNeeds } from "@/constants/supportNeeds";

/** Small mark in pupil lists: "podpora" or "výzva" from the profile's choice, never red. */
export function NeedsBadges({ pupil, className }: { pupil: Partial<PupilNeeds>; className?: string }) {
  const tag = needsTag(pupil);
  if (!tag) return null;
  return (
    <span className={`inline-flex gap-1 ${className ?? ""}`}>
      <Badge variant="outline" className="px-1.5 py-0 text-[0.625rem]" title={tag === "podpora" ? "Potřebuje větší podporu" : "Vítá náročnější zadání"}>
        {tag}
      </Badge>
    </span>
  );
}
