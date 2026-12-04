/**
 * A class's colour for the pupil avatar (zadání v3 kap. 5.7): pupils have no
 * photo, a teacher with many pupils knows them by initials, class and seat.
 * Classes have no colour of their own, so it comes from the class id, picked
 * from the chip tokens. Spelled out in full so Tailwind finds the classes.
 */
const PALETTE = [
  "bg-subject-cestina text-subject-cestina-foreground",
  "bg-subject-matematika text-subject-matematika-foreground",
  "bg-subject-prvouka text-subject-prvouka-foreground",
  "bg-subject-anglictina text-subject-anglictina-foreground",
  "bg-subject-hudebni text-subject-hudebni-foreground",
  "bg-subject-vytvarna text-subject-vytvarna-foreground",
  "bg-subject-telesna text-subject-telesna-foreground",
  "bg-subject-informatika text-subject-informatika-foreground",
] as const;

export function classColorClasses(classId: string | null | undefined): string {
  if (!classId) return "bg-subject-other text-subject-other-foreground";
  let h = 0;
  for (const ch of classId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function pupilInitials(first: string, last: string): string {
  return `${first.trim()[0] ?? ""}${last.trim()[0] ?? ""}`.toUpperCase() || "?";
}
