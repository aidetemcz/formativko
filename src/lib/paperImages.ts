import { codeFromQr } from "@/lib/print";

/**
 * Photos and PDFs of paper sheets, prepared in the browser (zadání v3 kap.
 * 5.10): every PDF page becomes an image, big photos are scaled down, and the
 * sheet's QR code is read here — without AI — so the server knows the pupil
 * before the model sees the page.
 */

export interface PaperPage {
  /** File name for storage, e.g. "propustky.pdf – strana 3.jpg". */
  name: string;
  blob: Blob;
  /** The sheet code from the QR (`…/q/<code>`), or null. */
  code: string | null;
}

const MAX_SIDE = 2000;

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Obrázek se nepodařilo připravit."))), "image/jpeg", 0.85),
  );
}

/** The QR code of a sheet, tried on the whole page and on its top part (where the QR is printed). */
export async function readSheetCode(canvas: HTMLCanvasElement): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  const attempt = (source: HTMLCanvasElement, sx: number, sy: number, sw: number, sh: number, scale: number) => {
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const c = canvasOf(w, h);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const hit = jsQR(data.data, w, h, { inversionAttempts: "attemptBoth" });
    return hit ? codeFromQr(hit.data) : null;
  };
  const { width: W, height: H } = canvas;
  const tries: [number, number, number, number, number][] = [
    [0, 0, W, H, Math.min(1, 1200 / Math.max(W, H))],
    // Top half: a propustka or a book page (two propustky on A4 have two QRs).
    [0, 0, W, H / 2, Math.min(1, 1400 / W)],
    [0, H / 2, W, H / 2, Math.min(1, 1400 / W)],
    [W / 2, 0, W / 2, H / 3, 1],
  ];
  for (const t of tries) {
    const code = attempt(canvas, ...t);
    if (code) return code;
  }
  return null;
}

async function imagePage(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const c = canvasOf(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  c.getContext("2d")!.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close?.();
  return c;
}

async function pdfPages(file: File, onPage: (canvas: HTMLCanvasElement, index: number, total: number) => Promise<void>) {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, MAX_SIDE / Math.max(base.width, base.height)) });
    const c = canvasOf(Math.round(viewport.width), Math.round(viewport.height));
    await page.render({ canvasContext: c.getContext("2d")!, viewport }).promise;
    await onPage(c, i, doc.numPages);
  }
  await doc.destroy();
}

/** Every page of the chosen files, in order, with its QR code read. */
export async function preparePages(files: File[], onPage?: (page: PaperPage) => void): Promise<PaperPage[]> {
  const pages: PaperPage[] = [];
  const add = async (canvas: HTMLCanvasElement, name: string) => {
    const page = { name, blob: await toBlob(canvas), code: await readSheetCode(canvas) };
    pages.push(page);
    onPage?.(page);
  };
  for (const file of files) {
    const base = file.name.replace(/\.[^.]+$/, "");
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      await pdfPages(file, (canvas, i, total) => add(canvas, total > 1 ? `${base} – strana ${i}.jpg` : `${base}.jpg`));
    } else {
      await add(await imagePage(file), `${base}.jpg`);
    }
  }
  return pages;
}
