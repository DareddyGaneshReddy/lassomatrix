import io
import json
from datetime import datetime, timezone
import pandas as pd
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from xml.sax.saxutils import escape


def export_files(df, result, directory):
    directory.mkdir(parents=True, exist_ok=True)
    result['processed_at'] = datetime.now(timezone.utc).isoformat()
    df.to_csv(directory / 'cleaned.csv', index=False)
    rows = [['Processing date', result['processed_at']], ['Rows', result['rows']], ['Columns', result['columns']],
            ['Missing before', result['missing_before']], ['Imputed', result['imputed']], ['Remaining missing', result['missing_after']],
            ['Parameters', json.dumps(result['parameters'])], ['Preprocessing', '; '.join(result['operations'])],
            ['Warnings', '; '.join(result['warnings'])]]
    with pd.ExcelWriter(directory / 'cleaned.xlsx', engine='openpyxl') as writer:
        df.to_excel(writer, sheet_name='Cleaned Dataset', index=False)
        pd.DataFrame(rows, columns=['Metric', 'Value']).to_excel(writer, sheet_name='Processing Summary', index=False)
        pd.DataFrame([{k: v for k, v in r.items() if k != 'features'} for r in result['column_results']]).to_excel(
            writer, sheet_name='Processing Summary', index=False, startrow=len(rows) + 3)
        # Prevent spreadsheet formula injection for string cell values while preserving their contents.
        for worksheet in writer.book.worksheets:
            for row in worksheet:
                for cell in row:
                    if cell.data_type == 'f':
                        cell.data_type = 's'
    styles = getSampleStyleSheet()
    document = SimpleDocTemplate(str(directory / 'report.pdf'))
    story = [Paragraph('LASSO MATRIX — Processing Report', styles['Title']), Spacer(1, 12)]
    for key, value in rows:
        story.append(Paragraph(escape(f'{key}: {value}'), styles['BodyText']))
        story.append(Spacer(1, 6))
    for r in result['column_results']:
        story.append(Spacer(1, 10))
        story.append(Paragraph(escape(f"{r['column']}: {r['status']} — {r['reason']}"), styles['Heading3']))
        story.append(Paragraph(escape(f"Imputed {r['imputed']} / {r['missing_before']}; alpha {r['alpha']}; selected features {r['selected_features']}; masked MAE {r['mae']}; masked RMSE {r['rmse']}; validation samples {r['validation_samples']}"), styles['BodyText']))
    document.build(story)
    return result
