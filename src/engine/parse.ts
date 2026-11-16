import Papa from "papaparse";
import * as XLSX from "xlsx";
import type { Cell, Table } from "./types";

const MISSING = new Set(["", "na", "n/a", "nan", "null", "none", "?", "-"]);

function clean(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isNaN(v) ? null : v;
  if (typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  if (MISSING.has(s.toLowerCase())) return null;
  if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return Number(s);
  if (/^[-+]?inf(inity)?$/i.test(s)) return s.startsWith("-") ? -Infinity : Infinity;
  return s;
}

function uniqueHeaders(raw: unknown[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    const base = h == null || String(h).trim() === "" ? `column_${i + 1}` : String(h).trim();
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}_${n}` : base;
  });
}

export function parseBuffer(buffer: ArrayBuffer, name: string): Table {
  let grid: unknown[][];
  if (/\.csv$/i.test(name)) {
    const text = new TextDecoder().decode(buffer);
    const out = Papa.parse<unknown[]>(text, { skipEmptyLines: true });
    grid = out.data;
  } else {
    const book = XLSX.read(buffer, { type: "array", cellDates: true });
    const sheet = book.Sheets[book.SheetNames[0]!];
    if (!sheet) throw new Error("The workbook has no worksheets.");
    grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, raw: true });
  }
  if (grid.length < 2) throw new Error("The file needs a header row and at least one data row.");
  const columns = uniqueHeaders(grid[0]!);
  const rows = grid.slice(1).map((r) => columns.map((_, i) => clean(r[i])));
  return { columns, rows };
}
