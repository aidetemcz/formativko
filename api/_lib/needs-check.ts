import { objectSchema, stringSchema } from "./llm-common.js";
import { STYLE_GUIDE } from "./style-guide.js";
import { NEEDS_GUIDANCE, diagnosisTerms, type NeedsCheck } from "../../src/lib/needsCheck.js";

export const NEEDS_CHECK_SCHEMA = {
  name: "kontrola_potreb",
  schema: objectSchema({ ok: { type: "boolean" }, problem: stringSchema, guidance: stringSchema, suggestion: stringSchema }),
};

export const NEEDS_CHECK_PROMPT = `# Úkol
Učitel píše do profilu žáka „Potřeby ve výuce“: co žákovi v hodině konkrétně pomáhá. Zkontroluj, jestli text smí zůstat. Žák je v textu jen pod přezdívkou.

## Nesmí obsahovat (ok = false)
- diagnózu nebo její zkratku (ADHD, dyslexie, autismus, PAS, porucha…, mentální postižení), ani nepřímo („je dyslektik“, „má papír z poradny na…“),
- zdravotní údaje (nemoc, léky, terapie, psychiatr, psycholog),
- rodinné a sociální poměry (rozvod, chudoba, pěstounská péče…),
- hodnocení osobnosti nebo nálepky („je líný“, „problémový“, „hloupý“).

## Smí (ok = true)
Konkrétní a pozorovatelné potřeby ve výuce: víc času, kratší nebo rozdělené zadání, vzor, ústní odpověď, místo v lavici, pomůcky, co ho motivuje k práci, kdy potřebuje povzbudit. Drobné jazykové chyby nevadí.

## Odpověď
- ok: true, když text smí zůstat; jinak false.
- problem: když ok je false, jednou větou, co v textu nesmí být (bez opakování diagnózy); jinak prázdné.
- guidance: když ok je false, jednou nebo dvěma větami, jak to napsat jinak (co žákovi v hodině pomáhá); jinak prázdné.
- suggestion: když ok je false, přepiš text tak, aby zůstaly jen potřeby ve výuce bez diagnózy a citlivých údajů; když z něj nic použitelného nezbude, prázdné. Když ok je true, prázdné.

${STYLE_GUIDE}`;

/**
 * Words that are plainly a diagnosis never need a model: the answer comes at
 * once and the text goes nowhere.
 */
export function quickCheck(text: string): NeedsCheck | null {
  const terms = diagnosisTerms(text);
  if (terms.length === 0) return null;
  return {
    ok: false,
    problem: `Text obsahuje diagnózu nebo zdravotní údaj (${terms.join(", ")}). Ty do profilu nepatří.`,
    guidance: NEEDS_GUIDANCE,
    suggestion: "",
  };
}
