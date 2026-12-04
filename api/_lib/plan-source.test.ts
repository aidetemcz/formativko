// @vitest-environment node
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { xlsxToText } from "./plan-source.js";

async function thematicPlan(): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("List1");
  ws.addRow(["Tematický plán na školní rok 2026/2027", "", "", "", ""]);
  ws.mergeCells("A1:E1");
  ws.addRow(["Měsíc", "Týden", "Téma", "Ukončení učiva dle ŠVP", "Poznámky"]);
  ws.addRow(["září", 1, "Vyjádření počtu a pořadí", "Přirozená čísla 1–20", "Hravá matematika 1"]);
  ws.addRow(["", 2, "Psaní číslic 1, 2, 3", "Přirozená čísla 1–20", ""]);
  ws.mergeCells("A3:A4");
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("thematic plan from a spreadsheet", () => {
  it("repeats a month merged down and writes a title merged across once", async () => {
    const text = await xlsxToText(await thematicPlan());
    expect(text).toContain("Tematický plán na školní rok 2026/2027\n");
    expect(text).toContain("září | 1 | Vyjádření počtu a pořadí | Přirozená čísla 1–20 | Hravá matematika 1");
    expect(text).toContain("září | 2 | Psaní číslic 1, 2, 3 | Přirozená čísla 1–20");
    expect(text).not.toContain("2026/2027 | Tematický");
  });
});
