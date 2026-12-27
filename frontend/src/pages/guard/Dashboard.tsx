import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { roundsApi } from '../../api/rounds'
import { apiClient } from '../../api/client'
import { scanQueue } from '../../utils/offlineQueue'
import ConfirmDialog from '../../components/ConfirmDialog'
import IncidentReportDialog from '../../components/IncidentReportDialog'
import { toast } from '../../components/ui/Toast'
import { formatLocalDateTime, formatLocalTime } from '../../utils/dateTime'

function LiveClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="card mb-6 text-center">
      <div className="text-5xl font-bold text-slate-50 mb-2 font-mono">
        {now.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}
      </div>
      <div className="text-sm text-slate-400 font-medium">
        {now.toLocaleDateString('en-US', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })}
      </div>
    </div>
  )
}

function WindowCountdown({ targetIso }: { targetIso: string }) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const normalized = targetIso.endsWith('Z') || targetIso.includes('+') ? targetIso : `${targetIso}Z`
  const diffSec = Math.floor((new Date(normalized).getTime() - nowMs) / 1000)
  let label = 'Closing soon'
  if (diffSec > 0) {
    const mins = Math.floor(diffSec / 60)
    const secs = diffSec % 60
    label = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }

  return (
    <div className="text-right">
      <div className="text-xs text-slate-400 uppercase tracking-wide">Window Closes In</div>
      <div className="text-2xl font-bold font-mono text-amber-300">{label}</div>
    </div>
  )
}

