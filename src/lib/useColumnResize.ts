// Reusable draggable table column width manager with per-column min-width protection and double-click reset.

import { type PointerEvent as ReactPointerEvent, useCallback, useState } from "react";

export interface ColumnDef {
  key: string;
  /** Fixed starting width in px, or null for flexible remaining-width column. */
  defaultWidth: number | null;
  minWidth: number;
  resizable?: boolean;
}

export function useColumnResize(columns: readonly ColumnDef[]) {
  const [widths, setWidths] = useState<Record<string, number | null>>(() => {
    const init: Record<string, number | null> = {};
    for (const c of columns) init[c.key] = c.defaultWidth;
    return init;
  });
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const startResize = useCallback(
    (key: string, e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const col = columns.find((c) => c.key === key);
      if (!col || col.resizable === false) return;
      e.preventDefault();
      e.stopPropagation();
      const th = e.currentTarget.closest("th");
      const startWidth = widths[key] ?? th?.getBoundingClientRect().width ?? col.minWidth;
      const startX = e.clientX;
      setActiveKey(key);
      document.body.classList.add("col-resizing");

      const onMove = (ev: PointerEvent) => {
        const next = Math.max(col.minWidth, Math.round(startWidth + (ev.clientX - startX)));
        setWidths((prev) => (prev[key] === next ? prev : { ...prev, [key]: next }));
      };
      const onUp = () => {
        setActiveKey(null);
        document.body.classList.remove("col-resizing");
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [columns, widths],
  );

  const resetColumn = useCallback(
    (key: string) => {
      const col = columns.find((c) => c.key === key);
      if (!col) return;
      setWidths((prev) => ({ ...prev, [key]: col.defaultWidth }));
    },
    [columns],
  );

  const totalMinWidth = columns.reduce((sum, c) => sum + (widths[c.key] ?? c.minWidth), 0);

  return { widths, activeKey, startResize, resetColumn, totalMinWidth };
}
