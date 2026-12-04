import { Badge } from "@/components/ui/badge";
import type { PupilNeeds } from "@/constants/supportNeeds";

/** Small marks in pupil lists: support measures and giftedness, never red. */
export function NeedsBadges({ pupil, className }: { pupil: Partial<PupilNeeds>; className?: string }) {
  const support = (pupil.support_groups?.length ?? 0) > 0 || !!pupil.support_level;
  if (!support && !pupil.gifted) return null;
  return (
    <span className={`inline-flex gap-1 ${className ?? ""}`}>
      {support && (
        <Badge variant="outline" className="px-1.5 py-0 text-[0.625rem]" title="Podpůrná opatření">
          PO{pupil.support_level ? ` ${pupil.support_level}` : ""}
        </Badge>
      )}
      {pupil.gifted && (
        <Badge variant="outline" className="px-1.5 py-0 text-[0.625rem]">
          nadání
        </Badge>
      )}
    </span>
  );
}
