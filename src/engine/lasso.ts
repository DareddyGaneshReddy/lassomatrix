import type { ColumnResult, ModelConfig, Results } from "@/services/matrix-api";
import { runEvaluation } from "./evaluate";
import { columnValues, kindOf, type Kind } from "./profile";
import type { Cell, Table } from "./types";

const MAX_CATEGORIES = 32;
const MAX_CELLS = 40_000_000; // keeps the design matrix within browser memory

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(n: number, seed = 42) {
  const r = rng(seed);
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export interface Predictor { col: number; kind: Kind; name: string }
interface Prep {
  numeric: { col: number; name: string; median: number }[];
  categorical: { col: number; name: string; mode: string; levels: string[] }[];
  names: string[];
  mean: Float64Array;
  scale: Float64Array;
}

export const finite = (v: Cell): v is number => typeof v === "number" && Number.isFinite(v);

/** Preprocessing is fitted on the rows passed in only (a training fold), never on held-out rows. */
export function fitPrep(rows: Cell[][], predictors: Predictor[]): Prep {
  const numeric: Prep["numeric"] = [];
  const categorical: Prep["categorical"] = [];
  const names: string[] = [];
  for (const p of predictors) {
    if (p.kind === "numerical") {
      const vals = rows.map((r) => r[p.col] ?? null).filter(finite).sort((a, b) => a - b);
      const m = vals.length
        ? vals.length % 2 ? vals[(vals.length - 1) / 2]! : (vals[vals.length / 2 - 1]! + vals[vals.length / 2]!) / 2
        : 0;
      numeric.push({ col: p.col, name: p.name, median: m });
      names.push(p.name);
    } else {
      const counts = new Map<string, number>();
      for (const r of rows) {
        const v = r[p.col];
        if (v !== null && v !== undefined) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
      }
      const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const mode = sorted[0]?.[0] ?? "";
      const levels = sorted.slice(0, MAX_CATEGORIES).map(([k]) => k);
      categorical.push({ col: p.col, name: p.name, mode, levels });
      for (const l of levels) names.push(`${p.name}_${l}`);
    }
  }
  const prep: Prep = { numeric, categorical, names, mean: new Float64Array(names.length), scale: new Float64Array(names.length) };
  const X = encode(prep, rows);
  const n = rows.length;
  for (let j = 0; j < names.length; j++) {
    let s = 0, s2 = 0;
    for (let i = 0; i < n; i++) { const v = X[j * n + i]!; s += v; s2 += v * v; }
    const mean = s / n;
    const sd = Math.sqrt(Math.max(s2 / n - mean * mean, 0));
    prep.mean[j] = mean;
    prep.scale[j] = sd > 1e-12 ? sd : 0;
  }
  return prep;
}

/** Column-major raw encoding (imputed + one-hot). */
function encode(prep: Prep, rows: Cell[][]) {
  const n = rows.length;
  const p = prep.names.length;
  if (n * p > MAX_CELLS) throw new Error(`Too many encoded features (${p}) for ${n} rows to fit in browser memory.`);
  const X = new Float64Array(n * p);
  let j = 0;
  for (const c of prep.numeric) {
    for (let i = 0; i < n; i++) { const v = rows[i]![c.col]; X[j * n + i] = finite(v ?? null) ? (v as number) : c.median; }
    j++;
  }
  for (const c of prep.categorical) {
    const index = new Map(c.levels.map((l, k) => [l, k]));
    for (let i = 0; i < n; i++) {
      const v = rows[i]![c.col];
      const k = index.get(v === null || v === undefined ? c.mode : String(v));
      if (k !== undefined) X[(j + k) * n + i] = 1; // unknown categories are ignored
    }
    j += c.levels.length;
  }
  return X;
}

export function design(prep: Prep, rows: Cell[][]) {
  const X = encode(prep, rows);
  const n = rows.length;
  for (let j = 0; j < prep.names.length; j++) {
    const m = prep.mean[j]!, s = prep.scale[j]!;
    for (let i = 0; i < n; i++) X[j * n + i] = s ? (X[j * n + i]! - m) / s : 0;
  }
  return X;
}

export interface LassoFit { w: Float64Array; b: number; converged: boolean; iterations: number }

/** Coordinate descent for (1/2n)||y - Xw - b||² + alpha·||w||₁ on standardised, centred X. */
export function lasso(X: Float64Array, y: Float64Array, p: number, alpha: number, maxIter: number, tol: number, warm?: Float64Array): LassoFit {
  const n = y.length;
  let ybar = 0;
  for (let i = 0; i < n; i++) ybar += y[i]!;
  ybar /= n;
  const w = warm ? Float64Array.from(warm) : new Float64Array(p);
  const r = new Float64Array(n);
  for (let i = 0; i < n; i++) r[i] = y[i]! - ybar;
  const sq = new Float64Array(p);
  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += X[j * n + i]! ** 2;
    sq[j] = s / n;
    if (w[j]) for (let i = 0; i < n; i++) r[i] = r[i]! - X[j * n + i]! * w[j]!;
  }
  let yscale = 0;
  for (let i = 0; i < n; i++) yscale = Math.max(yscale, Math.abs(y[i]! - ybar));
  let converged = false, it = 0;
  for (; it < maxIter; it++) {
    let maxDelta = 0, maxW = 0;
    for (let j = 0; j < p; j++) {
      if (!sq[j]) continue;
      const old = w[j]!;
      let rho = 0;
      for (let i = 0; i < n; i++) rho += X[j * n + i]! * r[i]!;
      rho = rho / n + old * sq[j]!;
      const next = Math.sign(rho) * Math.max(Math.abs(rho) - alpha, 0) / sq[j]!;
      if (next !== old) {
        const d = next - old;
        for (let i = 0; i < n; i++) r[i] = r[i]! - X[j * n + i]! * d;
        w[j] = next;
        maxDelta = Math.max(maxDelta, Math.abs(d));
      }
      maxW = Math.max(maxW, Math.abs(next));
    }
    if (maxDelta <= tol * Math.max(maxW, 1e-12) || maxDelta <= tol * yscale * 1e-6 || maxDelta === 0) { converged = true; it++; break; }
  }
  return { w, b: ybar, converged, iterations: it };
}

