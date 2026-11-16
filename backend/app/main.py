import asyncio
import hashlib
import logging
import threading
import time
import uuid
from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Literal
import shutil
import pandas as pd
from fastapi import FastAPI, File, UploadFile, Depends, Header, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
from app.config import DATA_DIR, MAX_UPLOAD, RETENTION_SECONDS, MAX_CELLS, MAX_JOBS, ORIGINS
from app.services.profiling import profile, json_records
from app.services.lasso_engine import run_imputation
from app.services.export_engine import export_files

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger('lasso_matrix')
lock = threading.RLock()
datasets = {}
jobs = {}
executor = ThreadPoolExecutor(max_workers=1)


def cleanup():
    cutoff = time.time() - RETENTION_SECONDS
    with lock:
        active = {j['dataset_id'] for j in jobs.values() if j['status'] in ['queued', 'processing']}
        for key, record in list(datasets.items()):
            if record['created'] < cutoff and key not in active:
                datasets.pop(key)
                shutil.rmtree(DATA_DIR / key, ignore_errors=True)
        for key, record in list(jobs.items()):
            if record['created'] < cutoff and record['status'] not in ['queued', 'processing']:
                jobs.pop(key)
                shutil.rmtree(DATA_DIR / key, ignore_errors=True)
        for directory in DATA_DIR.iterdir():
            if directory.is_dir() and directory.name not in datasets and directory.name not in jobs and directory.stat().st_mtime < cutoff:
                shutil.rmtree(directory, ignore_errors=True)


async def cleanup_loop():
    while True:
        await asyncio.sleep(60)
        cleanup()


@asynccontextmanager
async def lifespan(app):
    cleanup()
    task = asyncio.create_task(cleanup_loop())
    yield
    task.cancel()


app = FastAPI(title='LASSO MATRIX Python API', version='1.0.0', lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=['GET', 'POST'],
                   allow_headers=['Content-Type', 'X-Session-ID'])


@app.exception_handler(HTTPException)
async def errors(request, exc):
    return JSONResponse(status_code=exc.status_code, content={'error': {'message': str(exc.detail)}})


@app.exception_handler(RequestValidationError)
async def validation_errors(request, exc):
    return JSONResponse(status_code=422, content={'error': {'message': 'Invalid request configuration',
                        'details': [{'location': list(e['loc']), 'message': e['msg']} for e in exc.errors()]}})


def session(x_session_id: str = Header(...)):
    try:
        uuid.UUID(x_session_id)
    except ValueError:
        raise HTTPException(400, 'Invalid session identifier')
    # Random bearer capability: unauthenticated educational service, not account-based auth.
    return hashlib.sha256(x_session_id.encode()).hexdigest()


def owned(store, key, owner):
    with lock:
        item = store.get(key)
        if not item or item['owner'] != owner:
            raise HTTPException(404, 'Not found or session expired')
        return item


class ModelConfig(BaseModel):
    alpha: float = Field(default=.01, gt=0, le=1000)
    auto_alpha: bool = True
    folds: int = Field(default=5, ge=2, le=10)
    max_iter: int = Field(default=5000, ge=100, le=50000)
    tolerance: float = Field(default=.0001, ge=.0000001, le=.1)
    validation_pct: int = Field(default=20, ge=5, le=40)
    feature_threshold: float = Field(default=.000001, ge=0, le=1)
    categorical: Literal['most_frequent', 'constant', 'leave'] = 'most_frequent'
    category_value: str = Field(default='Missing', min_length=1, max_length=100)


class JobRequest(BaseModel):
    dataset_id: str
    config: ModelConfig = Field(default_factory=ModelConfig)


@app.get('/api/health')
def health():
    return {'status': 'ok', 'engine': 'scikit-learn LASSO', 'retention_hours': RETENTION_SECONDS / 3600,
            'max_upload_mb': MAX_UPLOAD / 1024 / 1024}


@app.post('/api/datasets/upload', status_code=201)
async def upload(file: UploadFile = File(...), owner: str = Depends(session)):
    extension = Path(file.filename or '').suffix.lower()
    if extension not in ['.csv', '.xlsx', '.xls']:
        raise HTTPException(415, 'Only CSV, XLSX and XLS files are supported')
    identifier = str(uuid.uuid4())
    directory = DATA_DIR / identifier
    directory.mkdir()
    path = directory / ('original' + extension)
    try:
        size = 0
        with path.open('wb') as handle:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_UPLOAD:
                    raise HTTPException(413, 'Upload exceeds configured file size limit')
                handle.write(chunk)
        if not size:
            raise HTTPException(400, 'Empty file')
        def inspect_file():
            with path.open('rb') as handle:
                magic = handle.read(8)
            if extension == '.xlsx' and not magic.startswith(b'PK'):
                raise ValueError('Invalid XLSX file contents')
            if extension == '.xls' and not magic.startswith(bytes.fromhex('D0CF11E0A1B11AE1')):
                raise ValueError('Invalid XLS file contents')
            if extension == '.csv':
                df = pd.read_csv(path, nrows=MAX_CELLS + 1)
            else:
                # Guard against oversized ZIP payloads before openpyxl decompresses them.
                if extension == '.xlsx':
                    import zipfile
                    with zipfile.ZipFile(path) as archive:
                        if sum(info.file_size for info in archive.infolist()) > 300 * 1024 * 1024:
                            raise ValueError('Excel decompressed size limit exceeded')
                df = pd.read_excel(path, engine='openpyxl' if extension == '.xlsx' else 'xlrd')
            if df.empty or len(df.columns) == 0:
                raise ValueError('Dataset must contain rows and named columns')
            if df.size > MAX_CELLS:
                raise ValueError(f'Dataset exceeds {MAX_CELLS:,} cells')
            df.columns = [str(c) for c in df.columns]
            if not df.columns.is_unique:
                raise ValueError('Duplicate column names are not supported')
            return df, profile(df)
        df, summary = await asyncio.to_thread(inspect_file)
        with lock:
            datasets[identifier] = dict(owner=owner, created=time.time(), df=df, profile=summary,
                                        name=Path(file.filename or 'dataset').name, size=size)
        return {'id': identifier, 'name': Path(file.filename or 'dataset').name, 'size': size, 'profile': summary}
    except HTTPException:
        shutil.rmtree(directory, ignore_errors=True)
        raise
    except Exception as exc:
        shutil.rmtree(directory, ignore_errors=True)
        raise HTTPException(422, f'Dataset could not be parsed: {exc}')
    finally:
        await file.close()


