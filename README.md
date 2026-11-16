# LASSO MATRIX

Intelligent Imputation for High-Dimensional Data.

React 19 / TypeScript / TanStack Start research workspace with an **independent Python FastAPI ML service**. The hosted website does not execute Python. All profiling, regression, predictions, validation metrics, job progress, and exports come from the Python service. No fabricated results.

## Run separately

Frontend:

```sh
bun install
bun run dev
```

Python 3.11+:

```sh
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Windows activation: `.venv\Scripts\activate`. Open **Server settings**, enter `http://localhost:8000`, and choose **Test & connect**. Alternatively configure the public `VITE_PYTHON_API_URL` environment variable. Never put secrets in browser configuration.

## Hosted deployment required

Deploy `backend/` on a Python-capable host with `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Expose it over HTTPS and set `LASSO_CORS_ORIGINS` to exact website origins, comma-separated. Enter its address in Server settings. Publishing the website **does not deploy Python**.

This is a single-process academic/research service: jobs and metadata are in memory and files are ephemeral. Restart loses metadata. Run **one worker**. Before multi-user production use, add account authentication, a durable queue, durable encrypted storage, gateway rate limits, reverse-proxy request-body limits, isolated workers with CPU/memory budgets, and operational monitoring. Random session UUIDs are bearer capabilities, not authenticated accounts. Python is independent; Lovable Cloud is not needed by this architecture.

## Methodology and limits

- Numerical targets use genuine scikit-learn LASSO with median predictor imputation, sparse-compatible StandardScaler, categorical predictor mode, and bounded one-hot encoding.
- Automatic alpha search uses `GridSearchCV` over the full pipeline instead of `LassoCV` following global preprocessing: each fold learns transformations independently, avoiding leakage. Twelve alpha candidates from 0.0001 to 100. Fixed alpha is available.
- Masked validation withholds known target values before training. MAE/RMSE/R² describe held-out prediction, not true missing-value accuracy. Folds adapt to sample size; at least five finite observed targets required.
- Predictors always come from the original dataset, not previously imputed values. Iterative imputation is intentionally not supported.
- Categorical targets use a separately labelled mode, constant, or unresolved strategy. Date/identifier targets remain unresolved. Entirely missing columns are never invented.
- Observed values, rows, column names/order are retained. Duplicate rows are detected, not removed. Constant predictors are excluded but their original columns retained. Near-constants reported, not deleted.
- Infinite predictors become missing only in model input; original infinite cells are preserved. Inconsistent numeric strings remain categorical rather than silently coerced. Type/identifier detection is heuristic and should be reviewed.
- Defaults: 50 MB upload, 6 million cells, 20,000 encoded features, 32 categories per predictor, eight queued jobs, one worker, 24-hour retention. Cleanup runs each minute except active jobs. XLSX decompressed ZIP size bounded to 300 MB; deployment-level resource limits still required.
- Files are private to the random browser-tab session via `X-Session-ID`; never public file URLs. Server address saved locally; capability in sessionStorage; dataset cells never stored in browser storage.
- Excel formula-like strings are explicitly written as strings. CSV retains original contents, so spreadsheet software can interpret formula-like strings; import untrusted CSV as text.
- Previews show first 100 columns with paginated rows. Missingness matrix shows first 60 rows × 80 columns. Charts show bounded subsets; exports retain everything.
- Parser-inferred values are preserved, not source formatting. First Excel worksheet only; formulas, formatting, and extra sheets are not preserved. pandas may normalise duplicate source headers.
- Results can be reopened from session job history after reload; original dataset selection is not automatically restored. All session records expire.

## Tests

```sh
bunx vitest run src/test/matrix-rules.test.ts src/test/app-routing.test.tsx
cd backend
PYTHONPATH=. pytest -q tests
```

Actual ML tests include 100 × 5,000 and 500 × 10,000 synthetic datasets, mixed columns, numerical/categorical missingness, duplicates, constants, all-missing targets, small samples, no missing cells, observed-value preservation, exports, full API flow, private access, and invalid settings.

## API documentation

Interactive docs at `/docs`, schema at `/openapi.json` on the Python host. Dataset/job endpoints require UUID `X-Session-ID`. Health is public. Errors: `{"error":{"message":"..."}}`.

| Endpoint | Purpose |
| --- | --- |
| GET /api/health | Status, upload limit, retention |
| POST /api/datasets/upload | Multipart `file`, profile returned |
| GET /api/datasets/{id}/profile | Complete profile |
| GET /api/datasets/{id}/preview?page=1&page_size=20 | Paginated preview |
| POST /api/jobs | `{dataset_id, config}` starts real background job |
| GET /api/jobs | Session history |
| GET /api/jobs/{id} | Actual stage, progress, logs, counts, errors |
| GET /api/jobs/{id}/results | Results after confirmed completion |
| GET /api/jobs/{id}/download?format=xlsx | Excel or CSV (`format=csv`) |
| GET /api/jobs/{id}/report | PDF report |

Defaults: automatic alpha, five folds, 5,000 iterations, tolerance 0.0001, 20% validation, coefficient threshold 0.000001, categorical mode. Full schema and bounds in API docs. Excel includes `Processing Summary` with date, dimensions, operations, model settings, warnings, imputation counts, validation metrics, and unresolved reasons.
