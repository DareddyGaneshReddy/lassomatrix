import type {
  CategoricalScore, CategoricalTargetEval, ClassMetrics, ColumnResult, EvalStatus, Evaluation, Improvement,
  MethodMetrics, MethodScore, ModelConfig, NumericTargetEval,
} from "@/services/matrix-api";
import { design, finite, fitPrep, imputeNumeric, selectedFeatures, shuffle, type Predictor } from "./lasso";
import type { Kind } from "./profile";
import type { Cell, Table } from "./types";

export const MASK_SEED = 7;
export const ITER_ROUNDS = 10;
export const ITER_TOL = 1e-3;
export const RIDGE = 1;
const KNN_BUDGET = 6e9; // distance operations a browser tab can do in reasonable time
const ITER_BUDGET = 1.5e10;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const mean = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);

/** Errors of predictions against held-out true values; NRMSE = RMSE ÷ range of the column's observed values. */
export function regressionMetrics(truth: number[], pred: ArrayLike<number>, range: number): MethodMetrics {
  const n = truth.length;
  let ae = 0, se = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    const p = pred[i];
    if (p === undefined || !Number.isFinite(p)) throw new Error("Method returned a non-finite prediction.");
    ae += Math.abs(truth[i]! - p);
    se += (truth[i]! - p) ** 2;
    sum += truth[i]!;
  }
  const m = sum / n;
  const ss = truth.reduce((s, v) => s + (v - m) ** 2, 0);
  const rmse = Math.sqrt(se / n);
  return { mae: ae / n, rmse, nrmse: range > 0 ? rmse / range : null, r2: n > 1 && ss > 0 ? 1 - se / ss : null };
}

/** Accuracy and macro-averaged precision, recall and F1 over every class seen in truth or predictions. */
export function classMetrics(truth: string[], pred: string[]): ClassMetrics {
  const labels = [...new Set([...truth, ...pred])];
  let correct = 0, precision = 0, recall = 0, f1 = 0;
  truth.forEach((t, i) => t === pred[i] && correct++);
  for (const l of labels) {
    let tp = 0, fp = 0, fn = 0;
    truth.forEach((t, i) => {
      if (pred[i] === l && t === l) tp++;
      else if (pred[i] === l) fp++;
      else if (t === l) fn++;
    });
    const p = tp + fp ? tp / (tp + fp) : 0, r = tp + fn ? tp / (tp + fn) : 0;
    precision += p; recall += r; f1 += p + r ? (2 * p * r) / (p + r) : 0;
  }
  const k = labels.length;
  return { accuracy: correct / truth.length, precision: precision / k, recall: recall / k, f1: f1 / k };
}

/** (baseline − proposed) ÷ baseline × 100; positive means the proposed method has lower error. */
export function improvement(baseline: number | null, proposed: number | null) {
  if (baseline == null || proposed == null) return null;
  if (baseline === 0) return proposed === 0 ? 0 : null;
  return ((baseline - proposed) / baseline) * 100;
}

export interface NumTarget { col: number; name: string; rows: number[]; truth: number[]; sd: number; range: number; train: number }
export interface CatTarget { col: number; name: string; rows: number[]; truth: string[]; train: number; classes: number }

