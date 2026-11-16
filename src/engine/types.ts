export type Cell = number | string | null;
export interface Table {
  columns: string[];
  rows: Cell[][];
}
