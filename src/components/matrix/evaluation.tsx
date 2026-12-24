import { Clock3, Gauge, Info, Ruler, Sigma, Target } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CategoricalScore, ColumnResult, Evaluation, MethodScore, Results } from "@/services/matrix-api";

export const NA = "N/A";
export const num = (n: number | null | undefined, digits = 4) =>
  n == null ? NA : n.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: Math.min(digits, 2) });
export const secs = (n: number | null | undefined) => (n == null ? NA : n < 0.001 ? "< 0.001 s" : `${n.toFixed(3)} s`);
export const pct = (n: number | null | undefined) => (n == null ? NA : `${n > 0 ? "+" : ""}${n.toFixed(1)}%`);
const SHORT: Record<string, string> = { mean: "Mean", median: "Median", knn: "KNN", iterative: "Iterative", lasso: "LASSO" };

type Metric = "mae" | "rmse" | "nrmse" | "r2" | "seconds";
/** Keys of the methods that hold the best value; only fully completed methods are ranked. */
export function bestKeys(methods: MethodScore[], metric: Metric) {
  const ranked = methods.filter((m) => m.status === "completed" && m[metric] != null);
  if (ranked.length < 2) return new Set<string>();
  const values = ranked.map((m) => m[metric]!);
  const best = metric === "r2" ? Math.max(...values) : Math.min(...values);
  return new Set(ranked.filter((m) => m[metric] === best).map((m) => m.key));
}

/** Plain-language findings derived only from the measured results. */
export function verdict(e: Evaluation) {
  const lasso = e.numerical.find((m) => m.key === "lasso");
  if (!lasso || lasso.status !== "completed") return ["The proposed method could not be scored on every validated column, so no conclusion is drawn."];
  const lines: string[] = [];
  for (const [metric, label] of [["mae", "MAE"], ["rmse", "RMSE"], ["nrmse", "NRMSE"]] as const) {
    const best = bestKeys(e.numerical, metric);
    if (!best.size) continue;
    const names = e.numerical.filter((m) => best.has(m.key)).map((m) => m.method);
    lines.push(best.has("lasso")
      ? `Lowest ${label}: the proposed LASSO approach${names.length > 1 ? ` (tied with ${names.filter((n) => !n.startsWith("Proposed")).join(", ")})` : ""}.`
      : `Lowest ${label}: ${names.join(", ")} — the proposed LASSO approach was not the best on this metric.`);
  }
  const fastest = e.numerical.filter((m) => bestKeys(e.numerical, "seconds").has(m.key)).map((m) => m.method);
  if (fastest.length) lines.push(`Fastest: ${fastest.join(", ")}.`);
  if (!lines.length) lines.push("Too few methods completed to rank them.");
  return lines;
}

const tooltip = { background: "var(--popover)", borderColor: "var(--border)", color: "var(--foreground)", fontSize: 11 };
const tick = { fill: "var(--muted-foreground)", fontSize: 10 };