export default function GuardDashboard() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [showSosConfirm, setShowSosConfirm] = useState(false)
  const [showIncidentDialog, setShowIncidentDialog] = useState(false)
  const [shiftCompletedPopup, setShiftCompletedPopup] = useState<any | null>(null)

  const { data: roundStatus, refetch: refetchRoundStatus } = useQuery({
    queryKey: ['activeRound'],
    queryFn: roundsApi.getCurrentRound,
    refetchInterval: 20000
  })

  const { data: history } = useQuery({
    queryKey: ['roundHistory'],
    queryFn: () => roundsApi.getRoundHistory(5),
    refetchInterval: 30000
  })

  const nowDate = new Date()
  const todayStr = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`
  const yesterdayDate = new Date(nowDate)
  yesterdayDate.setDate(nowDate.getDate() - 1)
  const yesterdayStr = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`

  const { data: todaySchedules = [] } = useQuery({
    queryKey: ['guardSchedules', todayStr],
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
  })

  const startRoundMutation = useMutation({
    mutationFn: roundsApi.startRound,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['activeRound'] })
      queryClient.invalidateQueries({ queryKey: ['roundHistory'] })
      refetchRoundStatus()
      navigate(`/guard/patrol/${data.id}`)
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Cannot start patrol round right now')
    }
  })

  const sosMutation = useMutation({
    mutationFn: async () => {
      const response = await apiClient.post('/incidents/sos', {
        round_id: roundStatus?.round?.id || null,
      })
      return response.data
    },
    onSuccess: () => {
      setShowSosConfirm(false)
      toast.success('SOS Emergency Alert sent to supervisors!')
      queryClient.invalidateQueries({ queryKey: ['guardIncidents'] })
    },
    onError: (err: any) => {
      setShowSosConfirm(false)
      toast.error(err.response?.data?.error || 'Failed to send SOS alert')
    },
  })

  const hasActiveRound = roundStatus?.round && roundStatus.round.status === 'in_progress'
  const hasOpenRound = roundStatus?.round && roundStatus.round.status === 'open'
  const pendingOfflineCount = scanQueue.getQueueCount()

  const allTodayCompleted =
    todaySchedules.length > 0 && todaySchedules.every((s: any) => s.status === 'completed')
  const nextPendingShift = todaySchedules.find((s: any) => s.status !== 'completed')
  const newlyCompletedShift = todaySchedules.find(
    (s: any) => s.status === 'completed' && !localStorage.getItem(`shift_completed_ack_${s.id}`)
  )

  useEffect(() => {
    if (!newlyCompletedShift || hasActiveRound || hasOpenRound) return
    setShiftCompletedPopup(newlyCompletedShift)
  }, [newlyCompletedShift, hasActiveRound, hasOpenRound])

  const dismissShiftCompletedPopup = () => {
    if (shiftCompletedPopup) {
      localStorage.setItem(`shift_completed_ack_${shiftCompletedPopup.id}`, '1')
    }
    setShiftCompletedPopup(null)
  }

  const handleStartPatrol = () => {
    startRoundMutation.mutate()
  }

  const handleContinuePatrol = () => {
    if (roundStatus?.round) {
      navigate(`/guard/patrol/${roundStatus.round.id}`)
    }
  }

  return (
    <div className="bg-page">
      <main className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent">
              Guard Dashboard
            </h2>
            <p className="text-slate-400 text-sm mt-1">Welcome back, ready for patrol</p>
          </div>
          <button
            type="button"
            onClick={() => setShowSosConfirm(true)}
            disabled={sosMutation.isPending}
            className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm shadow-lg shadow-red-600/30 border border-red-400/50 transition-all shrink-0"
          >
            {sosMutation.isPending ? 'Sending SOS...' : 'SOS Alert'}
          </button>
        </div>
        {/* Current Time */}
        <LiveClock />

        {/* Pending Offline Sync Notice */}
        {pendingOfflineCount > 0 && (
          <div className="mb-6 p-4 bg-amber-500/15 border border-amber-500/40 rounded-xl flex items-center justify-between">
            <span className="text-sm font-medium text-amber-200">
              {pendingOfflineCount} offline scan{pendingOfflineCount > 1 ? 's' : ''} queued for sync
            </span>
            {hasActiveRound && (
              <button onClick={handleContinuePatrol} className="btn btn-secondary text-xs py-1.5 px-3">
                Open Round to Sync
              </button>
            )}
          </div>
        )}

        {/* Today's Shifts Summary */}
        {todaySchedules.length > 0 && (
          <div className="mb-6 space-y-2.5">
            {allTodayCompleted && !hasActiveRound && !hasOpenRound && (
              <div className="p-4 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-emerald-300">
                    {todaySchedules.length > 1 ? "All Today's Shifts Completed" : "Today's Shift Completed"}
                  </p>
                  <p className="text-xs text-emerald-200/80 mt-0.5">
                    All {todaySchedules.length} scheduled shift{todaySchedules.length > 1 ? 's' : ''} finished for today.
                  </p>
                </div>
                <span className="badge badge-success shrink-0">Completed</span>
              </div>
            )}

            <div className="card p-4">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wide">
                  Today&apos;s Shifts ({todaySchedules.length})
                </h3>
                <Link to="/guard/shifts" className="text-xs font-semibold text-accent hover:underline">
                  View All
                </Link>
              </div>
              <div className="space-y-2">
                {todaySchedules.map((s: any) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-700/70 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-100">
                        {s.shift_template_name || 'Shift'}
                      </span>
                      <span className="text-slate-400 text-xs ml-2 font-mono">
                        {s.start_time} – {s.end_time}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                        s.status === 'completed'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : s.status === 'no_show'
                          ? 'bg-red-500/20 text-red-300'
                          : 'bg-sky-500/20 text-sky-300'
                      }`}
                    >
                      {s.status === 'completed' ? 'Completed' : s.status === 'no_show' ? 'Missed' : 'Scheduled'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Open Scheduled Round Window */}
        {hasOpenRound && roundStatus && (
          <div className="card mb-6 bg-gradient-to-br from-amber-500/10 to-orange-500/10 border-2 border-amber-500/50">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-50">Patrol Window Open</h2>
                <p className="text-amber-300 text-sm font-medium">
                  Round #{roundStatus.round.id} is ready to start
                </p>
              </div>
              {roundStatus.round.must_start_by && (
                <WindowCountdown targetIso={roundStatus.round.must_start_by} />
              )}
            </div>
            <button
              onClick={handleContinuePatrol}
              className="w-full btn btn-primary text-lg py-4"
            >
              Open Patrol Round
            </button>
          </div>
        )}

        {/* Active Round Status */}
        {hasActiveRound && roundStatus && (
          <div className="card  mb-6 bg-gradient-to-br from-accent/10 to-info/10 border-2 border-accent/50">
            <div className="flex items-center mb-4">
              <div className="p-4 bg-cyan-500/20 rounded-2xl mr-4 ">
                <svg className="w-10 h-10 text-accent animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <div>
                <h2 className="text-2xl font-bold text-slate-50">Active Patrol Round</h2>
                <p className="text-accent font-medium">Round #{roundStatus.round.id} in progress</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-4">
              <div className="p-4 bg-card/50 rounded-xl border border-border/50">
                <p className="text-sm text-slate-400 mb-1 uppercase tracking-wide">Started At</p>
                <p className="font-bold text-xl text-white">
                  {formatLocalTime(roundStatus.round.started_at)}
                </p>
              </div>
              <div className="p-4 bg-card/50 rounded-xl border border-border/50">
                <p className="text-sm text-slate-400 mb-1 uppercase tracking-wide">Progress</p>
                <p className="font-bold text-xl text-white">
                  {roundStatus.scans.length} / {roundStatus.scans.length + roundStatus.remaining_checkpoints.length} checkpoints
                </p>
              </div>
            </div>

            {roundStatus.missed_checkpoints.length > 0 && (
              <div className="mb-4 p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl">
                <p className="text-sm font-semibold text-amber-300 flex items-center">
                  <svg className="w-5 h-5 mr-2" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  ⚠️ {roundStatus.missed_checkpoints.length} checkpoint(s) missed
                </p>
              </div>
            )}

            <button
              onClick={handleContinuePatrol}
              className="w-full btn btn-primary text-lg py-4 group"
            >
              <span className="flex items-center justify-center">
                <svg className="w-6 h-6 mr-2 " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
                Continue Patrol
              </span>
            </button>
          </div>
        )}

        {/* Start New Patrol */}
        {!hasActiveRound && !hasOpenRound && !allTodayCompleted && (
          <div className="card  mb-6 text-center">
            <div className="mb-6">
              <div className="inline-block p-5 bg-gradient-to-br from-cyan-500/20 to-purple-500/20 rounded-3xl mb-4 ">
                <svg className="w-20 h-20 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
              </div>
            </div>
            <h2 className="text-2xl font-bold text-slate-50 mb-3">
              Ready to Start Patrol
            </h2>
            <p className="text-slate-400 mb-6">
              Begin your patrol round and scan all checkpoints
            </p>
            <button
              onClick={handleStartPatrol}
              disabled={startRoundMutation.isPending}
              className="btn btn-primary text-lg py-4 px-10 group"
            >
              <span className="flex items-center justify-center">
                <svg className="w-6 h-6 mr-2 " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Start New Patrol Round
              </span>
            </button>
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <button
            type="button"
            onClick={() => setShowIncidentDialog(true)}
            className="card active:opacity-90 transition-colors duration-150 group text-left"
          >
            <div className="flex items-center">
              <div className="p-4 bg-amber-500/20 rounded-xl mr-4 group-hover:bg-amber-500/30 transition-colors">
                <svg className="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-bold text-white group-hover:text-amber-400 transition-colors">Report Issue</h3>
                <p className="text-sm text-slate-400">Submit an incident anytime</p>
              </div>
            </div>
          </button>

          <Link
            to="/guard/incidents"
            className="card active:opacity-90 transition-colors duration-150 group"
          >
            <div className="flex items-center">
              <div className="p-4 bg-orange-500/20 rounded-xl mr-4 group-hover:bg-orange-500/30 transition-colors ">
                <svg className="w-8 h-8 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-bold text-white group-hover:text-orange-400 transition-colors">My Incidents</h3>
                <p className="text-sm text-slate-400">View reported issues</p>
              </div>
            </div>
          </Link>

          <Link
            to="/guard/leave-request"
            className="card active:opacity-90 transition-colors duration-150 group"
          >
            <div className="flex items-center">
              <div className="p-4 bg-info/20 rounded-xl mr-4 group-hover:bg-info/30 transition-colors ">
                <svg className="w-8 h-8 text-info" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-bold text-white group-hover:text-info transition-colors">Leave Request</h3>
                <p className="text-sm text-slate-400">Request time off</p>
              </div>
            </div>
          </Link>
        </div>

        {/* Today's Assigned Shifts */}
        {todaySchedules.length > 0 && (
          <div className="card mb-6">
            <h2 className="text-xl font-bold text-slate-50 mb-4">Today's Assigned Shifts</h2>
            <div className="space-y-3">
              {todaySchedules.map((sched: any) => {
                const expectedCount = sched.expected_rounds || sched.rounds_per_shift || 1
                const completedToday = (history || []).filter(
                  (r: any) => r.status === 'complete' && r.started_at?.slice(0, 10) === todayStr
                ).length
                return (
                  <div
                    key={sched.id}
                    className="p-4 bg-card/50 rounded-xl border border-border/50 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-white">
                          {sched.shift_template_name ? `${sched.shift_template_name} · ` : ''}
                          {sched.start_time} – {sched.end_time}
                        </div>
                        <div className="text-xs text-cyan-300 mt-0.5">
                          Target: {completedToday} / {expectedCount} round{expectedCount > 1 ? 's' : ''}
                          {sched.round_interval_minutes ? ` · every ${sched.round_interval_minutes} min` : ''}
                        </div>
                        {sched.notes && <div className="text-xs text-slate-400 mt-0.5">{sched.notes}</div>}
                      </div>
                      <span className="badge badge-primary">{sched.status}</span>
                    </div>
                    {sched.expected_round_times?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {sched.expected_round_times.map((t: string) => (
                          <span
                            key={t}
                            className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Recent History */}
        {history && history.length > 0 && (
          <div className="card ">
            <h2 className="text-2xl font-bold text-slate-50 mb-6 flex items-center">
              <svg className="w-7 h-7 mr-3 text-accent " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Recent Patrol History
            </h2>
            <div className="space-y-3">
              {history.map((round) => (
                <div
                  key={round.id}
                  className="flex items-center justify-between p-4 bg-card/50 rounded-xl border border-border/50 hover:border-slate-600 transition-all"
                >
                  <div className="flex items-center flex-1">
                    <div className="p-3 bg-slate-700/50 rounded-lg mr-4">
                      <svg className="w-6 h-6 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-semibold text-white text-lg">
                        Round #{round.id}
                      </p>
                      <p className="text-sm text-slate-400">
                        {formatLocalDateTime(round.started_at, 'Not started')}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={`badge text-xs font-semibold py-2 px-3 ${
                      round.status === 'complete' ? 'badge-success' :
                      round.status === 'missed' ? 'badge-danger' :
                      round.status === 'incomplete' ? 'badge-warning' :
                      'badge-primary'
                    }`}>
                      {round.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
      <ConfirmDialog
        isOpen={showSosConfirm}
        title="Trigger SOS Emergency Alert?"
        message="This will immediately notify all supervisors via the Admin Panel and WhatsApp with a CRITICAL security alert."
        confirmText="Send SOS Now"
        cancelText="Cancel"
        type="danger"
        onConfirm={() => sosMutation.mutate()}
        onClose={() => setShowSosConfirm(false)}
      />
      <IncidentReportDialog
        isOpen={showIncidentDialog}
        onClose={() => setShowIncidentDialog(false)}
        roundId={roundStatus?.round?.id}
      />
      {shiftCompletedPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-card border border-emerald-500/50 rounded-2xl max-w-sm w-full p-6 text-center shadow-2xl">
            <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-slate-50 mb-2">
              {allTodayCompleted ? "Today's Shift Completed!" : `${shiftCompletedPopup.shift_template_name || 'Shift'} Completed!`}
            </h3>
            <p className="text-sm text-slate-300 mb-5">
              Great job! You have completed all {shiftCompletedPopup.expected_rounds || shiftCompletedPopup.rounds_per_shift || 1} scheduled round(s) for{' '}
              <span className="font-semibold text-emerald-300">
                {shiftCompletedPopup.shift_template_name || 'this shift'}
              </span>{' '}
              ({shiftCompletedPopup.start_time} – {shiftCompletedPopup.end_time}).
              {nextPendingShift && (
                <span className="block mt-2 text-cyan-300">
                  Next today: {nextPendingShift.shift_template_name || 'Shift'} ({nextPendingShift.start_time} – {nextPendingShift.end_time})
                </span>
              )}
            </p>
            <button
              type="button"
              onClick={dismissShiftCompletedPopup}
              className="w-full btn btn-primary py-3 font-semibold"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
