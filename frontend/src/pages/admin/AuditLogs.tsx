import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { apiClient } from '../../api/client'
import { formatLocalDateTime } from '../../utils/dateTime'

interface AuditEntry {
  id: number
  actor?: { id: number; name: string; email?: string | null; role?: string } | null
  action: string
  target_type?: string | null
  target_id?: number | null
  detail_json: string
  created_at: string
}

export default function AuditLogs() {
  const [page, setPage] = useState(1)
  const perPage = 25

  const { data, isLoading } = useQuery({
    queryKey: ['auditLogs', page],
    queryFn: async () => {
      const response = await apiClient.get('/admin/audit-log', {
        params: { page, per_page: perPage },
      })
      return response.data as { logs: AuditEntry[]; page: number; per_page: number; total: number }
    },
  })

  const logs = data?.logs || []
  const total = data?.total || 0
  const totalPages = Math.max(1, Math.ceil(total / perPage))

  const formatDetails = (raw: string) => {
    try {
      const parsed = JSON.parse(raw || '{}')
      const entries = Object.entries(parsed)
      if (entries.length === 0) return '—'
      return entries.map(([k, v]) => `${k}: ${String(v)}`).join(' · ')
    } catch {
      return raw || '—'
    }
  }

  return (
    <div className="bg-page">
      <main className="max-w-7xl mx-auto px-4 py-6 sm:py-8 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-50 flex items-center gap-3">
              <ShieldCheck className="w-7 h-7 text-accent" />
              Audit Logs
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Track administrative actions, guard approvals, and system changes ({total} total)
            </p>
          </div>
        </div>

        <div className="card">
          {isLoading ? (
            <div className="py-12 text-center text-slate-400">Loading audit logs...</div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-slate-400">No audit events recorded yet.</div>
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {logs.map((log) => (
                  <div key={log.id} className="p-4 rounded-xl border border-border bg-page/60 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-accent font-semibold">{log.action}</span>
                      <span className="text-xs text-slate-400">
                        {formatLocalDateTime(log.created_at)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-200">
                      Actor: {log.actor?.name || 'System'}
                      {log.target_type ? ` · ${log.target_type} #${log.target_id ?? ''}` : ''}
                    </p>
                    <p className="text-xs text-slate-400 break-words">{formatDetails(log.detail_json)}</p>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="table-premium">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Actor</th>
                      <th>Action</th>
                      <th>Target</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="text-xs text-slate-400 whitespace-nowrap">
                          {formatLocalDateTime(log.created_at)}
                        </td>
                        <td className="text-sm text-slate-200">
                          {log.actor?.name || 'System'}
                        </td>
                        <td className="font-mono text-xs text-accent font-semibold">{log.action}</td>
                        <td className="text-xs text-slate-300">
                          {log.target_type ? `${log.target_type} #${log.target_id ?? ''}` : '—'}
                        </td>
                        <td className="text-xs text-slate-400 max-w-md break-words">
                          {formatDetails(log.detail_json)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-4 mt-4 border-t border-border">
                  <span className="text-xs text-slate-400">
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      className="btn btn-secondary text-xs py-1.5 px-3 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                      className="btn btn-secondary text-xs py-1.5 px-3 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
