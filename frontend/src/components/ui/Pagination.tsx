interface PaginationProps {
  currentPage: number
  totalPages: number
  onPageChange: (page: number) => void
  hasNextPage: boolean
  hasPrevPage: boolean
  startIndex: number
  endIndex: number
  totalItems: number
}

export default function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  hasNextPage,
  hasPrevPage,
  startIndex,
  endIndex,
  totalItems,
}: PaginationProps) {
  if (totalPages <= 1) return null

  const pageNumbers: (number | string)[] = []

  // Always show first page
  pageNumbers.push(1)

  // Show ellipsis and pages around current
  if (currentPage > 3) {
    pageNumbers.push('...')
  }

  // Show current page and neighbors
  for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) {
    pageNumbers.push(i)
  }

  // Show ellipsis before last
  if (currentPage < totalPages - 2) {
    pageNumbers.push('...')
  }

  // Always show last page
  if (totalPages > 1) {
    pageNumbers.push(totalPages)
  }

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-6 pt-6 border-t border-border">
      <p className="text-sm text-slate-400">
        Showing <span className="font-semibold text-slate-300">{startIndex}</span> to{' '}
        <span className="font-semibold text-slate-300">{endIndex}</span> of{' '}
        <span className="font-semibold text-slate-300">{totalItems}</span> results
      </p>

      <div className="flex items-center gap-2">
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={!hasPrevPage}
          className="px-3 py-2 text-sm font-semibold rounded-lg border border-border bg-card hover:bg-slate-700 text-slate-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          Previous
        </button>

        {pageNumbers.map((pageNum, index) => {
          if (pageNum === '...') {
            return (
              <span key={`ellipsis-${index}`} className="px-2 text-slate-500">
                ...
              </span>
            )
          }

          return (
            <button
              key={pageNum}
              onClick={() => onPageChange(pageNum as number)}
              className={`px-3 py-2 text-sm font-semibold rounded-lg border transition-colors ${
                currentPage === pageNum
                  ? 'border-accent bg-accent text-slate-900'
                  : 'border-border bg-card hover:bg-slate-700 text-slate-300'
              }`}
            >
              {pageNum}
            </button>
          )
        })}

        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={!hasNextPage}
          className="px-3 py-2 text-sm font-semibold rounded-lg border border-border bg-card hover:bg-slate-700 text-slate-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          Next
        </button>
      </div>
    </div>
  )
}
