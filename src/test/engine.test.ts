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

import { buildMask, classMetrics, improvement, iterativeImpute, neighbours, regressionMetrics } from "@/engine/evaluate";
import { candidatePredictors } from "@/engine/lasso";
import { columnValues, kindOf } from "@/engine/profile";

const kindsOf = (t: Table) => t.columns.map((c, j) => kindOf(c, columnValues(t, j)));

describe("Fair method comparison", () => {
  it("computes MAE, RMSE, range-normalised RMSE and R² correctly", () => {
    const m = regressionMetrics([1, 2, 3, 4], [1, 2, 3, 8], 10);
    expect(m.mae).toBeCloseTo(1);
    expect(m.rmse).toBeCloseTo(2);
    expect(m.nrmse).toBeCloseTo(0.2);
    expect(m.r2).toBeCloseTo(1 - 16 / 5);
    expect(regressionMetrics([2, 2], [2, 2], 0)).toMatchObject({ nrmse: null, r2: null });
  });
  it("computes accuracy and macro precision, recall and F1 correctly", () => {
    const m = classMetrics(["a", "a", "b", "b"], ["a", "b", "b", "b"]);
    expect(m.accuracy).toBeCloseTo(0.75);
    expect(m.precision).toBeCloseTo((1 + 2 / 3) / 2);
    expect(m.recall).toBeCloseTo(0.75);
    expect(m.f1).toBeCloseTo((2 / 3 + 0.8) / 2);
  });
  it("improvement is (baseline − proposed) ÷ baseline × 100", () => {
    expect(improvement(4, 3)).toBeCloseTo(25);
    expect(improvement(2, 3)).toBeCloseTo(-50);
    expect(improvement(2, 2)).toBe(0);
    expect(improvement(null, 2)).toBeNull();
  });
  it("hides the same reproducible cells, never touching the original data", () => {
    const t = synthetic(200);
    const copy = JSON.stringify(t.rows);
    const a = buildMask(t, kindsOf(t), 20), b = buildMask(t, kindsOf(t), 20);
    expect(JSON.stringify(t.rows)).toBe(copy);
    expect(a.numeric[0]!.rows).toEqual(b.numeric[0]!.rows);
    const y = a.numeric.find((n) => n.name === "y")!;
    expect(y.rows.length).toBe(Math.ceil((200 - 29) * 0.2));
    y.rows.forEach((i, k) => {
      expect(a.masked[i]![4]).toBeNull();
      expect(y.truth[k]).toBe(t.rows[i]![4]);
    });
  });
  it("skips constant and too-sparse columns instead of scoring them", () => {
    const t = synthetic(40);
    t.columns.push("flat", "sparse");
    t.rows.forEach((r, i) => r.push(i ? 3 : null, i < 4 ? i : null));
    const m = buildMask(t, kindsOf(t), 20);
    expect(m.skipped.map((s) => s.column)).toEqual(["flat", "sparse"]);
    expect(m.numeric.map((n) => n.name)).toEqual(["y"]);
  });
  it("KNN and iterative imputation recover a linear signal from training rows only", () => {
    const t = synthetic(300);
    const kinds = kindsOf(t);
    const { masked, numeric } = buildMask(t, kinds, 20);
    const y = numeric[0]!;
    const cands = candidatePredictors(t, kinds);
    const nn = neighbours(masked, y.col, cands, y.rows, 5);
    expect(nn.every((list) => list.length === 5 && list.every((i) => masked[i]![y.col] !== null))).toBe(true);
    const fit = iterativeImpute(masked, cands, [y.col]);
    const m = regressionMetrics(y.truth, y.rows.map((i) => fit.value(y.col, i)), y.range);
    expect(m.r2!).toBeGreaterThan(0.99);
  });
  it("scores all five methods on identical hidden cells and reports honest categorical results", () => {
    const { results } = runImputation(synthetic(300), defaultConfig, () => {});
    const e = results.evaluation!;
    expect(e.numerical.map((m) => m.key)).toEqual(["mean", "median", "knn", "iterative", "lasso"]);
    expect(e.numerical.every((m) => m.status === "completed" && m.samples === e.masked_numerical && m.seconds! >= 0)).toBe(true);
    const by = Object.fromEntries(e.numerical.map((m) => [m.key, m]));
    expect(by["mean"]!.rmse!).toBeGreaterThan(0.8); // about one standard deviation
    expect(by["lasso"]!.rmse!).toBeLessThan(by["knn"]!.rmse!);
    expect(by["knn"]!.rmse!).toBeLessThan(by["mean"]!.rmse!);
    expect(e.improvements.find((i) => i.baseline === "Mean Imputation")!.rmse!).toBeGreaterThan(90);
    expect(results.column_results.find((c) => c.column === "y")!.rmse).toBe(e.numerical_targets[0]!.methods["lasso"]!.rmse);
    expect(e.categorical.find((m) => m.key === "lasso")).toMatchObject({ status: "unavailable", accuracy: null });
    expect(e.categorical.find((m) => m.key === "most_frequent")!.accuracy!).toBeGreaterThan(0.4);
    expect(e.feature_selection.total).toBeGreaterThanOrEqual(e.feature_selection.selected);
    expect(e.feature_selection.stability).not.toBeNull();
  });
  it("reports the comparison as unavailable when nothing can be validated", () => {
    const t = synthetic(50, 1000);
    t.rows.forEach((r) => { r[4] = r[4] ?? 1; r[5] = "x"; });
    const { results } = runImputation(t, defaultConfig, () => {});
    expect(results.evaluation!.numerical.every((m) => m.status === "unavailable" && m.mae === null)).toBe(true);
  });
});

import { evaluationSheets } from "@/engine/exports";

describe("Excel evaluation sheets", () => {
  it("contains the seven evaluation sheets with measured values", () => {
    const { results } = runImputation(synthetic(120), defaultConfig, () => {});
    const sheets = evaluationSheets(results);
    expect(sheets.map(([n]) => n)).toEqual([
      "Overall Model Performance", "Baseline Model Comparison", "Numerical Validation Metrics", "Categorical Validation Metrics",
      "LASSO Feature Selection Results", "Execution Time Comparison", "Column-Level Findings",
    ]);
    expect(sheets.every(([n]) => n.length <= 31)).toBe(true);
    const lasso = results.evaluation!.numerical.find((m) => m.key === "lasso")!;
    expect(sheets[1]![1].find((r) => r[0] === lasso.method)![2]).toBe(lasso.rmse);
  });
  it("marks evaluation as not available for jobs saved without one", () => {
    const { results } = runImputation(synthetic(60), defaultConfig, () => {});
    delete results.evaluation;
    expect(String(evaluationSheets(results)[0]![1][0]![0])).toMatch(/^Not available/);
  });
});