export function predict(X: Float64Array, n: number, fit: LassoFit) {
  const out = new Float64Array(n).fill(fit.b);
  for (let j = 0; j < fit.w.length; j++) {
    const c = fit.w[j]!;
    if (c) for (let i = 0; i < n; i++) out[i] = out[i]! + X[j * n + i]! * c;
  }
  return out;
}

export const ALPHAS = Array.from({ length: 12 }, (_, k) => 10 ** (-4 + (6 * k) / 11));

export interface Pipeline { prep: Prep; fit: LassoFit; alpha: number }

function fitPipeline(rows: Cell[][], y: Float64Array, predictors: Predictor[], alpha: number, cfg: ModelConfig, warm?: Float64Array): Pipeline {
  const prep = fitPrep(rows, predictors);
  const X = design(prep, rows);
  return { prep, fit: lasso(X, y, prep.names.length, alpha, cfg.max_iter, cfg.tolerance, warm), alpha };
}

/** Alpha chosen by K-fold CV of the complete preprocessing + LASSO pipeline. */
export function fitModel(rows: Cell[][], y: Float64Array, predictors: Predictor[], cfg: ModelConfig) {
  const folds = Math.min(cfg.folds, y.length);
  const adjusted = folds !== cfg.folds;
  let alpha = cfg.alpha;
  if (cfg.auto_alpha) {
    if (folds < 2) throw new Error("At least two observations are required for cross-validation");
    const order = shuffle(y.length);
    const errors = new Float64Array(ALPHAS.length);
    for (let f = 0; f < folds; f++) {
      const test = new Set(order.filter((_, k) => k % folds === f));
      const tr = order.filter((i) => !test.has(i));
      const te = [...test];
      const trRows = tr.map((i) => rows[i]!), teRows = te.map((i) => rows[i]!);
      const trY = Float64Array.from(tr, (i) => y[i]!);
      const prep = fitPrep(trRows, predictors);
      const Xtr = design(prep, trRows), Xte = design(prep, teRows);
      let warm: Float64Array | undefined;
      for (let a = ALPHAS.length - 1; a >= 0; a--) {
        const fit = lasso(Xtr, trY, prep.names.length, ALPHAS[a]!, cfg.max_iter, cfg.tolerance, warm);
        warm = fit.w;
        const pred = predict(Xte, te.length, fit);
        let mse = 0;
        te.forEach((i, k) => (mse += (pred[k]! - y[i]!) ** 2));
        errors[a] = errors[a]! + mse / te.length / folds;
      }
    }
    let best = 0;
    for (let a = 1; a < ALPHAS.length; a++) if (errors[a]! < errors[best]!) best = a;
    alpha = ALPHAS[best]!;
  }
  return { model: fitPipeline(rows, y, predictors, alpha, cfg), adjusted };
}

