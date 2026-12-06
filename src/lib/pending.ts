/**
 * The "Ke schválení" queue (zadání v3 kap. 5.10): shapes of `pending_items.payload`
 * per kind, shared by the `/api` functions and the client, so this file stays
 * free of imports.
 */

export type PendingKind = "propustka" | "kniha" | "sken" | "hlas" | "foto";

/** A read paper propustka: the ticked step per criterion and the pupil's lines. */
export interface PropustkaPayload {
  levels: Record<string, string | null>;
  pupil_comment: string;
  unclear: string;
  /** Without a QR: the name or nickname read from the sheet. */
  read_name?: string;
  teacher_comment?: string;
}

/** One lesson ("ostrůvek") on a page of the progress book. */
export interface BookEntryPayload {
  lesson_id: string;
  levels: Record<string, string | null>;
  date: string;
  pupil_comment: string;
}

export interface KnihaPayload {
  entries: BookEntryPayload[];
  own_goal: string;
  unclear: string;
}

/** Pages of a pupil's work from a scan, proposed as one proof. */
export interface SkenPayload {
  file_paths: string[];
  title: string;
  note: string;
  read_name?: string;
  unclear: string;
}

/** A voice note from the lesson: the transcript with nicknames instead of names, and the model's proposal. */
export interface HlasPayload {
  transcript: string;
  student_ids: string[];
  criterion_id: string | null;
  level: string | null;
  note: string;
}

/** A photo a pupil sent through the lesson's QR. */
export interface FotoPayload {
  session_id: string;
  note: string;
}

export type PendingPayload = PropustkaPayload | KnihaPayload | SkenPayload | HlasPayload | FotoPayload;

export const PENDING_KIND_LABELS: Record<PendingKind, string> = {
  propustka: "Propustka",
  kniha: "Kniha pokroku",
  sken: "Sken práce",
  hlas: "Hlasová poznámka",
  foto: "Fotka od žáka",
};

/** "Co mi pomohlo: …\nNa čem chci pracovat: …" from the two lines of a sheet. */
export function joinPupilLines(helped: string, workOn: string, workOnLabel = "Na čem chci pracovat"): string {
  return [helped.trim() && `Co mi pomohlo: ${helped.trim()}`, workOn.trim() && `${workOnLabel}: ${workOn.trim()}`]
    .filter(Boolean)
    .join("\n");
}

/** A scanned page as the client groups them: whose it is and whether it goes on from the previous page. */
export interface ScanPage {
  file_path: string;
  student_id: string | null;
  read_name: string;
  continues: boolean;
  summary: string;
  unclear: string;
}

/**
 * Pages of a scan grouped by pupil, in order: a page with a pupil starts a
 * new group unless the previous group is the same pupil; a page with no pupil
 * joins the previous group when it looks like a continuation, otherwise it
 * stays alone for the teacher to assign.
 */
export function groupScanPages(pages: ScanPage[]): ScanPage[][] {
  const groups: ScanPage[][] = [];
  for (const p of pages) {
    const last = groups[groups.length - 1];
    const lastPupil = last?.[0]?.student_id ?? null;
    if (last && p.student_id && p.student_id === lastPupil) last.push(p);
    else if (last && !p.student_id && p.continues) last.push(p);
    else groups.push([p]);
  }
  return groups;
}

/** Whom an item is about: one pupil, or the pupils of a voice note. */
export function pupilsOf(item: { kind: string; student_id: string | null; payload: unknown }): string[] {
  if (item.kind === "hlas") return (item.payload as HlasPayload).student_ids ?? [];
  return item.student_id ? [item.student_id] : [];
}
