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
    },
  })

  const rejectMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiClient.post(`/admin/guards/${userId}/reject`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pendingGuards'] })
    },
  })

  const handleApprove = (userId: number, name: string) => {
    if (confirm(`Approve ${name} as a guard?`)) {
      approveMutation.mutate(userId)
    }
  }

  const handleReject = (userId: number, name: string) => {
    if (confirm(`Reject ${name}'s application? This cannot be undone.`)) {
      rejectMutation.mutate(userId)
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
            <Link to="/admin" className="text-blue-600 hover:text-blue-700 mr-4">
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
                      <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                        {guard.name}
                      </h3>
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
    </div>
  )
}
