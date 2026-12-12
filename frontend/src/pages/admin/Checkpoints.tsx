import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { checkpointsApi, Checkpoint } from '../../api/rounds'
import ConfirmDialog from '../../components/ConfirmDialog'

export default function CheckpointsManagement() {
  const { logout } = useAuth()
  const queryClient = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [editingCheckpoint, setEditingCheckpoint] = useState<Checkpoint | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ show: boolean; checkpoint: Checkpoint | null }>({
    show: false,
    checkpoint: null,
  })
  const [formData, setFormData] = useState({
    name: '',
    location: '',
    floor: '',
    instructions: '',
    sequence: 1,
    qr_code: '',
  })

  const { data: checkpoints = [], isLoading } = useQuery({
    queryKey: ['checkpoints'],
    queryFn: () => checkpointsApi.getAll(),
  })

  const createMutation = useMutation({
    mutationFn: checkpointsApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['checkpoints'] })
      resetForm()
      alert('Checkpoint created successfully!')
    },
    onError: (error: any) => {
      alert(error.response?.data?.error || 'Failed to create checkpoint')
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<Checkpoint> }) =>
      checkpointsApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['checkpoints'] })
      resetForm()
      alert('Checkpoint updated successfully!')
    },
    onError: (error: any) => {
      alert(error.response?.data?.error || 'Failed to update checkpoint')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: checkpointsApi.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['checkpoints'] })
      setDeleteDialog({ show: false, checkpoint: null })
      alert('Checkpoint deleted successfully!')
    },
    onError: (error: any) => {
      alert(error.response?.data?.error || 'Failed to delete checkpoint')
    },
  })

  const resetForm = () => {
    setFormData({
      name: '',
      location: '',
      floor: '',
      instructions: '',
      sequence: 1,
      qr_code: '',
    })
    setEditingCheckpoint(null)
    setShowForm(false)
  }

  const handleEdit = (checkpoint: Checkpoint) => {
    setEditingCheckpoint(checkpoint)
    setFormData({
      name: checkpoint.name,
      location: checkpoint.location || '',
      floor: checkpoint.floor || '',
      instructions: checkpoint.instructions || '',
      sequence: checkpoint.sequence,
      qr_code: checkpoint.qr_code,
    })
    setShowForm(true)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (editingCheckpoint) {
      updateMutation.mutate({
        id: editingCheckpoint.id,
        data: formData,
      })
    } else {
      createMutation.mutate(formData)
    }
  }

  const handleDelete = (checkpoint: Checkpoint) => {
    setDeleteDialog({ show: true, checkpoint })
  }

  const confirmDelete = () => {
    if (deleteDialog.checkpoint) {
      deleteMutation.mutate(deleteDialog.checkpoint.id)
    }
  }

  const generateQRCode = () => {
    const randomId = Math.random().toString(36).substring(2, 15)
    setFormData({ ...formData, qr_code: `CP-${randomId.toUpperCase()}` })
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-deep-navy via-slate-dark to-deep-navy">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-cyan-500 mx-auto mb-4"></div>
          <p className="text-slate-400">Loading checkpoints...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-deep-navy via-slate-dark to-deep-navy">
      {/* Animated Background Orbs */}
      <div className="fixed top-0 left-0 w-96 h-96 bg-cyber-blue/10 rounded-full blur-3xl animate-float"></div>
      <div className="fixed bottom-0 right-0 w-96 h-96 bg-electric-purple/10 rounded-full blur-3xl animate-float" style={{animationDelay: '2s'}}></div>

      {/* Header */}
      <header className="backdrop-blur-xl bg-slate-900/50 border-b border-slate-700/50 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center">
            <div className="flex items-center space-x-4">
              <Link
                to="/admin"
                className="text-cyan-400 hover:text-cyan-300 font-semibold flex items-center transition-colors"
              >
                <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                Back
              </Link>
              <div>
                <h1 className="text-3xl font-bold gradient-text">
                  Checkpoint Management
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Manage patrol checkpoint locations
                </p>
              </div>
            </div>
            <button onClick={logout} className="btn btn-secondary">
              <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8 relative z-10">
        {/* Add Checkpoint Button */}
        {!showForm && (
          <div className="mb-6">
            <button
              onClick={() => setShowForm(true)}
              className="btn btn-primary text-lg py-3 px-6"
            >
              <svg className="w-6 h-6 mr-2 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Add New Checkpoint
            </button>
          </div>
        )}

        {/* Checkpoint Form */}
        {showForm && (
          <div className="card-premium backdrop-blur-2xl mb-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold gradient-text flex items-center">
                <svg className="w-7 h-7 mr-3 text-cyan-400 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                {editingCheckpoint ? 'Edit Checkpoint' : 'New Checkpoint'}
              </h2>
              <button
                onClick={resetForm}
                className="text-slate-400 hover:text-white transition-colors"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-cyan-300 mb-2">
                    Checkpoint Name *
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="input"
                    placeholder="e.g., Main Entrance"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-cyan-300 mb-2">
                    Sequence Number *
                  </label>
                  <input
                    type="number"
                    value={formData.sequence}
                    onChange={(e) => setFormData({ ...formData, sequence: parseInt(e.target.value) })}
                    className="input"
                    min="1"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-cyan-300 mb-2">
                    Location
                  </label>
                  <input
                    type="text"
                    value={formData.location}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                    className="input"
                    placeholder="e.g., Building A, Ground Floor"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-cyan-300 mb-2">
                    Floor
                  </label>
                  <input
                    type="text"
                    value={formData.floor}
                    onChange={(e) => setFormData({ ...formData, floor: e.target.value })}
                    className="input"
                    placeholder="e.g., Ground, 1st, 2nd"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-cyan-300 mb-2">
                    QR Code *
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formData.qr_code}
                      onChange={(e) => setFormData({ ...formData, qr_code: e.target.value })}
                      className="input flex-1"
                      placeholder="Unique QR code identifier"
                      required
                    />
                    <button
                      type="button"
                      onClick={generateQRCode}
                      className="btn btn-secondary whitespace-nowrap"
                    >
                      Generate
                    </button>
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-cyan-300 mb-2">
                    Instructions
                  </label>
                  <textarea
                    value={formData.instructions}
                    onChange={(e) => setFormData({ ...formData, instructions: e.target.value })}
                    className="input"
                    rows={3}
                    placeholder="Special instructions for guards at this checkpoint..."
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="btn btn-primary flex-1"
                >
                  {createMutation.isPending || updateMutation.isPending ? (
                    <span className="flex items-center justify-center">
                      <div className="spinner rounded-full h-5 w-5 mr-2"></div>
                      Saving...
                    </span>
                  ) : (
                    <span className="flex items-center justify-center">
                      <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      {editingCheckpoint ? 'Update Checkpoint' : 'Create Checkpoint'}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Checkpoints List */}
        <div className="card-premium backdrop-blur-2xl">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold gradient-text flex items-center">
              <svg className="w-7 h-7 mr-3 text-cyan-400 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
              </svg>
              Active Checkpoints ({checkpoints.length})
            </h2>
          </div>

          {checkpoints.length === 0 ? (
            <div className="text-center py-12">
              <svg className="w-16 h-16 text-slate-600 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
              </svg>
              <p className="text-slate-400 text-lg">No checkpoints created yet</p>
              <p className="text-slate-500 text-sm mt-2">Click "Add New Checkpoint" to get started</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(checkpoints as Checkpoint[])
                .sort((a: Checkpoint, b: Checkpoint) => a.sequence - b.sequence)
                .map((checkpoint: Checkpoint) => (
                  <div
                    key={checkpoint.id}
                    className="p-5 bg-slate-800/50 rounded-xl border-2 border-slate-700/50 hover:border-cyan-500/50 transition-all backdrop-blur-sm"
                  >
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center">
                        <div className="p-2 bg-cyan-500/20 rounded-lg mr-3 icon-glow">
                          <span className="text-2xl font-bold text-cyan-400">{checkpoint.sequence}</span>
                        </div>
                        <div>
                          <h3 className="font-bold text-white text-lg">{checkpoint.name}</h3>
                          {checkpoint.location && (
                            <p className="text-sm text-slate-400 flex items-center mt-1">
                              <svg className="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                              </svg>
                              {checkpoint.location}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {checkpoint.floor && (
                      <div className="mb-3 text-sm text-slate-300">
                        <span className="font-semibold text-cyan-300">Floor:</span> {checkpoint.floor}
                      </div>
                    )}

                    {checkpoint.instructions && (
                      <div className="mb-3 p-3 bg-slate-900/50 rounded-lg border border-slate-700/50">
                        <p className="text-xs text-slate-400 line-clamp-2">{checkpoint.instructions}</p>
                      </div>
                    )}

                    <div className="mb-4 p-2 bg-slate-900/50 rounded border border-slate-700/50">
                      <p className="text-xs text-slate-500 uppercase font-semibold mb-1">QR Code</p>
                      <p className="font-mono text-xs text-cyan-400">{checkpoint.qr_code}</p>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => handleEdit(checkpoint)}
                        className="flex-1 btn btn-secondary text-sm py-2"
                      >
                        <svg className="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(checkpoint)}
                        disabled={deleteMutation.isPending}
                        className="btn btn-danger text-sm py-2 px-3"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      </main>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={deleteDialog.show}
        onClose={() => setDeleteDialog({ show: false, checkpoint: null })}
        onConfirm={confirmDelete}
        title="Delete Checkpoint"
        message={`Are you sure you want to delete checkpoint "${deleteDialog.checkpoint?.name}"?\n\nThis will remove the checkpoint from the system and affect any routes using it. This action cannot be undone.`}
        confirmText="Yes, Delete"
        cancelText="Cancel"
        type="danger"
        isLoading={deleteMutation.isPending}
      />
    </div>
  )
}
