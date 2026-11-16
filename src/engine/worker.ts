import { runImputation } from "./lasso";
import type { ModelConfig } from "@/services/matrix-api";
import type { Table } from "./types";

self.onmessage = (e: MessageEvent<{ table: Table; config: ModelConfig }>) => {
  try {
    const { rows, results } = runImputation(e.data.table, e.data.config, (stage, progress, message, partial) =>
      self.postMessage({ type: "progress", stage, progress, message, done: partial?.length ?? 0 }),
    );
    self.postMessage({ type: "done", rows, results });
  } catch (err) {
    self.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
