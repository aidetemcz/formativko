import ExcelJS from "exceljs";
import mammoth from "mammoth";
import type { ContentPart } from "./llm.js";
import { BadRequest } from "./http.js";
import { isOwnSignedStorageUrl } from "./storage-url.js";

export function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK))));
  }
  return btoa(parts.join(""));
}

/** Largest plan file the endpoint will pass on to the model. */
export const MAX_PLAN_BYTES = 15 * 1024 * 1024;

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_TEXT = 60_000;

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const v = value as { richText?: { text: string }[]; text?: string; result?: unknown; formula?: string };
    if (v.richText) return v.richText.map((r) => r.text).join("");
    if (v.text !== undefined) return String(v.text);
    if (v.result !== undefined) return String(v.result);
    return "";
  }
  return String(value);
}

/**
 * A spreadsheet as text, one row per line, cells separated by " | ". A cell
 * merged down (the month spanning several weeks of a thematic plan) repeats
 * on every row, so each line stands on its own; one merged across columns
 * appears once.
 */
export async function xlsxToText(bytes: Uint8Array): Promise<string> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const sheets: string[] = [];
  wb.eachSheet((ws) => {
    const lines: string[] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      let previousMaster = "";
      for (let c = 1; c <= row.cellCount; c++) {
        const cell = row.getCell(c);
        const source = cell.isMerged ? cell.master : cell;
        // A cell merged across columns counts once in its row.
        if (cell.isMerged && source.address === previousMaster) continue;
        previousMaster = source.address;
        cells.push(cellText(source.value).replace(/\s+/g, " ").trim());
      }
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      if (cells.some(Boolean)) lines.push(cells.join(" | "));
    });
    if (lines.length) sheets.push(`# List: ${ws.name}\n${lines.join("\n")}`);
  });
  return sheets.join("\n\n");
}

export async function docxToText(bytes: Uint8Array): Promise<string> {
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return value.replace(/\n{3,}/g, "\n\n").trim();
}

function looksLike(name: string, ext: string): boolean {
  return name.toLowerCase().split("?")[0].endsWith(ext);
}

/**
 * The plan or ŠVP as message parts for the model. Pasted text, spreadsheets
 * (xlsx, csv) and Word documents go as text (converted here), a PDF as a file
 * and a photo as an image. Files are read only from a signed URL of the
 * teacher's own course-files folder.
 */
export async function planSourceParts(text: string, fileUrl: string): Promise<ContentPart[]> {
  if (text) return [{ type: "text", text: `Podklad:\n${text.slice(0, MAX_TEXT)}` }];
  if (!fileUrl) throw new BadRequest("Vložte text plánu, nebo nahrajte soubor.");
  if (!isOwnSignedStorageUrl(fileUrl, process.env.SUPABASE_URL)) {
    throw new BadRequest("Neplatný odkaz na soubor s plánem.");
  }

  const response = await fetch(fileUrl, { redirect: "error" });
  if (!response.ok) throw new Error("Failed to fetch thematic plan file");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_PLAN_BYTES) throw new BadRequest("Soubor je příliš velký (nejvýš 15 MB).");
  const mime = (response.headers.get("content-type") || "").split(";")[0].trim();

  const path = new URL(fileUrl).pathname;
  if (mime === XLSX_MIME || looksLike(path, ".xlsx")) {
    return [{ type: "text", text: `Podklad (tabulka):\n${(await xlsxToText(bytes)).slice(0, MAX_TEXT)}` }];
  }
  if (mime === DOCX_MIME || looksLike(path, ".docx")) {
    return [{ type: "text", text: `Podklad (dokument Word):\n${(await docxToText(bytes)).slice(0, MAX_TEXT)}` }];
  }
  if (mime === "application/pdf") {
    return [{ type: "file", file: { filename: "tematicky-plan.pdf", file_data: `data:application/pdf;base64,${bytesToBase64(bytes)}` } }];
  }
  if (mime.startsWith("image/")) {
    return [{ type: "image_url", image_url: { url: `data:${mime};base64,${bytesToBase64(bytes)}` } }];
  }
  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  // csv (Google Sheets export) and plain text
  return [{ type: "text", text: `Podklad:\n${decoded.slice(0, MAX_TEXT)}` }];
}
