import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  Bell,
  BrainCircuit,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  CircleHelp,
  Database,
  FileOutput,
  FlaskConical,
  LayoutDashboard,
  Menu,
  Network,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  Workflow,
  X,
  Cable,
  Loader2,
  RotateCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  defaultApiUrl,
  defaultConfig,
  normalizeUrl,
  request,
  type Dataset,
  type Job,
  type ModelConfig,
  type Results,
} from "@/services/matrix-api";

interface Workspace {
  apiUrl: string;
  session: string;
  connected: boolean;
  checking: boolean;
  maxUpload: number;
  dataset: Dataset | null;
  setDataset: (d: Dataset | null) => void;
  config: ModelConfig;
  setConfig: (c: ModelConfig) => void;
  job: Job | null;
  results: Results | null;
  history: Job[];
  error: string;
  setError: (e: string) => void;
  startJob: () => Promise<void>;
  selectJob: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
  showConnection: () => void;
}
const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("Workspace provider is required");
  return value;
}
const nav = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/upload", label: "Upload dataset", icon: Upload },
  { to: "/profiling", label: "Dataset profiling", icon: ChartNoAxesCombined },
  { to: "/preprocessing", label: "Preprocessing", icon: SlidersHorizontal },
  { to: "/configuration", label: "LASSO configuration", icon: BrainCircuit },
  { to: "/processing", label: "Processing", icon: Workflow },
  { to: "/results", label: "Results & exports", icon: FileOutput },
] as const;
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [apiUrl, setApiUrl] = useState(defaultApiUrl);
  const [session, setSession] = useState("");
  const [connected, setConnected] = useState(false);
  const [checking, setChecking] = useState(false);
  const [maxUpload, setMaxUpload] = useState(50);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [config, setConfig] = useState(defaultConfig);
  const [job, setJob] = useState<Job | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [history, setHistory] = useState<Job[]>([]);
  const [error, setError] = useState("");
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState(defaultApiUrl);
  const [mobileNav, setMobileNav] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const location = useLocation();
  const lastJob = useRef<string | null>(null);
  useEffect(() => {
    let id = sessionStorage.getItem("lasso-session");
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem("lasso-session", id);
    }
    setSession(id);
    const saved = localStorage.getItem("lasso-api-url") || defaultApiUrl;
    setApiUrl(saved);
    setDraftUrl(saved);
  }, []);
  const refresh = useCallback(async () => {
    if (!apiUrl || !session) return;
    setChecking(true);
    try {
      const health = await request<{ status: string; max_upload_mb: number }>(
        apiUrl,
        session,
        "/api/health",
      );
      setConnected(health.status === "ok");
      setMaxUpload(health.max_upload_mb);
      setHistory(await request<Job[]>(apiUrl, session, "/api/jobs"));
      setError("");
    } catch {
      setConnected(false);
      setError(
        "Python server is unavailable. Start the server and check its address and allowed origins.",
      );
    } finally {
      setChecking(false);
    }
  }, [apiUrl, session]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    setMobileNav(false);
  }, [location.pathname]);
  const selectJob = useCallback(
    async (id: string) => {
      try {
        const status = await request<Job>(apiUrl, session, `/api/jobs/${id}`);
        setJob(status);
        if (status.status === "completed")
          setResults(await request<Results>(apiUrl, session, `/api/jobs/${id}/results`));
        else setResults(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Cannot load job.");
      }
    },
    [apiUrl, session],
  );
  useEffect(() => {
    if (!job || !["queued", "processing"].includes(job.status)) return;
    const timer = setInterval(() => {
      void selectJob(job.id);
    }, 1500);
    return () => clearInterval(timer);
  }, [job, selectJob]);
  useEffect(() => {
    if (job?.status === "completed" && lastJob.current !== job.id) {
      lastJob.current = job.id;
      void refresh();
    }
  }, [job, refresh]);
  const startJob = async () => {
    if (!dataset || !connected) {
      setError("Upload a dataset and connect the Python server first.");
      return;
    }
    try {
      setError("");
      setResults(null);
      const response = await request<{ id: string }>(apiUrl, session, "/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataset_id: dataset.id, config }),
      });
      await selectJob(response.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start processing.");
    }
  };
  const saveConnection = async () => {
    try {
      const url = normalizeUrl(draftUrl);
      setChecking(true);
      const health = await request<{ status: string; max_upload_mb: number }>(
        url,
        session,
        "/api/health",
      );
      if (health.status !== "ok") throw new Error("Unexpected health response.");
      localStorage.setItem("lasso-api-url", url);
      setApiUrl(url);
      setConnected(true);
      setMaxUpload(health.max_upload_mb);
      setDataset(null);
      setJob(null);
      setResults(null);
      setError("");
      setConnectionOpen(false);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Connection failed. Check that the Python server is running.",
      );
    } finally {
      setChecking(false);
    }
  };
  const value: Workspace = {
    apiUrl,
    session,
    connected,
    checking,
    maxUpload,
    dataset,
    setDataset,
    config,
    setConfig,
    job,
    results,
    history,
    error,
    setError,
    startJob,
    selectJob,
    refresh,
    showConnection: () => setConnectionOpen(true),
  };
  const current = nav.find((n) => n.to === location.pathname)?.label || "About LASSO MATRIX";
  return (
    <WorkspaceContext.Provider value={value}>
      <div className="workspace">
        <aside className={`sidebar ${mobileNav ? "is-open" : ""}`}>
          <Link to="/" className="brand">
            <span className="brand-icon">
              <BrainCircuit size={24} />
            </span>
            <span>
              LASSO<span className="brand-matrix">MATRIX</span>
              <small>INTELLIGENT DATA SYSTEMS</small>
            </span>
          </Link>
          <div className="workspace-label">
            <span className="workspace-avatar">
              <FlaskConical size={16} />
            </span>
            <span>
              Research workspace<small>Personal workspace</small>
            </span>
            <ChevronDown size={15} />
          </div>
          <div className="nav-caption">WORKSPACE</div>
          <nav>
            {nav.map((n) => (
              <Button
                key={n.to}
                asChild
                variant="ghost"
                className={`nav-item ${location.pathname === n.to ? "active" : ""}`}
              >
                <Link to={n.to}>
                  <n.icon size={18} />
                  <span>{n.label}</span>
                  {n.to === "/upload" && <span className="nav-plus">+</span>}
                </Link>
              </Button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="engine-card">
              <div className="flex items-center gap-2">
                <Network size={17} />
                <strong>Built for high dimensions</strong>
              </div>
              <p>
                Fewer observations.
                <br />
                More possibilities.
              </p>
              <span className="math-label">
                p &gt; n <span>READY</span>
              </span>
            </div>
            <Button asChild variant="ghost" className="nav-item">
              <Link to="/about">
                <CircleHelp size={18} />
                Documentation
                <ArrowUpRight size={15} className="ml-auto" />
              </Link>
            </Button>
            <Button variant="ghost" className="nav-item" onClick={() => setConnectionOpen(true)}>
              <Settings2 size={18} />
              Server settings
            </Button>
            <div className="profile">
              <span className="profile-avatar">R</span>
              <span>
                Researcher<small>Research workspace</small>
              </span>
              <ShieldCheck size={17} />
            </div>
          </div>
        </aside>
        {mobileNav && <div className="nav-scrim" onClick={() => setMobileNav(false)} />}
        <div className="main-shell">
          <header className="topbar">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="icon"
                className="mobile-menu"
                aria-label="Open navigation"
                onClick={() => setMobileNav(true)}
              >
                <Menu />
              </Button>
              <span className="breadcrumb-root">Workspace</span>
              <span className="breadcrumb-slash">/</span>
              <span>{current}</span>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                className="connection-pill"
                onClick={() => setConnectionOpen(true)}
              >
                <span className={`status-dot ${connected ? "online" : ""}`} />
                {checking ? "Checking server" : connected ? "Python connected" : "Backend offline"}
                <ChevronDown size={13} />
              </Button>
              <div className="notification-wrap">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Notifications"
                  onClick={() => setNotifications(!notifications)}
                >
                  <Bell size={18} />
                </Button>
                {notifications && (
                  <div className="notification-panel">
                    <strong>Notifications</strong>
                    <p>{job ? `${job.name}: ${job.status}` : "No processing activity yet."}</p>
                    {!connected && <p>Python server is not connected.</p>}
                  </div>
                )}
              </div>
              <span className="top-avatar">R</span>
            </div>
          </header>
          <main className="page-content">
            {error && !connectionOpen && (
              <div role="alert" className="error-banner">
                <Activity size={17} />
                <span>{error}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Dismiss error"
                  onClick={() => setError("")}
                >
                  <X />
                </Button>
              </div>
            )}
            {children}
          </main>
          <footer className="workspace-footer">
            <span>
              <ShieldCheck size={13} /> Your data. Your models. Your control.
            </span>
            <span>
              LASSO MATRIX <span className="footer-version">v1.0</span>
            </span>
          </footer>
        </div>
        {connectionOpen && (
          <div className="modal-backdrop">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="connection-title"
              className="connection-modal"
            >
              <div className="flex items-center justify-between">
                <span className="icon-tile">
                  <Cable />
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Close server settings"
                  onClick={() => setConnectionOpen(false)}
                >
                  <X />
                </Button>
              </div>
              <h2 id="connection-title">Connect your Python server</h2>
              <p>
                All profiling, LASSO training, and exports run on your independent Python server. No
                results are simulated.
              </p>
              <label className="field-label" htmlFor="server-address">
                Server address
              </label>
              <input
                id="server-address"
                className="text-field"
                type="url"
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
                placeholder="https://your-python-server.example.com"
              />
              <div className="setup-code">
                <small>LOCAL DEVELOPMENT</small>
                <code>
                  cd backend
                  <br />
                  pip install -r requirements.txt
                  <br />
                  uvicorn app.main:app --port 8000
                </code>
              </div>
              <p className="small-note">
                Local address: http://localhost:8000. For a published app, use an HTTPS Python host
                and allow this app’s origin in LASSO_CORS_ORIGINS. Sessions expire after 24 hours by
                default.
              </p>
              {error && (
                <div className="inline-error" role="alert">
                  {error}
                </div>
              )}
              <Button className="w-full" disabled={checking || !draftUrl} onClick={saveConnection}>
                {checking ? <Loader2 className="animate-spin" /> : <Cable />}
                {checking ? "Connecting…" : "Test & connect"}
              </Button>
            </section>
          </div>
        )}
      </div>
    </WorkspaceContext.Provider>
  );
}
