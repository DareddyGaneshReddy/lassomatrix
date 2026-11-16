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
  error?: string;
  results?: Results;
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
export const defaultApiUrl = import.meta.env["VITE_PYTHON_API_URL"] || "";
export function validateFile(file: Pick<File, "name" | "size">, limitMB = 50) {
  if (!/\.(csv|xlsx|xls)$/i.test(file.name)) return "Choose a CSV, XLSX, or XLS file.";
  if (!file.size) return "This file is empty.";
  if (file.size > limitMB * 1024 * 1024) return `File exceeds the ${limitMB} MB upload limit.`;
  return null;
}
export function normalizeUrl(url: string) {
  const parsed = new URL(url);
  if (!["http:", "https:"].includes(parsed.protocol))
    throw new Error("Use an HTTP or HTTPS server address.");
  if (parsed.username || parsed.password)
    throw new Error("Do not put credentials in the server address.");
  return parsed.toString().replace(/\/$/, "");
}
export async function request<T>(
  url: string,
  session: string,
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (!url) throw new Error("Connect your Python server to continue.");
  const response = await fetch(`${url}${path}`, {
    ...options,
    headers: { "X-Session-ID": session, ...options.headers },
    signal: options.signal ?? AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error?.message || `Request failed (${response.status}).`);
  }
  return response.json();
}
export function uploadDataset(
  url: string,
  session: string,
  file: File,
  progress: (value: number) => void,
) {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<Dataset>((resolve, reject) => {
    xhr.open("POST", `${url}/api/datasets/upload`);
    xhr.setRequestHeader("X-Session-ID", session);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(body);
        else reject(new Error(body?.error?.message || "Upload failed."));
      } catch {
        reject(new Error("Invalid response from the Python server."));
      }
    };
    xhr.onerror = () =>
      reject(new Error("Cannot reach the Python server. Check its address and allowed origins."));
    xhr.onabort = () => reject(new Error("Upload cancelled."));
    const data = new FormData();
    data.append("file", file);
    xhr.send(data);
  });
  return { promise, cancel: () => xhr.abort() };
}
export async function downloadExport(
  url: string,
  session: string,
  job: string,
  format: "xlsx" | "csv" | "pdf",
) {
  const response = await fetch(
    `${url}/api/jobs/${job}/${format === "pdf" ? "report" : `download?format=${format}`}`,
    { headers: { "X-Session-ID": session } },
  );
  if (!response.ok) throw new Error("Export is not ready or the session has expired.");
  const blob = await response.blob();
  const link = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = `lasso-matrix-${format === "pdf" ? "report" : "cleaned"}.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
