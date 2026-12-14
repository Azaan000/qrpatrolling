import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi, Guard } from '../../api/admin'
import ConfirmDialog from '../../components/ConfirmDialog'

export default function GuardManagement() {
  const [showForm, setShowForm] = useState(false)
  const [editingGuard, setEditingGuard] = useState<Guard | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ show: boolean; guardId: number; guardName: string } | null>(null)
  const queryClient = useQueryClient()

  const { data: guards, isLoading } = useQuery({
    queryKey: ['guards'],
    queryFn: adminApi.getGuards,
  })

  const createMutation = useMutation({
    mutationFn: adminApi.createGuard,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['guards'] })
      setShowForm(false)
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<Guard> }) =>
      adminApi.updateGuard(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['guards'] })
      setEditingGuard(null)
      setShowForm(false)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: adminApi.deleteGuard,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['guards'] })
      setDeleteDialog(null)
    },
  })

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const data: any = {
      username: formData.get('username') as string,
      name: formData.get('name') as string,
    }

    if (!editingGuard) {
      data.password = formData.get('password') as string
    }

    if (editingGuard) {
      updateMutation.mutate({ id: editingGuard.id, data })
    } else {
      createMutation.mutate(data)
    }
  }

  const handleDelete = (id: number, name: string) => {
    setDeleteDialog({ show: true, guardId: id, guardName: name })
  }

  const confirmDelete = () => {
    if (deleteDialog) {
      deleteMutation.mutate(deleteDialog.guardId)
    }
  }

  const handleToggleActive = (guard: Guard) => {
    updateMutation.mutate({
      id: guard.id,
      data: { active: !guard.active },
    })
  }

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center">Loading...</div>
  }

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-900">
      <header className="bg-white dark:bg-gray-800 shadow">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <Link to="/admin" className="text-danger-500 hover:text-danger-600 mr-4">
                ← Back
              </Link>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                Guard Management
              </h1>
            </div>
            <button
              onClick={() => {
                setEditingGuard(null)
                setShowForm(true)
              }}
              className="btn btn-primary"
            >
              + Add Guard
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {/* Form Modal */}
        {showForm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-md w-full">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">
                {editingGuard ? 'Edit Guard' : 'Add New Guard'}
              </h2>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Full Name *
                  </label>
                  <input
                    name="name"
                    type="text"
                    defaultValue={editingGuard?.name}
                    className="input"
                    required
                    placeholder="e.g., John Doe"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Username *
                  </label>
                  <input
                    name="username"
                    type="text"
                    defaultValue={editingGuard?.username}
                    className="input"
                    required
                    placeholder="e.g., johndoe"
                  />
                </div>

                {!editingGuard && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Password *
                    </label>
                    <input
                      name="password"
                      type="password"
                      className="input"
                      required
                      placeholder="Enter password"
                    />
                  </div>
                )}

                <div className="flex gap-2 pt-4">
                  <button
                    type="submit"
                    disabled={createMutation.isPending || updateMutation.isPending}
                    className="btn btn-primary flex-1"
                  >
                    {createMutation.isPending || updateMutation.isPending
                      ? 'Saving...'
                      : editingGuard
                      ? 'Update Guard'
                      : 'Create Guard'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false)
                      setEditingGuard(null)
                    }}
                    className="btn btn-secondary flex-1"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Guards List */}
        <div className="card">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
              <thead className="bg-gray-50 dark:bg-gray-800">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                    Guard ID
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                    Name
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                    Username
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                    Device ID
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                    Status
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                    Created
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
                {guards?.map((guard) => (
                  <tr key={guard.id}>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-bold text-cyan-600 dark:text-accent font-mono">
                        {(guard as any).guard_id || `GRD-${String(guard.id).padStart(4, '0')}`}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-medium text-gray-900 dark:text-white">
                        {guard.name}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-700 dark:text-gray-300">
                        {guard.username}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-700 dark:text-gray-300 font-mono">
                        {guard.device_id || '-'}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <button
                        onClick={() => handleToggleActive(guard)}
                        className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full cursor-pointer ${
                          guard.active
                            ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-200'
                            : 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300'
                        }`}
                      >
                        {guard.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 dark:text-gray-300">
                      {new Date(guard.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <button
                        onClick={() => {
                          setEditingGuard(guard)
                          setShowForm(true)
                        }}
                        className="text-danger-500 hover:text-danger-600 mr-3"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(guard.id, guard.name)}
                        disabled={deleteMutation.isPending}
                        className="text-red-600 hover:text-red-900"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {guards?.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-600 dark:text-gray-400 mb-4">
              No guards yet. Add your first guard to get started.
            </p>
            <button onClick={() => setShowForm(true)} className="btn btn-primary">
              + Add First Guard
            </button>
          </div>
        )}
      </main>

      {/* Delete Confirmation Dialog */}
      {deleteDialog && (
        <ConfirmDialog
          isOpen={deleteDialog.show}
          onClose={() => setDeleteDialog(null)}
          onConfirm={confirmDelete}
          title="Delete Guard"
          message={`Are you sure you want to delete guard "${deleteDialog.guardName}"?\n\nThis will permanently remove the guard from the system and all their associated data. This action cannot be undone.`}
          confirmText="Yes, Delete"
          cancelText="Cancel"
          type="danger"
          isLoading={deleteMutation.isPending}
        />
      )}
    </div>
  )
}
