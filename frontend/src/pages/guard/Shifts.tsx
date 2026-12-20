import { useQuery } from '@tanstack/react-query'
import { apiClient } from '../../api/client'
import { checkpointsApi, roundsApi } from '../../api/rounds'

export default function GuardShifts() {
  const today = new Date()
  const todayStr = today.toISOString().slice(0, 10)
  const nextWeek = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10)

  const { data: schedules = [], isLoading: loadingSchedules } = useQuery({
    queryKey: ['guardShiftsWeek', todayStr, nextWeek],
    queryFn: async () => {
      const response = await apiClient.get('/schedules', {
        params: { start_date: todayStr, end_date: nextWeek },
      })
      return response.data.schedules || []
    },
  })

  const { data: history = [] } = useQuery({
    queryKey: ['guardShiftRounds'],
    queryFn: () => roundsApi.getRoundHistory(50),
  })

  const { data: checkpoints = [], isLoading: loadingCheckpoints } = useQuery({
    queryKey: ['guardCheckpoints'],
    queryFn: () => checkpointsApi.getAll(),
  })

  const sortedCheckpoints = [...checkpoints].sort(
    (a: any, b: any) => (a.sequence || a.order || a.id) - (b.sequence || b.order || b.id)
  )

  return (
    <div className="bg-page">
      <main className="max-w-4xl mx-auto px-4 py-6 sm:px-6 space-y-6">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent">
            My Shifts &amp; Instructions
          </h2>
          <p className="text-slate-400 text-sm mt-1">
            Upcoming schedule, round targets, and checkpoint instructions
          </p>
        </div>

        {/* Upcoming Shifts */}
        <section className="card space-y-4">
          <h3 className="text-lg font-bold text-slate-50">Upcoming Shifts (Next 7 Days)</h3>
          {loadingSchedules ? (
            <p className="text-sm text-slate-400">Loading shifts...</p>
          ) : schedules.length === 0 ? (
            <p className="text-sm text-slate-400">No shifts scheduled for the next 7 days.</p>
          ) : (
            <div className="space-y-3">
              {schedules.map((sched: any) => {
                const expected = sched.expected_rounds || sched.rounds_per_shift || 1
                const completedForDay = history.filter(
                  (r: any) =>
                    r.status === 'complete' &&
                    (r.started_at || r.scheduled_for || '').slice(0, 10) === sched.scheduled_date
                ).length
                const isToday = sched.scheduled_date === todayStr
                return (
                  <div
                    key={sched.id}
                    className={`p-4 rounded-xl border ${
                      isToday
                        ? 'bg-cyan-500/10 border-cyan-500/40'
                        : 'bg-card/50 border-border/60'
                    } space-y-2`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-white flex items-center gap-2">
                          <span>{sched.scheduled_date}</span>
                          {isToday && (
                            <span className="text-xs px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-semibold">
                              Today
                            </span>
                          )}
                          {sched.shift_template_name && (
                            <span className="text-xs text-slate-300">· {sched.shift_template_name}</span>
                          )}
                        </div>
                        <div className="text-sm text-slate-300 mt-0.5">
                          {sched.start_time} – {sched.end_time}
                          <span className="text-cyan-300 ml-2">
                            · {isToday ? `${completedForDay} / ${expected}` : `${expected}`} round{expected > 1 ? 's' : ''}
                          </span>
                          {sched.round_interval_minutes && (
                            <span className="text-slate-400 ml-1">
                              (every {sched.round_interval_minutes} min)
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="badge badge-primary">{sched.status}</span>
                    </div>

                    {sched.notes && (
                      <div className="p-2.5 rounded-lg bg-slate-800/70 border border-slate-700 text-xs text-slate-200">
                        <span className="font-semibold text-amber-300">Shift Instructions: </span>
                        {sched.notes}
                      </div>
                    )}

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
          )}
        </section>

        {/* General Patrol Guidelines */}
        <section className="card space-y-2">
          <h3 className="text-lg font-bold text-slate-50">Patrol Instructions</h3>
          <ul className="text-sm text-slate-300 space-y-1.5 list-disc list-inside">
            <li>Start your round within the scheduled window at Checkpoint #1.</li>
            <li>Scan checkpoints in order from #1 through the final checkpoint, then return to Checkpoint #1 to close the round.</li>
            <li>Keep GPS/location enabled when scanning so your site presence is verified.</li>
            <li>If you spot a hazard or issue, report an incident immediately and attach a photo.</li>
          </ul>
        </section>

        {/* Checkpoint-by-Checkpoint Instructions */}
        <section className="card space-y-3">
          <h3 className="text-lg font-bold text-slate-50">
            Checkpoint Route &amp; Instructions ({sortedCheckpoints.length})
          </h3>
          {loadingCheckpoints ? (
            <p className="text-sm text-slate-400">Loading checkpoints...</p>
          ) : sortedCheckpoints.length === 0 ? (
            <p className="text-sm text-slate-400">No active checkpoints configured.</p>
          ) : (
            <div className="space-y-2.5">
              {sortedCheckpoints.map((cp: any) => (
                <div
                  key={cp.id}
                  className="p-3.5 rounded-xl bg-card/50 border border-border/60 flex items-start gap-3"
                >
                  <span className="w-8 h-8 rounded-lg bg-accent/20 text-accent font-bold text-sm flex items-center justify-center shrink-0">
                    #{cp.sequence || cp.order}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-white">{cp.name}</div>
                    {(cp.location || cp.area || cp.floor) && (
                      <div className="text-xs text-slate-400">
                        {[cp.location || cp.area, cp.floor].filter(Boolean).join(' · ')}
                      </div>
                    )}
                    {cp.instructions && (
                      <p className="text-xs text-cyan-200 mt-1.5 bg-cyan-500/10 border border-cyan-500/20 rounded-lg px-2.5 py-1.5">
                        {cp.instructions}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