function MethodChart({ title, tag, methods, metric }: { title: string; tag: string; methods: MethodScore[]; metric: Metric }) {
  const best = bestKeys(methods, metric);
  const data = methods.filter((m) => m[metric] != null).map((m) => ({ name: SHORT[m.key] ?? m.method, value: m[metric], key: m.key }));
  const missing = methods.filter((m) => m[metric] == null).map((m) => SHORT[m.key] ?? m.method);
  return (
    <section>
      <div className="section-heading">
        <h2>{title}</h2>
        <span>{tag}</span>
      </div>
      <div className="chart-frame">
        {data.length ? (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="name" tick={tick} interval={0} />
              <YAxis tick={tick} width={44} />
              <Tooltip contentStyle={tooltip} cursor={{ fill: "var(--primary-soft)" }} formatter={(v: number) => [metric === "seconds" ? secs(v) : num(v), title]} />
              <Bar dataKey="value" isAnimationActive={false}>
                {data.map((d) => <Cell key={d.key} fill={best.has(d.key) ? "var(--success)" : "var(--primary)"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="chart-empty">{NA} — no method produced this metric.</p>
        )}
      </div>
      <p className="chart-caption">
        Green marks the best measured value.{missing.length ? ` ${NA}: ${missing.join(", ")}.` : ""}
      </p>
    </section>
  );
}

function StatusCell({ m }: { m: MethodScore | CategoricalScore }) {
  return (
    <td className="status-cell">
      <span className={`status-label ${m.status === "completed" ? "completed" : m.status === "failed" ? "failed" : "warning"}`}>{m.status}</span>
      <small>{m.note}</small>
    </td>
  );
}

export function EvaluationSections({ results }: { results: Results }) {
  const e = results.evaluation;
  if (!e)
    return (
      <div className="notice">
        <Info size={16} />
        <span>
          This job was processed before the method comparison existed, so no comparison was measured for it. Run the analysis again
          to compare Mean, Median, KNN, Iterative and LASSO imputation. Nothing is shown here rather than showing invented numbers.
        </span>
      </div>
    );
  const lasso = e.numerical.find((m) => m.key === "lasso");
  const nCols = e.numerical_targets.length;
  const why = !nCols ? "No numerical column could be validated" : (lasso?.note ?? "");
  const methodTime = e.numerical.reduce((s, m) => s + (m.seconds ?? 0), 0);
  const best = { mae: bestKeys(e.numerical, "mae"), rmse: bestKeys(e.numerical, "rmse"), nrmse: bestKeys(e.numerical, "nrmse"), r2: bestKeys(e.numerical, "r2"), seconds: bestKeys(e.numerical, "seconds") };
  const cls = (set: Set<string>, key: string) => (set.has(key) ? "best-cell" : undefined);
  const fs = e.feature_selection;
  const catBest = (metric: "accuracy" | "precision" | "recall" | "f1") => {
    const ranked = e.categorical.filter((m) => m.status === "completed" && m[metric] != null);
    const top = Math.max(...ranked.map((m) => m[metric]!));
    return new Set(ranked.length > 1 ? ranked.filter((m) => m[metric] === top).map((m) => m.key) : []);
  };
  const cb = { accuracy: catBest("accuracy"), precision: catBest("precision"), recall: catBest("recall"), f1: catBest("f1") };
  const cards = [
    { label: "Average MAE", value: num(lasso?.mae), hint: lasso?.mae == null ? why : `In standard deviations · ${nCols} column${nCols === 1 ? "" : "s"}`, icon: Ruler, color: "violet" },
    { label: "Average RMSE", value: num(lasso?.rmse), hint: lasso?.rmse == null ? why : "In standard deviations of each column", icon: Sigma, color: "blue" },
    { label: "NRMSE", value: num(lasso?.nrmse), hint: lasso?.nrmse == null ? why : "RMSE ÷ range (max − min) of each column", icon: Gauge, color: "amber" },
    { label: "R² score", value: num(lasso?.r2), hint: lasso?.r2 == null ? (nCols ? "Needs 2+ varying held-out values" : why) : "Mean over validated numerical columns", icon: Target, color: "green" },
    { label: "Total execution time", value: secs(e.total_seconds), hint: `All methods · LASSO alone ${secs(lasso?.seconds)}`, icon: Clock3, color: "violet" },
  ];
  return (
    <>
      <section className="eval-section">
        <div className="section-heading">
          <h2>Overall Model Performance</h2>
          <span>PROPOSED LASSO · MASKED VALIDATION</span>
        </div>
        <div className="metrics-grid five">
          {cards.map((c) => (
            <div className="metric-card" key={c.label}>
              <div className="metric-top">
                <span>{c.label}</span>
                <span className={`metric-icon ${c.color}`}><c.icon size={17} /></span>
              </div>
              <div className="metric-value">{c.value}</div>
              <div className="metric-hint"><span className={`tiny-dot ${c.color}`} />{c.hint}</div>
            </div>
          ))}
        </div>
        <div className="explain-grid">
          <div className="notice">
            <Info size={16} />
            <span>
              <strong>A · Masked validation performance.</strong> {e.masked_numerical} known numerical and {e.masked_categorical} known
              categorical values ({e.validation_pct}% of the observed values in each column that has gaps, random seed {e.seed}) were
              hidden. Every method was fitted without them and then asked to predict them. MAE, RMSE, NRMSE and R² compare those
              predictions with the hidden true values. Because columns use different units, each column's MAE and RMSE is divided by
              that column's standard deviation before averaging; NRMSE divides RMSE by the column's range (max − min).
            </span>
          </div>
          <div className="notice">
            <Info size={16} />
            <span>
              <strong>B · Actual missing-value reconstruction.</strong> The {results.imputed} genuinely empty cells were then filled
              using all known values. Their true values are unknown, so no error can be measured for them: zero remaining missing
              cells does not mean zero prediction error, and the validation figures are an estimate, not the true error on those
              cells. One completed dataset is produced (single imputation) — this is not statistical Multiple Imputation.
            </span>
          </div>
        </div>
      </section>

      <section className="data-section">
        <div className="section-heading">
          <h2>Comparative Performance Analysis</h2>
          <span>SAME HIDDEN CELLS FOR EVERY METHOD</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Model name</th>
                <th>MAE ↓</th>
                <th>RMSE ↓</th>
                <th>NRMSE ↓</th>
                <th>R² score ↑</th>
                <th>Execution time ↓</th>
                <th>Evaluation status</th>
              </tr>
            </thead>
            <tbody>
              {e.numerical.map((m) => (
                <tr key={m.key}>
                  <td>{m.method}<small>{m.samples} hidden values · {m.columns_evaluated} columns</small></td>
                  <td className={cls(best.mae, m.key)}>{num(m.mae)}</td>
                  <td className={cls(best.rmse, m.key)}>{num(m.rmse)}</td>
                  <td className={cls(best.nrmse, m.key)}>{num(m.nrmse)}</td>
                  <td className={cls(best.r2, m.key)}>{num(m.r2)}</td>
                  <td className={cls(best.seconds, m.key)}>{secs(m.seconds)}</td>
                  <StatusCell m={m} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="chart-caption">
          ↓ lower is better · ↑ higher is better · green = best measured value among fully completed methods. MAE and RMSE are in
          standard deviations of each column. {NA} means the value could not be measured; the status column says why.
        </p>
        <div className="section-heading sub">
          <h2>Improvement of the proposed method over each baseline</h2>
          <span>(BASELINE − PROPOSED) ÷ BASELINE × 100</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Baseline</th><th>MAE</th><th>RMSE</th><th>NRMSE</th><th>Execution time of LASSO</th></tr>
            </thead>
            <tbody>
              {e.improvements.map((i) => (
                <tr key={i.baseline}>
                  <td>{i.baseline}</td>
                  {[i.mae, i.rmse, i.nrmse].map((v, k) => (
                    <td key={k} className={v == null ? undefined : v > 0 ? "best-cell" : v < 0 ? "worse-cell" : undefined}>{pct(v)}</td>
                  ))}
                  <td>{i.time_ratio == null ? NA : i.time_ratio >= 1 ? `${num(i.time_ratio, 1)}× slower` : `${num(1 / i.time_ratio, 1)}× faster`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="chart-caption">
          Positive = the proposed method has lower error than that baseline; negative = higher error; zero = equal.
        </p>
      </section>

      <div className="charts-three">
        <MethodChart title="MAE comparison" tag="LOWER IS BETTER" methods={e.numerical} metric="mae" />
        <MethodChart title="RMSE comparison" tag="LOWER IS BETTER" methods={e.numerical} metric="rmse" />
        <MethodChart title="NRMSE comparison" tag="LOWER IS BETTER" methods={e.numerical} metric="nrmse" />
      </div>

      <div className="profile-charts">
        <MethodChart title="Execution time comparison" tag="SECONDS · LOWER IS BETTER" methods={e.numerical} metric="seconds" />
        <section>
          <div className="section-heading">
            <h2>Overall performance summary</h2>
            <span>FROM MEASURED RESULTS ONLY</span>
          </div>
          <ul className="verdict">
            {verdict(e).map((l) => <li key={l}>{l}</li>)}
          </ul>
          <div className="detail-metrics">
            <span>Proposed method time <strong>{secs(lasso?.seconds)}</strong></span>
            <span>Five methods together <strong>{secs(methodTime)}</strong></span>
            <span>Whole experiment <strong>{secs(e.total_seconds)}</strong></span>
            <span>Filling the real gaps <strong>{secs(e.reconstruction_seconds)}</strong></span>
          </div>
          <p className="chart-caption">
            Each method's time covers its own preprocessing, fitting and prediction on the masked dataset, measured in your browser.
            Hiding the cells and calculating the metrics are not counted in a method's time but are part of the whole experiment.
          </p>
        </section>
      </div>

      <section className="data-section">
        <div className="section-heading">
          <h2>Categorical Imputation Evaluation</h2>
          <span>{e.masked_categorical} HIDDEN CATEGORIES · {e.categorical_targets.length} COLUMNS</span>
        </div>
        {e.categorical_targets.length ? (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Method</th><th>Accuracy ↑</th><th>Macro precision ↑</th><th>Macro recall ↑</th><th>Macro F1 ↑</th><th>Execution time</th><th>Evaluation status</th></tr>
                </thead>
                <tbody>
                  {e.categorical.map((m) => (
                    <tr key={m.key}>
                      <td>{m.method}</td>
                      <td className={cls(cb.accuracy, m.key)}>{num(m.accuracy)}</td>
                      <td className={cls(cb.precision, m.key)}>{num(m.precision)}</td>
                      <td className={cls(cb.recall, m.key)}>{num(m.recall)}</td>
                      <td className={cls(cb.f1, m.key)}>{num(m.f1)}</td>
                      <td>{secs(m.seconds)}</td>
                      <StatusCell m={m} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="chart-caption">
              Text columns are scored separately from numerical ones, on the same masked dataset. Values are averaged over the
              validated categorical columns.
            </p>
          </>
        ) : (
          <div className="notice">
            <Info size={16} />
            <span>{NA} — no categorical column with missing values had enough known values to hold some out.</span>
          </div>
        )}
      </section>

      <section className="data-section">
        <div className="section-heading">
          <h2>LASSO Feature Selection Performance</h2>
          <span>{fs.models} FINAL MODEL{fs.models === 1 ? "" : "S"}</span>
        </div>
        {fs.models ? (
          <div className="profile-charts flush">
            <div className="detail-metrics wide">
              <span>Total predictor features <strong>{fs.total}</strong></span>
              <span>Selected features <strong>{fs.selected}</strong></span>
              <span>Excluded features <strong>{fs.excluded}</strong></span>
              <span>Selected percentage <strong>{fs.selected_pct == null ? NA : `${fs.selected_pct.toFixed(1)}%`}</strong></span>
              <span>
                Regularisation alpha{" "}
                <strong>{fs.alpha_min == null ? NA : fs.alpha_min === fs.alpha_max ? num(fs.alpha_min, 6) : `${num(fs.alpha_min, 6)} – ${num(fs.alpha_max, 6)}`}</strong>
              </span>
              <span>Cross-validation folds <strong>{fs.auto_alpha ? fs.folds : `${NA} (fixed alpha)`}</strong></span>
              <span>Selection stability <strong>{fs.stability == null ? NA : `${(fs.stability * 100).toFixed(1)}%`}</strong></span>
              <p className="chart-caption">
                Features are counted after text columns are expanded into one indicator per category. A feature counts as selected
                if at least one column's model keeps it. {fs.auto_alpha ? "Alpha is chosen separately for each column by cross-validation. " : ""}
                Stability is the share of selected features that agree (Jaccard overlap) between two fits of each column: one on the
                training values of the masked experiment and one on all known values
                {fs.stability == null ? " — not available because no column had both fits." : ` (${fs.stability_models} column${fs.stability_models === 1 ? "" : "s"}).`}{" "}
                It is not a multiple-imputation stability measure.
              </p>
            </div>
            <div className="chart-frame">
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={fs.per_column.slice(0, 15).map((c) => ({ column: c.column, Selected: c.selected, Excluded: c.total - c.selected }))}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="column" tick={tick} />
                  <YAxis tick={tick} allowDecimals={false} width={36} />
                  <Tooltip contentStyle={tooltip} cursor={{ fill: "var(--primary-soft)" }} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar dataKey="Selected" stackId="f" fill="var(--primary)" isAnimationActive={false} />
                  <Bar dataKey="Excluded" stackId="f" fill="var(--border)" isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
              <p className="chart-caption">Selected versus excluded features for each imputed column{fs.per_column.length > 15 ? " (first 15)" : ""}.</p>
            </div>
          </div>
        ) : (
          <div className="notice">
            <Info size={16} />
            <span>{NA} — no LASSO model was fitted for this dataset, so there is no feature selection to report.</span>
          </div>
        )}
      </section>
    </>
  );
}

/** Per-column comparison shown when a column is inspected. */
export function ColumnComparison({ column, evaluation }: { column: ColumnResult; evaluation: Evaluation | undefined }) {
  if (!evaluation) return null;
  const numeric = evaluation.numerical_targets.find((t) => t.column === column.column);
  const cat = evaluation.categorical_targets.find((t) => t.column === column.column);
  const skipped = evaluation.skipped.find((s) => s.column === column.column);
  if (numeric)
    return (
      <>
        <h3>Method comparison on {numeric.validation_samples} hidden values</h3>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Method</th><th>MAE</th><th>RMSE</th><th>NRMSE</th><th>R²</th></tr></thead>
            <tbody>
              {evaluation.numerical.map((m) => {
                const r = numeric.methods[m.key];
                return (
                  <tr key={m.key}>
                    <td>{SHORT[m.key] ?? m.method}{r?.error && <small>{r.error}</small>}</td>
                    <td>{num(r?.mae)}</td><td>{num(r?.rmse)}</td><td>{num(r?.nrmse)}</td><td>{num(r?.r2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <small>MAE and RMSE are in this column's own units. Fitted on {numeric.training_samples} known values.</small>
      </>
    );
  if (cat)
    return (
      <>
        <h3>Categorical methods on {cat.validation_samples} hidden values</h3>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Method</th><th>Accuracy</th><th>Precision</th><th>Recall</th><th>F1</th></tr></thead>
            <tbody>
              {evaluation.categorical.filter((m) => m.key !== "lasso").map((m) => {
                const r = cat.methods[m.key];
                return (
                  <tr key={m.key}>
                    <td>{m.method}{r?.error && <small>{r.error}</small>}</td>
                    <td>{num(r?.accuracy)}</td><td>{num(r?.precision)}</td><td>{num(r?.recall)}</td><td>{num(r?.f1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <small>{cat.classes} categories · macro-averaged precision, recall and F1.</small>
      </>
    );
  return <small>Validation {NA}{skipped ? `: ${skipped.reason}` : " for this column."}</small>;
}