@app.get('/api/datasets/{dataset_id}/profile')
def dataset_profile(dataset_id: str, owner: str = Depends(session)):
    return owned(datasets, dataset_id, owner)['profile']


@app.get('/api/datasets/{dataset_id}/preview')
def preview(dataset_id: str, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100), owner: str = Depends(session)):
    df = owned(datasets, dataset_id, owner)['df']
    return {'rows': json_records(df.iloc[(page-1)*page_size:page*page_size, :100]),
            'columns': list(df.columns[:100]), 'total': len(df), 'page': page,
            'notice': 'Preview limited to the first 100 columns; exports preserve all columns.'}


def execute_job(identifier, dataset, cfg):
    def update(stage, progress, message, results=None):
        with lock:
            job = jobs[identifier]
            previous = job['stage']
            if previous != stage and previous != 'Queued' and previous not in job['completed_stages']:
                job['completed_stages'].append(previous)
            job.update(status='processing', stage=stage, progress=progress)
            job['logs'].append({'time': time.time(), 'message': message})
            if results is not None:
                job['columns_processed'] = len(results)
                job['values_imputed'] = sum(r['imputed'] for r in results)
    try:
        update('Upload validation', 3, 'Validated uploaded data.')
        update('Dataset profiling', 8, 'Loaded complete dataset profile.')
        output, result = run_imputation(dataset['df'], cfg, update)
        update('Excel export', 95, 'Writing CSV, Excel and PDF report.')
        result = export_files(output, result, DATA_DIR / identifier)
        with lock:
            jobs[identifier]['completed_stages'].append('Excel export')
            jobs[identifier].update(status='completed', stage='Completed', progress=100, results=result,
                                    columns_processed=result['columns_processed'], values_imputed=result['imputed'])
            jobs[identifier]['logs'].append({'time': time.time(), 'message': 'Exports ready. Unresolved columns are recorded in the report.'})
    except Exception as exc:
        logger.error('Job %s failed (%s)', identifier, type(exc).__name__)
        with lock:
            jobs[identifier].update(status='failed', error=str(exc), stage='Failed')


@app.post('/api/jobs', status_code=202)
def start_job(body: JobRequest, owner: str = Depends(session)):
    dataset = owned(datasets, body.dataset_id, owner)
    with lock:
        if sum(j['status'] in ['queued', 'processing'] for j in jobs.values()) >= MAX_JOBS:
            raise HTTPException(429, 'Processing queue is full. Try again later.')
        identifier = str(uuid.uuid4())
        jobs[identifier] = dict(id=identifier, owner=owner, dataset_id=body.dataset_id, name=dataset['name'],
                               created=time.time(), status='queued', stage='Queued', progress=0,
                               logs=[], completed_stages=[], columns_processed=0, values_imputed=0)
    executor.submit(execute_job, identifier, dataset, body.config)
    return {'id': identifier}


@app.get('/api/jobs')
def job_history(owner: str = Depends(session)):
    with lock:
        return [{k: v for k, v in j.items() if k not in ['owner', 'logs']} for j in jobs.values() if j['owner'] == owner]


@app.get('/api/jobs/{job_id}')
def job_status(job_id: str, owner: str = Depends(session)):
    item = owned(jobs, job_id, owner)
    with lock:
        return {k: v for k, v in item.items() if k not in ['owner', 'results']}


@app.get('/api/jobs/{job_id}/results')
def job_results(job_id: str, owner: str = Depends(session)):
    job = owned(jobs, job_id, owner)
    if job['status'] != 'completed':
        raise HTTPException(409, 'Job is not complete')
    return job['results']


@app.get('/api/jobs/{job_id}/download')
def download(job_id: str, format: Literal['xlsx', 'csv'] = 'xlsx', owner: str = Depends(session)):
    job_results(job_id, owner)
    return FileResponse(DATA_DIR / job_id / ('cleaned.' + format), filename='lasso-matrix-cleaned.' + format,
                        media_type='text/csv' if format == 'csv' else 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')


@app.get('/api/jobs/{job_id}/report')
def report(job_id: str, owner: str = Depends(session)):
    job_results(job_id, owner)
    return FileResponse(DATA_DIR / job_id / 'report.pdf', filename='lasso-matrix-report.pdf', media_type='application/pdf')
