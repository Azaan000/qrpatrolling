import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useQuery } from '@tanstack/react-query'
import { roundsApi } from '../../api/rounds'
import { checkpointsApi } from '../../api/rounds'
import { adminApi } from '../../api/admin'
import { apiClient } from '../../api/client'
import FloorMap from '../../components/FloorMap'
import { formatLocalDateTime, formatLocalTime, parseUtcDate } from '../../utils/dateTime'

export default function AdminDashboard() {
  const { user, logout } = useAuth()
  const [selectedRoundId, setSelectedRoundId] = useState<number | null>(null)
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null)
  const [showMobileMap, setShowMobileMap] = useState(false)
  const mapSectionRef = useRef<HTMLDivElement>(null)

  const { data: guards, error: guardsError } = useQuery({
    queryKey: ['guards'],
    queryFn: adminApi.getGuards,
    retry: false,
    enabled: !!user,
  })

  const { data: pendingGuards } = useQuery({
    queryKey: ['pendingGuards'],
    queryFn: async () => {
      const response = await apiClient.get('/admin/guards/pending')
      return response.data
    },
    retry: false,
    enabled: !!user,
  })

  const { data: checkpoints, error: checkpointsError } = useQuery({
    queryKey: ['checkpoints'],
    queryFn: () => checkpointsApi.getAll(),
    retry: false,
    enabled: !!user,
  })

  const { data: routes = [] } = useQuery({
    queryKey: ['routes'],
    queryFn: () => adminApi.getRoutes(),
    retry: false,
    enabled: !!user,
  })

  const { data: recentRounds } = useQuery({
    queryKey: ['recentRounds'],
    queryFn: () => roundsApi.getRoundHistory(50),
    retry: false,
    enabled: !!user,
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
    queryKey: ['adminTodaySchedules', todayStr],
    queryFn: async () => {
      const response = await apiClient.get('/schedules', {
        params: { start_date: yesterdayStr, end_date: todayStr },
      })
      const list = response.data.schedules || []
      return list.filter((s: any) => {
        if (s.scheduled_date === todayStr) return true
        const isOvernight = s.start_time && s.end_time && s.end_time <= s.start_time
        return s.scheduled_date === yesterdayStr && s.status !== 'completed' && (isOvernight || s.status === 'in_progress')
      })
    },
    retry: false,
    enabled: !!user,
  })

  const toUtcIso = (iso?: string | null) => {
    if (!iso) return ''
    return iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`
  }

  const expectedRoundsToday = todaySchedules.reduce(
    (sum: number, s: any) => sum + (s.expected_rounds || s.rounds_per_shift || 1),
    0
  )
  const completedRoundsToday = todaySchedules.length > 0
    ? todaySchedules.reduce((sum: number, s: any) => {
        const expected = s.expected_rounds || s.rounds_per_shift || 1
        if (s.status === 'completed') return sum + expected
        if (!s.scheduled_date || !s.start_time || !s.end_time) return sum
        const startLocal = new Date(`${s.scheduled_date}T${s.start_time}:00`)
        const endLocal = new Date(`${s.scheduled_date}T${s.end_time}:00`)
        if (endLocal <= startLocal) endLocal.setDate(endLocal.getDate() + 1)
        const winStart = startLocal.getTime() - 15 * 60 * 1000
        const winEnd = endLocal.getTime() + 60 * 60 * 1000
        const matched = (recentRounds || []).filter((r: any) => {
          if (r.status !== 'complete') return false
          if (r.assigned_guard_id !== s.guard_id && r.actual_guard_id !== s.guard_id) return false
          const ts = r.scheduled_for || r.started_at || r.closed_at
          if (!ts) return false
          const t = new Date(toUtcIso(ts)).getTime()
          return t >= winStart && t <= winEnd
        }).length
        return sum + Math.min(expected, matched)
      }, 0)
    : 0

  const { data: selectedRoundDetails, isFetching: loadingRoundDetails } = useQuery({
    queryKey: ['roundDetails', selectedRoundId],
    queryFn: () => roundsApi.getRoundById(selectedRoundId!),
    enabled: selectedRoundId !== null && !!user,
    retry: false,
  })

  const allScans: any[] = selectedRoundDetails?.scans || []
  const validScans = allScans.filter((s: any) => s.valid !== false)
  const rejectedScans = allScans.filter((s: any) => s.valid === false)
  const scannedCpIds = new Set(validScans.map((s: any) => s.checkpoint_id))

  const activeRoutes = routes.filter((r: any) => r.is_active !== false)
  const selectedRoute = activeRoutes.find((r: any) => r.id === selectedRouteId)

  const sortedCheckpoints = selectedRoute
    ? (selectedRoute.checkpoint_sequence || [])
        .map((cpId: number) => (checkpoints || []).find((cp: any) => cp.id === cpId))
        .filter((cp: any): cp is NonNullable<typeof cp> => Boolean(cp))
        .map((cp: any, idx: number) => ({ ...cp, sequence: idx + 1 }))
    : [...(checkpoints || [])].sort((a, b) => (a.sequence || a.id) - (b.sequence || b.id))
  const missedCheckpointIds =
    selectedRoundDetails && (selectedRoundDetails.status === 'incomplete' || selectedRoundDetails.status === 'missed')
      ? sortedCheckpoints.filter(cp => !scannedCpIds.has(cp.id)).map(cp => cp.id)
      : []

  const currentCheckpointId =
    selectedRoundDetails && selectedRoundDetails.status === 'in_progress'
      ? sortedCheckpoints.find(cp => !scannedCpIds.has(cp.id))?.id
      : undefined

  const formatDuration = (start?: string | null, end?: string | null) => {
    const s = parseUtcDate(start)
    const e = parseUtcDate(end)
    if (!s || !e) return '—'
    const secs = Math.max(0, Math.round((e.getTime() - s.getTime()) / 1000))
    const mins = Math.floor(secs / 60)
    const rem = secs % 60
    return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`
  }

  if (guardsError || checkpointsError) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="card max-w-md">
          <h2 className="text-2xl font-bold text-rose-400 mb-4">Error Loading Dashboard</h2>
          <pre className="bg-card/50 p-4 rounded-lg text-xs overflow-auto text-slate-300">
            {(guardsError || checkpointsError)?.message}
          </pre>
          <button onClick={logout} className="mt-4 btn btn-danger w-full">
            Logout
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-page">
      <main className="max-w-7xl mx-auto px-4 py-6 sm:py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-50">
            Admin Dashboard
          </h2>
          <p className="text-sm text-slate-400 mt-1 flex items-center">
            <span className="w-2 h-2 bg-red-400 rounded-full mr-2 animate-pulse"></span>
            Welcome back, <span className="font-semibold text-red-400 ml-1">{user?.name}</span>
          </p>
        </div>
        {/* Quick Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <Link to="/admin/guards/approval" className="stat-card group cursor-pointer">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-amber-400 mb-2 uppercase tracking-wide">Pending Approvals</h3>
                <p className="text-5xl font-bold text-white mb-2">{pendingGuards?.length || 0}</p>
                <p className="text-xs text-slate-400">Guard registrations</p>
              </div>
              <div className="p-4 bg-amber-500/20 rounded-2xl border border-amber-500/30 group-hover:border-amber-400 transition-all ">
                <svg className="w-10 h-10 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
          </Link>

          <Link to="/admin/guards" className="stat-card group cursor-pointer">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-red-400 mb-2 uppercase tracking-wide">Total Guards</h3>
                <p className="text-5xl font-bold text-white mb-2">{guards?.filter(g => g.status === 'approved').length || 0}</p>
                <p className="text-xs text-slate-400">Active personnel</p>
              </div>
              <div className="p-4 bg-red-500/20 rounded-2xl border border-red-500/30 group-hover:border-red-400 transition-all ">
                <svg className="w-10 h-10 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              </div>
            </div>
          </Link>

          <Link to="/admin/checkpoints" className="stat-card group cursor-pointer">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-red-400 mb-2 uppercase tracking-wide">Checkpoints</h3>
                <p className="text-5xl font-bold text-white mb-2">{checkpoints?.length || 0}</p>
                <p className="text-xs text-slate-400">Active locations</p>
              </div>
              <div className="p-4 bg-red-500/20 rounded-2xl border border-red-500/30 group-hover:border-red-400 transition-all ">
                <svg className="w-10 h-10 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
            </div>
          </Link>

          <Link to="/admin/schedule" className="stat-card group cursor-pointer">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-cyan-400 mb-2 uppercase tracking-wide">Today's Rounds</h3>
                <p className="text-5xl font-bold text-white mb-2">
                  {completedRoundsToday} <span className="text-2xl text-slate-400">/ {expectedRoundsToday}</span>
                </p>
                {(() => {
                  if (todaySchedules.length === 0) {
                    return <p className="text-xs text-slate-400">No shifts scheduled today</p>
                  }
                  const completedShifts = todaySchedules.filter((s: any) => s.status === 'completed').length
                  const missedShifts = todaySchedules.filter((s: any) => s.status === 'no_show').length
                  const missedRoundsToday = todaySchedules.reduce((sum: number, s: any) => {
                    if (s.status === 'completed' || !s.scheduled_date || !s.start_time || !s.end_time) return sum
                    const startLocal = new Date(`${s.scheduled_date}T${s.start_time}:00`)
                    const endLocal = new Date(`${s.scheduled_date}T${s.end_time}:00`)
                    if (endLocal <= startLocal) endLocal.setDate(endLocal.getDate() + 1)
                    const winStart = startLocal.getTime() - 15 * 60 * 1000
                    const winEnd = endLocal.getTime() + 60 * 60 * 1000
                    const matchedMissed = (recentRounds || []).filter((r: any) => {
                      if (r.status !== 'missed') return false
                      if (r.assigned_guard_id !== s.guard_id && r.actual_guard_id !== s.guard_id) return false
                      const ts = r.scheduled_for || r.closed_at || r.started_at
                      if (!ts) return false
                      const t = new Date(toUtcIso(ts)).getTime()
                      return t >= winStart && t <= winEnd
                    }).length
                    return sum + matchedMissed
                  }, 0)
                  const allDone =
                    completedShifts === todaySchedules.length ||
                    (expectedRoundsToday > 0 && completedRoundsToday >= expectedRoundsToday)
                  return (
                    <div className="space-y-0.5">
                      <p className={`text-xs ${allDone ? 'text-emerald-400 font-semibold' : 'text-slate-400'}`}>
                        {allDone
                          ? `${todaySchedules.length} shift${todaySchedules.length !== 1 ? 's' : ''} completed`
                          : `${completedShifts}/${todaySchedules.length} shift${todaySchedules.length !== 1 ? 's' : ''} completed`}
                      </p>
                      {(missedShifts > 0 || missedRoundsToday > 0) && (
                        <p className="text-xs text-red-400 font-semibold">
                          {missedShifts > 0
                            ? `${missedShifts} shift${missedShifts !== 1 ? 's' : ''} missed`
                            : `${missedRoundsToday} round${missedRoundsToday !== 1 ? 's' : ''} missed`}
                        </p>
                      )}
                    </div>
                  )
                })()}
              </div>
              <div className="p-4 bg-cyan-500/20 rounded-2xl border border-cyan-500/30 group-hover:border-cyan-400 transition-all">
                <svg className="w-10 h-10 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
          </Link>
        </div>

        {/* Live Floor Map */}
        {checkpoints && checkpoints.length > 0 && (
          <div ref={mapSectionRef} className="card mb-8">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <h2 className="text-2xl font-bold text-slate-50 flex items-center">
                <svg className="w-7 h-7 mr-3 text-red-400 " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
                {selectedRoundId ? `Round #${selectedRoundId} Replay` : 'Live Floor Monitoring'}
                <span className="ml-3 text-xs font-normal text-slate-400 flex items-center">
                  <span className="w-2 h-2 bg-red-400 rounded-full mr-2 animate-pulse"></span>
                  {selectedRoundId ? 'Click any row below to switch rounds' : 'Real-time patrol tracking'}
                </span>
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {activeRoutes.length > 0 && (
                  <select
                    value={selectedRouteId ?? ''}
                    onChange={(e) => setSelectedRouteId(e.target.value ? Number(e.target.value) : null)}
                    className="input py-1.5 px-3 text-sm"
                    aria-label="Filter map by route"
                  >
                    <option value="">All Checkpoints</option>
                    {activeRoutes.map((route: any) => (
                      <option key={route.id} value={route.id}>
                        Route: {route.name} ({route.checkpoint_sequence?.length || 0})
                      </option>
                    ))}
                  </select>
                )}
                {selectedRoundId && (
                  <button
                    onClick={() => setSelectedRoundId(null)}
                    className="btn btn-secondary text-sm py-2 px-4"
                  >
                    Clear Round Selection
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowMobileMap(v => !v)}
              className="lg:hidden w-full btn btn-secondary text-sm py-2.5 mb-3 flex items-center justify-between"
            >
              <span>{showMobileMap ? 'Hide Floor Map' : 'Show Floor Map'}</span>
              <span className="text-xs text-slate-400">{showMobileMap ? '▲' : '▼'}</span>
            </button>
            <div className={showMobileMap ? 'block' : 'hidden lg:block'}>
              <FloorMap
                checkpoints={sortedCheckpoints.map(cp => ({
                  ...cp,
                  x: cp.x ?? 0,
                  y: cp.y ?? 0,
                  sequence: cp.sequence || cp.id
                }))}
                scans={validScans}
                currentCheckpointId={currentCheckpointId}
                missedCheckpointIds={missedCheckpointIds}
                showRoute={true}
                interactive={true}
              />
            </div>

            {/* Selected Round Info Panel */}
            {selectedRoundId && (
              <div className="mt-6 p-5 bg-page/70 border border-border rounded-xl">
                {loadingRoundDetails ? (
                  <p className="text-sm text-slate-400">Loading round #{selectedRoundId} details...</p>
                ) : selectedRoundDetails ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
                      <div>
                        <div className="flex items-center gap-3">
                          <h3 className="text-lg font-bold text-white">Round #{selectedRoundDetails.id}</h3>
                          <span className={`badge ${
                            selectedRoundDetails.status === 'complete' ? 'badge-success' :
                            selectedRoundDetails.status === 'open' ? 'badge-primary' :
                            selectedRoundDetails.status === 'missed' ? 'badge-danger' :
                            selectedRoundDetails.status === 'scheduled' ? 'badge-purple' :
                            'badge-warning'
                          }`}>
                            {selectedRoundDetails.status}
                          </span>
                          {selectedRoundDetails.actual_guard &&
                            selectedRoundDetails.assigned_guard &&
                            selectedRoundDetails.actual_guard.id !== selectedRoundDetails.assigned_guard.id && (
                              <span className="badge badge-warning">Takeover</span>
                            )}
                        </div>
                        <p className="text-sm text-slate-400 mt-1">
                          Guard: <span className="text-slate-200 font-medium">
                            {selectedRoundDetails.actual_guard?.name || selectedRoundDetails.assigned_guard?.name || 'Unassigned'}
                          </span>
                          {selectedRoundDetails.actual_guard &&
                            selectedRoundDetails.assigned_guard &&
                            selectedRoundDetails.actual_guard.id !== selectedRoundDetails.assigned_guard.id && (
                              <span> (assigned: {selectedRoundDetails.assigned_guard.name})</span>
                            )}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-6 text-sm">
                        <div>
                          <div className="text-slate-400 text-xs">Started</div>
                          <div className="text-slate-200 font-medium">
                            {formatLocalTime(selectedRoundDetails.started_at, '—')}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-xs">Closed</div>
                          <div className="text-slate-200 font-medium">
                            {formatLocalTime(selectedRoundDetails.closed_at, '—')}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-xs">Duration</div>
                          <div className="text-slate-200 font-medium">
                            {formatDuration(selectedRoundDetails.started_at, selectedRoundDetails.closed_at)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-xs">Checkpoints</div>
                          <div className="text-slate-200 font-medium">
                            {scannedCpIds.size} / {sortedCheckpoints.length}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Checkpoint-by-checkpoint timeline */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {sortedCheckpoints.map((cp) => {
                        const scan = validScans.find((s: any) => s.checkpoint_id === cp.id)
                        const missed = missedCheckpointIds.includes(cp.id)
                        const scanTime = scan?.server_time || scan?.timestamp
                        return (
                          <div
                            key={cp.id}
                            className={`p-3 rounded-lg border text-sm ${
                              scan
                                ? 'bg-emerald-500/10 border-emerald-500/30'
                                : missed
                                ? 'bg-red-500/10 border-red-500/30'
                                : 'bg-card/60 border-border/60'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-semibold text-white">
                                #{cp.sequence} {cp.name}
                              </span>
                              <span className={`text-xs font-semibold ${
                                scan ? 'text-emerald-400' : missed ? 'text-red-400' : 'text-slate-400'
                              }`}>
                                {scan ? 'Scanned' : missed ? 'Missed' : 'Pending'}
                              </span>
                            </div>
                            <div className="text-xs text-slate-400">
                              {scanTime ? formatLocalTime(scanTime, 'Not scanned') : 'Not scanned'}
                              {scan?.synced_late && (
                                <span className="ml-2 text-amber-400 font-semibold">(Late sync)</span>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    {/* Rejected scans if any */}
                    {rejectedScans.length > 0 && (
                      <div className="pt-2 border-t border-border/60">
                        <div className="text-xs font-semibold text-red-400 uppercase tracking-wide mb-2">
                          Rejected Scan Attempts ({rejectedScans.length})
                        </div>
                        <div className="space-y-1">
                          {rejectedScans.map((s: any) => (
                            <div key={s.id} className="text-xs text-slate-300 flex flex-wrap gap-2">
                              <span className="text-slate-400">
                                {s.server_time ? formatLocalTime(s.server_time, '') : ''}
                              </span>
                              <span className="font-medium">{s.checkpoint_name || `Checkpoint #${s.checkpoint_id}`}:</span>
                              <span className="text-red-300">{s.reject_reason || 'Rejected'}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
          <Link to="/admin/live-board" className="card group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-red-500/20 rounded-xl mr-4 group-hover:bg-red-500/30 transition-colors ">
                <svg className="w-8 h-8 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-accent transition-colors">Live Monitoring</h3>
                <p className="text-xs text-slate-400">Real-time tracking</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/incidents" className="card group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-orange-500/20 rounded-xl mr-4 group-hover:bg-orange-500/30 transition-colors ">
                <svg className="w-8 h-8 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-orange-400 transition-colors">Incident Management</h3>
                <p className="text-xs text-slate-400">Track & resolve issues</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/reports" className="card group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-emerald-500/20 rounded-xl mr-4 group-hover:bg-emerald-500/30 transition-colors ">
                <svg className="w-8 h-8 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-emerald-400 transition-colors">Reports</h3>
                <p className="text-xs text-slate-400">View analytics</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/routes" className="card group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-orange-500/20 rounded-xl mr-4 group-hover:bg-orange-500/30 transition-colors ">
                <svg className="w-8 h-8 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-orange-400 transition-colors">Routes</h3>
                <p className="text-xs text-slate-400">Patrol sequences</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/schedule" className="card group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-info/20 rounded-xl mr-4 group-hover:bg-info/30 transition-colors ">
                <svg className="w-8 h-8 text-info" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-info transition-colors">Schedule</h3>
                <p className="text-xs text-slate-400">Manage shifts</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/qr-codes" className="card group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-accent/20 rounded-xl mr-4 group-hover:bg-accent/30 transition-colors ">
                <svg className="w-8 h-8 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-accent transition-colors">QR Codes</h3>
                <p className="text-xs text-slate-400">Download & print</p>
              </div>
            </div>
          </Link>
        </div>

        {/* Recent Activity */}
        {recentRounds && recentRounds.length > 0 && (
          <div className="card">
            <h2 className="text-2xl font-bold text-slate-50 mb-6 flex items-center">
              <svg className="w-7 h-7 mr-3 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Recent Patrol Rounds
            </h2>
            {/* Mobile Card View */}
            <div className="md:hidden space-y-3">
              {recentRounds.slice(0, 8).map((round: any) => (
                <div
                  key={round.id}
                  onClick={() => {
                    setSelectedRoundId(round.id)
                    mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                  className={`p-4 rounded-xl border border-border bg-page/60 cursor-pointer transition-colors ${
                    selectedRoundId === round.id ? 'ring-1 ring-accent border-accent/60 bg-accent/10' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-mono text-accent font-semibold">#{round.id}</span>
                    <span className={`badge ${
                      round.status === 'complete' ? 'badge-success' :
                      round.status === 'open' ? 'badge-primary' :
                      round.status === 'missed' ? 'badge-danger' :
                      round.status === 'scheduled' ? 'badge-purple' :
                      'badge-warning'
                    }`}>
                      {round.status}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-100">
                    {round.actual_guard?.name || round.assigned_guard?.name || 'N/A'}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {formatLocalDateTime(round.started_at || round.scheduled_for)}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="table-premium">
                <thead>
                  <tr>
                    <th>Round ID</th>
                    <th>Guard</th>
                    <th>Start Time</th>
                    <th>Progress</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRounds.slice(0, 8).map((round: any) => (
                    <tr
                      key={round.id}
                      onClick={() => {
                        setSelectedRoundId(round.id)
                        mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }}
                      className={`cursor-pointer transition-colors hover:bg-accent/10 ${
                        selectedRoundId === round.id ? 'bg-accent/15 ring-1 ring-inset ring-accent/40' : ''
                      }`}
                    >
                      <td className="font-mono text-accent">#{round.id}</td>
                      <td className="font-medium">{round.actual_guard?.name || round.assigned_guard?.name || 'N/A'}</td>
                      <td className="text-slate-400 text-sm">
                        {formatLocalDateTime(round.started_at || round.scheduled_for)}
                      </td>
                      <td>
                        <span className="text-sm font-medium text-slate-300">
                          {round.status === 'complete' ? 'Complete' : round.status === 'missed' ? 'Missed' : round.status === 'incomplete' ? 'Incomplete' : round.status === 'in_progress' ? 'In Progress' : 'Pending'}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${
                          round.status === 'complete' ? 'badge-success' :
                          round.status === 'open' ? 'badge-primary' :
                          round.status === 'missed' ? 'badge-danger' :
                          round.status === 'scheduled' ? 'badge-purple' :
                          'badge-warning'
                        }`}>
                          {round.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