function predictRows(m: Pipeline, rows: Cell[][]) {
  return predict(design(m.prep, rows), rows.length, m.fit);
}

/** Predictors on their original scale whose coefficient clears the reporting threshold. */
export function selectedFeatures(m: Pipeline, threshold: number) {
  const chosen: { name: string; coefficient: number }[] = [];
  m.fit.w.forEach((c, j) => {
    if (Math.abs(c) > threshold) chosen.push({ name: m.prep.names[j]!, coefficient: c / (m.prep.scale[j] || 1) });
  });
  return chosen.sort((a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient));
}

export function candidatePredictors(table: Table, kinds: Kind[]): Predictor[] {
  return table.columns
    .map((name, col) => ({ name, col, kind: kinds[col]! }))
    .filter((p) => (p.kind === "numerical" || p.kind === "categorical") && new Set(table.rows.map((r) => r[p.col]).filter((v) => v !== null)).size > 1);
}

/** Fits the LASSO pipeline on rows where column t is observed and predicts its empty cells. */
export function imputeNumeric(source: Cell[][], t: number, candidates: Predictor[], cfg: ModelConfig) {
  const predictors = candidates.filter((p) => p.col !== t);
  if (!predictors.length) throw new Error("No usable non-target predictors.");
  const obsIdx = source.map((r, i) => (finite(r[t] ?? null) ? i : -1)).filter((i) => i >= 0);
  if (obsIdx.length < 5) throw new Error("Insufficient finite observed targets: at least 5 required.");
  const y = Float64Array.from(obsIdx, (i) => source[i]![t] as number);
  const { model, adjusted } = fitModel(obsIdx.map((i) => source[i]!), y, predictors, cfg);
  const missIdx = source.map((r, i) => (r[t] === null ? i : -1)).filter((i) => i >= 0);
  const pred = predictRows(model, missIdx.map((i) => source[i]!));
  if (!pred.every(Number.isFinite)) throw new Error("Model returned nonfinite predictions.");
  return { missIdx, pred, model, adjusted };
}

export type Update = (stage: string, progress: number, message: string, partial?: ColumnResult[]) => void;

