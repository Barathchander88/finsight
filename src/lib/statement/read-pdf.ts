/**
 * Reads the text of a PDF statement in the browser with pdf.js, then rebuilds
 * the table from text positions (pdf-layout.ts).
 *
 * pdf.js normally parses in a Web Worker loaded from a separate file. Here
 * the worker module is imported into the page instead (it registers
 * globalThis.pdfjsWorker, which pdf.js uses in place of a Worker), so no
 * worker file, blob: URL or eval is needed and the strict Content Security
 * Policy stays as it is. Statements are a few pages, so parsing in the page
 * is quick. The file never leaves the browser.
 */
import { StatementError } from "./errors";
import { type PositionedText, pdfLinesToGrid } from "./pdf-layout";

const MAX_PAGES = 200;

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

function isTextItem(item: unknown): item is PdfTextItem {
  return typeof item === "object" && item !== null && "str" in item && "transform" in item;
}

export async function readPdfGrid(data: ArrayBuffer, password?: string): Promise<string[][]> {
  // The legacy build carries polyfills (e.g. Uint8Array.toHex) for older phones and Safari.
  await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");

  const task = pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)),
    password: password || undefined,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (e) {
    const err = e as { name?: string; code?: number };
    if (err?.name === "PasswordException") {
      throw new StatementError(err.code === pdfjs.PasswordResponses.INCORRECT_PASSWORD ? "password-wrong" : "password-required");
    }
    throw new StatementError("unreadable");
  }

  try {
    const items: PositionedText[] = [];
    const pages = Math.min(doc.numPages, MAX_PAGES);
    for (let p = 1; p <= pages; p += 1) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if (!isTextItem(item)) continue;
        const [, , , d = 0, x = 0, y = 0] = item.transform;
        items.push({ page: p, str: item.str, x, y, width: item.width, height: item.height || Math.abs(d) || 10 });
      }
      page.cleanup();
    }
    if (!items.some((i) => i.str.trim())) throw new StatementError("scanned");
    const { grid, headerFound } = pdfLinesToGrid(items);
    if (!headerFound) throw new StatementError("no-table");
    return grid;
  } finally {
    void task.destroy();
  }
}
