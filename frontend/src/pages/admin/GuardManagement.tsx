import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi, Guard } from '../../api/admin'
import ConfirmDialog from '../../components/ConfirmDialog'
import { ResponsiveTable, Column } from '../../components/ui'
import PasswordInput from '../../components/ui/PasswordInput'
import { toast } from '../../components/ui/Toast'
import { formatLocalDate } from '../../utils/dateTime'

export default function GuardManagement() {
  const [showForm, setShowForm] = useState(false)
  const [editingGuard, setEditingGuard] = useState<Guard | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ show: boolean; guardId: number; guardName: string } | null>(null)
  const [resetDialog, setResetDialog] = useState<{ guardId: number; guardName: string } | null>(null)
  const [resetPasswordValue, setResetPasswordValue] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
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
      toast.success('Guard created successfully')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to create guard')
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<Guard> }) =>
      adminApi.updateGuard(id, data),
    onSuccess: (updated, vars) => {
      queryClient.invalidateQueries({ queryKey: ['guards'] })
      queryClient.invalidateQueries({ queryKey: ['pendingGuards'] })
      queryClient.invalidateQueries({ queryKey: ['adminNavBadges'] })
      setEditingGuard(null)
      setShowForm(false)
      if (typeof vars.data.active === 'boolean') {
        toast.success(vars.data.active ? `${updated.name} activated` : `${updated.name} marked inactive`)
      } else {
        toast.success('Guard updated successfully')
      }
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to update guard')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: adminApi.deleteGuard,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['guards'] })
      queryClient.invalidateQueries({ queryKey: ['pendingGuards'] })
      queryClient.invalidateQueries({ queryKey: ['adminNavBadges'] })
      setDeleteDialog(null)
      toast.success('Guard account permanently deleted')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to delete guard')
    },
  })

  const resetPasswordMutation = useMutation({
    mutationFn: ({ id, newPassword }: { id: number; newPassword: string }) =>
      adminApi.resetGuardPassword(id, newPassword),
    onSuccess: () => {
      toast.success(`Password reset for ${resetDialog?.guardName || 'guard'}`)
      setResetDialog(null)
      setResetPasswordValue('')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to reset password')
    },
  })

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const emailVal = (formData.get('username') as string).trim()
    const phoneVal = ((formData.get('phone') as string) || '').trim()
    const data: any = {
      username: emailVal,
      email: emailVal,
      name: (formData.get('name') as string).trim(),
      phone: phoneVal,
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

  const isGuardActive = (guard: Guard) =>
    guard.active !== undefined ? guard.active : guard.status === 'approved'

  const handleToggleActive = (guard: Guard) => {
    updateMutation.mutate({
      id: guard.id,
      data: { active: !isGuardActive(guard) },
    })
  }

  // Filter and search guards
  const filteredGuards = useMemo(() => {
    if (!guards) return []

    return guards.filter((guard) => {
      const active = isGuardActive(guard)
      // Status filter
      if (statusFilter === 'active' && !active) return false
      if (statusFilter === 'inactive' && active) return false

      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase()
        const emailOrUser = (guard.email || guard.username || '').toLowerCase()
        return (
          guard.name.toLowerCase().includes(query) ||
          emailOrUser.includes(query) ||
          (guard.phone && guard.phone.toLowerCase().includes(query)) ||
          (guard.device_id && guard.device_id.toLowerCase().includes(query)) ||
          (guard.guard_id && guard.guard_id.toLowerCase().includes(query))
        )
      }

      return true
    })
  }, [guards, searchQuery, statusFilter])

  const columns: Column<Guard>[] = [
    {
      key: 'guard_id',
      label: 'Guard ID',
      mobileLabel: 'ID',
      render: (guard) => (
        <span className="font-mono text-accent font-semibold">
          {(guard as any).guard_id || `GRD-${String(guard.id).padStart(4, '0')}`}
        </span>
      ),
    },
    {
      key: 'name',
      label: 'Name',
      render: (guard) => (
        <span className="font-semibold text-slate-50">{guard.name}</span>
      ),
    },
    {
      key: 'email',
      label: 'Email / Username',
      render: (guard) => (
        <span className="text-slate-300">{guard.email || guard.username || '-'}</span>
      ),
    },
    {
      key: 'phone',
      label: 'Phone',
      render: (guard) =>
        guard.phone ? (
          <a
            href={`tel:${guard.phone}`}
            onClick={(e) => e.stopPropagation()}
            className="text-accent hover:underline font-mono text-sm"
          >
            {guard.phone}
          </a>
        ) : (
          <span className="text-slate-500">-</span>
        ),
    },
    {
      key: 'device_id',
      label: 'Device ID',
      mobileHide: true,
      render: (guard) => (
        <span className="font-mono text-sm">{guard.device_id || '-'}</span>
      ),
    },
    {
      key: 'active',
      label: 'Status',
      render: (guard) =>
        guard.role === 'admin' ? (
          <span className="px-3 py-1 text-xs font-semibold rounded-full bg-accent/20 text-accent border border-accent/30">
            Admin
          </span>
        ) : (
          <button
            onClick={(e) => {
              e.stopPropagation()
              handleToggleActive(guard)
            }}
            disabled={updateMutation.isPending}
            className={`px-3 py-1 text-xs font-semibold rounded-full transition-colors ${
              isGuardActive(guard)
                ? 'bg-success/20 text-success border border-success/30 hover:bg-success/30'
                : 'bg-slate-700/50 text-slate-400 border border-slate-600 hover:bg-slate-700'
            }`}
          >
            {isGuardActive(guard) ? 'Active' : 'Inactive'}
          </button>
        ),
    },
    {
      key: 'created_at',
      label: 'Created',
      mobileHide: true,
      render: (guard) => formatLocalDate(guard.created_at),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (guard) => (
        <div className="flex gap-3 justify-end">
          <button
            onClick={(e) => {
              e.stopPropagation()
              setEditingGuard(guard)
              setShowForm(true)
            }}
            className="text-accent hover:text-accent/80 font-semibold"
          >
            Edit
          </button>
          {guard.role !== 'admin' && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setResetPasswordValue('')
                  setResetDialog({ guardId: guard.id, guardName: guard.name })
                }}
                className="text-sky-400 hover:text-sky-300 font-semibold"
              >
                Reset PW
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  handleToggleActive(guard)
                }}
                disabled={updateMutation.isPending}
                className={`font-semibold ${
                  isGuardActive(guard)
                    ? 'text-amber-400 hover:text-amber-300'
                    : 'text-emerald-400 hover:text-emerald-300'
                }`}
              >
                {isGuardActive(guard) ? 'Deactivate' : 'Activate'}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  handleDelete(guard.id, guard.name)
                }}
                disabled={deleteMutation.isPending}
                className="text-danger hover:text-danger/80 font-semibold"
              >
                Delete
              </button>
            </>
          )}
        </div>
      ),
    },
  ]

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-page">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
        <p className="text-slate-400">Loading guards...</p>
      </div>
    </div>
  }

  return (
    <div className="min-h-screen bg-page">
      <header className="bg-card border-b border-border">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <Link to="/admin" className="text-accent hover:text-accent/80 mr-4 font-semibold">
                ← Back
              </Link>
              <h1 className="text-2xl font-bold text-slate-50">
                Guard Management
              </h1>
            </div>
            <button
              onClick={() => {
                setEditingGuard(null)
                setShowForm(true)
              }}
              className="btn bg-accent hover:bg-accent/90 text-slate-900 font-bold"
            >
              + Add Guard
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {/* Search and Filter */}
        <div className="card mb-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1">
              <label className="block text-sm font-semibold text-accent mb-2">
                Search Guards
              </label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, username, device ID..."
                className="input"
              />
            </div>
            <div className="sm:w-48">
              <label className="block text-sm font-semibold text-accent mb-2">
                Status Filter
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                className="input"
              >
                <option value="all">All Guards</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
            </div>
          </div>
          {(searchQuery || statusFilter !== 'all') && (
            <div className="mt-3 flex items-center justify-between text-sm">
              <span className="text-slate-400">
                Showing {filteredGuards.length} of {guards?.length || 0} guards
              </span>
              {(searchQuery || statusFilter !== 'all') && (
                <button
                  onClick={() => {
                    setSearchQuery('')
                    setStatusFilter('all')
                  }}
                  className="text-accent hover:text-accent/80 font-semibold"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </div>
        {/* Form Modal */}
        {showForm && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
            <div className="card max-w-md w-full">
              <h2 className="text-xl font-bold text-slate-50 mb-4">
                {editingGuard ? 'Edit Guard' : 'Add New Guard'}
              </h2>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-accent mb-2">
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
                  <label className="block text-sm font-semibold text-accent mb-2">
                    Email *
                  </label>
                  <input
                    name="username"
                    type="email"
                    defaultValue={editingGuard?.email || editingGuard?.username || ''}
                    className="input"
                    required
                    placeholder="e.g., guard@company.com"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-accent mb-2">
                    Phone Number
                  </label>
                  <input
                    name="phone"
                    type="tel"
                    defaultValue={editingGuard?.phone || ''}
                    className="input"
                    placeholder="e.g., +92 300 1234567"
                  />
                </div>

                {!editingGuard && (
                  <div>
                    <label className="block text-sm font-semibold text-accent mb-2">
                      Password *
                    </label>
                    <PasswordInput
                      name="password"
                      className="input"
                      required
                      minLength={8}
                      placeholder="At least 8 characters"
                    />
                  </div>
                )}

                <div className="flex gap-2 pt-4">
                  <button
                    type="submit"
                    disabled={createMutation.isPending || updateMutation.isPending}
                    className="flex-1 btn bg-accent hover:bg-accent/90 text-slate-900 font-bold"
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
                    className="flex-1 btn btn-secondary"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Guards Table */}
        <ResponsiveTable
          data={filteredGuards}
          columns={columns}
          keyExtractor={(guard) => guard.id}
          emptyMessage={
            searchQuery || statusFilter !== 'all'
              ? 'No guards match your search criteria'
              : 'No guards yet. Add your first guard to get started.'
          }
          mobileCardRender={(guard) => (
            <div className="space-y-2">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold text-slate-50">{guard.name}</p>
                  <p className="text-sm text-slate-400">{guard.email || guard.username || '-'}</p>
                  {guard.phone && (
                    <a
                      href={`tel:${guard.phone}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-xs font-mono text-accent hover:underline mt-0.5 inline-block"
                    >
                      {guard.phone}
                    </a>
                  )}
                </div>
                <span className="font-mono text-xs text-accent">
                  {guard.guard_id || `GRD-${String(guard.id).padStart(4, '0')}`}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border">
                {guard.role === 'admin' ? (
                  <span className="px-3 py-1 text-xs font-semibold rounded-full bg-accent/20 text-accent border border-accent/30">
                    Admin
                  </span>
                ) : (
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      handleToggleActive(guard)
                    }}
                    disabled={updateMutation.isPending}
                    className={`px-3 py-1 text-xs font-semibold rounded-full ${
                      isGuardActive(guard)
                        ? 'bg-success/20 text-success border border-success/30'
                        : 'bg-slate-700/50 text-slate-400 border border-slate-600'
                    }`}
                  >
                    {isGuardActive(guard) ? 'Active' : 'Inactive'}
                  </button>
                )}
                <div className="flex gap-3">
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      setEditingGuard(guard)
                      setShowForm(true)
                    }}
                    className="text-accent hover:text-accent/80 font-semibold text-sm"
                  >
                    Edit
                  </button>
                  {guard.role !== 'admin' && (
                    <>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setResetPasswordValue('')
                          setResetDialog({ guardId: guard.id, guardName: guard.name })
                        }}
                        className="text-sky-400 hover:text-sky-300 font-semibold text-sm"
                      >
                        Reset PW
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleToggleActive(guard)
                        }}
                        disabled={updateMutation.isPending}
                        className={`font-semibold text-sm ${
                          isGuardActive(guard)
                            ? 'text-amber-400 hover:text-amber-300'
                            : 'text-emerald-400 hover:text-emerald-300'
                        }`}
                      >
                        {isGuardActive(guard) ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDelete(guard.id, guard.name)
                        }}
                        className="text-danger hover:text-danger/80 font-semibold text-sm"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        />
      </main>

      {/* Reset Password Dialog */}
      {resetDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-card border border-border rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-xl font-bold text-slate-50 mb-1">Reset Guard Password</h3>
            <p className="text-sm text-slate-400 mb-5">
              Set a new temporary password for <span className="text-slate-200 font-semibold">{resetDialog.guardName}</span>.
              They can change it later from their menu.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (resetPasswordValue.length < 6) {
                  toast.error('Password must be at least 6 characters')
                  return
                }
                resetPasswordMutation.mutate({
                  id: resetDialog.guardId,
                  newPassword: resetPasswordValue,
                })
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  New Password (min 6 characters)
                </label>
                <PasswordInput
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  className="input"
                  placeholder="Enter temporary password"
                  minLength={6}
                  required
                  autoFocus
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setResetDialog(null)
                    setResetPasswordValue('')
                  }}
                  className="btn bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetPasswordMutation.isPending}
                  className="btn btn-primary disabled:opacity-50"
                >
                  {resetPasswordMutation.isPending ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteDialog && (
        <ConfirmDialog
          isOpen={deleteDialog.show}
          onClose={() => setDeleteDialog(null)}
          onConfirm={confirmDelete}
          title="Delete Guard Account"
          message={`Are you sure you want to permanently delete "${deleteDialog.guardName}"?\n\nThis will delete their account, login access, schedules, and reported scans/incidents. If you only want to block login while keeping history, click Cancel and use Deactivate instead.`}
          confirmText="Yes, Delete Permanently"
          cancelText="Cancel"
          type="danger"
          isLoading={deleteMutation.isPending}
        />
      )}
    </div>
  )
}
