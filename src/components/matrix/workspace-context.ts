import { createContext, useContext } from "react";
import type { Dataset, Job, ModelConfig, Preview, Results } from "@/services/matrix-api";

export interface Workspace {
  email: string;
  connected: boolean;
  checking: boolean;
  maxUpload: number;
  dataset: Dataset | null;
  setDataset: (dataset: Dataset | null) => void;
  uploadFile: (file: File, progress: (stage: string) => void) => Promise<void>;
  getPreview: (page: number) => Preview | null;
  download: (format: "xlsx" | "csv" | "pdf") => Promise<void>;
  config: ModelConfig;
  setConfig: (config: ModelConfig) => void;
  job: Job | null;
  results: Results | null;
  history: Job[];
  error: string;
  setError: (error: string) => void;
  startJob: () => Promise<void>;
  selectJob: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

// Keep context identity separate from the refreshable provider component.
// Otherwise a preview update can leave mounted consumers reading an old context.
export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("Workspace provider is required");
  return workspace;
}