export function runImputation(table: Table, cfg: ModelConfig, update: Update): { rows: Cell[][]; results: Results } {
  const n = table.rows.length;
  const source = table.rows;
  const output = source.map((r) => [...r]);
  const kinds = table.columns.map((c, j) => kindOf(c, columnValues(table, j)));
  const results: ColumnResult[] = [];
  const messages = [
    "Original observations, rows and column order are preserved.",
    "Validation measures masked observed values, not the unknown true values of missing cells.",
    "Single imputation: one completed dataset is produced. This is not statistical Multiple Imputation.",
  ];
  update("Data preprocessing", 15, "Predictors inspected; identifiers and date fields excluded.");
  const targets = table.columns.map((_, j) => j).filter((j) => source.some((r) => r[j] === null));
  const candidates = candidatePredictors(table, kinds);
  const finalSelected = new Map<string, { names: Set<string>; all: string[]; alpha: number }>();
  const started = performance.now();
  targets.forEach((t, idx) => {
    const name = table.columns[t]!;
    const kind = kinds[t]!;
    const mask = source.map((r) => r[t] === null);
    const missing = mask.filter(Boolean).length;
    const step = (o: number) => 20 + o + Math.floor((40 * idx) / Math.max(targets.length, 1));
    const rec: ColumnResult = {
      column: name, kind, missing_before: missing, imputed: 0, missing_after: missing, selected_features: 0,
      alpha: null, mae: null, rmse: null, r2: null, validation_samples: 0, converged: null,
      status: "unresolved", reason: "", features: [],
    };
    update("Feature selection", step(0), `Inspecting target ${name}`, results);
    try {
      if (missing === n) throw new Error("Entirely missing column: no observed target values; no values invented.");
      if (kind === "categorical") {
        if (cfg.categorical === "leave") throw new Error("Categorical values left missing by configuration.");
        let value: Cell = cfg.category_value;
        if (cfg.categorical === "most_frequent") {
          const counts = new Map<string, { v: Cell; c: number }>();
          for (const r of source) if (r[t] !== null) { const k = String(r[t]); const e = counts.get(k) ?? { v: r[t]!, c: 0 }; e.c++; counts.set(k, e); }
          value = [...counts.entries()].sort((a, b) => b[1].c - a[1].c || a[0].localeCompare(b[0]))[0]![1].v;
        }
        mask.forEach((m, i) => m && (output[i]![t] = value));
        Object.assign(rec, { imputed: missing, missing_after: 0, status: "completed", reason: `Categorical ${cfg.categorical} (not LASSO).` });
      } else if (kind !== "numerical") {
        throw new Error("Identifier/date column excluded; requires a domain-specific strategy.");
      } else {
        update("LASSO model training", step(3), `Fitting final model for ${name}`, results);
        const { missIdx, pred, model, adjusted } = imputeNumeric(source, t, candidates, cfg);
        update("Missing-value prediction", step(5), `Predicting missing target cells for ${name}`, results);
        missIdx.forEach((i, k) => (output[i]![t] = pred[k]!));
        const chosen = selectedFeatures(model, cfg.feature_threshold);
        finalSelected.set(name, { names: new Set(chosen.map((c) => c.name)), all: model.prep.names, alpha: model.alpha });
        const ok = model.fit.converged;
        Object.assign(rec, {
          imputed: missing, missing_after: 0, selected_features: chosen.length, total_features: model.prep.names.length,
          alpha: model.alpha, converged: ok,
          status: ok ? "completed" : "warning", reason: ok ? "LASSO numerical imputation." : "LASSO fitted with convergence warnings.",
          features: chosen.slice(0, 100),
        });
        if (adjusted) messages.push(`${name}: folds adjusted to available observations.`);
        if (!ok) messages.push(`${name}: convergence warning; review alpha or increase iterations.`);
      }
    } catch (e) {
      rec.reason = e instanceof Error ? e.message : String(e);
    }
    results.push(rec);
  });
  const reconstruction = (performance.now() - started) / 1000;
  update("Model validation", 62, "Hiding known values to compare Mean, Median, KNN, Iterative and LASSO.", results);
  const { evaluation, lasso: validated } = runEvaluation(table, kinds, candidates, cfg, finalSelected, (progress, message) =>
    update("Model validation", progress, message, results));
  evaluation.reconstruction_seconds = reconstruction;
  for (const rec of results) {
    const v = validated.get(rec.column);
    if (v) Object.assign(rec, v);
  }
  for (const s of evaluation.skipped) messages.push(`${s.column}: not validated — ${s.reason}`);
  update("Dataset reconstruction", 90, "Verifying observed values and dataset structure.", results);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < table.columns.length; j++)
      if (source[i]![j] !== null && !Object.is(source[i]![j], output[i]![j])) throw new Error("Observed-value preservation check failed");
  const before = source.reduce((s, r) => s + r.filter((v) => v === null).length, 0);
  const after = output.reduce((s, r) => s + r.filter((v) => v === null).length, 0);
  return {
    rows: output,
    results: {
      rows: n, columns: table.columns.length, missing_before: before, missing_after: after, imputed: before - after,
      numerical_imputed: results.filter((r) => r.kind === "numerical").reduce((s, r) => s + r.imputed, 0),
      categorical_imputed: results.filter((r) => r.kind === "categorical").reduce((s, r) => s + r.imputed, 0),
      unresolved: results.filter((r) => r.status === "unresolved").length,
      columns_processed: results.length, column_results: results, warnings: messages, parameters: cfg,
      operations: [
        "Median numerical predictor imputation (fitted per training fold)",
        "Standardisation (fitted per training fold)",
        "Categorical mode and bounded one-hot encoding",
        "Identifiers, dates and constant predictors excluded",
        "No rows or columns deleted",
      ],
      processed_at: new Date().toISOString(),
      evaluation,
    },
  };
}
