import type { ColumnProfile, Profile } from "@/services/matrix-api";
import type { Cell, Table } from "./types";

export type Kind = "numerical" | "categorical" | "date" | "identifier";

export function columnValues(t: Table, j: number): Cell[] {
  return t.rows.map((r) => r[j] ?? null);
}

export function kindOf(name: string, values: Cell[]): Kind {
  if (/(^id$|(^|_)id$|uuid|identifier|^index$)/i.test(name)) return "identifier";
  const observed = values.filter((v) => v !== null);
  if (observed.length && observed.every((v) => typeof v === "number")) return "numerical";
  const dates = observed.filter((v) => typeof v === "string" && /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(v));
  if (observed.length && dates.length / observed.length > 0.9) return "date";
  return "categorical";
}

export function profileTable(t: Table, bytes: number): Profile {
  const n = t.rows.length;
  const cols: ColumnProfile[] = t.columns.map((name, j) => {
    const values = columnValues(t, j);
    const kind = kindOf(name, values);
    const counts = new Map<string, number>();
    let missing = 0;
    let infinite = 0;
    for (const v of values) {
      if (v === null) { missing++; continue; }
      if (typeof v === "number" && !Number.isFinite(v)) infinite++;
      const k = String(v);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const unique = counts.size;
    const dominant = n - missing ? Math.max(0, ...counts.values()) / (n - missing) : 0;
    const action =
      missing === n ? "Unresolved: entirely missing"
      : kind === "identifier" || kind === "date" || unique <= 1 ? "Exclude from predictors"
      : missing && kind === "numerical" ? "LASSO imputation"
      : missing ? "Categorical imputation" : "Keep unchanged";
    return {
      name, dtype: kind === "numerical" ? "float64" : "object", kind, total: n, missing,
      missing_pct: Math.round((missing / n) * 10000) / 100, unique, constant: unique <= 1,
      near_constant: dominant >= 0.99, infinite, action,
    };
  });
  const missing = cols.reduce((s, c) => s + c.missing, 0);
  const seen = new Set<string>();
  let duplicates = 0;
  for (const r of t.rows) {
    const k = JSON.stringify(r);
    if (seen.has(k)) duplicates++; else seen.add(k);
  }
  return {
    rows: n, columns: t.columns.length,
    numerical: cols.filter((c) => c.kind === "numerical").length,
    categorical: cols.filter((c) => c.kind === "categorical").length,
    dates: cols.filter((c) => c.kind === "date").length,
    identifiers: cols.filter((c) => c.kind === "identifier").length,
    missing, missing_pct: Math.round((missing / (n * t.columns.length)) * 10000) / 100,
    duplicates, constants: cols.filter((c) => c.constant).length,
    near_constants: cols.filter((c) => c.near_constant).length,
    infinite: cols.reduce((s, c) => s + c.infinite, 0),
    ratio: Math.round((t.columns.length / n) * 100) / 100, memory_bytes: bytes,
    column_profiles: cols,
    missingness: t.rows.slice(0, 60).map((r) => r.slice(0, 80).map((v) => (v === null ? 1 : 0))),
  };
}
