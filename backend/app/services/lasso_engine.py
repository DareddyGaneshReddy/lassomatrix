import warnings
import numpy as np
import pandas as pd
from scipy import sparse
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.compose import ColumnTransformer
from sklearn.exceptions import ConvergenceWarning
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Lasso
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GridSearchCV, KFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from app.config import MAX_FEATURES
from app.services.profiling import kind


class FeatureBudget(BaseEstimator, TransformerMixin):
    def fit(self, X, y=None):
        if X.shape[1] > MAX_FEATURES:
            raise ValueError(f'Encoded feature limit ({MAX_FEATURES}) exceeded')
        return self

    def transform(self, X):
        return sparse.csc_matrix(X)


def pipeline_for(X, cfg):
    numerical = [c for c in X if kind(X[c]) == 'numerical']
    categorical = [c for c in X if kind(X[c]) == 'categorical']
    # Entirely missing features can disappear in a training fold without target leakage.
    transforms = []
    if numerical:
        transforms.append(('numeric', Pipeline([
            ('impute', SimpleImputer(strategy='median', keep_empty_features=True)),
            ('scale', StandardScaler(with_mean=False))]), numerical))
    if categorical:
        transforms.append(('category', Pipeline([
            ('impute', SimpleImputer(strategy='most_frequent', keep_empty_features=True)),
            ('encode', OneHotEncoder(handle_unknown='ignore', max_categories=32, sparse_output=True))]), categorical))
    return Pipeline([
        ('preprocess', ColumnTransformer(transforms, sparse_threshold=1)),
        ('budget', FeatureBudget()),
        ('model', Lasso(alpha=cfg.alpha, max_iter=cfg.max_iter, tol=cfg.tolerance, selection='cyclic'))])


def fit_model(X, y, cfg):
    model = pipeline_for(X, cfg)
    folds = min(cfg.folds, len(y))
    adjusted = folds != cfg.folds
    if cfg.auto_alpha:
        if folds < 2:
            raise ValueError('At least two observations are required for cross-validation')
        # LassoCV preprocesses once before its inner folds: use an equivalent alpha search
        # over the complete pipeline instead, so each fold fits its own preprocessing.
        model = GridSearchCV(model, {'model__alpha': np.logspace(-4, 2, 12)},
                             cv=KFold(folds, shuffle=True, random_state=42),
                             scoring='neg_mean_squared_error', n_jobs=1, error_score='raise')
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter('always', ConvergenceWarning)
        model.fit(X, y)
    converged = not any(issubclass(w.category, ConvergenceWarning) for w in caught)
    fitted = model.best_estimator_ if cfg.auto_alpha else model
    return fitted, converged, adjusted


