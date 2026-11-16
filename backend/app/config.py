import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()
DATA_DIR = Path(os.getenv('LASSO_DATA_DIR', './data')).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)
MAX_UPLOAD = int(os.getenv('LASSO_MAX_UPLOAD_MB', '50')) * 1024 * 1024
RETENTION_SECONDS = int(os.getenv('LASSO_RETENTION_HOURS', '24')) * 3600
MAX_CELLS = int(os.getenv('LASSO_MAX_CELLS', '6000000'))
MAX_FEATURES = int(os.getenv('LASSO_MAX_ENCODED_FEATURES', '20000'))
MAX_JOBS = int(os.getenv('LASSO_MAX_PENDING_JOBS', '8'))
ORIGINS = [x.strip() for x in os.getenv('LASSO_CORS_ORIGINS', 'http://localhost:8080').split(',')]
