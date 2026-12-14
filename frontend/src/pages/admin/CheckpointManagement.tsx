import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { checkpointsApi, Checkpoint } from '../../api/rounds'
import { adminApi } from '../../api/admin'

export default function CheckpointManagement() {
  const [showForm, setShowForm] = useState(false)
  const [editingCheckpoint, setEditingCheckpoint] = useState<Checkpoint | null>(null)
  const queryClient = useQueryClient()

  const { data: checkpoints, isLoading } = useQuery({
    queryKey: ['checkpoints'],
    queryFn: () => checkpointsApi.getAll(),
  })

  const { data: sites } = useQuery({
    queryKey: ['sites'],
    queryFn: adminApi.getSites,
  })

  const createMutation = useMutation({
    mutationFn: checkpointsApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['checkpoints'] })
      setShowForm(false)
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<Checkpoint> }) =>
      checkpointsApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['checkpoints'] })
      setEditingCheckpoint(null)
      setShowForm(false)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: checkpointsApi.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['checkpoints'] })
    },
  })

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const data = {
      name: formData.get('name') as string,
      qr_code: formData.get('qr_code') as string,
      location: formData.get('location') as string,
      floor: formData.get('floor') as string,
      instructions: formData.get('instructions') as string,
      site_id: Number(formData.get('site_id')) || 1,
      active: true,
    }

    if (editingCheckpoint) {
      updateMutation.mutate({ id: editingCheckpoint.id, data })
    } else {
      createMutation.mutate(data)
    }
  }

  const handleEdit = (checkpoint: Checkpoint) => {
    setEditingCheckpoint(checkpoint)
    setShowForm(true)
  }

  const handleDelete = (id: number) => {
    if (confirm('Are you sure you want to delete this checkpoint?')) {
      deleteMutation.mutate(id)
    }
  }

  const generateQRCode = () => {
    return `CP-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`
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
                Checkpoint Management
              </h1>
            </div>
            <button
              onClick={() => {
                setEditingCheckpoint(null)
                setShowForm(true)
              }}
              className="btn btn-primary"
            >
              + Add Checkpoint
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {/* Form Modal */}
        {showForm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">
                {editingCheckpoint ? 'Edit Checkpoint' : 'Add New Checkpoint'}
              </h2>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Checkpoint Name *
                  </label>
                  <input
                    name="name"
                    type="text"
                    defaultValue={editingCheckpoint?.name}
                    className="input"
                    required
                    placeholder="e.g., Main Entrance"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    QR Code *
                  </label>
                  <div className="flex gap-2">
                    <input
                      name="qr_code"
                      type="text"
                      defaultValue={editingCheckpoint?.qr_code}
                      className="input"
                      required
                      placeholder="e.g., CP-123456"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        const input = e.currentTarget.previousElementSibling as HTMLInputElement
                        input.value = generateQRCode()
                      }}
                      className="btn btn-secondary whitespace-nowrap"
                    >
                      Generate
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Location
                  </label>
                  <input
                    name="location"
                    type="text"
                    defaultValue={editingCheckpoint?.location}
                    className="input"
                    placeholder="e.g., Building A, Ground Floor"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Floor
                  </label>
                  <input
                    name="floor"
                    type="text"
                    defaultValue={editingCheckpoint?.floor}
                    className="input"
                    placeholder="e.g., G, 1, 2, etc."
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Site
                  </label>
                  <select
                    name="site_id"
                    defaultValue={editingCheckpoint?.site_id || 1}
                    className="input"
                  >
                    {sites?.map((site) => (
                      <option key={site.id} value={site.id}>
                        {site.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Instructions
                  </label>
                  <textarea
                    name="instructions"
                    defaultValue={editingCheckpoint?.instructions}
                    className="input"
                    rows={3}
                    placeholder="Special instructions for guards..."
                  />
                </div>

                <div className="flex gap-2 pt-4">
                  <button
                    type="submit"
                    disabled={createMutation.isPending || updateMutation.isPending}
                    className="btn btn-primary flex-1"
                  >
                    {createMutation.isPending || updateMutation.isPending
                      ? 'Saving...'
                      : editingCheckpoint
                      ? 'Update Checkpoint'
                      : 'Create Checkpoint'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false)
                      setEditingCheckpoint(null)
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

        {/* Checkpoints List */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {checkpoints?.map((checkpoint) => (
            <div key={checkpoint.id} className="card">
              <div className="flex justify-between items-start mb-3">
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                  {checkpoint.name}
                </h3>
                <span className={`px-2 py-1 rounded text-xs font-medium ${
                  checkpoint.active
                    ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-200'
                    : 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300'
                }`}>
                  {checkpoint.active ? 'Active' : 'Inactive'}
                </span>
              </div>

              <div className="space-y-2 text-sm text-gray-700 dark:text-gray-300 mb-4">
                <p>
                  <span className="font-medium">QR Code:</span> {checkpoint.qr_code}
                </p>
                {checkpoint.location && (
                  <p>
                    <span className="font-medium">Location:</span> {checkpoint.location}
                  </p>
                )}
                {checkpoint.floor && (
                  <p>
                    <span className="font-medium">Floor:</span> {checkpoint.floor}
                  </p>
                )}
                {checkpoint.instructions && (
                  <p className="text-xs">
                    <span className="font-medium">Instructions:</span> {checkpoint.instructions}
                  </p>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => handleEdit(checkpoint)}
                  className="btn btn-secondary flex-1 text-sm py-2"
                >
                  Edit
                </button>
                <button
                  onClick={() => handleDelete(checkpoint.id)}
                  disabled={deleteMutation.isPending}
                  className="btn btn-danger flex-1 text-sm py-2"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>

        {checkpoints?.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-600 dark:text-gray-400 mb-4">
              No checkpoints yet. Add your first checkpoint to get started.
            </p>
            <button
              onClick={() => setShowForm(true)}
              className="btn btn-primary"
            >
              + Add First Checkpoint
            </button>
          </div>
        )}
      </main>
    </div>
  )
}
