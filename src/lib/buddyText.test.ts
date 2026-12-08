import { describe, expect, it } from "vitest";
import { boldParts, textBlocks } from "./buddyText";

describe("textBlocks", () => {
  it("reads paragraphs, lists and headings", () => {
    expect(textBlocks("Tady je plán:\n\n### Průběh\n1. Motivace\n2. Práce\n- pozn.\n\nKonec\nřádku")).toEqual([
      { type: "p", text: "Tady je plán:" },
      { type: "h", text: "Průběh" },
      { type: "ol", items: ["Motivace", "Práce"] },
      { type: "ul", items: ["pozn."] },
      { type: "p", text: "Konec řádku" },
    ]);
  });

  it("splits bold parts", () => {
    expect(boldParts("a **b** c")).toEqual(["a ", "b", " c"]);
  });
});

describe("tables in Buddy's answers", () => {
  it("reads a Markdown table without its separator line", () => {
    const blocks = textBlocks("## Pracovní list\n| Slovo | Význam |\n|---|---|\n| les | ____ |\n| pole | ____ |\n\nHotovo.");
    expect(blocks[1]).toEqual({ type: "table", head: ["Slovo", "Význam"], rows: [["les", "____"], ["pole", "____"]] });
    expect(blocks[2]).toEqual({ type: "p", text: "Hotovo." });
  });
});
