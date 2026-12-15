import type { ReactNode } from 'react';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  /** sortable accessor */
  sortValue?: (row: T) => string | number;
  /** Keep short values such as IDs and dates on one line. */
  nowrap?: boolean;
  /** Clamp long text to at most N lines; full text remains available in the detail popup. */
  lines?: 2 | 3;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
  /** Optional row click handler. */
  onRowClick?: (row: T) => void;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('a, button, input, select, textarea, label, summary'));
}

/** Reusable table. Text wraps and long columns can be clamped to keep tables compact. */
export function DataTable<T>({ columns, rows, rowKey, empty, onRowClick }: DataTableProps<T>) {
  if (rows.length === 0) {
    return <>{empty ?? null}</>;
  }
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={
                onRowClick
                  ? (event) => {
                      // Let links and row-action buttons handle their own clicks.
                      if (!isInteractiveTarget(event.target)) onRowClick(row);
                    }
                  : undefined
              }
              onKeyDown={
                onRowClick
                  ? (event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onRowClick(row);
                      }
                    }
                  : undefined
              }
              tabIndex={onRowClick ? 0 : undefined}
              className={onRowClick ? 'row-clickable' : undefined}
            >
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={c.nowrap ? 'cell-nowrap' : undefined}
                >
                  {c.lines ? <div className={`cell-clamp cell-clamp-${c.lines}`}>{c.render(row)}</div> : c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
