/**
 * Match a name read from a photo ("Adam Bílý", "BILY ADAM", "Adam B.", the
 * nickname printed on a propustka, or a pupil code like "B01" set as the
 * nickname) to a
 * pupil of the class. Done here, not by the model, so the model never gets
 * the class list. Returns null unless one pupil is clearly the best fit.
 */
export interface NamedPupil {
  id: string;
  first_name: string;
  last_name: string;
  /** Printed sheets from phase 7 carry the nickname instead of the name. */
  nickname?: string | null;
}

function norm(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    // A letter split from its number ("B.2", "B 02") is one code again.
    .reduce<string[]>((out, t) => {
      const prev = out[out.length - 1];
      if (prev && /^[a-z]$/.test(prev) && /^\d+$/.test(t)) out[out.length - 1] = prev + t;
      else out.push(t);
      return out;
    }, [])
    // Codes keep their digits and lose leading zeros: "B01" and "B1" are one pupil code.
    .map((t) => t.replace(/^([a-z]+)0+(\d)/, "$1$2"));
}

function containsRun(read: string[], run: string[]): boolean {
  for (let i = 0; i + run.length <= read.length; i++) if (run.every((t, j) => read[i + j] === t)) return true;
  return false;
}

function score(read: string[], pupil: NamedPupil): number {
  const nick = norm(pupil.nickname ?? "");
  // The nickname (or a code like "B01" used as one) anywhere in what was read: "Žlutá třída B01" is B01.
  if (nick.length > 0 && containsRun(read, nick)) return 1;
  const first = norm(pupil.first_name);
  const last = norm(pupil.last_name);
  const has = (tokens: string[]) => tokens.length > 0 && tokens.every((t) => read.includes(t));
  if (has(first) && has(last)) return 1;
  // "Adam B." — first name and the initial of the surname.
  if (has(first) && last.length > 0 && read.some((t) => t.length === 1 && t === last[0][0])) return 0.7;
  if (has(last) && !has(first)) return 0.4;
  if (has(first) && !has(last)) return 0.4;
  return 0;
}

export function matchPupil(readName: string, pupils: NamedPupil[]): string | null {
  const read = norm(readName);
  if (read.length === 0) return null;
  const scored = pupils.map((p) => ({ id: p.id, s: score(read, p) })).sort((a, b) => b.s - a.s);
  const [best, second] = scored;
  if (!best || best.s < 0.7) return null;
  if (second && second.s === best.s) return null;
  return best.id;
}
