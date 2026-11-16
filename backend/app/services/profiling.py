import re
import numpy as np
import pandas as pd


def kind(series):
    name = str(series.name).lower()
    observed = series.dropna()
    if re.search(r'(^id$|(^|_)id$|uuid|identifier|^index$)', name):
        return 'identifier'
    if pd.api.types.is_datetime64_any_dtype(series):
        return 'date'
    if pd.api.types.is_numeric_dtype(series) and not pd.api.types.is_bool_dtype(series):
        return 'numerical'
    if len(observed) and observed.astype(str).str.match(r'^\d{4}[-/]\d{1,2}[-/]\d{1,2}').mean() > .9:
        return 'date'
    return 'categorical'


def profile(df):
    rows, cols = df.shape
    columns = []
    for name in df.columns:
        s = df[name]
        missing = int(s.isna().sum())
        unique = int(s.nunique(dropna=True))
        category = kind(s)
        nonmissing = s.dropna()
        dominant = float(nonmissing.value_counts(normalize=True).iloc[0]) if len(nonmissing) else 0
        infinite = int(np.isinf(s.to_numpy(dtype=float, na_value=np.nan)).sum()) if category == 'numerical' else 0
        columns.append(dict(name=str(name), dtype=str(s.dtype), kind=category, total=rows,
                            missing=missing, missing_pct=round(missing / rows * 100, 2), unique=unique,
                            constant=unique <= 1, near_constant=dominant >= .99,
                            infinite=infinite,
                            action=('Unresolved: entirely missing' if missing == rows else
                                    'Exclude from predictors' if category in ['identifier', 'date'] or unique <= 1 else
                                    'LASSO imputation' if missing and category == 'numerical' else
                                    'Categorical imputation' if missing else 'Keep unchanged')))
    missing = int(df.isna().sum().sum())
    return dict(rows=rows, columns=cols, numerical=sum(c['kind'] == 'numerical' for c in columns),
                categorical=sum(c['kind'] == 'categorical' for c in columns), dates=sum(c['kind'] == 'date' for c in columns),
                identifiers=sum(c['kind'] == 'identifier' for c in columns), missing=missing,
                missing_pct=round(missing / (rows * cols) * 100, 2), duplicates=int(df.duplicated().sum()),
                constants=sum(c['constant'] for c in columns), near_constants=sum(c['near_constant'] for c in columns),
                infinite=sum(c['infinite'] for c in columns), ratio=round(cols / rows, 2),
                memory_bytes=int(df.memory_usage(deep=True).sum()), column_profiles=columns,
                missingness=df.iloc[:60, :80].isna().astype(int).values.tolist())


def json_records(df):
    # JSON-safe scalar values; infinities are displayed as strings, never silently imputed.
    safe = df.astype(object).where(df.notna(), None)
    for col in safe.columns:
        safe[col] = safe[col].map(lambda v: v.isoformat() if isinstance(v, (pd.Timestamp,)) else
                                str(v) if isinstance(v, float) and not np.isfinite(v) else v)
    return safe.to_dict(orient='records')
