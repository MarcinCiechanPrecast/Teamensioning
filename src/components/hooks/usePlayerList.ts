import { useRef, useState } from "react";

export const MIN_PLAYER_ROWS = 3;
export const MAX_PLAYER_ROWS = 20;

export interface PlayerRow {
  /** Stable key so removing a middle row does not shift input state. */
  id: number;
  value: string;
}

/** Rows for the given names (a cloned tournament), padded with empty rows up to the minimum. */
function initialRows(values: readonly string[]): PlayerRow[] {
  // Deterministic ids keep server-rendered and hydrated markup identical.
  const filled = values.slice(0, MAX_PLAYER_ROWS);
  const length = Math.max(MIN_PLAYER_ROWS, filled.length);
  return Array.from({ length }, (_, index) => ({ id: index, value: filled[index] ?? "" }));
}

export function usePlayerList(initialValues: readonly string[] = []) {
  const [rows, setRows] = useState<PlayerRow[]>(() => initialRows(initialValues));
  const nextId = useRef(Math.max(MIN_PLAYER_ROWS, Math.min(initialValues.length, MAX_PLAYER_ROWS)));

  const canAdd = rows.length < MAX_PLAYER_ROWS;
  const canRemove = rows.length > MIN_PLAYER_ROWS;

  function addRow() {
    if (!canAdd) return;
    const id = nextId.current++;
    setRows((prev) => [...prev, { id, value: "" }]);
  }

  function removeRow(id: number) {
    if (!canRemove) return;
    setRows((prev) => prev.filter((row) => row.id !== id));
  }

  function updateRow(id: number, value: string) {
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, value } : row)));
  }

  return { rows, canAdd, canRemove, addRow, removeRow, updateRow };
}
