import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from app.main import app, ModelConfig
from app.services.lasso_engine import run_imputation
from app.services.profiling import profile
from app.services.export_engine import export_files
import uuid
import time


def run(df, **kwargs):
    return run_imputation(df, ModelConfig(auto_alpha=False, **kwargs), lambda *a: None)


def test_real_lasso_preserves_observations_and_dimensions():
    rng = np.random.default_rng(42)
    x = rng.normal(size=100)
    y = 4 * x + rng.normal(scale=.05, size=100)
    y[::7] = np.nan
    df = pd.DataFrame({'patient_id': np.arange(100), 'x': x, 'target': y, 'group': ['a', 'b'] * 50})
    output, result = run(df)
    assert output.shape == (100, 4)
    assert list(output.columns) == list(df.columns)
    np.testing.assert_array_equal(output.loc[df.target.notna(), 'target'], df.loc[df.target.notna(), 'target'])
    np.testing.assert_array_equal(output.patient_id, df.patient_id)
    assert result['numerical_imputed'] == 15
    target = result['column_results'][0]
    assert target['rmse'] < .2
    assert target['selected_features'] > 0
    assert all('patient_id' not in f['name'] for f in target['features'])


def test_all_missing_no_values_invented():
    df = pd.DataFrame({'x': range(10), 'empty': [np.nan] * 10})
    output, result = run(df)
    assert output['empty'].isna().sum() == 10
    assert result['unresolved'] == 1


def test_categorical_imputation_is_separate():
    df = pd.DataFrame({'x': range(10), 'category': ['a', 'a', None, 'b', 'a'] * 2})
    output, result = run(df)
    assert output.category.iloc[2] == 'a'
    assert result['categorical_imputed'] == 2
    assert result['numerical_imputed'] == 0
    assert 'not LASSO' in result['column_results'][0]['reason']


def test_duplicates_constants_and_no_missing():
    df = pd.DataFrame({'x': [1, 1, 2], 'constant': [8, 8, 8]})
    p = profile(df)
    assert p['duplicates'] == 1
    assert p['constants'] == 1
    output, result = run(df)
    pd.testing.assert_frame_equal(output, df)
    assert result['imputed'] == 0


def test_insufficient_samples_are_unresolved():
    output, result = run(pd.DataFrame({'x': range(5), 'y': [1, 2, None, None, None]}))
    assert result['unresolved'] == 1
    assert output.y.isna().sum() == 3
    assert 'Insufficient' in result['column_results'][0]['reason']


@pytest.mark.parametrize('rows,columns', [(100,5000),(500,10000)])
def test_high_dimensional_actual_lasso(rows, columns):
    rng = np.random.default_rng(2)
    X = rng.normal(size=(rows, columns))
    X[:, -1] = X[:, 0] * 3 + X[:, 1] * 2
    X[::10, -1] = np.nan
    df = pd.DataFrame(X, columns=[f'feature_{i}' for i in range(columns)])
    output, result = run(df)
    assert output.shape == (rows, columns)
    assert result['imputed'] == rows // 10
    assert result['column_results'][0]['rmse'] < .2


def test_exports_preserve_structure_and_summary(tmp_path):
    df = pd.DataFrame({'x': range(20), 'y': [float(i)*2 if i%4 else np.nan for i in range(20)], 'label': ['=1+1']*20})
    output, result = run(df)
    export_files(output, result, tmp_path)
    workbook = pd.ExcelFile(tmp_path/'cleaned.xlsx')
    assert 'Processing Summary' in workbook.sheet_names
    recovered = pd.read_excel(workbook, sheet_name='Cleaned Dataset')
    assert list(recovered.columns) == ['x','y','label']
    assert len(recovered) == 20
    assert recovered.label.iloc[0] == '=1+1'
    assert (tmp_path/'report.pdf').read_bytes().startswith(b'%PDF')


def test_full_api_and_session_isolation():
    headers = {'X-Session-ID': str(uuid.uuid4())}
    other = {'X-Session-ID': str(uuid.uuid4())}
    df = pd.DataFrame({'x': range(30), 'target': [i*2 if i%5 else np.nan for i in range(30)]})
    with TestClient(app) as client:
        uploaded = client.post('/api/datasets/upload', headers=headers, files={'file': ('data.csv', df.to_csv(index=False), 'text/csv')})
        assert uploaded.status_code == 201
        data = uploaded.json()
        assert data['profile']['missing'] == 6
        assert client.get(f"/api/datasets/{data['id']}/profile", headers=other).status_code == 404
        started = client.post('/api/jobs', headers=headers, json={'dataset_id':data['id'],'config':{'auto_alpha':True,'folds':5}})
        assert started.status_code == 202
        job_id = started.json()['id']
        for _ in range(200):
            status = client.get(f'/api/jobs/{job_id}', headers=headers).json()
            if status['status'] in ['completed','failed']:
                break
            time.sleep(.03)
        assert status['status'] == 'completed', status
        result = client.get(f'/api/jobs/{job_id}/results', headers=headers).json()
        assert result['imputed'] == 6
        assert client.get(f'/api/jobs/{job_id}/download?format=csv', headers=headers).status_code == 200
        assert client.get(f'/api/jobs/{job_id}/download', headers=other).status_code == 404
        assert client.get(f'/api/jobs/{job_id}/report', headers=headers).content.startswith(b'%PDF')


def test_invalid_configuration_rejected():
    with TestClient(app) as client:
        response = client.post('/api/jobs', headers={'X-Session-ID':str(uuid.uuid4())}, json={'dataset_id':'missing','config':{'folds':1}})
        assert response.status_code == 422
