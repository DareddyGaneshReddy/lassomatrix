import Papa from "papaparse";
import * as XLSX from "xlsx";
import type { Results } from "@/services/matrix-api";
import type { Cell } from "./types";

const out = (v: Cell) => (v === null ? "" : typeof v === "number" && !Number.isFinite(v) ? String(v) : v);

export function toCsv(columns: string[], rows: Cell[][]) {
  return Papa.unparse({ fields: columns, data: rows.map((r) => r.map(out)) });
}

export function toXlsx(columns: string[], rows: Cell[][], results: Results) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([columns, ...rows.map((r) => r.map(out))]), "Cleaned data");
  const summary = [
    ["Column", "Type", "Missing before", "Imputed", "Missing after", "Alpha", "MAE", "RMSE", "R²", "Selected features", "Status", "Notes"],
    ...results.column_results.map((c) => [c.column, c.kind, c.missing_before, c.imputed, c.missing_after, c.alpha ?? "", c.mae ?? "", c.rmse ?? "", c.r2 ?? "", c.selected_features, c.status, c.reason]),
    [],
    ["Warnings"], ...results.warnings.map((w) => [w]),
  ];
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(summary), "Processing Summary");
  return new Blob([XLSX.write(book, { type: "array", bookType: "xlsx" })], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export async function toPdf(name: string, results: Results) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  let y = 18;
  const line = (t: string, size = 10) => {
    doc.setFontSize(size);
    for (const part of doc.splitTextToSize(t, 180) as string[]) {
      if (y > 280) { doc.addPage(); y = 18; }
      doc.text(part, 15, y);
      y += size * 0.5 + 1.5;
    }
  };
  line("LASSO MATRIX — Imputation report", 16);
  line(`Dataset: ${name} · Processed ${new Date(results.processed_at).toLocaleString()}`);
  line(`${results.rows} rows × ${results.columns} columns · ${results.missing_before} missing before · ${results.imputed} imputed · ${results.missing_after} still missing`);
  y += 4;
  line("Columns", 13);
  for (const c of results.column_results)
    line(`${c.column} (${c.kind}): ${c.imputed}/${c.missing_before} imputed · ${c.status}${c.alpha != null ? ` · alpha ${c.alpha.toPrecision(3)}` : ""}${c.rmse != null ? ` · RMSE ${c.rmse.toPrecision(4)}` : ""}${c.r2 != null ? ` · R² ${c.r2.toFixed(3)}` : ""} — ${c.reason}`);
  y += 4;
  line("Warnings", 13);
  results.warnings.forEach((w) => line(`• ${w}`));
  return doc.output("blob");
}