/** Hides a reproducible share of observed cells in every column that has missing values. The original table is not modified. */
export function buildMask(table: Table, kinds: Kind[], pct: number, seed = MASK_SEED) {
  const masked = table.rows.map((r) => [...r]);
  const numeric: NumTarget[] = [];
  const categorical: CatTarget[] = [];
  const skipped: { column: string; reason: string }[] = [];
  table.columns.forEach((name, col) => {
    const kind = kinds[col]!;
    if (kind !== "numerical" && kind !== "categorical") return;
    if (!table.rows.some((r) => r[col] === null)) return;
    const obs = table.rows
      .map((r, i) => (kind === "numerical" ? (finite(r[col] ?? null) ? i : -1) : r[col] !== null && r[col] !== undefined ? i : -1))
      .filter((i) => i >= 0);
    if (!obs.length) return void skipped.push({ column: name, reason: "no observed values to hold out." });
    const nVal = Math.max(1, Math.ceil((obs.length * pct) / 100));
    const need = kind === "numerical" ? 5 : 2;
    if (obs.length - nVal < need)
      return void skipped.push({ column: name, reason: `too few observed values (${obs.length}) to hold some out and still fit a model.` });
    const rows = shuffle(obs.length, seed + col).slice(0, nVal).map((k) => obs[k]!);
    if (kind === "numerical") {
      const values = obs.map((i) => table.rows[i]![col] as number);
      const m = values.reduce((s, v) => s + v, 0) / values.length;
      const sd = Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / values.length);
      if (!(sd > 1e-12)) return void skipped.push({ column: name, reason: "constant column; errors cannot be normalised." });
      numeric.push({
        col, name, rows, truth: rows.map((i) => table.rows[i]![col] as number), sd,
        range: Math.max(...values) - Math.min(...values), train: obs.length - nVal,
      });
    } else {
      categorical.push({
        col, name, rows, truth: rows.map((i) => String(table.rows[i]![col])), train: obs.length - nVal,
        classes: new Set(obs.map((i) => String(table.rows[i]![col]))).size,
      });
    }
    for (const i of rows) masked[i]![col] = null;
  });
  return { masked, numeric, categorical, skipped };
}

const observed = (v: Cell | undefined) => v !== null && v !== undefined && (typeof v !== "number" || Number.isFinite(v));

/** For each query row, the k closest rows (Euclidean, on the LASSO design matrix) among rows where column t is known. */
export function neighbours(masked: Cell[][], t: number, candidates: Predictor[], query: number[], k: number, budget = { left: KNN_BUDGET }) {
  const predictors = candidates.filter((p) => p.col !== t);
  if (!predictors.length) throw new Error("No usable non-target predictors.");
  const train = masked.map((r, i) => (observed(r[t]) ? i : -1)).filter((i) => i >= 0);
  if (!train.length) throw new Error("No observed values to learn from.");
  const trRows = train.map((i) => masked[i]!), qRows = query.map((i) => masked[i]!);
  const prep = fitPrep(trRows, predictors);
  const p = prep.names.length, nt = train.length, nq = query.length;
  if (nt * nq * p > budget.left) throw new Error("Too many rows and features for an in-browser nearest-neighbour search.");
  budget.left -= nt * nq * p;
  const Xt = design(prep, trRows), Xq = design(prep, qRows);
  const kk = Math.min(k, nt);
  const d = new Float64Array(nt);
  return query.map((_, q) => {
    d.fill(0);
    for (let j = 0; j < p; j++) {
      const v = Xq[j * nq + q]!, off = j * nt;
      for (let i = 0; i < nt; i++) { const e = Xt[off + i]! - v; d[i] = d[i]! + e * e; }
    }
    const best: number[] = [];
    for (let i = 0; i < nt; i++) {
      if (best.length === kk && d[i]! >= d[best[kk - 1]!]!) continue;
      let pos = best.length;
      while (pos > 0 && d[best[pos - 1]!]! > d[i]!) pos--;
      best.splice(pos, 0, i);
      if (best.length > kk) best.pop();
    }
    return best.map((i) => train[i]!);
  });
}

/** Solves A·x = b for a symmetric positive-definite A (row-major, overwritten) by Cholesky factorisation. */
function cholSolve(A: Float64Array, m: number, b: Float64Array) {
  for (let i = 0; i < m; i++)
    for (let j = 0; j <= i; j++) {
      let s = A[i * m + j]!;
      for (let k = 0; k < j; k++) s -= A[i * m + k]! * A[j * m + k]!;
      if (i === j) {
        if (!(s > 0)) throw new Error("Ridge system could not be solved.");
        A[i * m + i] = Math.sqrt(s);
      } else A[i * m + j] = s / A[j * m + j]!;
    }
  const x = Float64Array.from(b);
  for (let i = 0; i < m; i++) {
    let s = x[i]!;
    for (let k = 0; k < i; k++) s -= A[i * m + k]! * x[k]!;
    x[i] = s / A[i * m + i]!;
  }
  for (let i = m - 1; i >= 0; i--) {
    let s = x[i]!;
    for (let k = i + 1; k < m; k++) s -= A[k * m + i]! * x[k]!;
    x[i] = s / A[i * m + i]!;
  }
  return x;
}

