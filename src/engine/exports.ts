import Papa from "papaparse";
import * as XLSX from "xlsx";
import type { Results } from "@/services/matrix-api";
import type { Cell } from "./types";

const out = (v: Cell) => (v === null ? "" : typeof v === "number" && !Number.isFinite(v) ? String(v) : v);

export function toCsv(columns: string[], rows: Cell[][]) {
  return Papa.unparse({ fields: columns, data: rows.map((r) => r.map(out)) });
}

const NA = "N/A";
const v = (x: number | string | null | undefined) => (x == null ? NA : x);

/** Evaluation tables shared by the Excel workbook: sheet name → rows. */
export function evaluationSheets(results: Results): [string, (string | number)[][]][] {
  const e = results.evaluation;
  const cfg = results.parameters;
  const absent = [["Not available: this job was processed before the method comparison existed. Run the analysis again."]];
  const findings: (string | number)[][] = [
    ["Column", "Type", "Missing before", "Imputed", "Remaining", "Features", "Total features", "Alpha", "MAE", "RMSE", "NRMSE", "R²", "Validation samples", "Status", "Notes"],
    ...results.column_results.map((c) => [c.column, c.kind, c.missing_before, c.imputed, c.missing_after, c.selected_features, v(c.total_features), v(c.alpha), v(c.mae), v(c.rmse), v(c.nrmse), v(c.r2), c.validation_samples, c.status, c.reason]),
    [],
    ["MAE and RMSE are in each column's own units, measured on hidden known values (masked validation), not on the originally missing cells."],
    [],
    ["Processing notes"], ...results.warnings.map((w) => [w]),
  ];
  if (!e)
    return [
      ["Overall Model Performance", absent], ["Baseline Model Comparison", absent], ["Numerical Validation Metrics", absent],
      ["Categorical Validation Metrics", absent], ["LASSO Feature Selection Results", absent], ["Execution Time Comparison", absent],
      ["Column-Level Findings", findings],
    ];
  const lasso = e.numerical.find((m) => m.key === "lasso");
  const fs = e.feature_selection;
  const settings: (string | number)[][] = [
    [],
    ["Evaluation settings"],
    ["Validation procedure", "Masked validation: known values hidden, every method fitted without them, predictions compared with the hidden values"],
    ["Share of observed values hidden per column (%)", e.validation_pct],
    ["Random seed for masking", e.seed],
    ["Hidden numerical values", e.masked_numerical],
    ["Hidden categorical values", e.masked_categorical],
    ["Numerical columns validated", e.numerical_targets.length],
    ["KNN neighbours", e.knn_k],
    ["LASSO alpha", cfg.auto_alpha ? `Chosen per column by ${cfg.folds}-fold cross-validation` : cfg.alpha],
    ["Average MAE / RMSE", "Each column's error divided by that column's standard deviation, then averaged over columns"],
    ["NRMSE", "RMSE divided by the range (max − min) of the column's observed values, averaged over columns"],
    ["R²", "Mean over validated numerical columns with at least two varying hidden values"],
    ["Imputation type", "Single imputation (one completed dataset); not statistical Multiple Imputation"],
    ["Important", "These errors are measured on hidden known values. The true error on originally missing cells is unknown."],
    ...e.skipped.map((s) => [`Not validated: ${s.column}`, s.reason]),
  ];
  return [
    ["Overall Model Performance", [
      ["Metric (proposed LASSO approach)", "Value", "Explanation"],
      ["Average MAE", v(lasso?.mae), "In standard deviations of each column"],
      ["Average RMSE", v(lasso?.rmse), "In standard deviations of each column"],
      ["NRMSE", v(lasso?.nrmse), "RMSE ÷ range of each column"],
      ["R² score", v(lasso?.r2), "Mean over validated numerical columns"],
      ["Total execution time (s)", e.total_seconds, "Whole comparison experiment, all methods"],
      ["Proposed method execution time (s)", v(lasso?.seconds), "LASSO on the masked dataset"],
      ["Evaluation status", lasso?.status ?? NA, lasso?.note ?? ""],
      ["Validation samples", lasso?.samples ?? 0, ""],
      ...settings,
    ]],
    ["Baseline Model Comparison", [
      ["Model name", "MAE", "RMSE", "NRMSE", "R² score", "Execution time (s)", "Evaluation status", "Columns evaluated", "Validation samples", "Notes"],
      ...e.numerical.map((m) => [m.method, v(m.mae), v(m.rmse), v(m.nrmse), v(m.r2), v(m.seconds), m.status, m.columns_evaluated, m.samples, m.note]),
      [],
      ["Improvement of the proposed method: (baseline − proposed) ÷ baseline × 100. Positive = proposed has lower error."],
      ["Baseline", "MAE improvement (%)", "RMSE improvement (%)", "NRMSE improvement (%)", "LASSO time ÷ baseline time"],
      ...e.improvements.map((i) => [i.baseline, v(i.mae), v(i.rmse), v(i.nrmse), v(i.time_ratio)]),
      ...settings,
    ]],
    ["Numerical Validation Metrics", [
      ["Column", "Method", "MAE", "RMSE", "NRMSE", "R²", "Validation samples", "Training samples", "Column SD", "Column range", "Error"],
      ...e.numerical_targets.flatMap((t) => e.numerical.map((m) => {
        const r = t.methods[m.key];
        return [t.column, m.method, v(r?.mae), v(r?.rmse), v(r?.nrmse), v(r?.r2), t.validation_samples, t.training_samples, t.sd, t.range, r?.error ?? ""];
      })),
      [],
      ["MAE and RMSE on this sheet are in each column's own units."],
    ]],
    ["Categorical Validation Metrics", [
      ["Column", "Method", "Accuracy", "Macro precision", "Macro recall", "Macro F1", "Validation samples", "Training samples", "Categories", "Status / error"],
      ...e.categorical_targets.flatMap((t) => e.categorical.map((m) => {
        const r = t.methods[m.key];
        return [t.column, m.method, v(r?.accuracy), v(r?.precision), v(r?.recall), v(r?.f1), t.validation_samples, t.training_samples, t.classes, r?.error ?? (r ? "completed" : m.note)];
      })),
      [],
      ["Average over categorical columns"],
      ["Method", "Accuracy", "Macro precision", "Macro recall", "Macro F1", "Execution time (s)", "Evaluation status", "Notes"],
      ...e.categorical.map((m) => [m.method, v(m.accuracy), v(m.precision), v(m.recall), v(m.f1), v(m.seconds), m.status, m.note]),
    ]],
    ["LASSO Feature Selection Results", [
      ["Measure", "Value"],
      ["Total predictor features", fs.total],
      ["Selected features", fs.selected],
      ["Excluded features", fs.excluded],
      ["Selected percentage", v(fs.selected_pct)],
      ["Regularisation alpha (min)", v(fs.alpha_min)],
      ["Regularisation alpha (max)", v(fs.alpha_max)],
      ["Cross-validation folds", fs.auto_alpha ? fs.folds : `${NA} (fixed alpha)`],
      ["Selection stability (Jaccard, training-split fit vs all-values fit)", v(fs.stability)],
      ["Columns with a stability value", fs.stability_models],
      [],
      ["Column", "Total features", "Selected", "Excluded", "Alpha", "Selection stability"],
      ...fs.per_column.map((c) => [c.column, c.total, c.selected, c.total - c.selected, c.alpha, v(c.stability)]),
      [],
      ["Column", "Selected feature", "Coefficient (original scale)"],
      ...results.column_results.flatMap((c) => c.features.map((f) => [c.column, f.name, f.coefficient])),
    ]],
    ["Execution Time Comparison", [
      ["Method", "Execution time (s)", "Evaluation status"],
      ...e.numerical.map((m) => [m.method, v(m.seconds), m.status]),
      [],
      ["Categorical method", "Execution time (s)", "Evaluation status"],
      ...e.categorical.map((m) => [m.method, v(m.seconds), m.status]),
      [],
      ["Total experiment execution time (s)", e.total_seconds],
      ["Proposed method execution time (s)", v(lasso?.seconds)],
      ["Filling the genuinely missing cells with LASSO (s)", e.reconstruction_seconds],
      [],
      ["Timing boundaries", "Each method's time covers its own preprocessing, fitting and prediction on the masked dataset, measured in the browser. Masking and metric calculation are excluded from method times and included in the total."],
    ]],
    ["Column-Level Findings", findings],
  ];
}

