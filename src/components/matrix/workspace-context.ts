import { createContext, useContext } from "react";
import type { Dataset, Job, ModelConfig, Results } from "@/services/matrix-api";

export interface Workspace {
  apiUrl: string;
  session: string;
  connected: boolean;
  checking: boolean;
  maxUpload: number;
  dataset: Dataset | null;
  setDataset: (dataset: Dataset | null) => void;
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
  showConnection: () => void;
}

// Keep context identity separate from the refreshable provider component.
// Otherwise a preview update can leave mounted consumers reading an old context.
export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("Workspace provider is required");
  return workspace;
}