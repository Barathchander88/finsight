/**
 * Rebuilds a statement's table from the positioned text of a PDF. A PDF has
 * no rows or cells, only text placed at x/y positions, so this:
 *   1. groups text into lines by height on the page,
 *   2. joins pieces of a line that sit next to each other into chunks,
 *   3. finds the header line by its column names, and
 *   4. puts every later chunk into the header column it overlaps most.
 * Page breaks and large vertical gaps become blank rows, so wrapped narration
 * never jumps onto a row from another page. Pure: the PDF itself is read by
 * read-pdf.ts in the browser.
 */
import { headerScore } from "./columns";

export interface PositionedText {
  page: number;
  str: string;
  /** Left edge and baseline, in PDF units (y grows upwards). */
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Chunk {
  text: string;
  x0: number;
  x1: number;
}

interface Line {
  page: number;
  y: number;
  height: number;
  chunks: Chunk[];
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

/** Group text into lines (top to bottom) and each line into chunks (left to right). */
export function groupLines(items: readonly PositionedText[]): Line[] {
  const visible = items.filter((i) => i.str.trim() !== "");
  const lineHeight = median(visible.map((i) => i.height).filter((h) => h > 0)) || 10;
  const tolerance = Math.max(2, lineHeight * 0.45);
  const pages = [...new Set(visible.map((i) => i.page))].sort((a, b) => a - b);
  const lines: Line[] = [];
  for (const page of pages) {
    const onPage = visible.filter((i) => i.page === page).sort((a, b) => b.y - a.y || a.x - b.x);
    const pageLines: Array<{ y: number; items: PositionedText[] }> = [];
    for (const item of onPage) {
      const line = pageLines.find((l) => Math.abs(l.y - item.y) <= tolerance);
      if (line) line.items.push(item);
      else pageLines.push({ y: item.y, items: [item] });
    }
    pageLines.sort((a, b) => b.y - a.y);
    for (const l of pageLines) {
      const sorted = l.items.sort((a, b) => a.x - b.x);
      const gapLimit = Math.max(2.5, lineHeight * 0.6);
      const chunks: Chunk[] = [];
      for (const it of sorted) {
        const last = chunks[chunks.length - 1];
        const x1 = it.x + Math.max(it.width, 0);
        if (last && it.x - last.x1 <= gapLimit) {
          const space = it.x - last.x1 > lineHeight * 0.15 && !last.text.endsWith(" ") && !it.str.startsWith(" ") ? " " : "";
          last.text += space + it.str;
          last.x1 = Math.max(last.x1, x1);
        } else {
          chunks.push({ text: it.str, x0: it.x, x1 });
        }
      }
      for (const c of chunks) c.text = c.text.replace(/\s+/g, " ").trim();
      lines.push({ page, y: l.y, height: lineHeight, chunks: chunks.filter((c) => c.text) });
    }
  }
  return lines;
}

/**
 * A short title word set just apart from the word before it ("Withdrawal" +
 * "Amt.", "Value" + "Date", "Closing" + "Balance") is the same column title.
 */
function headerColumns(chunks: readonly Chunk[], lineHeight: number): Chunk[] {
  const merged: Chunk[] = [];
  for (const c of chunks) {
    const last = merged[merged.length - 1];
    const lastWord = last?.text.split(" ").pop() ?? "";
    if (last && c.x0 - last.x1 <= lineHeight * 0.9 && isFragment(c.text) && !isFragment(lastWord)) {
      last.text = `${last.text} ${c.text}`;
      last.x1 = c.x1;
    } else {
      merged.push({ ...c });
    }
  }
  return merged;
}

function isFragment(text: string): boolean {
  return /^(amt\.?|amount|no\.?|number|\(inr\s*\)|\(₹\)|inr|date|dt\.?|balance)$/i.test(text.trim());
}

/** Which column a chunk belongs to: the one whose band it overlaps most. */
function columnFor(chunk: Chunk, bands: ReadonlyArray<{ from: number; to: number }>): number {
  let best = 0;
  let bestOverlap = -Infinity;
  bands.forEach((b, i) => {
    const overlap = Math.min(chunk.x1, b.to) - Math.max(chunk.x0, b.from);
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      best = i;
    }
  });
  return best;
}

/**
 * A grid of cells for the table finder: the header row first, then one row per
 * line below it, with blank rows at page breaks and large gaps. Returns the
 * plain text lines (one cell each) when no header is found, so the caller can
 * report that clearly.
 */
export function pdfLinesToGrid(items: readonly PositionedText[]): { grid: string[][]; headerFound: boolean } {
  const lines = groupLines(items);
  const headerAt = lines.findIndex((l, i) => i < 120 && headerScore(l.chunks.map((c) => c.text)) > 0);
  if (headerAt < 0) return { grid: lines.map((l) => [l.chunks.map((c) => c.text).join(" ")]), headerFound: false };

  const headerLine = lines[headerAt]!;
  const columns = headerColumns(headerLine.chunks, headerLine.height);
  const bands = columns.map((c, i) => ({
    from: i === 0 ? -Infinity : (columns[i - 1]!.x1 + c.x0) / 2,
    to: i === columns.length - 1 ? Infinity : (c.x1 + columns[i + 1]!.x0) / 2,
  }));

  const grid: string[][] = [columns.map((c) => c.text)];
  let prev: Line = headerLine;
  for (const line of lines.slice(headerAt + 1)) {
    const gap = prev.page === line.page ? prev.y - line.y : Infinity;
    if (gap > line.height * 3.2) grid.push(columns.map(() => ""));
    const cells = columns.map(() => "");
    for (const chunk of line.chunks) {
      const col = columnFor(chunk, bands);
      cells[col] = cells[col] ? `${cells[col]} ${chunk.text}` : chunk.text;
    }
    grid.push(cells);
    prev = line;
  }
  return { grid, headerFound: true };
}
