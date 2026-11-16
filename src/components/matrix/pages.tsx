import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Database,
  FileCheck2,
  FileSpreadsheet,
  FileUp,
  Filter,
  FlaskConical,
  Info,
  Layers3,
  Loader2,
  Network,
  Play,
  RotateCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
  AlertTriangle,
  Workflow,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "./workspace-context";
import {
  defaultConfig,
  downloadExport,
  request,
  uploadDataset,
  validateFile,
  type ColumnResult,
} from "@/services/matrix-api";
import matrixImage from "@/assets/matrix-network.jpg";

const format = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: 4 });
export function PageHeading({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}
export function EmptyState({
  title = "Your dataset starts here",
  text = "Upload a dataset to begin your analysis.",
}: {
  title?: string;
  text?: string;
}) {
  return (
    <div className="empty-state">
      <div className="empty-illustration">
        <div className="empty-grid" />
        <FileSpreadsheet size={29} />
        <span className="empty-check">
          <Check size={12} />
        </span>
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      <Button asChild size="sm">
        <Link to="/upload">
          <Upload />
          Upload dataset
        </Link>
      </Button>
    </div>
  );
}
function Metric({
  label,
  value,
  hint,
  icon: Icon,
  color = "violet",
}: {
  label: string;
  value: string;
  hint: string;
  icon: typeof Database;
  color?: string;
}) {
  return (
    <div className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
        <span className={`metric-icon ${color}`}>
          <Icon size={17} />
        </span>
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-hint">
        <span className={`tiny-dot ${color}`} />
        {hint}
      </div>
    </div>
  );
}
export function OverviewPage() {
  const { history, connected, checking, showConnection, selectJob, dataset } = useWorkspace();
  const completed = history.filter((j) => j.status === "completed" && j.results);
  const navigate = useNavigate();
  const records = completed.reduce((s, j) => s + (j.results?.rows || 0), 0);
  const missing = completed.reduce((s, j) => s + (j.results?.missing_before || 0), 0);
  const imputed = completed.reduce((s, j) => s + (j.results?.imputed || 0), 0);
  const averageMissing = completed.length
    ? completed.reduce((sum, j) => sum + ((j.results?.missing_before || 0) / ((j.results?.rows || 1) * (j.results?.columns || 1))) * 100, 0) / completed.length
    : null;
  return (
    <>
      <PageHeading
        eyebrow="YOUR RESEARCH, REFINED"
        title="Workspace overview"
        subtitle="A clearer picture of your data. A smarter path to clean."
        action={
          <Button asChild>
            <Link to="/upload">
              <Upload />
              Upload dataset
            </Link>
          </Button>
        }
      />
      <section className="overview-hero">
        <img
          src={matrixImage}
          width={1536}
          height={768}
          alt="High-dimensional data matrix connected to a sparse feature network"
        />
        <div className="hero-image-shade" />
        <div className="hero-copy">
          <div className="hero-badge">
            <Sparkles size={13} /> HIGH-DIMENSIONAL. HIGH-PRECISION.
          </div>
          <h2>
            LASSO MATRIX
            <span>
              Less noise.
              <br />
              More intelligence.
            </span>
          </h2>
          <p>
            Turn incomplete, high-dimensional data into
            <br className="desktop-break" /> analysis-ready datasets with LASSO regression.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/upload">
                Start cleaning your dataset
                <ArrowRight />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/about">
                How it works
                <ArrowUpRight />
              </Link>
            </Button>
          </div>
          <div className="hero-footnotes">
            <span>
              <CheckCircle2 size={13} /> Genuine scikit-learn models
            </span>
            <span>
              <ShieldCheck size={13} /> Original values preserved
            </span>
          </div>
        </div>
        <div className="hero-image-label">
          <span className="status-dot online" /> SPARSE FEATURES. STRONGER SIGNAL.
        </div>
      </section>
      <div className="metrics-grid">
        <Metric
          label="Datasets processed"
          value={format(completed.length)}
          hint={completed.length ? "Completed in this session" : "Ready for your first dataset"}
          icon={Database}
        />
        <Metric
          label="Records analysed"
          value={format(records)}
          hint="Across processed datasets"
          icon={Layers3}
          color="blue"
        />
        <Metric
          label="Missing values detected"
          value={format(missing)}
          hint="Before imputation"
          icon={Search}
          color="amber"
        />
        <Metric
          label="Values imputed"
          value={format(imputed)}
          hint="Successfully reconstructed"
          icon={Sparkles}
          color="green"
        />
      </div>
      <section className="workflow-section">
        <div className="section-heading">
          <h2>From raw data to research-ready</h2>
          <span>ONE CONNECTED WORKFLOW</span>
        </div>
        <div className="workflow-grid">
          {[
            {
              step: "01",
              icon: Upload,
              title: "Upload & inspect",
              text: "Bring your CSV or Excel dataset.",
              to: "/upload",
            },
            {
              step: "02",
              icon: SlidersHorizontal,
              title: "Prepare & configure",
              text: "Review your data. Tune your model.",
              to: "/preprocessing",
            },
            {
              step: "03",
              icon: BrainCircuit,
              title: "Impute intelligently",
              text: "Let LASSO find the signal.",
              to: "/configuration",
            },
            {
              step: "04",
              icon: FileCheck2,
              title: "Validate & export",
              text: "Inspect results. Take your data.",
              to: "/results",
            },
          ].map((s, i) => (
            <Link to={s.to as "/upload"} className="workflow-step" key={s.step}>
              <div className={`step-icon step-${i}`}>
                <s.icon size={20} />
              </div>
              <div>
                <small>{s.step}</small>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
              {i < 3 && <ChevronRight className="step-arrow" size={16} />}
            </Link>
          ))}
        </div>
      </section>
      <div className="overview-lower">
        <section className="recent-section">
          <div className="section-heading">
            <h2>
              Recent datasets <span className="count-badge">{history.length}</span>
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                const latest = history.at(-1);
                if (latest) {
                  await selectJob(latest.id);
                  await navigate({ to: "/results" });
                }
              }}
              disabled={!history.length}
            >
              View latest
              <ArrowUpRight size={14} />
            </Button>
          </div>
          {!history.length ? (
            <EmptyState
              title="A clean slate. A world of possibilities."
              text="Your uploaded and processed datasets will appear here."
            />
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Dataset</th>
                    <th>Status</th>
                    <th>Imputed</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {[...history].reverse().map((j) => (
                    <tr key={j.id}>
                      <td>
                        <FileSpreadsheet size={15} />
                        {j.name}
                      </td>
                      <td>
                        <span className={`status-label ${j.status}`}>{j.status}</span>
                      </td>
                      <td>{format(j.values_imputed)}</td>
                      <td>
                        <Button
                          aria-label={`Open ${j.name}`}
                          variant="ghost"
                          size="icon"
                          onClick={async () => {
                            await selectJob(j.id);
                            await navigate({
                              to: j.status === "completed" ? "/results" : "/processing",
                            });
                          }}
                        >
                          <ArrowUpRight />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="system-section">
          <div className="section-heading">
            <h2>System status</h2>
            <span className={`status-dot ${connected ? "online" : ""}`} />
          </div>
          <div className="system-line">
            <span>
              <Network size={17} />
              Python ML backend
            </span>
            <span className={`status-label ${connected ? "completed" : "offline"}`}>
              {checking ? "Checking" : connected ? "Connected" : "Offline"}
            </span>
          </div>
          <div className="system-line">
            <span>
              <BrainCircuit size={17} />
              Imputation engine
            </span>
            <strong>LASSO / CV</strong>
          </div>
          <div className="system-line">
            <span>
              <FileSpreadsheet size={17} />
              Supported formats
            </span>
            <strong>CSV, XLSX, XLS</strong>
          </div>
          {!connected ? (
            <div className="connection-note">
              <Info size={16} />
              <div>
                <strong>Connect to start processing</strong>
                <p>Your Python server powers real model training and dataset analysis.</p>
                <Button variant="link" size="sm" onClick={showConnection}>
                  Connect backend
                  <ArrowRight size={14} />
                </Button>
              </div>
            </div>
          ) : (
            <div className="connection-note">
              <ShieldCheck size={16} />
              <div>
                <strong>Ready for genuine analysis</strong>
                <p>Dataset files are private to this session and automatically expire.</p>
              </div>
            </div>
          )}
        </section>
      </div>
      <div className="bottom-note">
        <FlaskConical size={16} />
        <span>{averageMissing === null ? "Built for the data that doesn’t fit the ordinary." : `Average missingness: ${format(averageMissing)}%${dataset ? ` · Current dataset: ${dataset.profile.missing_pct}%` : ''}`}</span>
        <span className="bottom-note-detail">
          L1 regularisation <span>·</span> Sparse feature selection <span>·</span> p &gt; n support
        </span>
        <Link to="/about">
          Explore the science
          <ArrowUpRight size={13} />
        </Link>
      </div>
    </>
  );
}
export function UploadPage() {
  const { apiUrl, session, connected, showConnection, maxUpload, setDataset, dataset, setError } =
    useWorkspace();
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setLocalError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<(() => void) | null>(null);
  const navigate = useNavigate();
  const choose = (f?: File) => {
    if (!f) return;
    const validation = validateFile(f, maxUpload);
    setLocalError(validation || "");
    setFile(validation ? null : f);
  };
  const upload = async () => {
    if (!file || !connected) return;
    setLocalError("");
    setError("");
    setProgress(0);
    const operation = uploadDataset(apiUrl, session, file, setProgress);
    abort.current = operation.cancel;
    try {
      const uploaded = await operation.promise;
      setDataset(uploaded);
      await navigate({ to: "/profiling" });
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setProgress(null);
      abort.current = null;
    }
  };
  return (
    <>
      <PageHeading
        eyebrow="STEP 01 / DATA INGESTION"
        title="Upload your dataset"
        subtitle="Every better analysis starts with a closer look at your data."
      />
      <div className="upload-layout">
        <section>
          <div
            className={`dropzone ${drag ? "drag-active" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              if (progress === null) choose(e.dataTransfer.files[0]);
            }}
          >
            <div className="upload-icon">
              <FileUp size={34} />
            </div>
            <h2>Drop your dataset here</h2>
            <p>or choose a file from your computer</p>
            <Button
              variant="outline"
              onClick={() => input.current?.click()}
              disabled={progress !== null}
            >
              <Upload />
              Browse files
            </Button>
            <input
              type="file"
              ref={input}
              className="sr-only"
              aria-label="Choose dataset"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => choose(e.target.files?.[0])}
            />
            <div className="file-types">
              <span>CSV</span>
              <span>XLSX</span>
              <span>XLS</span>
              <small>Up to {maxUpload} MB</small>
            </div>
          </div>
          {file && (
            <div className="selected-file">
              <FileSpreadsheet size={24} />
              <div>
                <strong>{file.name}</strong>
                <small>
                  {(file.size / 1024).toFixed(1)} KB{" "}
                  {progress === 100 ? "· Inspecting dataset…" : ""}
                </small>
              </div>
              <Button
                size="icon"
                variant="ghost"
                aria-label={progress !== null ? "Cancel upload" : "Remove file"}
                onClick={() => {
                  if (abort.current) abort.current();
                  else setFile(null);
                }}
              >
                <X />
              </Button>
              {progress !== null && (
                <progress value={progress} max={100} aria-label="Upload progress" />
              )}
            </div>
          )}
          {error && (
            <div className="inline-error" role="alert">
              {error}
            </div>
          )}
          <div className="upload-actions">
            <span>
              <ShieldCheck size={15} />
              Observed values stay untouched
            </span>
            <Button onClick={upload} disabled={!file || !connected || progress !== null}>
              {progress !== null ? <Loader2 className="animate-spin" /> : <ArrowRight />}
              {progress !== null ? `Uploading ${progress}%` : "Upload & profile"}
            </Button>
          </div>
          {dataset && (
            <div className="notice">
              <CheckCircle2 size={17} />
              Current dataset: {dataset.name}
              <Button asChild variant="link">
                <Link to="/profiling">
                  View profile
                  <ArrowRight />
                </Link>
              </Button>
            </div>
          )}
        </section>
        <aside className="upload-details">
          <h3>Designed for real-world data</h3>
          {[
            {
              icon: Layers3,
              title: "High dimensions, handled",
              text: "Support for more features than observations, with bounded sparse encoding.",
            },
            {
              icon: Search,
              title: "Understand before you impute",
              text: "Inspect missingness, types, constants, and identifiers before training.",
            },
            {
              icon: ShieldCheck,
              title: "Private to your session",
              text: "Files expire automatically. No permanent storage by default.",
            },
          ].map((x) => (
            <div className="detail-item" key={x.title}>
              <x.icon size={20} />
              <div>
                <strong>{x.title}</strong>
                <p>{x.text}</p>
              </div>
            </div>
          ))}
          <div className="connection-note">
            <Info size={17} />
            <div>
              <strong>{connected ? "Python server connected" : "Python server required"}</strong>
              <p>
                {connected
                  ? "Your file will be inspected by pandas on the connected server."
                  : "Start or deploy the provided Python service to analyse your file."}
              </p>
              <Button variant="link" size="sm" onClick={showConnection}>
                {connected ? "Server settings" : "Connect backend"}
                <ArrowUpRight />
              </Button>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
function ProfileMetrics() {
  const { dataset } = useWorkspace();
  if (!dataset) return null;
  const p = dataset.profile;
  return (
    <div className="metrics-grid">
      <Metric
        label="Rows / observations"
        value={format(p.rows)}
        hint={`${format(p.columns)} columns`}
        icon={Database}
      />
      <Metric
        label="Missing cells"
        value={format(p.missing)}
        hint={`${p.missing_pct}% of all cells`}
        icon={Search}
        color="amber"
      />
      <Metric
        label="Numerical features"
        value={format(p.numerical)}
        hint={`${p.categorical} categorical · ${p.dates} date`}
        icon={BarChart3}
        color="blue"
      />
      <Metric
        label="Feature / sample ratio"
        value={`${p.ratio}×`}
        hint={p.ratio > 1 ? "High-dimensional: p > n" : "p ≤ n"}
        icon={Network}
        color="green"
      />
    </div>
  );
}
export function ProfilingPage() {
  const { dataset, apiUrl, session, setError } = useWorkspace();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState<"name" | "missing_pct">("missing_pct");
  const [ascending, setAscending] = useState(false);
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState("columns");
  const [preview, setPreview] = useState<{
    rows: Record<string, unknown>[];
    columns: string[];
    total: number;
    notice: string;
  } | null>(null);
  useEffect(() => {
    if (dataset && tab === "preview")
      request<typeof preview>(apiUrl, session, `/api/datasets/${dataset.id}/preview?page=${page}`)
        .then(setPreview)
        .catch((e) => setError(e.message));
  }, [dataset, apiUrl, session, tab, page, setError]);
  if (!dataset)
    return (
      <>
        <PageHeading
          eyebrow="STEP 01 / DATA UNDERSTANDING"
          title="Dataset profiling"
          subtitle="Know what’s in your data before deciding what comes next."
        />
        <EmptyState />
      </>
    );
  const p = dataset.profile;
  const filtered = p.column_profiles
    .filter(
      (c) =>
        c.name.toLowerCase().includes(search.toLowerCase()) &&
        (filter === "all" || (filter === "missing" && c.missing > 0) || c.kind === filter),
    )
    .sort(
      (a, b) =>
        (sort === "name" ? a.name.localeCompare(b.name) : a.missing_pct - b.missing_pct) *
        (ascending ? 1 : -1),
    );
  const totalPages = Math.max(1, Math.ceil((tab === "preview" ? p.rows : filtered.length) / 20));
  return (
    <>
      <PageHeading
        eyebrow="STEP 01 / DATA UNDERSTANDING"
        title="Dataset profiling"
        subtitle={`${dataset.name} · ${(p.memory_bytes / 1024 / 1024).toFixed(2)} MB in memory`}
        action={
          <Button asChild>
            <Link to="/preprocessing">
              Review preprocessing
              <ArrowRight />
            </Link>
          </Button>
        }
      />
      <ProfileMetrics />
      {!p.missing && (
        <div className="notice">
          <CheckCircle2 size={18} />
          No missing values detected. Imputation is unnecessary; you can export the unchanged
          dataset.
        </div>
      )}
      <div className="profile-charts">
        <section>
          <div className="section-heading">
            <h2>Missingness by column</h2>
            <span>TOP 12 FEATURES</span>
          </div>
          <div className="chart-frame">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart
                data={[...p.column_profiles]
                  .sort((a, b) => b.missing_pct - a.missing_pct)
                  .slice(0, 12)}
              >
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="name" tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} />
                <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    borderColor: "var(--border)",
                    borderRadius: 6,
                    color: "var(--foreground)",
                  }}
                />
                <Bar
                  dataKey="missing_pct"
                  name="Missing %"
                  fill="var(--primary)"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section>
          <div className="section-heading">
            <h2>Missing-value matrix</h2>
            <span>FIRST 60 ROWS × 80 COLUMNS</span>
          </div>
          <div className="missing-matrix">
            {p.missingness.map((r, i) => (
              <div className="missing-row" key={i}>
                {r.map((cell, j) => (
                  <span
                    className={cell ? "missing-cell" : "observed-cell"}
                    key={j}
                    title={`Row ${i + 1}, ${p.column_profiles[j]?.name}: ${cell ? "missing" : "observed"}`}
                  />
                ))}
              </div>
            ))}
          </div>
          <div className="matrix-legend">
            <span>
              <i className="observed-cell" />
              Observed
            </span>
            <span>
              <i className="missing-cell" />
              Missing
            </span>
          </div>
        </section>
      </div>
      <div className="profile-facts">
        <span>
          Duplicate rows <strong>{p.duplicates}</strong>
        </span>
        <span>
          Constant columns <strong>{p.constants}</strong>
        </span>
        <span>
          Near-constant <strong>{p.near_constants}</strong>
        </span>
        <span>
          Identifiers <strong>{p.identifiers}</strong>
        </span>
        <span>
          Infinite values <strong>{p.infinite}</strong>
        </span>
      </div>
      <section className="data-section">
        <div className="table-toolbar">
          <div className="segmented">
            <Button
              variant="ghost"
              className={tab === "columns" ? "selected" : ""}
              onClick={() => {
                setTab("columns");
                setPage(1);
              }}
            >
              Column analysis
            </Button>
            <Button
              variant="ghost"
              className={tab === "preview" ? "selected" : ""}
              onClick={() => {
                setTab("preview");
                setPage(1);
              }}
            >
              Data preview
            </Button>
          </div>
          {tab === "columns" && (
            <div className="table-controls">
              <div className="search-field">
                <Search size={15} />
                <input
                  aria-label="Search columns"
                  placeholder="Search columns…"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <select
                aria-label="Filter columns"
                className="select-field"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All columns</option>
                <option value="missing">Missing values</option>
                <option value="numerical">Numerical</option>
                <option value="categorical">Categorical</option>
                <option value="identifier">Identifiers</option>
                <option value="date">Dates</option>
              </select>
            </div>
          )}
        </div>
        <div className="table-scroll">
          <table>
            {tab === "columns" ? (
              <>
                <thead>
                  <tr>
                    <th>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSort("name");
                          setAscending(sort === "name" ? !ascending : true);
                        }}
                      >
                        Column name ↕
                      </Button>
                    </th>
                    <th>Data type</th>
                    <th>Total</th>
                    <th>Missing</th>
                    <th>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSort("missing_pct");
                          setAscending(sort === "missing_pct" ? !ascending : false);
                        }}
                      >
                        Missing % ↕
                      </Button>
                    </th>
                    <th>Unique</th>
                    <th>Suggested action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice((page - 1) * 20, page * 20).map((c) => (
                    <tr key={c.name}>
                      <td>{c.name}</td>
                      <td>
                        <span className="type-label">{c.kind}</span>
                        <small>{c.dtype}</small>
                      </td>
                      <td>{format(c.total)}</td>
                      <td>{format(c.missing)}</td>
                      <td>{c.missing_pct}%</td>
                      <td>{format(c.unique)}</td>
                      <td>{c.action}</td>
                    </tr>
                  ))}
                </tbody>
              </>
            ) : (
              <>
                <thead>
                  <tr>
                    {preview?.columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview?.rows.map((r, i) => (
                    <tr key={i}>
                      {preview.columns.map((c) => (
                        <td key={c}>
                          {r[c] == null ? (
                            <span className="null-value">Missing</span>
                          ) : (
                            String(r[c])
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </>
            )}
          </table>
        </div>
        <div className="pagination">
          <span>{tab === "columns" ? `${filtered.length} columns` : preview?.notice}</span>
          <div>
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous page"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </Button>
            <span>
              {page} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next page"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
export function PreprocessingPage() {
  const { dataset, config, setConfig } = useWorkspace();
  if (!dataset)
    return (
      <>
        <PageHeading
          eyebrow="STEP 02 / PREDICTOR PREPARATION"
          title="Data preprocessing"
          subtitle="Preserve the dataset. Prepare the predictors."
        />
        <EmptyState />
      </>
    );
  const p = dataset.profile;
  return (
    <>
      <PageHeading
        eyebrow="STEP 02 / PREDICTOR PREPARATION"
        title="Data preprocessing"
        subtitle="Review detected issues and the transformations used inside each training fold."
        action={
          <Button asChild>
            <Link to="/configuration">
              Configure LASSO
              <ArrowRight />
            </Link>
          </Button>
        }
      />
      <ProfileMetrics />
      <div className="preprocess-grid">
        <section>
          <div className="section-heading">
            <h2>Dataset integrity</h2>
            <span>NO DESTRUCTIVE CHANGES</span>
          </div>
          {[
            {
              title: "Duplicate rows",
              value: p.duplicates,
              text: "Detected and preserved. No observations are deleted.",
            },
            {
              title: "Constant & near-constant columns",
              value: p.constants + p.near_constants,
              text: "Constant predictors excluded; original columns kept in exports.",
            },
            {
              title: "Identifiers & dates",
              value: p.identifiers + p.dates,
              text: "Excluded from predictors and numerical targets by default.",
            },
            {
              title: "Infinite numerical values",
              value: p.infinite,
              text: "Treated as missing only in predictors; observed target values preserved.",
            },
            {
              title: "Entirely missing columns",
              value: p.column_profiles.filter((c) => c.missing === p.rows).length,
              text: "Remain unresolved. Values are never invented without observations.",
            },
          ].map((x) => (
            <div className="integrity-row" key={x.title}>
              <div>
                <strong>{x.title}</strong>
                <p>{x.text}</p>
              </div>
              <span className="count-badge">{x.value}</span>
            </div>
          ))}
        </section>
        <section>
          <div className="section-heading">
            <h2>Training pipeline</h2>
            <ShieldCheck size={17} />
          </div>
          <div className="pipeline-list">
            {[
              "Median imputation for numerical predictors",
              "Sparse-compatible StandardScaler",
              "Most-frequent categorical predictor imputation",
              "Bounded one-hot encoding, unknown categories ignored",
              "Preprocessing fitted independently in every CV fold",
            ].map((x) => (
              <div key={x}>
                <CheckCircle2 size={17} />
                <span>{x}</span>
              </div>
            ))}
          </div>
          <label className="field-label" htmlFor="categorical-strategy">
            Categorical target strategy
          </label>
          <select
            id="categorical-strategy"
            className="select-field w-full"
            value={config.categorical}
            onChange={(e) =>
              setConfig({ ...config, categorical: e.target.value as typeof config.categorical })
            }
          >
            <option value="most_frequent">Most-frequent category</option>
            <option value="constant">Constant category</option>
            <option value="leave">Leave unresolved</option>
          </select>
          {config.categorical === "constant" && (
            <input
              className="text-field mt-3"
              aria-label="Constant category"
              value={config.category_value}
              onChange={(e) => setConfig({ ...config, category_value: e.target.value })}
            />
          )}
          <div className="notice mt-5">
            <Info size={18} />
            Categorical target imputation is separate from LASSO. Exports preserve original column
            order, rows, and observed values.
          </div>
        </section>
      </div>
    </>
  );
}
export function ConfigurationPage() {
  const { config, setConfig, dataset, connected, startJob, job } = useWorkspace();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const invalid =
    config.alpha <= 0 ||
    config.folds < 2 ||
    config.folds > 10 ||
    config.max_iter < 100 ||
    config.max_iter > 50000 ||
    config.tolerance < 0.0000001 ||
    config.tolerance > 0.1 ||
    config.validation_pct < 5 ||
    config.validation_pct > 40 ||
    config.feature_threshold < 0 ||
    config.feature_threshold > 1;
  return (
    <>
      <PageHeading
        eyebrow="STEP 02 / MODEL DESIGN"
        title="LASSO configuration"
        subtitle="Find meaningful predictors. Let regularisation quiet the noise."
        action={
          <Button variant="outline" onClick={() => setConfig(defaultConfig)}>
            <RotateCw />
            Reset defaults
          </Button>
        }
      />
      <div className="config-layout">
        <section className="config-form">
          <div className="algorithm-heading">
            <span className="icon-tile">
              <BrainCircuit />
            </span>
            <div>
              <h2>LASSO regression</h2>
              <p>Least Absolute Shrinkage and Selection Operator</p>
            </div>
            <span className="status-label completed">L1 PENALTY</span>
          </div>
          <div className="config-row">
            <div>
              <strong>Automatic alpha selection</strong>
              <p>Cross-validate the complete pipeline to prevent preprocessing leakage.</p>
            </div>
            <input
              type="checkbox"
              role="switch"
              className="toggle-input"
              aria-label="Automatic alpha selection"
              checked={config.auto_alpha}
              onChange={(e) => setConfig({ ...config, auto_alpha: e.target.checked })}
            />
          </div>
          <div className="config-fields">
            {[
              {
                key: "alpha",
                label: "Regularisation alpha",
                help: "Higher alpha creates a sparser model.",
                min: 0.000001,
                max: 1000,
                step: 0.01,
                disabled: config.auto_alpha,
              },
              {
                key: "folds",
                label: "Cross-validation folds",
                help: "Automatically reduced to available observations.",
                min: 2,
                max: 10,
                step: 1,
              },
              {
                key: "max_iter",
                label: "Maximum iterations",
                help: "Increase if a convergence warning appears.",
                min: 100,
                max: 50000,
                step: 100,
              },
              {
                key: "tolerance",
                label: "Convergence tolerance",
                help: "Smaller values require a more precise fit.",
                min: 0.0000001,
                max: 0.1,
                step: 0.0001,
              },
              {
                key: "validation_pct",
                label: "Masked validation (%)",
                help: "Known values held out to assess prediction error.",
                min: 5,
                max: 40,
                step: 1,
              },
              {
                key: "feature_threshold",
                label: "Selected-feature threshold",
                help: "Minimum absolute coefficient reported as selected.",
                min: 0,
                max: 1,
                step: 0.000001,
              },
            ].map((f) => (
              <div className="config-field" key={f.key}>
                <label htmlFor={f.key}>{f.label}</label>
                <input
                  id={f.key}
                  className="text-field"
                  type="number"
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  disabled={f.disabled}
                  value={config[f.key as keyof typeof config] as number}
                  onChange={(e) => setConfig({ ...config, [f.key]: Number(e.target.value) })}
                />
                <small>{f.help}</small>
              </div>
            ))}
          </div>
          {invalid && (
            <div className="inline-error">
              Choose values within the displayed input limits before processing.
            </div>
          )}
          <div className="config-start">
            <span>{dataset ? dataset.name : "No dataset uploaded"}</span>
            <Button
              disabled={
                !dataset ||
                !connected ||
                starting ||
                invalid ||
                (!!job && ["queued", "processing"].includes(job.status))
              }
              onClick={async () => {
                setStarting(true);
                await startJob();
                setStarting(false);
                await navigate({ to: "/processing" });
              }}
            >
              {starting ? <Loader2 className="animate-spin" /> : <Play />}Start processing
            </Button>
          </div>
        </section>
        <aside className="model-explainer">
          <h3>The science behind the signal</h3>
          <div className="formula">min ‖y − Xβ‖² + α‖β‖₁</div>
          <p>
            L1 regularisation shrinks coefficients, setting some to zero. The remaining predictors
            form a sparse, interpretable model—even when p &gt; n.
          </p>
          <h4>Validation is not ground truth</h4>
          <p>
            MAE is average absolute prediction error. RMSE penalises larger errors. Both are
            measured on masked known values, not on actual missing cells.
          </p>
          <h4>Leakage-safe alpha selection</h4>
          <p>
            An alpha grid search cross-validates the entire pipeline, fitting imputation and
            encoding independently within each fold.
          </p>
          <div className="notice">
            <FlaskConical size={17} />
            At least 5 observed finite targets are required. Unusable columns are explicitly
            reported as unresolved.
          </div>
        </aside>
      </div>
    </>
  );
}
export function ProcessingPage() {
  const { job, startJob, dataset, connected } = useWorkspace();
  const stages = [
    "Upload validation",
    "Dataset profiling",
    "Data preprocessing",
    "Feature selection",
    "LASSO model training",
    "Missing-value prediction",
    "Model validation",
    "Dataset reconstruction",
    "Excel export",
  ];
  return (
    <>
      <PageHeading
        eyebrow="STEP 03 / REAL MODEL EXECUTION"
        title="Processing workspace"
        subtitle="Live updates from your Python service. No simulated progress."
        action={
          job?.status === "completed" ? (
            <Button asChild>
              <Link to="/results">
                Inspect results
                <ArrowRight />
              </Link>
            </Button>
          ) : undefined
        }
      />
      {!job ? (
        <>
          <EmptyState
            title="Ready when your data is"
            text="Upload, profile, and configure your dataset before starting a job."
          />
          {dataset && (
            <div className="text-center">
              <Button disabled={!connected} onClick={startJob}>
                <Play />
                Start processing
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          <section className="job-summary">
            <div>
              <span className={`status-label ${job.status}`}>{job.status}</span>
              <h2>{job.name}</h2>
              <p>
                {job.stage} · {job.columns_processed} columns processed · {job.values_imputed}{" "}
                values imputed
              </p>
            </div>
            <strong className="job-percentage">
              {job.progress}
              <small>%</small>
            </strong>
            <progress value={job.progress} max={100} aria-label="Job progress" />
          </section>
          {job.error && (
            <div className="inline-error" role="alert">
              {job.error}
            </div>
          )}
          <div className="processing-layout">
            <section>
              <div className="section-heading">
                <h2>Processing stages</h2>
                <Workflow size={18} />
              </div>
              <div className="stages">
                {stages.map((s, i) => {
                  const done = job.completed_stages?.includes(s) || false;
                  const current = job.stage === s;
                  return (
                    <div key={s} className={current ? "current-stage" : ""}>
                      <span className={`stage-number ${done ? "done" : ""}`}>
                        {done ? (
                          <Check size={14} />
                        ) : current ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          i + 1
                        )}
                      </span>
                      <strong>{s}</strong>
                      {current && <span className="status-label">Running</span>}
                    </div>
                  );
                })}
              </div>
            </section>
            <section>
              <div className="section-heading">
                <h2>Live processing log</h2>
                <span>PYTHON OUTPUT</span>
              </div>
              <div className="processing-logs">
                {job.logs.length ? (
                  job.logs.map((l, i) => (
                    <div key={i}>
                      <time>{new Date(l.time * 1000).toLocaleTimeString()}</time>
                      <span>{l.message}</span>
                    </div>
                  ))
                ) : (
                  <p>Job is queued. Waiting for the processing worker.</p>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </>
  );
}
export function ResultsPage() {
  const { results, job, apiUrl, session, setError, history, selectJob } = useWorkspace();
  const [detail, setDetail] = useState<ColumnResult | null>(null);
  const [downloading, setDownloading] = useState("");
  const download = async (f: "xlsx" | "csv" | "pdf") => {
    if (!job) return;
    setDownloading(f);
    try {
      await downloadExport(apiUrl, session, job.id, f);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Download failed.");
    } finally {
      setDownloading("");
    }
  };
  if (!results)
    return (
      <>
        <PageHeading
          eyebrow="STEP 04 / FINDINGS & EXPORTS"
          title="Results & exports"
          subtitle="Inspect what changed—and what remains unresolved."
        />
        <EmptyState
          title="Your results will appear here"
          text="A completed Python processing job is required to show metrics and downloads."
        />
        {history.some((j) => j.status === "completed") && (
          <div className="history-select">
            <label className="field-label" htmlFor="completed-job">
              Open a completed job
            </label>
            <select
              className="select-field"
              id="completed-job"
              defaultValue=""
              onChange={(e) => void selectJob(e.target.value)}
            >
              <option value="" disabled>
                Choose dataset
              </option>
              {history
                .filter((j) => j.status === "completed")
                .map((j) => (
                  <option value={j.id} key={j.id}>
                    {j.name}
                  </option>
                ))}
            </select>
          </div>
        )}
      </>
    );
  return (
    <>
      <PageHeading
        eyebrow="STEP 04 / FINDINGS & EXPORTS"
        title="Your data, refined"
        subtitle={`${job?.name} · ${new Date(results.processed_at).toLocaleString()}`}
        action={
          <Button disabled={!!downloading} onClick={() => download("xlsx")}>
            <ArrowDownToLine />
            Download Excel
          </Button>
        }
      />
      <div className="metrics-grid">
        <Metric
          label="Original missing cells"
          value={format(results.missing_before)}
          hint={`${results.rows} rows · ${results.columns} columns`}
          icon={Search}
          color="amber"
        />
        <Metric
          label="Values imputed"
          value={format(results.imputed)}
          hint={`${results.numerical_imputed} numerical · ${results.categorical_imputed} categorical`}
          icon={Sparkles}
          color="green"
        />
        <Metric
          label="Remaining missing"
          value={format(results.missing_after)}
          hint={`${results.unresolved} unresolved columns`}
          icon={Database}
          color="blue"
        />
        <Metric
          label="Columns processed"
          value={format(results.columns_processed)}
          hint="Observed cells preserved"
          icon={BrainCircuit}
        />
      </div>
      <div className="profile-charts">
        <section>
          <div className="section-heading">
            <h2>Before & after imputation</h2>
          </div>
          <div className="chart-frame">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={results.column_results.slice(0, 15)}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="column" tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} />
                <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    borderColor: "var(--border)",
                    color: "var(--foreground)",
                  }}
                />
                <Bar dataKey="missing_before" name="Missing before" fill="var(--primary)" />
                <Bar dataKey="missing_after" name="Remaining missing" fill="var(--warning)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section>
          <div className="section-heading">
            <h2>Masked validation error</h2>
            <span>NOT TRUE MISSING-VALUE ERROR</span>
          </div>
          <div className="chart-frame">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={results.column_results.filter((r) => r.mae != null).slice(0, 15)}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="column" tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} />
                <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    borderColor: "var(--border)",
                    color: "var(--foreground)",
                  }}
                />
                <Bar dataKey="mae" name="MAE" fill="var(--info)" />
                <Bar dataKey="rmse" name="RMSE" fill="var(--primary)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
      <section className="data-section">
        <div className="section-heading">
          <h2>Column-level findings</h2>
          <span>{results.unresolved} UNRESOLVED</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Column</th>
                <th>Missing before</th>
                <th>Imputed</th>
                <th>Remaining</th>
                <th>Features</th>
                <th>Alpha</th>
                <th>MAE</th>
                <th>RMSE</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {results.column_results.map((r) => (
                <tr key={r.column}>
                  <td>
                    {r.column}
                    <small>{r.kind}</small>
                  </td>
                  <td>{r.missing_before}</td>
                  <td>{r.imputed}</td>
                  <td>{r.missing_after}</td>
                  <td>{r.selected_features}</td>
                  <td>{format(r.alpha)}</td>
                  <td>{format(r.mae)}</td>
                  <td>{format(r.rmse)}</td>
                  <td>
                    <span className={`status-label ${r.status}`}>{r.status}</span>
                  </td>
                  <td>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Inspect ${r.column}`}
                      onClick={() => setDetail(r)}
                    >
                      <ArrowUpRight />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!results.column_results.length && (
          <div className="notice">No missing values were found; the dataset is unchanged.</div>
        )}
      </section>
      <div className="export-band">
        <div>
          <h2>Take your analysis forward</h2>
          <p>Full dataset structure preserved. Processing summary included in Excel.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {(["xlsx", "csv", "pdf"] as const).map((f) => (
            <Button variant="outline" key={f} disabled={!!downloading} onClick={() => download(f)}>
              {downloading === f ? <Loader2 className="animate-spin" /> : <ArrowDownToLine />}
              {f === "pdf" ? "PDF report" : f === "csv" ? "Cleaned CSV" : "Cleaned Excel"}
            </Button>
          ))}
        </div>
      </div>
      <section className="warnings-section">
        <h3>
          <Info size={17} />
          Processing notes & limitations
        </h3>
        {results.warnings.map((w, i) => (
          <p key={i}>{w}</p>
        ))}
      </section>
      {detail && (
        <div className="modal-backdrop">
          <section
            className="connection-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="column-detail"
          >
            <div className="flex justify-between">
              <h2 id="column-detail">{detail.column}</h2>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close column details"
                onClick={() => setDetail(null)}
              >
                <X />
              </Button>
            </div>
            <span className={`status-label ${detail.status}`}>{detail.status}</span>
            <p>{detail.reason}</p>
            <div className="detail-metrics">
              <span>
                Validation samples <strong>{detail.validation_samples}</strong>
              </span>
              <span>
                R² <strong>{format(detail.r2)}</strong>
              </span>
              <span>
                Convergence{" "}
                <strong>
                  {detail.converged === null
                    ? "Not applicable"
                    : detail.converged
                      ? "Converged"
                      : "Warning"}
                </strong>
              </span>
            </div>
            <h3>Selected predictors ({detail.selected_features})</h3>
            <div className="feature-list">
              {detail.features.map((f) => (
                <div key={f.name}>
                  <span>{f.name}</span>
                  <strong>{format(f.coefficient)}</strong>
                </div>
              ))}
              {!detail.features.length && (
                <p>No nonzero predictors selected or no regression was fitted.</p>
              )}
            </div>
            <small>
              Displays at most 100 predictors; selection threshold{" "}
              {results.parameters.feature_threshold}.
            </small>
          </section>
        </div>
      )}
    </>
  );
}
export function AboutPage() {
  const { showConnection } = useWorkspace();
  return (
    <>
      <PageHeading
        eyebrow="THE SCIENCE / LASSO MATRIX"
        title="Intelligent imputation for high-dimensional data"
        subtitle="Transform high-dimensional data into clean, analysis-ready datasets."
        action={
          <Button asChild>
            <Link to="/upload">
              Start cleaning
              <ArrowRight />
            </Link>
          </Button>
        }
      />
      <section className="about-intro">
        <img
          src={matrixImage}
          width={1536}
          height={768}
          alt="Sparse feature network and high-dimensional matrix"
        />
        <div>
          <h2>
            Meaningful signal.
            <br />
            Fewer assumptions.
          </h2>
          <p>
            LASSO learns from observed values and predicts missing numerical cells using a sparse
            set of other features. Categorical values follow a separately labelled strategy.
          </p>
        </div>
      </section>
      <div className="about-grid">
        {[
          {
            title: "01 · Understand your dataset",
            text: "Upload CSV or Excel. Review missing values, duplicates, constants, types, identifiers, and your feature-to-observation ratio.",
          },
          {
            title: "02 · Prepare predictors carefully",
            text: "Training pipelines use median imputation, sparse-compatible scaling, and bounded one-hot encoding. Original rows and columns are retained.",
          },
          {
            title: "03 · Learn with L1 regularisation",
            text: "LASSO minimises squared error with an L1 coefficient penalty. Alpha controls shrinkage. Pipeline-level cross-validation chooses alpha without preprocessing leakage.",
          },
          {
            title: "04 · Validate on known values",
            text: "Artificially mask observed targets, train without them, then measure MAE, RMSE, and R² when meaningful. These metrics cannot measure true missing-cell accuracy.",
          },
          {
            title: "05 · Report every limitation",
            text: "Entirely missing columns, unsuitable targets, failures, and insufficient observations are unresolved—not fabricated. Convergence warnings remain visible.",
          },
          {
            title: "06 · Export the complete dataset",
            text: "Download Excel with a Processing Summary, cleaned CSV, and a PDF report. Original observed values, rows, column names, and order are preserved.",
          },
        ].map((x) => (
          <section key={x.title}>
            <h3>{x.title}</h3>
            <p>{x.text}</p>
          </section>
        ))}
      </div>
      <section className="science-stack">
        <h2>A genuine Python ML stack</h2>
        <div>
          {[
            "Python / FastAPI",
            "scikit-learn / LASSO",
            "pandas / NumPy",
            "SciPy sparse",
            "OpenPyXL",
            "React / TypeScript",
          ].map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
        <p>
          Python runs independently of this website. Source, environment configuration, tests, and
          API documentation are included in the backend directory. For hosted use, deploy it to an
          HTTPS Python host.
        </p>
        <Button onClick={showConnection}>
          Connect Python server
          <ArrowUpRight />
        </Button>
      </section>
    </>
  );
}
