import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../../api/client'
import { checkpointsApi } from '../../api/rounds'
import ConfirmDialog from '../../components/ConfirmDialog'
import FloorMap from '../../components/FloorMap'
import { toast } from '../../components/ui/Toast'

interface Route {
  id: number
  name: string
  description?: string
  checkpoint_sequence: number[]
  checkpoint_count: number
  is_active: boolean
  is_default: boolean
  created_at: string
  updated_at: string
}

interface Checkpoint {
  id: number
  name: string
  location?: string
  sequence: number
  x?: number
  y?: number
}

export default function Routes() {
  const queryClient = useQueryClient()
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingRoute, setEditingRoute] = useState<Route | null>(null)
  const [selectedCheckpoints, setSelectedCheckpoints] = useState<number[]>([])
  const [routeName, setRouteName] = useState('')
  const [routeDescription, setRouteDescription] = useState('')
  const [mapPinMode, setMapPinMode] = useState(false)
  const [newPinCoords, setNewPinCoords] = useState<{ x: number; y: number } | null>(null)
  const [newPinName, setNewPinName] = useState('')
  const [newPinLocation, setNewPinLocation] = useState('')
  const [deleteDialog, setDeleteDialog] = useState<{ show: boolean; route: Route | null }>({
    show: false,
    route: null,
  })
  const [setDefaultDialog, setSetDefaultDialog] = useState<{ show: boolean; route: Route | null }>({
    show: false,
    route: null,
  })

  const { data: routes, isLoading } = useQuery({
    queryKey: ['routes'],
    queryFn: async () => {
      const response = await apiClient.get('/routes')
      return response.data.routes as Route[]
    },
  })

  const { data: checkpoints } = useQuery({
    queryKey: ['checkpoints'],
    queryFn: async () => {
      const response = await apiClient.get('/checkpoints')
      return response.data.checkpoints as Checkpoint[]
    },
  })

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      return await apiClient.post('/routes', data)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['routes'] })
      resetForm()
      setShowCreateModal(false)
    },
  })

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: any }) => {
      return await apiClient.put(`/routes/${id}`, data)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['routes'] })
      resetForm()
      setShowCreateModal(false)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      return await apiClient.delete(`/routes/${id}`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['routes'] })
      setDeleteDialog({ show: false, route: null })
    },
  })

  const setDefaultMutation = useMutation({
    mutationFn: async (id: number) => {
      return await apiClient.post(`/routes/${id}/set-default`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['routes'] })
      setSetDefaultDialog({ show: false, route: null })
    },
  })

  const createPinMutation = useMutation({
    mutationFn: async (coords: { x: number; y: number }) => {
      const nextSeq =
        checkpoints && checkpoints.length > 0
          ? Math.max(...checkpoints.map(c => c.sequence)) + 1
          : 1
      const randomId = Math.random().toString(36).substring(2, 10).toUpperCase()
      return await checkpointsApi.create({
        name: newPinName.trim(),
        location: newPinLocation.trim() || undefined,
        sequence: nextSeq,
        qr_code: `CP-${randomId}`,
        x: coords.x,
        y: coords.y,
      })
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['checkpoints'] })
      setSelectedCheckpoints(prev => [...prev, created.id])
      setNewPinCoords(null)
      setNewPinName('')
      setNewPinLocation('')
      setMapPinMode(false)
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to create checkpoint')
    },
  })

  const resetForm = () => {
    setRouteName('')
    setRouteDescription('')
    setSelectedCheckpoints([])
    setEditingRoute(null)
    setMapPinMode(false)
    setNewPinCoords(null)
    setNewPinName('')
    setNewPinLocation('')
  }

  const handleOpenCreate = () => {
    resetForm()
    setShowCreateModal(true)
  }

  const handleOpenEdit = (route: Route) => {
    setEditingRoute(route)
    setRouteName(route.name)
    setRouteDescription(route.description || '')
    setSelectedCheckpoints(route.checkpoint_sequence)
    setShowCreateModal(true)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!routeName.trim() || selectedCheckpoints.length < 2) {
      toast.error('Please provide a route name and select at least 2 checkpoints')
      return
    }

    const data = {
      name: routeName,
      description: routeDescription || undefined,
      checkpoint_sequence: selectedCheckpoints,
    }

    if (editingRoute) {
      updateMutation.mutate({ id: editingRoute.id, data })
    } else {
      createMutation.mutate(data)
    }
  }

  const handleToggleCheckpoint = (checkpointId: number) => {
    setSelectedCheckpoints(prev => {
      if (prev.includes(checkpointId)) {
        return prev.filter(id => id !== checkpointId)
      } else {
        return [...prev, checkpointId]
      }
    })
  }

  const handleMoveCheckpoint = (index: number, direction: 'up' | 'down') => {
    const newOrder = [...selectedCheckpoints]
    const targetIndex = direction === 'up' ? index - 1 : index + 1

    if (targetIndex < 0 || targetIndex >= newOrder.length) return

    [newOrder[index], newOrder[targetIndex]] = [newOrder[targetIndex], newOrder[index]]
    setSelectedCheckpoints(newOrder)
  }

  const handleDelete = (route: Route) => {
    if (route.is_default) {
      toast.error('Cannot delete the default route')
      return
    }

    setDeleteDialog({ show: true, route })
  }

  const confirmDelete = () => {
    if (deleteDialog.route) {
      deleteMutation.mutate(deleteDialog.route.id)
    }
  }

  const handleSetDefault = (route: Route) => {
    setSetDefaultDialog({ show: true, route })
  }

  const confirmSetDefault = () => {
    if (setDefaultDialog.route) {
      setDefaultMutation.mutate(setDefaultDialog.route.id)
    }
  }

  const getCheckpointName = (checkpointId: number) => {
    const checkpoint = checkpoints?.find(cp => cp.id === checkpointId)
    return checkpoint ? `${checkpoint.sequence}. ${checkpoint.name}` : `Checkpoint #${checkpointId}`
  }

  if (isLoading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-page">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
          <p className="text-slate-400">Loading routes...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-page">
      <main className="max-w-7xl mx-auto px-4 py-6 sm:py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-50">
              Patrol Routes
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Manage checkpoint sequences for patrols · Total Routes:{' '}
              <span className="font-bold text-accent">{routes?.length || 0}</span>
            </p>
          </div>
          <button
            onClick={handleOpenCreate}
            className="btn btn-primary"
          >
            <svg className="w-5 h-5 mr-2 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Create New Route
          </button>
        </div>

        {/* Routes List */}
        {routes && routes.length > 0 ? (
          <div className="grid grid-cols-1 gap-6">
            {routes.map((route) => (
              <div
                key={route.id}
                className="card "
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-2xl font-bold text-white">{route.name}</h3>
                      {route.is_default && (
                        <span className="badge badge-success text-xs">DEFAULT</span>
                      )}
                      {!route.is_active && (
                        <span className="badge badge-danger text-xs">INACTIVE</span>
                      )}
                    </div>
                    {route.description && (
                      <p className="text-slate-400 text-sm mb-3">{route.description}</p>
                    )}
                    <p className="text-slate-300 text-sm">
                      <span className="font-semibold text-accent">{route.checkpoint_count}</span> checkpoints in sequence
                    </p>
                  </div>

                  <div className="flex gap-2">
                    {!route.is_default && (
                      <button
                        onClick={() => handleSetDefault(route)}
                        className="btn btn-secondary text-sm"
                        title="Set as default"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                        </svg>
                      </button>
                    )}
                    <button
                      onClick={() => handleOpenEdit(route)}
                      className="btn btn-secondary text-sm"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    {!route.is_default && (
                      <button
                        onClick={() => handleDelete(route)}
                        className="btn btn-danger text-sm"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>

                {/* Checkpoint Sequence */}
                <div className="p-4 bg-card/50 rounded-xl border border-border/50">
                  <p className="text-xs text-slate-500 uppercase font-semibold mb-3">Checkpoint Sequence:</p>
                  <div className="flex flex-wrap gap-2">
                    {route.checkpoint_sequence.map((checkpointId, index) => (
                      <div key={index} className="flex items-center">
                        <div className="px-3 py-1 bg-cyan-500/20 border border-accent/30 rounded-lg text-accent text-sm font-semibold">
                          {getCheckpointName(checkpointId)}
                        </div>
                        {index < route.checkpoint_sequence.length - 1 && (
                          <svg className="w-4 h-4 mx-1 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                          </svg>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="card  text-center py-12">
            <svg className="w-16 h-16 text-slate-600 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
            </svg>
            <p className="text-slate-400 text-lg">No routes created yet</p>
            <p className="text-slate-500 text-sm mt-2">Create your first patrol route to get started</p>
          </div>
        )}
      </main>

      {/* Create/Edit Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="card max-w-5xl w-full max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-50">
                  {editingRoute ? 'Edit Route' : 'Create New Route'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Click checkpoints on the floor map to build the route or pin a new checkpoint
                </p>
              </div>
              <button
                onClick={() => {
                  resetForm()
                  setShowCreateModal(false)
                }}
                className="text-slate-400 hover:text-white transition-colors"
                aria-label="Close modal"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Interactive Floor Map Builder */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMapPinMode(false)
                          setNewPinCoords(null)
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          !mapPinMode
                            ? 'bg-accent/20 text-accent border-accent'
                            : 'bg-slate-800 text-slate-300 border-border hover:bg-slate-700'
                        }`}
                      >
                        Select Route Pins
                      </button>
                      <button
                        type="button"
                        onClick={() => setMapPinMode(true)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          mapPinMode
                            ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                            : 'bg-slate-800 text-slate-300 border-border hover:bg-slate-700'
                        }`}
                      >
                        + Pin New Checkpoint
                      </button>
                    </div>
                    {selectedCheckpoints.length > 0 && (
                      <span className="text-xs text-slate-400">
                        {selectedCheckpoints.length} checkpoint{selectedCheckpoints.length !== 1 ? 's' : ''} in route
                      </span>
                    )}
                  </div>

                  <FloorMap
                    checkpoints={(checkpoints || []).map(cp => ({
                      ...cp,
                      x: cp.x ?? 0,
                      y: cp.y ?? 0,
                    }))}
                    showRoute={false}
                    interactive={!mapPinMode}
                    pinMode={mapPinMode}
                    enableZoom={true}
                    compactLegend={true}
                    routeSequenceIds={selectedCheckpoints}
                    onCheckpointClick={(cp) => {
                      if (!mapPinMode) handleToggleCheckpoint(cp.id)
                    }}
                    onMapClick={(coords) => {
                      if (mapPinMode) setNewPinCoords(coords)
                    }}
                    draftPin={
                      mapPinMode && newPinCoords
                        ? { x: newPinCoords.x, y: newPinCoords.y, label: newPinName || 'New Pin' }
                        : null
                    }
                  />

                  {/* Inline Quick-Create Checkpoint at Pinned Location */}
                  {mapPinMode && newPinCoords && (
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-amber-300">
                          New Checkpoint at X: {newPinCoords.x}, Y: {newPinCoords.y}
                        </span>
                        <button
                          type="button"
                          onClick={() => setNewPinCoords(null)}
                          className="text-xs text-slate-400 hover:text-white"
                        >
                          Clear
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={newPinName}
                          onChange={(e) => setNewPinName(e.target.value)}
                          className="input py-2 text-sm"
                          placeholder="Checkpoint name *"
                        />
                        <input
                          type="text"
                          value={newPinLocation}
                          onChange={(e) => setNewPinLocation(e.target.value)}
                          className="input py-2 text-sm"
                          placeholder="Location (optional)"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={!newPinName.trim() || createPinMutation.isPending}
                        onClick={() => createPinMutation.mutate(newPinCoords)}
                        className="btn btn-warning py-2 text-sm w-full"
                      >
                        {createPinMutation.isPending ? 'Creating...' : 'Create Checkpoint & Add to Route'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Form Details & Ordered Sequence */}
                <div className="lg:col-span-5">
              {/* Route Name */}
              <div className="mb-4">
                <label className="block text-sm font-semibold text-accent mb-2">
                  Route Name *
                </label>
                <input
                  type="text"
                  value={routeName}
                  onChange={(e) => setRouteName(e.target.value)}
                  className="input"
                  placeholder="e.g., Day Shift Route, Full Patrol, Quick Round"
                  required
                />
              </div>

              {/* Description */}
              <div className="mb-6">
                <label className="block text-sm font-semibold text-accent mb-2">
                  Description (optional)
                </label>
                <textarea
                  value={routeDescription}
                  onChange={(e) => setRouteDescription(e.target.value)}
                  className="input"
                  rows={2}
                  placeholder="Brief description of this route..."
                />
              </div>

              {/* Checkpoint Selection */}
              <div className="mb-6">
                <label className="block text-sm font-semibold text-accent mb-3">
                  Select Checkpoints * (minimum 2)
                </label>
                <div className="grid grid-cols-1 gap-2 mb-4">
                  {checkpoints?.map((checkpoint) => (
                    <div
                      key={checkpoint.id}
                      className={`p-3 rounded-lg border-2 cursor-pointer transition-all ${
                        selectedCheckpoints.includes(checkpoint.id)
                          ? 'bg-cyan-500/20 border-accent'
                          : 'bg-card/50 border-border hover:border-slate-600'
                      }`}
                      onClick={() => handleToggleCheckpoint(checkpoint.id)}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-white">
                            {checkpoint.sequence}. {checkpoint.name}
                          </p>
                          {checkpoint.location && (
                            <p className="text-sm text-slate-400">{checkpoint.location}</p>
                          )}
                        </div>
                        {selectedCheckpoints.includes(checkpoint.id) && (
                          <svg className="w-6 h-6 text-accent" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                          </svg>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Selected Sequence Order */}
                {selectedCheckpoints.length > 0 && (
                  <div className="p-4 bg-card/50 rounded-xl border border-border/50">
                    <p className="text-xs text-slate-500 uppercase font-semibold mb-3">
                      Route Order ({selectedCheckpoints.length} checkpoints):
                    </p>
                    <div className="space-y-2">
                      {selectedCheckpoints.map((checkpointId, index) => (
                        <div key={checkpointId} className="flex items-center gap-2">
                          <span className="text-slate-500 font-mono text-sm w-8">{index + 1}.</span>
                          <div className="flex-1 px-3 py-2 bg-cyan-500/10 border border-accent/30 rounded-lg text-accent text-sm font-semibold">
                            {getCheckpointName(checkpointId)}
                          </div>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => handleMoveCheckpoint(index, 'up')}
                              disabled={index === 0}
                              className="p-1 text-slate-400 hover:text-accent disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveCheckpoint(index, 'down')}
                              disabled={index === selectedCheckpoints.length - 1}
                              className="p-1 text-slate-400 hover:text-accent disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3 mt-6">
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
                    <span>{editingRoute ? 'Update Route' : 'Create Route'}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetForm()
                    setShowCreateModal(false)
                  }}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={deleteDialog.show}
        onClose={() => setDeleteDialog({ show: false, route: null })}
        onConfirm={confirmDelete}
        title="Delete Route"
        message={`Are you sure you want to delete route "${deleteDialog.route?.name}"?\n\nThis will remove the route from the system. Any patrol rounds using this route will need to be reassigned. This action cannot be undone.`}
        confirmText="Yes, Delete"
        cancelText="Cancel"
        type="danger"
        isLoading={deleteMutation.isPending}
      />

      {/* Set Default Confirmation Dialog */}
      <ConfirmDialog
        isOpen={setDefaultDialog.show}
        onClose={() => setSetDefaultDialog({ show: false, route: null })}
        onConfirm={confirmSetDefault}
        title="Set Default Route"
        message={`Set "${setDefaultDialog.route?.name}" as the default route for new patrol rounds?\n\nThis route will be automatically assigned to new patrols unless a different route is specified.`}
        confirmText="Yes, Set as Default"
        cancelText="Cancel"
        type="success"
        isLoading={setDefaultMutation.isPending}
      />
    </div>
  )
}
