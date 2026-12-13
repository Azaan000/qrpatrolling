import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../../api/client'

interface PendingUser {
  id: number
  name: string
  email: string
  phone: string
  role: string
  status: string
  created_at: string
}

export default function GuardApproval() {
  const queryClient = useQueryClient()
  const [confirmDialog, setConfirmDialog] = useState<{
    show: boolean
    type: 'approve' | 'reject'
    userId: number
    name: string
  } | null>(null)

  const { data: pendingGuards, isLoading } = useQuery({
    queryKey: ['pendingGuards'],
    queryFn: async () => {
      const response = await apiClient.get('/admin/guards/pending')
      return response.data as PendingUser[]
    },
  })

  const approveMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiClient.post(`/admin/guards/${userId}/approve`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pendingGuards'] })
      queryClient.invalidateQueries({ queryKey: ['guards'] })
      setConfirmDialog(null)
    },
  })

  const rejectMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiClient.post(`/admin/guards/${userId}/reject`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pendingGuards'] })
      setConfirmDialog(null)
    },
  })

  const handleApprove = (userId: number, name: string) => {
    setConfirmDialog({ show: true, type: 'approve', userId, name })
  }

  const handleReject = (userId: number, name: string) => {
    setConfirmDialog({ show: true, type: 'reject', userId, name })
  }

  const handleConfirm = () => {
    if (!confirmDialog) return

    if (confirmDialog.type === 'approve') {
      approveMutation.mutate(confirmDialog.userId)
    } else {
      rejectMutation.mutate(confirmDialog.userId)
    }
  }

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center">Loading...</div>
  }

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-900">
      <header className="bg-white dark:bg-gray-800 shadow">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center">
            <Link to="/admin" className="text-coral-500 hover:text-coral-600 mr-4">
              ← Back
            </Link>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              Pending Guard Approvals
            </h1>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {pendingGuards && pendingGuards.length > 0 ? (
          <div className="card">
            <div className="space-y-4">
              {pendingGuards.map((guard) => (
                <div
                  key={guard.id}
                  className="p-4 bg-gray-50 dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <span className="text-sm font-bold text-cyan-600 dark:text-cyan-400 font-mono bg-cyan-50 dark:bg-cyan-900/30 px-2 py-1 rounded">
                          {(guard as any).guard_id || `GRD-${String(guard.id).padStart(4, '0')}`}
                        </span>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                          {guard.name}
                        </h3>
                      </div>
                      <div className="mt-2 space-y-1 text-sm text-gray-700 dark:text-gray-300">
                        <p>
                          <span className="font-medium">Email:</span> {guard.email}
                        </p>
                        {guard.phone && (
                          <p>
                            <span className="font-medium">Phone:</span> {guard.phone}
                          </p>
                        )}
                        <p>
                          <span className="font-medium">Applied:</span>{' '}
                          {new Date(guard.created_at).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <div className="ml-4 flex gap-2">
                      <button
                        onClick={() => handleApprove(guard.id, guard.name)}
                        disabled={approveMutation.isPending}
                        className="btn btn-success text-sm py-2"
                      >
                        ✓ Approve
                      </button>
                      <button
                        onClick={() => handleReject(guard.id, guard.name)}
                        disabled={rejectMutation.isPending}
                        className="btn btn-danger text-sm py-2"
                      >
                        ✗ Reject
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="card text-center py-12">
            <svg
              className="w-16 h-16 mx-auto text-gray-400 mb-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
              No Pending Approvals
            </h2>
            <p className="text-gray-600 dark:text-gray-400">
              All guard applications have been processed
            </p>
          </div>
        )}
      </main>

      {/* Confirmation Dialog */}
      {confirmDialog && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="card-premium max-w-md w-full animate-slide-in">
            <div className="text-center mb-6">
              <div className={`inline-block p-5 rounded-full mb-4 ${
                confirmDialog.type === 'approve'
                  ? 'bg-gradient-to-br from-emerald-500/20 to-green-500/20 icon-glow'
                  : 'bg-gradient-to-br from-rose-500/20 to-red-500/20'
              }`}>
                {confirmDialog.type === 'approve' ? (
                  <svg className="w-16 h-16 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                ) : (
                  <svg className="w-16 h-16 text-rose-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                )}
              </div>
              <h3 className="text-2xl font-bold text-white mb-3">
                {confirmDialog.type === 'approve' ? 'Approve Guard' : 'Reject Application'}
              </h3>
              <p className="text-slate-300 leading-relaxed">
                {confirmDialog.type === 'approve'
                  ? `Are you sure you want to approve ${confirmDialog.name} as a security guard? They will be able to login and start patrol rounds.`
                  : `Are you sure you want to reject ${confirmDialog.name}'s application? This action cannot be undone and they will not be able to access the system.`
                }
              </p>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setConfirmDialog(null)}
                className="btn btn-secondary flex-1 py-3"
                disabled={approveMutation.isPending || rejectMutation.isPending}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirm}
                disabled={approveMutation.isPending || rejectMutation.isPending}
                className={`flex-1 py-3 ${
                  confirmDialog.type === 'approve' ? 'btn btn-success' : 'btn btn-danger'
                }`}
              >
                {approveMutation.isPending || rejectMutation.isPending ? (
                  <span className="flex items-center justify-center">
                    <div className="spinner rounded-full h-5 w-5 mr-2"></div>
                    Processing...
                  </span>
                ) : (
                  confirmDialog.type === 'approve' ? 'Yes, Approve' : 'Yes, Reject'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
