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
