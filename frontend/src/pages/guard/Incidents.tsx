import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { incidentsApi } from '../../api/incidents'
import IncidentReportDialog from '../../components/IncidentReportDialog'
import { formatLocalDate } from '../../utils/dateTime'

const severityColors = {
  low: 'bg-cyan-500/10 text-accent border-accent/30',
  medium: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  high: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
  critical: 'bg-red-500/10 text-red-400 border-red-500/30'
}

const statusColors = {
  reported: 'bg-blue-500/10 text-blue-400',
  in_progress: 'bg-cyan-500/10 text-accent',
  resolved: 'bg-emerald-500/10 text-emerald-400',
  closed: 'bg-slate-500/10 text-slate-400'
}

export default function GuardIncidents() {
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [showReportDialog, setShowReportDialog] = useState(false)

  const { data: incidentsData, isLoading } = useQuery({
    queryKey: ['guardIncidents', selectedStatus],
    queryFn: () => incidentsApi.getIncidents({
      status: selectedStatus !== 'all' ? selectedStatus : undefined
    })
  })

  const incidents = incidentsData?.incidents || []
  const myIncidents = incidents

  return (
    <div className="bg-page">
      <div className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent">
              My Incidents
            </h2>
            <p className="text-slate-400 text-sm mt-1">Issues you've reported</p>
          </div>
          <button
            type="button"
            onClick={() => setShowReportDialog(true)}
            className="btn btn-primary flex items-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Report Issue
          </button>
        </div>

        {/* Filter */}
        <div className="card mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setSelectedStatus('all')}
              className={`px-4 py-2 rounded-lg font-semibold transition-colors ${
                selectedStatus === 'all'
                  ? 'bg-cyan-500/20 text-accent border-2 border-accent'
                  : 'bg-slate-700/50 text-slate-400 hover:bg-slate-700'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setSelectedStatus('reported')}
              className={`px-4 py-2 rounded-lg font-semibold transition-colors ${
                selectedStatus === 'reported'
                  ? 'bg-blue-500/20 text-blue-400 border-2 border-blue-500'
                  : 'bg-slate-700/50 text-slate-400 hover:bg-slate-700'
              }`}
            >
              Reported
            </button>
            <button
              onClick={() => setSelectedStatus('in_progress')}
              className={`px-4 py-2 rounded-lg font-semibold transition-colors ${
                selectedStatus === 'in_progress'
                  ? 'bg-cyan-500/20 text-accent border-2 border-accent'
                  : 'bg-slate-700/50 text-slate-400 hover:bg-slate-700'
              }`}
            >
              In Progress
            </button>
            <button
              onClick={() => setSelectedStatus('resolved')}
              className={`px-4 py-2 rounded-lg font-semibold transition-colors ${
                selectedStatus === 'resolved'
                  ? 'bg-emerald-500/20 text-emerald-400 border-2 border-emerald-500'
                  : 'bg-slate-700/50 text-slate-400 hover:bg-slate-700'
              }`}
            >
              Resolved
            </button>
            <button
              onClick={() => setSelectedStatus('closed')}
              className={`px-4 py-2 rounded-lg font-semibold transition-colors ${
                selectedStatus === 'closed'
                  ? 'bg-slate-500/20 text-slate-300 border-2 border-slate-400'
                  : 'bg-slate-700/50 text-slate-400 hover:bg-slate-700'
              }`}
            >
              Closed
            </button>
          </div>
        </div>

        {/* Incidents List */}
        <div className="space-y-4">
          {isLoading ? (
            <div className="text-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
              <p className="text-slate-400">Loading incidents...</p>
            </div>
          ) : myIncidents.length === 0 ? (
            <div className="card  text-center py-12">
              <svg className="w-16 h-16 mx-auto mb-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-slate-400 text-lg">No incidents reported</p>
              <p className="text-slate-500 text-sm mt-2">Report issues during your patrol rounds</p>
            </div>
          ) : (
            myIncidents.map((incident) => (
              <div
                key={incident.id}
                className={`card  border-2 ${severityColors[incident.severity]}`}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase border-2 ${severityColors[incident.severity]}`}>
                      {incident.severity}
                    </span>
                    <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${statusColors[incident.status]}`}>
                      {incident.status.replace('_', ' ')}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500">
                    {formatLocalDate(incident.created_at)}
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
                  <span className="text-xs capitalize">
                    {incident.incident_type.replace('_', ' ')}
                  </span>
                </div>

                <p className="text-slate-300 mb-3">{incident.description}</p>

                {incident.photo_data && (
                  <div className="mb-3">
                    <a href={incident.photo_data} target="_blank" rel="noreferrer" className="inline-block">
                      <img
                        src={incident.photo_data}
                        alt="Incident attachment"
                        className="h-24 w-24 object-cover rounded-lg border border-border"
                      />
                    </a>
                  </div>
                )}

                {incident.resolution_notes && (
                  <div className="mt-3 p-3 bg-emerald-500/10 border-l-4 border-emerald-500 rounded">
                    <p className="text-sm font-semibold text-emerald-400 mb-1">✓ Resolution:</p>
                    <p className="text-sm text-slate-300">{incident.resolution_notes}</p>
                    {incident.resolver_name && (
                      <p className="text-xs text-slate-500 mt-1">
                        Resolved by {incident.resolver_name}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
      <IncidentReportDialog
        isOpen={showReportDialog}
        onClose={() => setShowReportDialog(false)}
      />
    </div>
  )
}
