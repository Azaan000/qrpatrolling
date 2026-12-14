import { ReactNode } from 'react'

export interface Column<T> {
  key: string
  label: string
  render?: (item: T) => ReactNode
  sortable?: boolean
  mobileLabel?: string // Label shown on mobile cards
  mobileHide?: boolean // Hide this column on mobile
}

interface ResponsiveTableProps<T> {
  data: T[]
  columns: Column<T>[]
  keyExtractor: (item: T) => string | number
  emptyMessage?: string
  mobileCardRender?: (item: T) => ReactNode // Custom mobile card renderer
  onRowClick?: (item: T) => void
}

export default function ResponsiveTable<T>({
  data,
  columns,
  keyExtractor,
  emptyMessage = 'No data available',
  mobileCardRender,
  onRowClick,
}: ResponsiveTableProps<T>) {
  if (data.length === 0) {
    return (
      <div className="card text-center py-12">
        <svg
          className="w-12 h-12 mx-auto mb-4 text-slate-500"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden={true}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
          />
        </svg>
        <p className="text-slate-400">{emptyMessage}</p>
      </div>
    )
  }

  const getCellValue = (item: T, column: Column<T>) => {
    if (column.render) {
      return column.render(item)
    }
    return (item as any)[column.key]
  }

  return (
    <>
      {/* Desktop table (md+) */}
      <div className="hidden md:block card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border">
              {columns.map((column) => (
                <th
                  key={column.key}
                  className="px-4 py-3 text-left text-sm font-semibold text-accent uppercase tracking-wide"
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((item) => (
              <tr
                key={keyExtractor(item)}
                className={`border-b border-border last:border-0 ${
                  onRowClick
                    ? 'hover:bg-slate-800/50 cursor-pointer transition-colors'
                    : ''
                }`}
                onClick={() => onRowClick?.(item)}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className="px-4 py-3 text-sm text-slate-300"
                  >
                    {getCellValue(item, column)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards (<md) */}
      <div className="md:hidden space-y-3">
        {data.map((item) => {
          if (mobileCardRender) {
            return (
              <div
                key={keyExtractor(item)}
                className={`card ${
                  onRowClick ? 'cursor-pointer hover:border-accent/50 transition-colors' : ''
                }`}
                onClick={() => onRowClick?.(item)}
              >
                {mobileCardRender(item)}
              </div>
            )
          }

          return (
            <div
              key={keyExtractor(item)}
              className={`card ${
                onRowClick ? 'cursor-pointer hover:border-accent/50 transition-colors' : ''
              }`}
              onClick={() => onRowClick?.(item)}
            >
              {columns
                .filter((col) => !col.mobileHide)
                .map((column) => (
                  <div key={column.key} className="flex justify-between py-2 border-b border-border last:border-0">
                    <span className="text-sm font-semibold text-accent">
                      {column.mobileLabel || column.label}
                    </span>
                    <span className="text-sm text-slate-300">
                      {getCellValue(item, column)}
                    </span>
                  </div>
                ))}
            </div>
          )
        })}
      </div>
    </>
  )
}
