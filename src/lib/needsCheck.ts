/**
 * Guard for "Potřeby ve výuce": the teacher writes what helps the pupil in a
 * lesson, never a diagnosis. Words that are plainly a diagnosis or a medical
 * fact are caught here at once (no model needed); the rest is judged by a
 * small model in `api/check-needs`. No imports: `/api` uses it too.
 */
const TERMS = [
  "adhd", "add", "dyslexi", "dysgrafi", "dysortografi", "dyskalkuli", "dyspraxi", "autis", "asperger", "pas",
  "porucha", "poruchou", "poruchy", "syndrom", "diagnó", "diagno", "mentální postižení", "lehké mentální",
  "epileps", "diabet", "astma", "deprese", "úzkostn", "psychiatr", "psycholog", "neurolog", "medikac", "léky",
  "ritalin", "iq ", "ivp", "ppp", "spc", "špz",
];

function fold(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Diagnosis-like words in the text, as written ("dyslexie", "ADHD"). */
export function diagnosisTerms(text: string): string[] {
  const words = text.match(/[\p{L}\p{N}]+/gu) ?? [];
  const folded = ` ${fold(text)} `;
  const hits = new Set<string>();
  for (const t of TERMS) {
    const ft = fold(t);
    if (ft.includes(" ")) {
      if (folded.includes(ft)) hits.add(t.trim());
      continue;
    }
    // Short codes must be whole words ("pas" is not "pasivní"), longer stems may start a word.
    const short = ft.length <= 4;
    for (const w of words) {
      const fw = fold(w);
      if (short ? fw === ft : fw.startsWith(ft)) hits.add(w);
    }
  }
  return [...hits];
}

export interface NeedsCheck {
  ok: boolean;
  /** What is wrong, in a sentence or two. */
  problem: string;
  /** How to write it instead. */
  guidance: string;
  /** The text rewritten without the diagnosis, or empty. */
  suggestion: string;
}

export const NEEDS_GUIDANCE =
  "Napište místo diagnózy, co žákovi v hodině pomáhá: víc času, kratší zadání, vzor, ústní odpověď místo písemné, rozdělení na kroky…";
