export interface ColumnProfile {
  name: string;
  dtype: string;
  kind: string;
  total: number;
  missing: number;
  missing_pct: number;
  unique: number;
  constant: boolean;
  near_constant: boolean;
  infinite: number;
  action: string;
}
export interface Profile {
  rows: number;
  columns: number;
  numerical: number;
  categorical: number;
  dates: number;
  identifiers: number;
  missing: number;
  missing_pct: number;
  duplicates: number;
  constants: number;
  near_constants: number;
  infinite: number;
  ratio: number;
  memory_bytes: number;
  column_profiles: ColumnProfile[];
  missingness: number[][];
}
export interface Dataset {
  id: string;
  name: string;
  size: number;
  profile: Profile;
}
export interface ModelConfig {
  alpha: number;
  auto_alpha: boolean;
  folds: number;
  max_iter: number;
  tolerance: number;
  validation_pct: number;
  feature_threshold: number;
  categorical: "most_frequent" | "constant" | "leave";
  category_value: string;
  knn_k: number;
}
export interface MethodMetrics {
  mae: number | null;
  rmse: number | null;
  nrmse: number | null;
  r2: number | null;
}
export type EvalStatus = "completed" | "partial" | "failed" | "unavailable";
/** Overall numerical score of one method. mae and rmse are in standard-deviation units. */
export interface MethodScore extends MethodMetrics {
  key: string;
  method: string;
  seconds: number | null;
  status: EvalStatus;
  note: string;
  columns_evaluated: number;
  samples: number;
}
/** One numerical column of the masked experiment. mae and rmse are in the column's own units. */
export interface NumericTargetEval {
  column: string;
  validation_samples: number;
  training_samples: number;
  sd: number;
  range: number;
  methods: Record<string, MethodMetrics & { error?: string }>;
}
export interface ClassMetrics {
  accuracy: number | null;
  precision: number | null;
  recall: number | null;
  f1: number | null;
}
export interface CategoricalScore extends ClassMetrics {
  key: string;
  method: string;
  seconds: number | null;
  status: EvalStatus;
  note: string;
  columns_evaluated: number;
  samples: number;
}
export interface CategoricalTargetEval {
  column: string;
  validation_samples: number;
  training_samples: number;
  classes: number;
  methods: Record<string, ClassMetrics & { error?: string }>;
}
export interface Improvement {
  baseline: string;
  mae: number | null;
  rmse: number | null;
  nrmse: number | null;
  /** Proposed method time divided by baseline time. */
  time_ratio: number | null;
}
export interface FeatureSelection {
  models: number;
  total: number;
  selected: number;
  excluded: number;
  selected_pct: number | null;
  alpha_min: number | null;
  alpha_max: number | null;
  auto_alpha: boolean;
  folds: number;
  stability: number | null;
  stability_models: number;
  per_column: { column: string; total: number; selected: number; alpha: number; stability: number | null }[];
}
export interface Evaluation {
  seed: number;
  validation_pct: number;
  knn_k: number;
  masked_numerical: number;
  masked_categorical: number;
  numerical: MethodScore[];
  numerical_targets: NumericTargetEval[];
  categorical: CategoricalScore[];
  categorical_targets: CategoricalTargetEval[];
  skipped: { column: string; reason: string }[];
  improvements: Improvement[];
  feature_selection: FeatureSelection;
  total_seconds: number;
  reconstruction_seconds: number;
}
export interface ColumnResult {
  column: string;
  kind: string;
  missing_before: number;
  imputed: number;
  missing_after: number;
  selected_features: number;
  alpha: number | null;
  mae: number | null;
  rmse: number | null;
  r2: number | null;
  validation_samples: number;
  nrmse?: number | null;
  total_features?: number;
  converged: boolean | null;
  status: string;
  reason: string;
  features: { name: string; coefficient: number }[];
}
export interface Results {
  rows: number;
  columns: number;
  missing_before: number;
  missing_after: number;
  imputed: number;
  numerical_imputed: number;
  categorical_imputed: number;
  unresolved: number;
  columns_processed: number;
  column_results: ColumnResult[];
  warnings: string[];
  operations: string[];
  parameters: ModelConfig;
  processed_at: string;
  /** Absent on jobs processed before the comparison experiment existed. */
  evaluation?: Evaluation;
}
export interface Job {
  id: string;
  dataset_id: string;
  name: string;
  created: number;
  status: string;
  stage: string;
  progress: number;
  completed_stages?: string[];
  logs: { time: number; message: string }[];
  columns_processed: number;
  values_imputed: number;
  error?: string | undefined;
  results?: Results | undefined;
}
export const defaultConfig: ModelConfig = {
  alpha: 0.01,
  auto_alpha: true,
  folds: 5,
  max_iter: 5000,
  tolerance: 0.0001,
  validation_pct: 20,
  feature_threshold: 0.000001,
  categorical: "most_frequent",
  category_value: "Missing",
  knn_k: 5,
};
export function validateFile(file: Pick<File, "name" | "size">, limitMB = 50) {
  if (!/\.(csv|xlsx|xls)$/i.test(file.name)) return "Choose a CSV, XLSX, or XLS file.";
  if (!file.size) return "This file is empty.";
  if (file.size > limitMB * 1024 * 1024) return `File exceeds the ${limitMB} MB upload limit.`;
  return null;
}
export interface Preview {
  rows: Record<string, unknown>[];
  columns: string[];
  total: number;
  notice: string;
}
export function triggerDownload(blob: Blob, filename: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
