import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { WorkspaceContext, useWorkspace, type Workspace } from "@/components/matrix/workspace-context";
import { defaultConfig } from "@/services/matrix-api";

afterEach(cleanup);

function Consumer() {
  const workspace = useWorkspace();
  return <output>{workspace.error || "Workspace ready"}</output>;
}

describe("Workspace context boundary", () => {
  it("keeps consumers attached when the provider component is replaced", () => {
    const state: Workspace = {
      apiUrl: "", session: "", connected: false, checking: false, maxUpload: 50,
      dataset: null, setDataset: vi.fn(), config: defaultConfig, setConfig: vi.fn(),
      job: null, results: null, history: [], error: "", setError: vi.fn(),
      startJob: vi.fn(), selectJob: vi.fn(), refresh: vi.fn(), showConnection: vi.fn(),
    };
    const before = render(<WorkspaceContext.Provider value={state}><Consumer /></WorkspaceContext.Provider>);
    expect(screen.getByText("Workspace ready")).toBeInTheDocument();
    function RefreshedProvider() {
      return <WorkspaceContext.Provider value={{ ...state, error: "Python offline" }}><Consumer /></WorkspaceContext.Provider>;
    }
    before.rerender(<RefreshedProvider />);
    expect(screen.getByText("Python offline")).toBeInTheDocument();
  });
});