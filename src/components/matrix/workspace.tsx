import {
  useCallback,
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
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  Workflow,
  X,
  Loader2,
  LogOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkspaceContext, type Workspace } from "./workspace-context";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { AuthScreen } from "./auth-screen";
import { parseBuffer } from "@/engine/parse";
import { profileTable } from "@/engine/profile";
import { toCsv, toPdf, toXlsx } from "@/engine/exports";
import type { Cell, Table } from "@/engine/types";
import {
  defaultConfig,
  triggerDownload,
  type Preview,
  type Dataset,
  type Job,
  type ModelConfig,
  type Results,
} from "@/services/matrix-api";

const nav = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/upload", label: "Upload dataset", icon: Upload },
  { to: "/profiling", label: "Dataset profiling", icon: ChartNoAxesCombined },
  { to: "/preprocessing", label: "Preprocessing", icon: SlidersHorizontal },
  { to: "/configuration", label: "LASSO configuration", icon: BrainCircuit },
  { to: "/processing", label: "Processing", icon: Workflow },
  { to: "/results", label: "Results & exports", icon: FileOutput },
] as const;
type JobRow = {
  id: string; dataset_id: string; name: string; status: string; created_at: string;
  logs: unknown; results: unknown; error: string | null; output_path: string | null;
};
function toJob(r: JobRow): Job {
  const results = (r.results as Results | null) ?? undefined;
  return {
    id: r.id, dataset_id: r.dataset_id, name: r.name, created: new Date(r.created_at).getTime() / 1000,
    status: r.status, stage: r.status === "completed" ? "Excel export" : r.status,
    progress: r.status === "completed" ? 100 : 0,
    completed_stages: r.status === "completed" ? STAGES : [],
    logs: (r.logs as Job["logs"]) ?? [], columns_processed: results?.columns_processed ?? 0,
    values_imputed: results?.imputed ?? 0, error: r.error ?? undefined, results,
  };
}
const STAGES = ["Upload validation", "Dataset profiling", "Data preprocessing", "Feature selection", "LASSO model training", "Missing-value prediction", "Model validation", "Dataset reconstruction", "Excel export"];
const MAX_UPLOAD_MB = 50;

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [checking, setChecking] = useState(false);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [config, setConfig] = useState(defaultConfig);
  const [job, setJob] = useState<Job | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [history, setHistory] = useState<Job[]>([]);
  const [error, setError] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const location = useLocation();
  const table = useRef<{ datasetId: string; table: Table } | null>(null);
  const output = useRef<{ jobId: string; rows: Cell[][] } | null>(null);
  const worker = useRef<Worker | null>(null);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
      setAuthReady(true);
    });
    void supabase.auth.getUser().then(({ data: d }) => { setUser(d.user); setAuthReady(true); });
    return () => data.subscription.unsubscribe();
  }, []);
  const refresh = useCallback(async () => {
    if (!user) return;
    setChecking(true);
    const { data, error: e } = await supabase.from("jobs").select("*").order("created_at", { ascending: false }).limit(50);
    setChecking(false);
    if (e) return setError("Could not load your saved jobs.");
    setHistory((data as JobRow[]).map(toJob));
  }, [user]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { setMobileNav(false); }, [location.pathname]);
  useEffect(() => () => worker.current?.terminate(), []);

  const loadTable = useCallback(async (datasetId: string) => {
    if (table.current?.datasetId === datasetId) return table.current.table;
    const { data: row, error: e } = await supabase.from("datasets").select("*").eq("id", datasetId).single();
    if (e || !row) throw new Error("Saved dataset not found.");
    const file = await supabase.storage.from("datasets").download(row.file_path);
    if (file.error) throw new Error("Could not download the saved dataset.");
    const t = parseBuffer(await file.data.arrayBuffer(), row.name);
    table.current = { datasetId, table: t };
    setDataset({ id: row.id, name: row.name, size: Number(row.size), profile: row.profile as unknown as Dataset["profile"] });
    return t;
  }, []);

  const uploadFile = async (file: File, progress: (stage: string) => void) => {
    if (!user) throw new Error("Sign in first.");
    progress("Reading file");
    const buffer = await file.arrayBuffer();
    const t = parseBuffer(buffer, file.name);
    progress("Profiling");
    const profile = profileTable(t, file.size);
    progress("Saving to your account");
    const path = `${user.id}/${crypto.randomUUID()}/${file.name.replace(/[^\w.-]+/g, "_")}`;
    const up = await supabase.storage.from("datasets").upload(path, file);
    if (up.error) throw new Error("Could not save the file to your account.");
    const { data, error: e } = await supabase.from("datasets")
      .insert({ name: file.name, size: file.size, file_path: path, profile: profile as never })
      .select("id").single();
    if (e || !data) throw new Error("Could not save the dataset record.");
    table.current = { datasetId: data.id, table: t };
    setDataset({ id: data.id, name: file.name, size: file.size, profile });
    setJob(null);
    setResults(null);
  };

  const getPreview = useCallback((page: number): Preview | null => {
    const t = table.current;
    if (!t || t.datasetId !== dataset?.id) return null;
    const rows = t.table.rows.slice((page - 1) * 20, page * 20).map((r) =>
      Object.fromEntries(t.table.columns.map((c, j) => [c, r[j]])));
    return { rows, columns: t.table.columns, total: t.table.rows.length, notice: "Missing cells are shown blank. Values are exactly as read from your file." };
  }, [dataset?.id]);

  const startJob = async () => {
    if (!dataset || !user) { setError("Upload a dataset first."); return; }
    try {
      setError("");
      setResults(null);
      const t = await loadTable(dataset.id);
      const { data: row, error: e } = await supabase.from("jobs")
        .insert({ dataset_id: dataset.id, name: dataset.name, status: "processing", config: config as never })
        .select("*").single();
      if (e || !row) throw new Error("Could not create the job.");
      const logs: Job["logs"] = [{ time: Date.now() / 1000, message: "Analysis started in your browser." }];
      const base = toJob(row as JobRow);
      const done = new Set(["Upload validation", "Dataset profiling"]);
      setJob({ ...base, stage: "Data preprocessing", progress: 5, logs: [...logs], completed_stages: [...done] });
      worker.current?.terminate();
      const w = new Worker(new URL("../../engine/worker.ts", import.meta.url), { type: "module" });
      worker.current = w;
      w.onmessage = async (m) => {
        const msg = m.data;
        if (msg.type === "progress") {
          logs.push({ time: Date.now() / 1000, message: msg.message });
          setJob((j) => {
            if (!j) return j;
            if (j.stage !== msg.stage) done.add(j.stage);
            return { ...j, stage: msg.stage, progress: msg.progress, logs: [...logs], columns_processed: msg.done, completed_stages: [...done] };
          });
        } else if (msg.type === "error") {
          w.terminate();
          await supabase.from("jobs").update({ status: "failed", error: msg.message, logs: logs as never }).eq("id", row.id);
          setJob((j) => j && { ...j, status: "failed", error: msg.message });
          void refresh();
        } else if (msg.type === "done") {
          w.terminate();
          const res = msg.results as Results;
          output.current = { jobId: row.id, rows: msg.rows };
          logs.push({ time: Date.now() / 1000, message: "Saving cleaned dataset to your account." });
          const outPath = `${user.id}/jobs/${row.id}.csv`;
          const up = await supabase.storage.from("datasets").upload(outPath, new Blob([toCsv(t.columns, msg.rows)], { type: "text/csv" }));
          logs.push({ time: Date.now() / 1000, message: up.error ? "Cleaned file could not be saved; download it now." : "Job completed." });
          await supabase.from("jobs").update({ status: "completed", results: res as never, logs: logs as never, output_path: up.error ? null : outPath }).eq("id", row.id);
          setJob((j) => j && { ...j, status: "completed", stage: "Excel export", progress: 100, logs: [...logs], completed_stages: STAGES, columns_processed: res.columns_processed, values_imputed: res.imputed, results: res });
          setResults(res);
          void refresh();
        }
      };
      w.onerror = (ev) => { setError(ev.message || "Processing failed."); setJob((j) => j && { ...j, status: "failed", error: ev.message }); };
      w.postMessage({ table: t, config });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start processing.");
    }
  };

  const selectJob = useCallback(async (id: string) => {
    const { data, error: e } = await supabase.from("jobs").select("*").eq("id", id).single();
    if (e || !data) return setError("Cannot load job.");
    const j = toJob(data as JobRow);
    setJob(j);
    setResults(j.status === "completed" ? j.results ?? null : null);
    try { await loadTable(j.dataset_id); } catch { /* dataset metadata optional for results */ }
  }, [loadTable]);

  // After a reload or a new sign-in, reopen the most recent saved job (or dataset).
  const restored = useRef(false);
  useEffect(() => {
    if (!user || restored.current) return;
    restored.current = true;
    void (async () => {
      const { data: jobs } = await supabase.from("jobs").select("id").eq("status", "completed").order("created_at", { ascending: false }).limit(1);
      if (table.current) return;
      if (jobs?.[0]) return selectJob(jobs[0].id);
      const { data: ds } = await supabase.from("datasets").select("id").order("created_at", { ascending: false }).limit(1);
      if (ds?.[0] && !table.current) await loadTable(ds[0].id).catch(() => {});
    })();
  }, [user, selectJob, loadTable]);

  const download = async (format: "xlsx" | "csv" | "pdf") => {
    if (!job || !results) throw new Error("No completed job selected.");
    const base = (dataset?.name ?? "dataset").replace(/\.[^.]+$/, "");
    if (format === "pdf") return triggerDownload(await toPdf(dataset?.name ?? job.name, results), `${base}-lasso-report.pdf`);
    let rows = output.current?.jobId === job.id ? output.current.rows : null;
    const t = await loadTable(job.dataset_id);
    if (!rows) {
      const { data } = await supabase.from("jobs").select("output_path").eq("id", job.id).single();
      if (!data?.output_path) throw new Error("The cleaned file for this job was not saved.");
      const f = await supabase.storage.from("datasets").download(data.output_path);
      if (f.error) throw new Error("Could not download the cleaned file.");
      rows = parseBuffer(await f.data.arrayBuffer(), "out.csv").rows;
      output.current = { jobId: job.id, rows };
    }
    if (format === "csv") triggerDownload(new Blob([toCsv(t.columns, rows)], { type: "text/csv" }), `${base}-cleaned.csv`);
    else triggerDownload(toXlsx(t.columns, rows, results), `${base}-cleaned.xlsx`);
  };

  const signOut = async () => {
    worker.current?.terminate();
    await supabase.auth.signOut();
    table.current = null; output.current = null; restored.current = false;
    setDataset(null); setJob(null); setResults(null); setHistory([]);
  };

  const value: Workspace = {
    email: user?.email ?? "", connected: !!user, checking, maxUpload: MAX_UPLOAD_MB,
    dataset, setDataset, uploadFile, getPreview, download, config, setConfig, job, results, history,
    error, setError, startJob, selectJob, refresh, signOut,
  };
  if (!authReady) return <div className="auth-screen"><Loader2 className="animate-spin" /></div>;
  if (!user) return <AuthScreen />;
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
            <Button variant="ghost" className="nav-item" onClick={() => void signOut()}>
              <LogOut size={18} />
              Sign out
            </Button>
            <div className="profile">
              <span className="profile-avatar">{(user.email ?? "R")[0]!.toUpperCase()}</span>
              <span>
                Researcher<small>{user.email}</small>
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
              <span className="connection-pill">
                <span className="status-dot online" />
                Saved to your account
              </span>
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
                    
                  </div>
                )}
              </div>
              <span className="top-avatar">{(user.email ?? "R")[0]!.toUpperCase()}</span>
            </div>
          </header>
          <main className="page-content">
            {error && (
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
      </div>
    </WorkspaceContext.Provider>
  );
}
