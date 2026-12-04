import { webHandler } from "./_lib/handler.js";
import { BadRequest, errorResponse, field, json, requireUser } from "./_lib/http.js";
import { structuredCompletion } from "./_lib/llm.js";
import { planSourceParts } from "./_lib/plan-source.js";
import {
  PLAN_MONTHS,
  PLAN_ROWS_SCHEMA,
  PLAN_SOURCE_SCHEMA,
  PLAN_STRUCTURE_SCHEMA,
  gradeFromClassName,
  planRowsPrompt,
  planSourcePrompt,
  planStructurePrompt,
  type PlanRow,
  type PlanSourceOutput,
  type PlanStructureLesson,
} from "./_lib/prompts.js";

/**
 * A thematic plan or ŠVP → lessons. Nothing is saved here.
 * - default: the v2 import ("Načíst plán"), one lesson per plan row;
 * - `mode: "source"`: step 1 of the lesson generator, the source read into
 *   rows (TP) or outcomes and subject matter (ŠVP), with a summary;
 * - `mode: "structure"`: step 3, chosen rows split into `count` lessons.
 */
export const config = { maxDuration: 60 };

const month = (m: string) => (PLAN_MONTHS.includes(m) ? m : "");
const clean = (s: unknown) => (typeof s === "string" ? s.trim() : "");

export default webHandler(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return json(null);
  try {
    await requireUser(req);
    const body = await req.json();
    const subject = field(body.subject, 200);
    const grade = field(body.grade, 100) || gradeFromClassName(field(body.className, 100));

    if (body.mode === "source") {
      const parts = await planSourceParts(field(body.text, 60_000), field(body.fileUrl, 2000));
      const r = await structuredCompletion<PlanSourceOutput>({
        system: planSourcePrompt({ subject, grade }),
        user: [{ type: "text", text: "Přečti tento podklad." }, ...parts],
        schema: PLAN_SOURCE_SCHEMA,
        temperature: 0,
      });
      return json({
        kind: ["tp", "svp", "jine"].includes(r.kind) ? r.kind : "jine",
        subject: clean(r.subject),
        grade: clean(r.grade),
        summary: clean(r.summary),
        rows: (r.rows ?? [])
          .filter((x) => clean(x.topic))
          .slice(0, 200)
          .map((x) => ({
            month: month(x.month),
            week: clean(x.week),
            topic: clean(x.topic),
            svp_end: clean(x.svp_end),
            textbook: clean(x.textbook),
          })),
        outcomes: (r.outcomes ?? []).filter((o) => clean(o.text)).map((o) => ({ text: clean(o.text), rvp_code: clean(o.rvp_code) })),
      });
    }

    if (body.mode === "structure") {
      const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 200);
      if (rows.length === 0) throw new BadRequest("Vyberte řádky plánu.");
      const count = Math.max(1, Math.min(60, Math.round(Number(body.count) || 0)));
      const minutes = Number(body.minutes) === 90 ? 90 : 45;
      const text = rows
        .map((r: Record<string, unknown>, i: number) =>
          [`${i + 1}.`, field(r.month, 20), field(r.week, 20) && `týden ${field(r.week, 20)}`, field(r.topic, 1000),
            field(r.svp_end, 1000) && `| ŠVP: ${field(r.svp_end, 1000)}`, field(r.textbook, 200) && `| učebnice: ${field(r.textbook, 200)}`]
            .filter(Boolean)
            .join(" "),
        )
        .join("\n");
      const outcomes = (Array.isArray(body.outcomes) ? body.outcomes : [])
        .map((o: Record<string, unknown>) => [field(o.rvp_code, 60), field(o.text, 600)].filter(Boolean).join(" "))
        .filter(Boolean)
        .join("\n");
      const r = await structuredCompletion<{ lessons: PlanStructureLesson[] }>({
        system: planStructurePrompt({ subject, grade, count, minutes }),
        user: `Řádky podkladu:\n${text}${outcomes ? `\n\nVýstupy ŠVP:\n${outcomes}` : ""}`,
        schema: PLAN_STRUCTURE_SCHEMA,
        temperature: 0.2,
      });
      return json({
        lessons: (r.lessons ?? [])
          .filter((l) => clean(l.title))
          .slice(0, count)
          .map((l) => ({
            title: clean(l.title),
            topic: clean(l.topic),
            month: month(l.month),
            week: clean(l.week),
            description: clean(l.description),
            svp_outcome: clean(l.svp_outcome),
            rvp_outcome: clean(l.rvp_outcome),
            textbook: clean(l.textbook),
          })),
      });
    }

    const hoursPerLesson = body.hoursPerLesson === 2 ? 2 : 1;
    const parts = await planSourceParts(field(body.text, 50_000), field(body.fileUrl, 2000));
    const system = planRowsPrompt({ subject, grade, hoursPerLesson });
    const result = await structuredCompletion<{ rows: PlanRow[] }>({
      system,
      user: [{ type: "text", text: "Převeď tento plán na lekce." }, ...parts],
      schema: PLAN_ROWS_SCHEMA,
      temperature: 0.2,
    });

    const rows = (result.rows ?? [])
      .filter((r) => r.title?.trim())
      .slice(0, 120)
      .map((r) => ({
        month: month(r.month),
        title: r.title.trim(),
        description: (r.description ?? "").trim(),
        hours: r.hours > 0 && r.hours <= 10 ? r.hours : hoursPerLesson,
        rvp_outcome: (r.rvp_outcome ?? "").trim(),
      }));
    return json({ rows });
  } catch (e) {
    return errorResponse(e, "plan-rows");
  }
});
