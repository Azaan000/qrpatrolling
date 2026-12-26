import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { incidentsApi, Incident } from '../../api/incidents'
import { useAuth } from '../../hooks/useAuth'
import { formatLocalDateTime } from '../../utils/dateTime'

const severityColors = {
  low: 'text-accent bg-cyan-500/10 border-accent/30',
  medium: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
  high: 'text-orange-400 bg-orange-500/10 border-orange-500/30',
  critical: 'text-red-400 bg-red-500/10 border-red-500/30'
}

const statusColors = {
  reported: 'text-blue-400 bg-blue-500/10',
  in_progress: 'text-accent bg-cyan-500/10',
  resolved: 'text-emerald-400 bg-emerald-500/10',
  closed: 'text-slate-400 bg-slate-500/10'
}

export default function IncidentManagement() {
  const { logout } = useAuth()
  const queryClient = useQueryClient()
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [selectedSeverity, setSelectedSeverity] = useState<string>('all')
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null)
  const [resolutionNotes, setResolutionNotes] = useState('')

  const { data: incidentsData, isLoading } = useQuery({
    queryKey: ['incidents', selectedStatus, selectedSeverity],
    queryFn: () => incidentsApi.getIncidents({
      status: selectedStatus !== 'all' ? selectedStatus : undefined,
      severity: selectedSeverity !== 'all' ? selectedSeverity : undefined
    })
  })

  const { data: stats } = useQuery({
    queryKey: ['incidentStats'],
    queryFn: incidentsApi.getIncidentStats
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<Incident> }) =>
      incidentsApi.updateIncident(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incidents'] })
      queryClient.invalidateQueries({ queryKey: ['incidentStats'] })
      queryClient.invalidateQueries({ queryKey: ['adminNavBadges'] })
      setSelectedIncident(null)
      setResolutionNotes('')
    }
  })

  const handleResolve = (incident: Incident) => {
    setSelectedIncident(incident)
  }

  const handleConfirmResolve = () => {
    if (selectedIncident) {
      updateMutation.mutate({
        id: selectedIncident.id,
        data: {
          status: 'resolved',
          resolution_notes: resolutionNotes
        }
      })
    }
  }

  const handleUpdateStatus = (incidentId: number, status: string) => {
    updateMutation.mutate({
      id: incidentId,
      data: { status: status as any }
    })
  }

  const incidents = incidentsData?.incidents || []

  return (
    <div className="min-h-screen bg-gradient-to-br from-page via-page to-page">
      {/* Background Glows */}

      {/* Header */}
      <header className=" bg-card/50 border-b border-border/50 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <Link
                to="/admin"
                className="text-slate-300 hover:text-accent transition-colors"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </Link>
              <div>
                <h1 className="text-3xl font-bold bg-gradient-to-r from-accent to-cyan-400 bg-clip-text text-transparent">
                  Incident Management
                </h1>
                <p className="text-slate-400 text-sm mt-1">Monitor and resolve reported incidents</p>
              </div>
            </div>
            <button
              onClick={logout}
              className="px-4 py-2 bg-slate-700/50 hover:bg-slate-700 text-white rounded-lg transition-colors"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {/* Statistics Cards */}
        {stats && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
            <div className="stat-card">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-400 mb-1 uppercase tracking-wide">Total Incidents</h3>
                  <p className="text-4xl font-bold text-white">{stats.total}</p>
                </div>
                <div className="p-3 bg-accent/20 rounded-xl ">
                  <svg className="w-8 h-8 text-danger-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="stat-card">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-amber-400 mb-1 uppercase tracking-wide">Open</h3>
                  <p className="text-4xl font-bold text-white">{stats.open}</p>
                </div>
                <div className="p-3 bg-amber-500/20 rounded-xl ">
                  <svg className="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="stat-card">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-emerald-400 mb-1 uppercase tracking-wide">Resolved</h3>
                  <p className="text-4xl font-bold text-white">{stats.by_status.resolved || 0}</p>
                </div>
                <div className="p-3 bg-emerald-500/20 rounded-xl ">
                  <svg className="w-8 h-8 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="stat-card">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-red-400 mb-1 uppercase tracking-wide">Critical</h3>
                  <p className="text-4xl font-bold text-white">{stats.by_severity.critical || 0}</p>
                </div>
                <div className="p-3 bg-red-500/20 rounded-xl ">
                  <svg className="w-8 h-8 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="card  mb-6">
          <div className="flex flex-wrap gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-400 mb-2">Status</label>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="px-4 py-2 bg-card/50 border-2 border-border rounded-lg text-white focus:outline-none focus:border-accent"
              >
                <option value="all">All</option>
                <option value="reported">Reported</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-400 mb-2">Severity</label>
              <select
                value={selectedSeverity}
                onChange={(e) => setSelectedSeverity(e.target.value)}
                className="px-4 py-2 bg-card/50 border-2 border-border rounded-lg text-white focus:outline-none focus:border-accent"
              >
                <option value="all">All</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
        </div>

        {/* Incidents List */}
        <div className="space-y-4">
          {isLoading ? (
            <div className="text-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
              <p className="text-slate-400">Loading incidents...</p>
            </div>
          ) : incidents.length === 0 ? (
            <div className="card  text-center py-12">
              <p className="text-slate-400">No incidents found</p>
            </div>
          ) : (
            incidents.map((incident) => (
              <div
                key={incident.id}
                className={`card  border-2 ${severityColors[incident.severity]}`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${severityColors[incident.severity]}`}>
                        {incident.severity}
                      </span>
                      <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${statusColors[incident.status]}`}>
                        {incident.status.replace('_', ' ')}
                      </span>
                      <span className="text-xs text-slate-500">
                        {formatLocalDateTime(incident.created_at)}
                      </span>
                    </div>

                    <h3 className="text-xl font-bold text-white mb-2">{incident.title}</h3>

                    <div className="flex items-center gap-4 text-sm text-slate-400 mb-3">
                      <span className="flex items-center">
                        <svg className="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                        </svg>
                        {incident.checkpoint_name}
                      </span>
                      <span className="flex items-center">
                        <svg className="w-4 h-4 mr-1" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd" />
                        </svg>
                        {incident.reporter_name}
                      </span>
                      <span className="text-xs capitalize">
                        {incident.incident_type.replace('_', ' ')}
                      </span>
                    </div>

                    <p className="text-slate-300 mb-3">{incident.description}</p>

                    {incident.photo_data && (
                      <a
                        href={incident.photo_data}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block mb-3"
                      >
                        <img
                          src={incident.photo_data}
                          alt={`Incident #${incident.id}`}
                          className="h-28 w-auto rounded-lg border border-border object-cover hover:opacity-90"
                        />
                      </a>
                    )}

                    {incident.resolution_notes && (
                      <div className="mt-3 p-3 bg-emerald-500/10 border-l-4 border-emerald-500 rounded">
                        <p className="text-sm font-semibold text-emerald-400 mb-1">Resolution:</p>
                        <p className="text-sm text-slate-300">{incident.resolution_notes}</p>
                        {incident.resolver_name && (
                          <p className="text-xs text-slate-500 mt-1">
                            Resolved by {incident.resolver_name} on{' '}
                            {incident.resolved_at && formatLocalDateTime(incident.resolved_at, '')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 ml-4">
                    {incident.status === 'reported' && (
                      <>
                        <button
                          onClick={() => handleUpdateStatus(incident.id, 'in_progress')}
                          className="px-4 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 text-accent rounded-lg transition-colors text-sm font-semibold"
                        >
                          Start Working
                        </button>
                        <button
                          onClick={() => handleResolve(incident)}
                          className="px-4 py-2 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 rounded-lg transition-colors text-sm font-semibold"
                        >
                          Resolve
                        </button>
                      </>
                    )}

                    {incident.status === 'in_progress' && (
                      <button
                        onClick={() => handleResolve(incident)}
                        className="px-4 py-2 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 rounded-lg transition-colors text-sm font-semibold"
                      >
                        Resolve
                      </button>
                    )}

                    {incident.status === 'resolved' && (
                      <button
                        onClick={() => handleUpdateStatus(incident.id, 'closed')}
                        className="px-4 py-2 bg-slate-500/20 hover:bg-slate-500/30 text-slate-400 rounded-lg transition-colors text-sm font-semibold"
                      >
                        Close
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Resolution Dialog */}
      {selectedIncident && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl shadow-2xl max-w-2xl w-full border-2 border-emerald-500/30">
            <div className="p-6 border-b border-border/50">
              <h2 className="text-2xl font-bold text-emerald-400">Resolve Incident</h2>
              <p className="text-slate-400 text-sm mt-1">{selectedIncident.title}</p>
            </div>

            <div className="p-6">
              <label className="block text-sm font-semibold text-slate-300 mb-2">
                Resolution Notes
              </label>
              <textarea
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                placeholder="Describe how the incident was resolved..."
                rows={6}
                className="w-full px-4 py-3 bg-card/50 border-2 border-border rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors resize-none"
              />

              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => {
                    setSelectedIncident(null)
                    setResolutionNotes('')
                  }}
                  className="flex-1 px-6 py-3 bg-slate-700/50 hover:bg-slate-700 text-white rounded-xl transition-colors font-semibold"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmResolve}
                  disabled={!resolutionNotes.trim() || updateMutation.isPending}
                  className="flex-1 px-6 py-3 bg-gradient-to-r from-emerald-500 to-green-500 hover:from-emerald-600 hover:to-green-600 text-white rounded-xl transition-all font-semibold disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-emerald-500/20"
                >
                  {updateMutation.isPending ? 'Resolving...' : 'Mark as Resolved'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