export function toXlsx(columns: string[], rows: Cell[][], results: Results) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([columns, ...rows.map((r) => r.map(out))]), "Imputed Dataset");
  for (const [name, data] of evaluationSheets(results)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(data), name);
  return new Blob([XLSX.write(book, { type: "array", bookType: "xlsx" })], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export async function toPdf(name: string, results: Results) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  let y = 18;
  const line = (t: string, size = 10) => {
    doc.setFontSize(size);
    for (const part of doc.splitTextToSize(t, 180) as string[]) {
      if (y > 280) { doc.addPage(); y = 18; }
      doc.text(part, 15, y);
      y += size * 0.5 + 1.5;
    }
  };
  line("LASSO MATRIX — Imputation report", 16);
  line(`Dataset: ${name} · Processed ${new Date(results.processed_at).toLocaleString()}`);
  line(`${results.rows} rows × ${results.columns} columns · ${results.missing_before} missing before · ${results.imputed} imputed · ${results.missing_after} still missing`);
  y += 4;
  line("Columns", 13);
  for (const c of results.column_results)
    line(`${c.column} (${c.kind}): ${c.imputed}/${c.missing_before} imputed · ${c.status}${c.alpha != null ? ` · alpha ${c.alpha.toPrecision(3)}` : ""}${c.rmse != null ? ` · RMSE ${c.rmse.toPrecision(4)}` : ""}${c.r2 != null ? ` · R² ${c.r2.toFixed(3)}` : ""} — ${c.reason}`);
  const e = results.evaluation;
  if (e) {
    y += 4;
    line("Method comparison (masked validation, same hidden cells for every method)", 13);
    const f = (x: number | null) => (x == null ? NA : x.toPrecision(4));
    for (const m of e.numerical)
      line(`${m.method}: MAE ${f(m.mae)} · RMSE ${f(m.rmse)} · NRMSE ${f(m.nrmse)} · R² ${f(m.r2)} · ${m.seconds == null ? NA : `${m.seconds.toFixed(3)} s`} · ${m.status}`);
    line(`MAE and RMSE in standard deviations of each column; NRMSE = RMSE ÷ column range. ${e.masked_numerical} hidden numerical values, seed ${e.seed}. Single imputation, not Multiple Imputation.`);
  }
  y += 4;
  line("Warnings", 13);
  results.warnings.forEach((w) => line(`• ${w}`));
  return doc.output("blob");
}
