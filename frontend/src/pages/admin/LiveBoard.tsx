import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { roundsApi, checkpointsApi } from '../../api/rounds'
import { adminApi } from '../../api/admin'
import { apiClient } from '../../api/client'
import FloorMap from '../../components/FloorMap'
import { useSSE } from '../../hooks/useSSE'
import { formatLocalDateTime, parseUtcDate } from '../../utils/dateTime'

interface SSEEvent {
  type: string
  data: any
}

export default function LiveBoard() {
  const queryClient = useQueryClient()
  const [events, setEvents] = useState<SSEEvent[]>([])
  const [selectedRoundId, setSelectedRoundId] = useState<number | null>(null)

  // Fetch initial data
  const { data: guards = [] } = useQuery({
    queryKey: ['guards'],
    queryFn: adminApi.getGuards,
    // Removed polling - using SSE
  })

  const { data: checkpoints = [] } = useQuery({
    queryKey: ['checkpoints'],
    queryFn: () => checkpointsApi.getAll(),
  })

  const { data: activeRounds = [] } = useQuery({
    queryKey: ['activeRounds'],
    queryFn: async () => {
      const response = await roundsApi.getRoundHistory(50)
      return response.filter(r => r.status === 'in_progress' || r.status === 'open')
    },
    // Removed polling - using SSE
  })

  const { data: allRounds = [] } = useQuery({
    queryKey: ['allRounds'],
    queryFn: () => roundsApi.getRoundHistory(100),
    // Removed polling - using SSE
  })

  const toLocalDateStr = (d: Date) => {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  const nowDate = new Date()
  const todayStr = toLocalDateStr(nowDate)
  const yesterdayDate = new Date(nowDate)
  yesterdayDate.setDate(nowDate.getDate() - 1)
  const yesterdayStr = toLocalDateStr(yesterdayDate)

  const { data: todaySchedules = [] } = useQuery({
    queryKey: ['liveBoardSchedules', todayStr],
    queryFn: async () => {
      const response = await apiClient.get('/schedules', {
        params: { start_date: yesterdayStr, end_date: todayStr },
      })
      const list = response.data.schedules || []
      return list.filter((s: any) => {
        if (s.scheduled_date === todayStr) return true
        const isOvernight = s.start_time && s.end_time && s.end_time <= s.start_time
        return s.scheduled_date === yesterdayStr && (isOvernight || s.status === 'in_progress')
      })
    },
    retry: false,
  })

  const { data: selectedRoundDetails } = useQuery({
    queryKey: ['roundDetails', selectedRoundId],
    queryFn: () => roundsApi.getRoundById(selectedRoundId!),
    enabled: selectedRoundId !== null,
    // Removed polling - using SSE
  })

  // Auto-select an active in-progress round when none is selected
  useEffect(() => {
    if (selectedRoundId !== null) return
    const inProgress = activeRounds.find((r: any) => r.status === 'in_progress')
    if (inProgress) {
      setSelectedRoundId(inProgress.id)
    }
  }, [activeRounds, selectedRoundId])

  // Connect to SSE for real-time updates
  const { isConnected: connected } = useSSE({
    onEvent: (event) => {
      // Add event to the feed
      setEvents(prev => [event, ...prev].slice(0, 50))

      // Invalidate queries based on event type
      if (event.type === 'round_started') {
        queryClient.invalidateQueries({ queryKey: ['activeRounds'] })
        queryClient.invalidateQueries({ queryKey: ['allRounds'] })
        queryClient.invalidateQueries({ queryKey: ['guards'] })
        if (event.data?.round?.id && selectedRoundId === null) {
          setSelectedRoundId(event.data.round.id)
        }
      }

      if (event.type === 'scan' || event.type === 'scan_recorded' || event.type === 'checkpoint_scanned') {
        queryClient.invalidateQueries({ queryKey: ['activeRounds'] })
        queryClient.invalidateQueries({ queryKey: ['allRounds'] })
        queryClient.invalidateQueries({ queryKey: ['roundDetails'] })
      }

      if (event.type === 'round_ended') {
        queryClient.invalidateQueries({ queryKey: ['activeRounds'] })
        queryClient.invalidateQueries({ queryKey: ['allRounds'] })
        queryClient.invalidateQueries({ queryKey: ['roundDetails'] })
      }
    },
    onConnected: () => {
      console.log('LiveBoard connected to real-time updates')
    }
  })

  const getEventIcon = (type: string) => {
    switch (type) {
      case 'round_started':
        return (
          <svg className="w-5 h-5 text-green-400" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
          </svg>
        )
      case 'checkpoint_scanned':
      case 'scan':
        return (
          <svg className="w-5 h-5 text-accent" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
          </svg>
        )
      case 'round_ended':
        return (
          <svg className="w-5 h-5 text-amber-400" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8 7a1 1 0 00-1 1v4a1 1 0 001 1h4a1 1 0 001-1V8a1 1 0 00-1-1H8z" clipRule="evenodd" />
          </svg>
        )
      default:
        return (
          <svg className="w-5 h-5 text-slate-400" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
          </svg>
        )
    }
  }

  const getEventMessage = (event: SSEEvent) => {
    switch (event.type) {
      case 'round_started':
        return `Round #${event.data.round?.id} started by ${event.data.guard || 'Guard'}`
      case 'checkpoint_scanned':
        return `${event.data.checkpoint?.name || 'Checkpoint'} scanned in Round #${event.data.round?.id}`
      case 'scan':
        return event.data.action === 'checkpoint_scanned'
          ? `Checkpoint scanned in Round #${event.data.round?.id}`
          : `Scan: ${event.data.action}`
      case 'round_ended':
        return `Round #${event.data.round?.id} ended - ${event.data.complete ? 'Complete' : 'Incomplete'}`
      default:
        return JSON.stringify(event.data).slice(0, 100)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-page via-page to-page">

      <main className="max-w-7xl mx-auto px-4 py-6 sm:py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-50">
            Live Monitoring Board
          </h2>
          <p className="text-sm text-slate-400 mt-1 flex items-center">
            <span className={`w-2 h-2 rounded-full mr-2 ${connected ? 'bg-success animate-pulse' : 'bg-red-500'}`}></span>
            {connected ? 'Connected' : 'Disconnected'} - Real-time patrol tracking
          </p>
        </div>
        {/* Stats Row */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-accent mb-1 uppercase tracking-wide">Active Guards</h3>
                <p className="text-4xl font-bold text-white">{guards.filter(g => g.status === 'approved').length}</p>
              </div>
              <div className="p-3 bg-cyan-500/20 rounded-xl ">
                <svg className="w-8 h-8 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              </div>
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-emerald-400 mb-1 uppercase tracking-wide">Active Rounds</h3>
                <p className="text-4xl font-bold text-white">{activeRounds.length}</p>
              </div>
              <div className="p-3 bg-emerald-500/20 rounded-xl ">
                <svg className="w-8 h-8 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </div>
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-info mb-1 uppercase tracking-wide">Checkpoints</h3>
                <p className="text-4xl font-bold text-white">{checkpoints.length}</p>
              </div>
              <div className="p-3 bg-info/20 rounded-xl ">
                <svg className="w-8 h-8 text-info" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                </svg>
              </div>
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-amber-400 mb-1 uppercase tracking-wide">Live Events</h3>
                <p className="text-4xl font-bold text-white">{events.length}</p>
              </div>
              <div className="p-3 bg-amber-500/20 rounded-xl ">
                <svg className="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
            </div>
          </div>
        </div>

        {/* Guard Shift Progress */}
        {todaySchedules.length > 0 && (
          <div className="card mb-6">
            <h2 className="text-lg font-bold text-slate-50 mb-4">Today's Guard Shift Progress</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {todaySchedules.map((sched: any) => {
                const expected = sched.expected_rounds || sched.rounds_per_shift || 1
                const shiftStart = new Date(`${sched.scheduled_date}T${sched.start_time}:00`)
                const shiftEnd = new Date(`${sched.scheduled_date}T${sched.end_time}:00`)
                if (shiftEnd <= shiftStart) {
                  shiftEnd.setDate(shiftEnd.getDate() + 1)
                }
                const winStart = shiftStart.getTime() - 15 * 60 * 1000
                const winEnd = shiftEnd.getTime() + 60 * 60 * 1000

                const guardRounds = allRounds.filter((r: any) => {
                  const matchesGuard =
                    r.assigned_guard?.id === sched.guard_id || r.actual_guard?.id === sched.guard_id
                  if (!matchesGuard) return false
                  const d = parseUtcDate(r.scheduled_for || r.started_at || r.closed_at)
                  if (!d) return false
                  const t = d.getTime()
                  return t >= winStart && t <= winEnd
                })
                const completed = guardRounds.filter((r: any) => r.status === 'complete').length
                const missed = guardRounds.filter((r: any) => r.status === 'missed').length
                const isDone = sched.status === 'completed' || completed >= expected
                const isMissed = sched.status === 'no_show' || (!isDone && missed >= expected && expected > 0)
                const nowHm = new Date().toTimeString().slice(0, 5)
                const nextTime = !isDone && !isMissed
                  ? (sched.expected_round_times || []).find((t: string) => t >= nowHm)
                  : undefined
                return (
                  <div key={sched.id} className="p-4 bg-card/60 rounded-xl border border-border/60">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold text-white truncate">{sched.guard_name || `Guard #${sched.guard_id}`}</span>
                      <span className={`text-xs font-mono px-2 py-0.5 rounded shrink-0 ${
                        isDone
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : isMissed
                          ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                          : 'bg-cyan-500/20 text-cyan-300'
                      }`}>
                        {isDone
                          ? `Completed (${completed}/${expected})`
                          : isMissed
                          ? `Missed (${completed}/${expected})`
                          : `${completed} / ${expected} rounds`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {sched.shift_template_name ? `${sched.shift_template_name} · ` : ''}
                      {sched.start_time} – {sched.end_time}
                      {nextTime ? ` · Next: ${nextTime}` : ''}
                      {!isMissed && missed > 0 && (
                        <span className="text-red-400 font-semibold"> · {missed} missed</span>
                      )}
                      {sched.guard_phone && (
                        <>
                          {' · '}
                          <a href={`tel:${sched.guard_phone}`} className="text-accent hover:underline font-mono">
                            {sched.guard_phone}
                          </a>
                        </>
                      )}
                    </p>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Round Selector */}
        <div className="card  mb-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-slate-50 flex items-center">
              <svg className="w-6 h-6 mr-2 text-accent " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
              Select Round to Monitor
            </h2>
            <select
              value={selectedRoundId || ''}
              onChange={(e) => setSelectedRoundId(e.target.value ? Number(e.target.value) : null)}
              className="px-4 py-2 bg-card/50 border border-border/50 rounded-lg text-white focus:outline-none focus:border-accent transition-colors"
            >
              <option value="">-- Select a Round --</option>
              <optgroup label="Active Rounds">
                {allRounds.filter((r: any) => r.status === 'in_progress' || r.status === 'open').map((round: any) => (
                  <option key={round.id} value={round.id}>
                    Round #{round.id} - {round.actual_guard?.name || round.assigned_guard?.name || 'No Guard'} ({round.status})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Completed Rounds">
                {allRounds.filter((r: any) => r.status === 'complete').map((round: any) => (
                  <option key={round.id} value={round.id}>
                    Round #{round.id} - {round.actual_guard?.name || round.assigned_guard?.name || 'No Guard'} (Complete)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Other Rounds">
                {allRounds.filter((r: any) => r.status !== 'in_progress' && r.status !== 'open' && r.status !== 'complete').map((round: any) => (
                  <option key={round.id} value={round.id}>
                    Round #{round.id} - {round.actual_guard?.name || round.assigned_guard?.name || 'No Guard'} ({round.status})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        </div>

        {/* Selected Round Details */}
        {selectedRoundId && selectedRoundDetails && (
          <div className="card  mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-2xl font-bold text-slate-50 flex items-center">
                <svg className="w-7 h-7 mr-3 text-accent " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Round #{selectedRoundDetails.id} - {selectedRoundDetails.actual_guard?.name || selectedRoundDetails.assigned_guard?.name || 'No Guard'}
              </h2>
              <span className={`badge ${
                selectedRoundDetails.status === 'complete' ? 'badge-success' :
                selectedRoundDetails.status === 'in_progress' ? 'badge-info' :
                selectedRoundDetails.status === 'incomplete' ? 'badge-warning' :
                'badge-secondary'
              }`}>
                {selectedRoundDetails.status.replace('_', ' ').toUpperCase()}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <div className="p-4 bg-card/50 rounded-lg border border-border/50">
                <p className="text-sm text-slate-400 mb-1">Started</p>
                <p className="text-lg font-semibold text-white">
                  {formatLocalDateTime(selectedRoundDetails.started_at, 'Not started')}
                </p>
              </div>
              <div className="p-4 bg-card/50 rounded-lg border border-border/50">
                <p className="text-sm text-slate-400 mb-1">Completed</p>
                <p className="text-lg font-semibold text-white">
                  {formatLocalDateTime(selectedRoundDetails.closed_at, '—')}
                </p>
              </div>
              <div className="p-4 bg-card/50 rounded-lg border border-border/50">
                <p className="text-sm text-slate-400 mb-1">Progress</p>
                <p className="text-lg font-semibold text-white">
                  {selectedRoundDetails.scans?.length || 0} / {checkpoints.length} checkpoints
                </p>
              </div>
            </div>

            {/* Floor Map for Selected Round */}
            {(() => {
              const validScans = (selectedRoundDetails.scans || []).filter((s: any) => s.valid !== false)
              const scannedIds = new Set(validScans.map((s: any) => s.checkpoint_id))
              const orderedCps = [...checkpoints].sort(
                (a: any, b: any) => (a.sequence || a.id) - (b.sequence || b.id)
              )
              const nextCp =
                selectedRoundDetails.status === 'in_progress'
                  ? orderedCps.find((cp: any) => !scannedIds.has(cp.id))
                  : undefined
              const missedIds =
                selectedRoundDetails.status === 'incomplete' || selectedRoundDetails.status === 'missed'
                  ? orderedCps.filter((cp: any) => !scannedIds.has(cp.id)).map((cp: any) => cp.id)
                  : []
              return (
                <div className="mb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-xl font-bold text-white flex items-center">
                      <svg className="w-6 h-6 mr-2 text-info" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                      </svg>
                      Floor Map
                    </h3>
                    {nextCp && (
                      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                        Next Checkpoint: #{nextCp.sequence || nextCp.id} {nextCp.name}
                      </span>
                    )}
                  </div>
                  <FloorMap
                    checkpoints={orderedCps.map((cp: any) => ({
                      ...cp,
                      x: 0,
                      y: 0,
                      sequence: cp.sequence || cp.id,
                    }))}
                    scans={validScans.map((scan: any) => ({
                      ...scan,
                      timestamp: scan.server_time || scan.client_time || scan.timestamp,
                    }))}
                    currentCheckpointId={nextCp?.id}
                    missedCheckpointIds={missedIds}
                    showRoute={true}
                    interactive={true}
                  />
                </div>
              )
            })()}

            {/* Guard Details Card - For Completed Patrols */}
            {selectedRoundDetails.status === 'complete' && (selectedRoundDetails.actual_guard || selectedRoundDetails.assigned_guard) && (
              <div className="mb-4">
                <h3 className="text-xl font-bold text-white mb-3 flex items-center">
                  <svg className="w-6 h-6 mr-2 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  Guard Who Completed Patrol
                </h3>
                <div className="p-6 bg-gradient-to-br from-accent/10 to-info/10 rounded-xl border-2 border-accent/30">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex items-center space-x-4">
                      <div className="p-4 bg-cyan-500/20 rounded-xl">
                        <svg className="w-10 h-10 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                      <div>
                        <p className="text-xs text-slate-400 mb-1">Guard ID</p>
                        <p className="text-2xl font-bold text-accent">
                          {(selectedRoundDetails.actual_guard || selectedRoundDetails.assigned_guard)?.guard_id || 'N/A'}
                        </p>
                      </div>
                    </div>

                    <div>
                      <p className="text-xs text-slate-400 mb-1">Full Name</p>
                      <p className="text-lg font-semibold text-white">
                        {(selectedRoundDetails.actual_guard || selectedRoundDetails.assigned_guard)?.name || 'Unknown'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-400 mb-1">Phone Number</p>
                      {(() => {
                        const phone = (selectedRoundDetails.actual_guard || selectedRoundDetails.assigned_guard)?.phone
                        return phone ? (
                          <a href={`tel:${phone}`} className="text-lg font-semibold text-accent hover:underline font-mono">
                            {phone}
                          </a>
                        ) : (
                          <p className="text-lg font-semibold text-white">N/A</p>
                        )
                      })()}
                    </div>

                    <div>
                      <p className="text-xs text-slate-400 mb-1">Email</p>
                      <p className="text-lg font-semibold text-white truncate">
                        {(selectedRoundDetails.actual_guard || selectedRoundDetails.assigned_guard)?.email || 'N/A'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-400 mb-1">Role</p>
                      <p className="text-lg font-semibold text-white capitalize">
                        {(selectedRoundDetails.actual_guard || selectedRoundDetails.assigned_guard)?.role || 'Guard'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-400 mb-1">Completion Time</p>
                      <p className="text-lg font-semibold text-white">
                        {(() => {
                          const s = parseUtcDate(selectedRoundDetails.started_at)
                          const e = parseUtcDate(selectedRoundDetails.closed_at)
                          return s && e ? `${Math.round((e.getTime() - s.getTime()) / 60000)} min` : 'N/A'
                        })()}
                      </p>
                    </div>

                    <div className="md:col-span-2">
                      <p className="text-xs text-slate-400 mb-1">Scan Accuracy</p>
                      <div className="flex items-center space-x-3">
                        <div className="flex-1 bg-slate-700/50 rounded-full h-3 overflow-hidden">
                          <div
                            className="bg-gradient-to-r from-emerald-500 to-green-400 h-full transition-all duration-500"
                            style={{ width: `${((selectedRoundDetails.scans?.length || 0) / checkpoints.length) * 100}%` }}
                          ></div>
                        </div>
                        <p className="text-lg font-bold text-white">
                          {selectedRoundDetails.scans?.length || 0} / {checkpoints.length}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Scanned Checkpoints List */}
            {selectedRoundDetails.scans && selectedRoundDetails.scans.length > 0 && (
              <div>
                <h3 className="text-xl font-bold text-white mb-3 flex items-center">
                  <svg className="w-6 h-6 mr-2 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Scanned Checkpoints
                </h3>
                <div className="space-y-2">
                  {selectedRoundDetails.scans.map((scan: any) => (
                    <div
                      key={scan.id}
                      className="flex items-center justify-between p-3 bg-card/50 rounded-lg border border-border/50"
                    >
                      <div className="flex items-center">
                        <div className="p-2 bg-emerald-500/20 rounded-lg mr-3">
                          <svg className="w-5 h-5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                        </div>
                        <div>
                          <p className="font-semibold text-white">{scan.checkpoint_name || scan.checkpoint?.name || `Checkpoint ${scan.checkpoint_id}`}</p>
                          <p className="text-sm text-slate-400">
                            {formatLocalDateTime(scan.server_time || scan.client_time || scan.timestamp)}
                          </p>
                        </div>
                      </div>
                      {scan.valid ? (
                        <span className="badge badge-success text-xs">Valid</span>
                      ) : (
                        <span className="badge badge-danger text-xs">Invalid</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
          {!selectedRoundId && checkpoints.length > 0 && (
            <div className="card  mb-6">
              <h2 className="text-2xl font-bold text-slate-50 mb-4 flex items-center">
                <svg className="w-7 h-7 mr-3 text-accent " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
                Real-Time Floor Map
              </h2>
              <FloorMap
                checkpoints={checkpoints.map(cp => ({
                  ...cp,
                  x: 0,
                  y: 0,
                  sequence: cp.sequence || cp.id
                }))}
                scans={[]}
                showRoute={true}
                interactive={true}
              />
            </div>
          )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Live Events Feed */}
          <div className="card ">
            <h2 className="text-2xl font-bold text-slate-50 mb-4 flex items-center">
              <svg className="w-7 h-7 mr-3 text-accent " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              Live Event Feed
              <span className={`ml-auto text-xs font-normal flex items-center ${connected ? 'text-success' : 'text-red-400'}`}>
                <span className={`w-2 h-2 rounded-full mr-2 ${connected ? 'bg-success animate-pulse' : 'bg-red-500'}`}></span>
                {connected ? 'Live' : 'Offline'}
              </span>
            </h2>

            <div className="space-y-3 max-h-96 overflow-y-auto">
              {events.length === 0 ? (
                <div className="text-center py-12">
                  <svg className="w-12 h-12 text-slate-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                  </svg>
                  <p className="text-slate-400">Waiting for events...</p>
                  <p className="text-slate-500 text-sm mt-1">Events will appear here in real-time</p>
                </div>
              ) : (
                events.map((event, idx) => (
                  <div
                    key={idx}
                    className="flex items-start p-4 bg-card/50 rounded-xl border border-border/50 hover:border-accent/30 transition-all"
                  >
                    <div className="p-2 bg-slate-700/50 rounded-lg mr-3">
                      {getEventIcon(event.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-white mb-1">
                        {getEventMessage(event)}
                      </p>
                      <p className="text-xs text-slate-400">
                        {new Date().toLocaleTimeString()}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Active Rounds */}
          <div className="card ">
            <h2 className="text-2xl font-bold text-slate-50 mb-4 flex items-center">
              <svg className="w-7 h-7 mr-3 text-accent " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Active Patrol Rounds
            </h2>

            <div className="space-y-3 max-h-96 overflow-y-auto">
              {activeRounds.length === 0 ? (
                <div className="text-center py-12">
                  <svg className="w-12 h-12 text-slate-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                  <p className="text-slate-400">No active rounds</p>
                  <p className="text-slate-500 text-sm mt-1">Guards will appear here when they start patrols</p>
                </div>
              ) : (
                activeRounds.map((round: any) => (
                  <div
                    key={round.id}
                    className="p-4 bg-gradient-to-r from-emerald-500/10 to-green-500/10 rounded-xl border-2 border-emerald-500/30"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center">
                        <div className="p-2 bg-emerald-500/20 rounded-lg mr-3">
                          <svg className="w-5 h-5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                          </svg>
                        </div>
                        <div>
                          <p className="font-bold text-white">Round #{round.id}</p>
                          <p className="text-sm text-slate-400">{round.guard_name || 'Unknown Guard'}</p>
                        </div>
                      </div>
                      <span className="badge badge-success text-xs">Active</span>
                    </div>
                    <div className="mt-3 p-2 bg-card/50 rounded-lg">
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-400">Status:</span>
                        <span className="font-semibold text-white capitalize">
                          {round.status.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Recent Rounds History */}
          <div className="card ">
            <h2 className="text-2xl font-bold text-slate-50 mb-4 flex items-center">
              <svg className="w-7 h-7 mr-3 text-info " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
              Recent Rounds
            </h2>

            <div className="space-y-3 max-h-96 overflow-y-auto">
              {allRounds.length === 0 ? (
                <div className="text-center py-12">
                  <svg className="w-12 h-12 text-slate-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-slate-400">No recent rounds</p>
                  <p className="text-slate-500 text-sm mt-1">Round history will appear here</p>
                </div>
              ) : (
                allRounds.slice(0, 20).map((round: any) => {
                  const statusColors = {
                    complete: 'from-emerald-500/10 to-green-500/10 border-emerald-500/30',
                    incomplete: 'from-amber-500/10 to-orange-500/10 border-amber-500/30',
                    in_progress: 'from-accent/10 to-info/10 border-accent/30',
                    open: 'from-purple-500/10 to-indigo-500/10 border-purple-500/30',
                    missed: 'from-rose-500/10 to-red-500/10 border-rose-500/30',
                    scheduled: 'from-slate-500/10 to-gray-500/10 border-slate-500/30'
                  };

                  const statusBadge = {
                    complete: 'badge-success',
                    incomplete: 'badge-warning',
                    in_progress: 'badge-info',
                    open: 'badge-info',
                    missed: 'badge-danger',
                    scheduled: 'badge-secondary'
                  };

                  return (
                    <div
                      key={round.id}
                      className={`p-4 bg-gradient-to-r rounded-xl border-2 ${statusColors[round.status as keyof typeof statusColors] || statusColors.scheduled}`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center">
                          <div className="p-2 bg-slate-700/50 rounded-lg mr-3">
                            <svg className="w-5 h-5 text-info" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                          </div>
                          <div>
                            <p className="font-bold text-white">Round #{round.id}</p>
                            <p className="text-sm text-slate-400">{round.actual_guard?.name || round.assigned_guard?.name || 'No Guard'}</p>
                          </div>
                        </div>
                        <span className={`badge ${statusBadge[round.status as keyof typeof statusBadge] || 'badge-secondary'} text-xs`}>
                          {round.status.replace('_', ' ').toUpperCase()}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 mt-3">
                        <div className="p-2 bg-card/50 rounded-lg">
                          <p className="text-xs text-slate-500 mb-1">Started</p>
                          <p className="text-sm font-semibold text-white">
                            {formatLocalDateTime(round.started_at, 'Not started')}
                          </p>
                        </div>
                        <div className="p-2 bg-card/50 rounded-lg">
                          <p className="text-xs text-slate-500 mb-1">Completed</p>
                          <p className="text-sm font-semibold text-white">
                            {formatLocalDateTime(round.closed_at, '—')}
                          </p>
                        </div>
                      </div>

                      {round.status === 'complete' && (
                        <div className="mt-3 p-2 bg-emerald-500/20 rounded-lg border border-emerald-500/30">
                          <div className="flex items-center text-sm text-emerald-300">
                            <svg className="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                            </svg>
                            Patrol completed successfully
                          </div>
                        </div>
                      )}

                      {round.status === 'incomplete' && (
                        <div className="mt-3 p-2 bg-amber-500/20 rounded-lg border border-amber-500/30">
                          <div className="flex items-center text-sm text-amber-300">
                            <svg className="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                            </svg>
                            Patrol ended incomplete
                          </div>
                        </div>
                      )}

                      {round.status === 'missed' && (
                        <div className="mt-3 p-2 bg-rose-500/20 rounded-lg border border-rose-500/30">
                          <div className="flex items-center text-sm text-rose-300">
                            <svg className="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                            </svg>
                            Round was missed
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