def run_imputation(original, cfg, update):
    source = original.copy(deep=True)
    output = original.copy(deep=True)
    results = []
    messages = ['Original observations, rows and column order are preserved.',
                'Validation measures masked observed values, not the unknown true values of missing cells.']
    update('Data preprocessing', 15, 'Predictors inspected; identifiers and date fields excluded.')
    targets = [c for c in source if source[c].isna().any()]
    predictor_candidates = [c for c in source if kind(source[c]) in ['numerical', 'categorical']
                            and source[c].nunique(dropna=True) > 1]
    for idx, target in enumerate(targets):
        s = source[target]
        mask = s.isna()
        missing = int(mask.sum())
        category = kind(s)
        record = dict(column=str(target), kind=category, missing_before=missing, imputed=0,
                      missing_after=missing, selected_features=0, alpha=None, mae=None, rmse=None,
                      r2=None, validation_samples=0, converged=None, status='unresolved', reason='', features=[])
        update('Feature selection', 20 + int(65 * idx / max(len(targets), 1)), f'Inspecting target {target}', results)
        try:
            if missing == len(s):
                raise ValueError('Entirely missing column: no observed target values; no values invented.')
            if category == 'categorical':
                if cfg.categorical == 'leave':
                    raise ValueError('Categorical values left missing by configuration.')
                value = s.mode().iloc[0] if cfg.categorical == 'most_frequent' else cfg.category_value
                output.loc[mask, target] = value
                record.update(imputed=missing, missing_after=0, status='completed', reason='Categorical ' + cfg.categorical + ' (not LASSO).')
            elif category != 'numerical':
                raise ValueError('Identifier/date column excluded; requires a domain-specific strategy.')
            else:
                predictors = [c for c in predictor_candidates if c != target]
                if not predictors:
                    raise ValueError('No usable non-target predictors.')
                observed = s.notna() & np.isfinite(pd.to_numeric(s, errors='coerce'))
                X = source.loc[:, predictors].copy()
                for c in X:
                    if kind(X[c]) == 'numerical':
                        X[c] = X[c].replace([np.inf, -np.inf], np.nan)
                    else:
                        X[c] = X[c].map(lambda v: str(v) if pd.notna(v) else np.nan)
                X_train, y_train = X.loc[observed], s.loc[observed].astype(float)
                if len(y_train) < 5:
                    raise ValueError('Insufficient finite observed targets: at least 5 required.')
                update('Model validation', 23 + int(65 * idx / max(len(targets), 1)), f'Masking observed values for {target}', results)
                n_validation = max(1, int(np.ceil(len(y_train) * cfg.validation_pct / 100)))
                if len(y_train) - n_validation >= 4:
                    train_ids, valid_ids = train_test_split(np.arange(len(y_train)), test_size=n_validation, random_state=42)
                    validation_model, validation_converged, _ = fit_model(X_train.iloc[train_ids], y_train.iloc[train_ids], cfg)
                    predictions = validation_model.predict(X_train.iloc[valid_ids])
                    truth = y_train.iloc[valid_ids]
                    record.update(mae=float(mean_absolute_error(truth, predictions)),
                                  rmse=float(np.sqrt(mean_squared_error(truth, predictions))),
                                  r2=float(r2_score(truth, predictions)) if len(truth) > 1 and truth.nunique() > 1 else None,
                                  validation_samples=len(valid_ids))
                    if not validation_converged:
                        messages.append(f'{target}: validation convergence warning; metrics may be unreliable.')
                else:
                    messages.append(f'{target}: too few samples for reliable held-out validation.')
                update('LASSO model training', 25 + int(65 * idx / max(len(targets), 1)), f'Fitting final model for {target}', results)
                fitted, converged, adjusted = fit_model(X_train, y_train, cfg)
                update('Missing-value prediction', 28 + int(65 * idx / max(len(targets), 1)), f'Predicting missing target cells for {target}', results)
                predicted = fitted.predict(X.loc[mask])
                if not np.isfinite(predicted).all():
                    raise ValueError('Model returned nonfinite predictions.')
                # Converting integer-valued columns to float allows continuous regression predictions.
                output[target] = output[target].astype(float)
                output.loc[mask, target] = predicted
                coefficients = fitted.named_steps['model'].coef_
                names = fitted.named_steps['preprocess'].get_feature_names_out()
                chosen = np.flatnonzero(np.abs(coefficients) > cfg.feature_threshold)
                record.update(imputed=missing, missing_after=0, selected_features=int(len(chosen)),
                              alpha=float(fitted.named_steps['model'].alpha), converged=converged,
                              status='completed' if converged else 'warning',
                              reason='LASSO numerical imputation.' if converged else 'LASSO fitted with convergence warnings.',
                              features=[dict(name=str(names[i]), coefficient=float(coefficients[i])) for i in chosen[:100]])
                if adjusted:
                    messages.append(f'{target}: folds adjusted to available observations.')
                if not converged:
                    messages.append(f'{target}: convergence warning; review alpha or increase iterations.')
        except Exception as exc:
            record['reason'] = str(exc)
        results.append(record)
    update('Dataset reconstruction', 90, 'Verifying observed values and dataset structure.', results)
    observed_cells = source.notna()
    if not output.where(observed_cells).equals(source.where(observed_cells)):
        # pandas equals can fail only on changed dtypes: compare values, not dtype.
        for c in source:
            if not np.array_equal(output.loc[source[c].notna(), c].to_numpy(), source.loc[source[c].notna(), c].to_numpy()):
                raise ValueError('Observed-value preservation check failed')
    missing_before = int(source.isna().sum().sum())
    missing_after = int(output.isna().sum().sum())
    return output, dict(rows=len(source), columns=len(source.columns), missing_before=missing_before,
                       imputed=missing_before - missing_after, missing_after=missing_after,
                       numerical_imputed=sum(r['imputed'] for r in results if r['kind'] == 'numerical'),
                       categorical_imputed=sum(r['imputed'] for r in results if r['kind'] == 'categorical'),
                       unresolved=sum(r['status'] == 'unresolved' for r in results),
                       columns_processed=len(results), column_results=results, warnings=messages,
                       parameters=cfg.model_dump(), operations=['Median numerical predictor imputation',
                       'StandardScaler (sparse-compatible)', 'Categorical mode and bounded one-hot encoding',
                       'Identifiers, dates and constant predictors excluded', 'No rows or columns deleted'])