/** Ridge regression with intercept, fitted on the given rows only. */
function ridge(feats: Float64Array[], y: Float64Array, rows: number[]) {
  const m = rows.length, P = feats.length;
  const means = new Float64Array(P);
  const C = feats.map((f, j) => {
    const c = new Float64Array(m);
    let s = 0;
    for (let r = 0; r < m; r++) { c[r] = f[rows[r]!]!; s += c[r]!; }
    means[j] = s / m;
    for (let r = 0; r < m; r++) c[r] = c[r]! - means[j]!;
    return c;
  });
  let ybar = 0;
  for (const i of rows) ybar += y[i]!;
  ybar /= m;
  const yc = Float64Array.from(rows, (i) => y[i]! - ybar);
  const dot = (a: Float64Array, b: Float64Array) => { let s = 0; for (let r = 0; r < m; r++) s += a[r]! * b[r]!; return s; };
  let w: Float64Array;
  if (P <= m) {
    const A = new Float64Array(P * P), b = new Float64Array(P);
    for (let a = 0; a < P; a++) {
      for (let c = 0; c <= a; c++) { const v = dot(C[a]!, C[c]!); A[a * P + c] = v; A[c * P + a] = v; }
      A[a * P + a] = A[a * P + a]! + RIDGE;
      b[a] = dot(C[a]!, yc);
    }
    w = cholSolve(A, P, b);
  } else {
    const K = new Float64Array(m * m);
    for (const c of C)
      for (let r = 0; r < m; r++) {
        const v = c[r]!;
        if (v) for (let s = 0; s <= r; s++) K[r * m + s] = K[r * m + s]! + v * c[s]!;
      }
    for (let r = 0; r < m; r++) {
      for (let s = 0; s < r; s++) K[s * m + r] = K[r * m + s]!;
      K[r * m + r] = K[r * m + r]! + RIDGE;
    }
    const a = cholSolve(K, m, yc);
    w = Float64Array.from(C, (c) => dot(c, a));
  }
  return { w, means, ybar };
}

/**
 * Iterative multivariate imputation (chained equations): every numerical column with empty cells is
 * regressed in turn on all other columns with ridge regression, repeating until the fills stop changing.
 */
export function iterativeImpute(masked: Cell[][], candidates: Predictor[], targetCols: number[]) {
  const n = masked.length;
  const cols = [...new Set([...candidates.filter((p) => p.kind === "numerical").map((p) => p.col), ...targetCols])].sort((a, b) => a - b);
  const mu: number[] = [], sd: number[] = [], miss: number[][] = [], obs: number[][] = [];
  const Z = cols.map((col, k) => {
    const o: number[] = [], m: number[] = [];
    let s = 0, s2 = 0;
    for (let i = 0; i < n; i++) {
      const v = masked[i]![col] ?? null;
      if (finite(v)) { o.push(i); s += v; s2 += v * v; } else m.push(i);
    }
    mu[k] = o.length ? s / o.length : 0;
    const dev = o.length ? Math.sqrt(Math.max(s2 / o.length - mu[k]! ** 2, 0)) : 0;
    sd[k] = dev > 1e-12 ? dev : 0;
    obs[k] = o; miss[k] = m;
    const z = new Float64Array(n); // empty cells start at the column mean (0 after standardising)
    if (sd[k]) for (const i of o) z[i] = ((masked[i]![col] as number) - mu[k]!) / sd[k]!;
    return z;
  });
  const fixed: Float64Array[] = [];
  const cats = candidates.filter((p) => p.kind === "categorical");
  if (cats.length) {
    const prep = fitPrep(masked, cats);
    const X = design(prep, masked);
    prep.names.forEach((_, j) => prep.scale[j] && fixed.push(X.subarray(j * n, (j + 1) * n)));
  }
  const active = cols.map((_, k) => k).filter((k) => miss[k]!.length && obs[k]!.length && sd[k]).sort((a, b) => miss[a]!.length - miss[b]!.length);
  const P = cols.length - 1 + fixed.length;
  if (P < 1) throw new Error("No other columns to learn from.");
  const cost = active.reduce((s, k) => { const m = obs[k]!.length; return s + Math.min(m * P * P + P ** 3, m * m * P + m ** 3); }, 0) * ITER_ROUNDS;
  if (cost > ITER_BUDGET) throw new Error("Too many rows and columns for in-browser iterative imputation.");
  let rounds = 0, converged = false;
  while (rounds < ITER_ROUNDS && !converged) {
    rounds++;
    let change = 0;
    for (const k of active) {
      const feats = [...Z.filter((_, i) => i !== k), ...fixed];
      const { w, means, ybar } = ridge(feats, Z[k]!, obs[k]!);
      for (const i of miss[k]!) {
        let v = ybar;
        for (let j = 0; j < P; j++) v += w[j]! * (feats[j]![i]! - means[j]!);
        change = Math.max(change, Math.abs(v - Z[k]![i]!));
        Z[k]![i] = v;
      }
    }
    converged = change < ITER_TOL;
  }
  const index = new Map(cols.map((c, k) => [c, k]));
  return {
    rounds, converged,
    value: (col: number, row: number) => { const k = index.get(col)!; return Z[k]![row]! * sd[k]! + mu[k]!; },
  };
}

