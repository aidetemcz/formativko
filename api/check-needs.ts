import { webHandler } from "./_lib/handler.js";
import { errorResponse, field, json, requireUser } from "./_lib/http.js";
import { structuredCompletion } from "./_lib/llm.js";
import { NEEDS_CHECK_PROMPT, NEEDS_CHECK_SCHEMA, quickCheck } from "./_lib/needs-check.js";
import type { NeedsCheck } from "../src/lib/needsCheck.js";

/**
 * "Potřeby ve výuce" may hold only what helps the pupil in a lesson, never a
 * diagnosis (teacher's decision 11. 12. 2026). The browser sends the text
 * pseudonymised; obvious diagnoses are caught without a model, the rest is
 * judged by a small one. Saves nothing: the client saves only when ok.
 */
export const config = { maxDuration: 30 };

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    await requireUser(req);
    const body = await req.json();
    const text = field(body.text, 2000);
    if (!text) return json({ ok: true, problem: "", guidance: "", suggestion: "" } satisfies NeedsCheck);
    const quick = quickCheck(text);
    if (quick) return json(quick);
    const ask = (small: boolean) =>
      structuredCompletion<NeedsCheck>({ system: NEEDS_CHECK_PROMPT, user: `Text učitele:\n${text}`, schema: NEEDS_CHECK_SCHEMA, temperature: 0, small });
    let r: NeedsCheck;
    try {
      r = await ask(true);
    } catch (e) {
      // The small model may be unavailable in the project (not allowed, not configured): the usual one checks instead.
      console.error("check-needs: small model failed, using the default one", e);
      r = await ask(false);
    }
    return json(r.ok ? { ok: true, problem: "", guidance: "", suggestion: "" } : r);
  } catch (e) {
    return errorResponse(e, "check-needs");
  }
});
