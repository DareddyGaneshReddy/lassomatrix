import { describe, expect, it } from "vitest";
import { defaultConfig } from "@/services/matrix-api";
import { design, fitPrep, lasso, runImputation, rng } from "@/engine/lasso";
import { parseBuffer } from "@/engine/parse";
import { profileTable } from "@/engine/profile";
import type { Cell, Table } from "@/engine/types";

function synthetic(n: number, missingEvery = 7): Table {
  const r = rng(1);
  const rows: Cell[][] = [];
  for (let i = 0; i < n; i++) {
    const a = r() * 10, b = r() * 10, noise = r() * 10;
    const y = 3 * a - 2 * b + 5;
    rows.push([i, a, b, noise, i % missingEvery === 0 ? null : y, i % 2 ? "x" : i % 11 === 0 ? null : "z"]);
  }
  return { columns: ["id", "a", "b", "noise", "y", "group"], rows };
}

describe("In-browser LASSO engine", () => {
  it("recovers a linear relationship with small alpha", () => {
    const t = synthetic(300, 1000);
    const preds = [1, 2, 3].map((col) => ({ col, kind: "numerical" as const, name: t.columns[col]! }));
    const prep = fitPrep(t.rows, preds);
    const X = design(prep, t.rows);
    const y = Float64Array.from(t.rows, (r) => r[4] as number);
    const fit = lasso(X, y, 3, 1e-4, 5000, 1e-6);
    expect(fit.converged).toBe(true);
    expect(fit.w[0]! / prep.scale[0]!).toBeCloseTo(3, 1);
    expect(fit.w[1]! / prep.scale[1]!).toBeCloseTo(-2, 1);
  });
  it("large alpha shrinks every coefficient to zero", () => {
    const t = synthetic(100, 1000);
    const preds = [1, 2].map((col) => ({ col, kind: "numerical" as const, name: t.columns[col]! }));
    const prep = fitPrep(t.rows, preds);
    const fit = lasso(design(prep, t.rows), Float64Array.from(t.rows, (r) => r[4] as number), 2, 1000, 1000, 1e-6);
    expect([...fit.w].every((w) => w === 0)).toBe(true);
  });
  it("imputes missing cells, preserves every observed value, keeps shape", () => {
    const t = synthetic(200);
    const { rows, results } = runImputation(t, defaultConfig, () => {});
    expect(rows.length).toBe(200);
    expect(rows[0]!.length).toBe(6);
    t.rows.forEach((r, i) => r.forEach((v, j) => v !== null && expect(rows[i]![j]).toBe(v)));
    const y = results.column_results.find((c) => c.column === "y")!;
    expect(y.missing_after).toBe(0);
    expect(y.r2!).toBeGreaterThan(0.95);
    expect(results.column_results.find((c) => c.column === "group")!.missing_after).toBe(0);
  });
  it("leaves entirely missing columns unresolved instead of inventing values", () => {
    const t = synthetic(50);
    t.columns.push("empty");
    t.rows.forEach((r) => r.push(null));
    const { rows, results } = runImputation(t, defaultConfig, () => {});
    expect(results.column_results.find((c) => c.column === "empty")!.status).toBe("unresolved");
    expect(rows.every((r) => r[6] === null)).toBe(true);
  });
  it("reads CSV with blanks and NA as missing", () => {
    const csv = "a,b,c\n1,,x\nNA,2.5,\n";
    const t = parseBuffer(new TextEncoder().encode(csv).buffer as ArrayBuffer, "d.csv");
    expect(t.rows).toEqual([[1, null, "x"], [null, 2.5, null]]);
    expect(profileTable(t, csv.length).missing).toBe(3);
  });
});