function modeOf(masked: Cell[][], col: number) {
  const counts = new Map<string, number>();
  for (const r of masked) if (r[col] !== null && r[col] !== undefined) counts.set(String(r[col]), (counts.get(String(r[col])) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  if (!top) throw new Error("No observed categories.");
  return top[0];
}

type Final = Map<string, { names: Set<string>; all: string[]; alpha: number }>;

/**
 * Fair comparison: one masked copy of the dataset is imputed by every method, and each method is scored
 * on exactly the same hidden cells. Hidden values are never visible to any fitting step.
 */
export function runEvaluation(
  table: Table, kinds: Kind[], candidates: Predictor[], cfg: ModelConfig, final: Final,
  progress: (pct: number, msg: string) => void,
): { evaluation: Evaluation; lasso: Map<string, Partial<ColumnResult>> } {
  const t0 = performance.now();
  const k = Math.max(1, Math.round(cfg.knn_k || 5));
  const { masked, numeric, categorical, skipped } = buildMask(table, kinds, cfg.validation_pct);
  const targets: NumericTargetEval[] = numeric.map((t) => ({
    column: t.name, validation_samples: t.rows.length, training_samples: t.train, sd: t.sd, range: t.range, methods: {},
  }));

  const status = (ok: number, all: number): EvalStatus => (!all ? "unavailable" : ok === all ? "completed" : ok ? "partial" : "failed");
  const describe = (st: EvalStatus, ok: number, all: number, note: string, err: string | undefined, none: string) =>
    st === "unavailable" ? none
    : st === "failed" ? `Failed: ${err ?? "unknown error"}`
    : st === "partial" ? `${ok} of ${all} columns only (${err ?? "error"}); not ranked.`
    : note;

  const runNumeric = (key: string, method: string, note: string, make: () => (t: NumTarget) => ArrayLike<number>): MethodScore => {
    const preds: (ArrayLike<number> | string)[] = [];
    const start = performance.now();
    if (numeric.length) {
      try {
        const f = make();
        for (const t of numeric) { try { preds.push(f(t)); } catch (e) { preds.push(message(e)); } }
      } catch (e) {
        numeric.forEach(() => preds.push(message(e)));
      }
    }
    const seconds = (performance.now() - start) / 1000; // metric calculation below is not timed
    numeric.forEach((t, i) => {
      const p = preds[i]!;
      const empty = { mae: null, rmse: null, nrmse: null, r2: null };
      if (typeof p === "string") targets[i]!.methods[key] = { ...empty, error: p };
      else try { targets[i]!.methods[key] = regressionMetrics(t.truth, p, t.range); } catch (e) { targets[i]!.methods[key] = { ...empty, error: message(e) }; }
    });
    const done = targets.filter((t) => t.methods[key]!.mae != null);
    const st = status(done.length, targets.length);
    const err = targets.map((t) => t.methods[key]!.error).find(Boolean);
    return {
      key, method, seconds: numeric.length ? seconds : null, status: st,
      note: describe(st, done.length, targets.length, note, err, "No numerical column could be validated."),
      mae: mean(done.map((t) => t.methods[key]!.mae! / t.sd)),
      rmse: mean(done.map((t) => t.methods[key]!.rmse! / t.sd)),
      nrmse: mean(done.map((t) => t.methods[key]!.nrmse).filter((v): v is number => v != null)),
      r2: mean(done.map((t) => t.methods[key]!.r2).filter((v): v is number => v != null)),
      columns_evaluated: done.length, samples: done.reduce((s, t) => s + t.validation_samples, 0),
    };
  };
  const trainValues = (t: NumTarget) => masked.map((r) => r[t.col] ?? null).filter(finite);

  const numerical: MethodScore[] = [];
  numerical.push(runNumeric("mean", "Mean Imputation", "Column mean of the training values.", () => (t) => {
    const v = trainValues(t);
    return t.rows.map(() => v.reduce((s, x) => s + x, 0) / v.length);
  }));
  numerical.push(runNumeric("median", "Median Imputation", "Column median of the training values.", () => (t) => {
    const v = trainValues(t).sort((a, b) => a - b);
    const m = v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
    return t.rows.map(() => m);
  }));
  progress(66, "Mean and median baselines scored.");
  numerical.push(runNumeric("knn", "KNN Imputation", `Average of the ${k} nearest rows (Euclidean distance on standardised predictors).`, () => {
    const budget = { left: KNN_BUDGET };
    return (t) => neighbours(masked, t.col, candidates, t.rows, k, budget).map((nn) => nn.reduce((s, i) => s + (masked[i]![t.col] as number), 0) / nn.length);
  }));
  progress(70, "KNN baseline scored.");
  numerical.push(runNumeric("iterative", "Iterative Imputation", `Chained ridge regressions (λ = ${RIDGE}), up to ${ITER_ROUNDS} rounds, tolerance ${ITER_TOL}.`, () => {
    const fit = iterativeImpute(masked, candidates, numeric.map((t) => t.col));
    return (t) => t.rows.map((i) => fit.value(t.col, i));
  }));
  progress(75, "Iterative baseline scored.");
  const maskedSelected = new Map<string, Set<string>>();
  numerical.push(runNumeric("lasso", "Proposed LASSO-Based Approach",
    cfg.auto_alpha ? `Alpha chosen by ${cfg.folds}-fold cross-validation inside the training values.` : `Fixed alpha ${cfg.alpha}.`,
    () => (t) => {
      const r = imputeNumeric(masked, t.col, candidates, cfg);
      maskedSelected.set(t.name, new Set(selectedFeatures(r.model, cfg.feature_threshold).map((f) => f.name)));
      const pos = new Map(r.missIdx.map((i, j) => [i, j]));
      return t.rows.map((i) => r.pred[pos.get(i)!]!);
    }));
  progress(84, "LASSO scored on the same hidden cells.");

  // Categorical columns: classification metrics on the same masked dataset.
  const catTargets: CategoricalTargetEval[] = categorical.map((t) => ({
    column: t.name, validation_samples: t.rows.length, training_samples: t.train, classes: t.classes, methods: {},
  }));
  const runCat = (key: string, method: string, note: string, f: (t: CatTarget) => string[]): CategoricalScore => {
    const preds: (string[] | string)[] = [];
    const start = performance.now();
    for (const t of categorical) { try { preds.push(f(t)); } catch (e) { preds.push(message(e)); } }
    const seconds = (performance.now() - start) / 1000;
    categorical.forEach((t, i) => {
      const p = preds[i]!;
      catTargets[i]!.methods[key] = typeof p === "string"
        ? { accuracy: null, precision: null, recall: null, f1: null, error: p }
        : classMetrics(t.truth, p);
    });
    const done = catTargets.filter((t) => t.methods[key]!.accuracy != null);
    const st = status(done.length, catTargets.length);
    const avg = (m: keyof ClassMetrics) => mean(done.map((t) => t.methods[key]![m]!));
    return {
      key, method, seconds: categorical.length ? seconds : null, status: st,
      note: describe(st, done.length, catTargets.length, note, catTargets.map((t) => t.methods[key]!.error).find(Boolean), "No categorical column could be validated."),
      accuracy: avg("accuracy"), precision: avg("precision"), recall: avg("recall"), f1: avg("f1"),
      columns_evaluated: done.length, samples: done.reduce((s, t) => s + t.validation_samples, 0),
    };
  };
  const used = (s: ModelConfig["categorical"]) => (cfg.categorical === s ? " Used to fill your dataset." : "");
  const catBudget = { left: KNN_BUDGET };
  const categoricalScores: CategoricalScore[] = [
    runCat("most_frequent", "Most-Frequent Category", `Most common training category.${used("most_frequent")}`, (t) => {
      const m = modeOf(masked, t.col);
      return t.rows.map(() => m);
    }),
    runCat("constant", "Constant Value", `Always "${cfg.category_value}".${used("constant")}`, (t) => t.rows.map(() => cfg.category_value)),
    runCat("knn", "KNN (majority vote)", `Most common category among the ${k} nearest rows.`, (t) =>
      neighbours(masked, t.col, candidates, t.rows, k, catBudget).map((nn) => {
        const counts = new Map<string, number>();
        let best = "", top = 0;
        for (const i of nn) {
          const v = String(masked[i]![t.col]);
          const c = (counts.get(v) ?? 0) + 1;
          counts.set(v, c);
          if (c > top) { top = c; best = v; } // ties keep the category of the nearer row
        }
        return best;
      })),
    {
      key: "lasso", method: "Proposed LASSO-Based Approach", seconds: null, status: "unavailable",
      note: "Not applicable: LASSO is a regression method and does not predict categories here.",
      accuracy: null, precision: null, recall: null, f1: null, columns_evaluated: 0, samples: 0,
    },
  ];

  const proposed = numerical.find((m) => m.key === "lasso")!;
  const improvements: Improvement[] = numerical.filter((m) => m.key !== "lasso").map((b) => {
    const ok = b.status === "completed" && proposed.status === "completed";
    return {
      baseline: b.method,
      mae: ok ? improvement(b.mae, proposed.mae) : null,
      rmse: ok ? improvement(b.rmse, proposed.rmse) : null,
      nrmse: ok ? improvement(b.nrmse, proposed.nrmse) : null,
      time_ratio: ok && b.seconds && proposed.seconds != null ? proposed.seconds / b.seconds : null,
    };
  });

  // Feature selection of the final models, and how well it agrees with the models fitted on the training split.
  const jaccard = (a: Set<string>, b: Set<string>) => {
    const union = new Set([...a, ...b]).size;
    return union ? [...a].filter((x) => b.has(x)).length / union : 1;
  };
  const all = new Set<string>(), chosen = new Set<string>();
  const perColumn = [...final.entries()].map(([column, f]) => {
    f.all.forEach((x) => all.add(x));
    f.names.forEach((x) => chosen.add(x));
    const m = maskedSelected.get(column);
    return { column, total: f.all.length, selected: f.names.size, alpha: f.alpha, stability: m ? jaccard(m, f.names) : null };
  });
  const alphas = perColumn.map((c) => c.alpha);
  const stab = perColumn.map((c) => c.stability).filter((v): v is number => v != null);

  const lasso = new Map<string, Partial<ColumnResult>>();
  targets.forEach((t) => {
    const m = t.methods["lasso"];
    if (m?.mae != null) lasso.set(t.column, { mae: m.mae, rmse: m.rmse, nrmse: m.nrmse, r2: m.r2, validation_samples: t.validation_samples });
  });
  catTargets.forEach((t) => lasso.set(t.column, { validation_samples: t.validation_samples }));

  return {
    lasso,
    evaluation: {
      seed: MASK_SEED, validation_pct: cfg.validation_pct, knn_k: k,
      masked_numerical: numeric.reduce((s, t) => s + t.rows.length, 0),
      masked_categorical: categorical.reduce((s, t) => s + t.rows.length, 0),
      numerical, numerical_targets: targets, categorical: categoricalScores, categorical_targets: catTargets,
      skipped, improvements,
      feature_selection: {
        models: perColumn.length, total: all.size, selected: chosen.size, excluded: all.size - chosen.size,
        selected_pct: all.size ? (chosen.size / all.size) * 100 : null,
        alpha_min: alphas.length ? Math.min(...alphas) : null, alpha_max: alphas.length ? Math.max(...alphas) : null,
        auto_alpha: cfg.auto_alpha, folds: cfg.folds, stability: mean(stab), stability_models: stab.length, per_column: perColumn,
      },
      total_seconds: (performance.now() - t0) / 1000, reconstruction_seconds: 0,
    },
  };
}
