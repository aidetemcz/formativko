import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, field, json, requireUser } from "./_lib/http.js";
import { conceptsByIds, pickConcepts, rvpCategories, type MapConcept } from "./_lib/mapa.js";

/**
 * Concepts of the knowledge map (zadání v3 kap. 5.4), read on the server by
 * `_lib/mapa.ts` (live map + overlay, snapshot as fallback). Three requests:
 * - `{subject, grade, rvpCodes?, text}` → up to three concepts for a lesson;
 * - `{subject, ids}` → the given concepts (chips in the lesson detail);
 * - `{action: "rvp", kind: "kk" | "pt" | "zg"}` → short list of key
 *   competences, cross-curricular themes or basic literacies.
 */
export const config = { maxDuration: 30 };

function toChip(c: MapConcept) {
  return {
    id: c.id,
    nazev: c.nazev,
    popis: c.popis,
    tema: c.temaNazev,
    hasGoals: c.goals.length > 0,
    misconceptions: c.miskoncepce,
  };
}

const strings = (v: unknown, max: number): string[] =>
  Array.isArray(v) ? v.map((x) => field(x, 100)).filter(Boolean).slice(0, max) : [];

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    await requireUser(req);
    const body = await req.json().catch(() => ({}));

    if (body.action === "rvp") {
      const kind = body.kind;
      if (kind !== "kk" && kind !== "pt" && kind !== "zg") throw new BadRequest("Neznámá část RVP.");
      const items = await rvpCategories(kind);
      return json({ items: items.map((c) => ({ code: c.code, name: c.name, parts: c.parts })) });
    }

    const subject = field(body.subject, 200);
    if (Array.isArray(body.ids)) {
      const concepts = await conceptsByIds(subject, strings(body.ids, 20));
      return json({ concepts: concepts.map(toChip) });
    }

    const text = field(body.text, 4000);
    const rvpCodes = strings(body.rvpCodes, 20);
    if (!text && rvpCodes.length === 0) throw new BadRequest("Chybí téma lekce.");
    const max = Number(body.max);
    const concepts = await pickConcepts({
      subject,
      grade: field(body.grade, 100),
      rvpCodes,
      text,
      max: Number.isFinite(max) && max > 0 ? Math.min(max, 3) : 3,
    });
    return json({ concepts: concepts.map(toChip) });
  } catch (e) {
    return errorResponse(e, "concepts");
  }
});
