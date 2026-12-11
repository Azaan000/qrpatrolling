import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useQuery } from '@tanstack/react-query'
import { roundsApi } from '../../api/rounds'
import { checkpointsApi } from '../../api/rounds'
import { adminApi } from '../../api/admin'
import { apiClient } from '../../api/client'
import FloorMap from '../../components/FloorMap'

export default function AdminDashboard() {
  const { user, logout } = useAuth()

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

  const { data: recentRounds } = useQuery({
    queryKey: ['recentRounds'],
    queryFn: () => roundsApi.getRoundHistory(10),
    retry: false,
    enabled: !!user,
  })

  if (guardsError || checkpointsError) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="card-premium max-w-md">
          <h2 className="text-2xl font-bold text-rose-400 mb-4">Error Loading Dashboard</h2>
          <pre className="bg-slate-900/50 p-4 rounded-lg text-xs overflow-auto text-slate-300">
            {JSON.stringify({ guardsError, checkpointsError }, null, 2)}
          </pre>
          <button onClick={logout} className="mt-4 btn btn-danger w-full">
            Logout
          </button>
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
            <div>
              <h1 className="text-3xl font-bold gradient-text">
                Admin Dashboard
              </h1>
              <p className="text-sm text-slate-400 mt-1 flex items-center">
                <span className="w-2 h-2 bg-neon-green rounded-full mr-2 animate-pulse"></span>
                Welcome back, <span className="font-semibold text-cyan-400 ml-1">{user?.name}</span>
              </p>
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
        {/* Quick Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {pendingGuards && pendingGuards.length > 0 && (
            <Link to="/admin/guards/approval" className="stat-card group cursor-pointer">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-amber-400 mb-2 uppercase tracking-wide">Pending Approvals</h3>
                  <p className="text-5xl font-bold text-white mb-2">{pendingGuards.length}</p>
                  <p className="text-xs text-slate-400">Guard registrations</p>
                </div>
                <div className="p-4 bg-amber-500/20 rounded-2xl backdrop-blur-sm border border-amber-500/30 group-hover:border-amber-400 transition-all icon-glow">
                  <svg className="w-10 h-10 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
              </div>
            </Link>
          )}

          <Link to="/admin/guards" className="stat-card group cursor-pointer">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-cyan-400 mb-2 uppercase tracking-wide">Total Guards</h3>
                <p className="text-5xl font-bold text-white mb-2">{guards?.filter(g => g.status === 'approved').length || 0}</p>
                <p className="text-xs text-slate-400">Active personnel</p>
              </div>
              <div className="p-4 bg-cyan-500/20 rounded-2xl backdrop-blur-sm border border-cyan-500/30 group-hover:border-cyan-400 transition-all icon-glow">
                <svg className="w-10 h-10 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              </div>
            </div>
          </Link>

          <Link to="/admin/checkpoints" className="stat-card group cursor-pointer">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-emerald-400 mb-2 uppercase tracking-wide">Checkpoints</h3>
                <p className="text-5xl font-bold text-white mb-2">{checkpoints?.length || 0}</p>
                <p className="text-xs text-slate-400">Active locations</p>
              </div>
              <div className="p-4 bg-emerald-500/20 rounded-2xl backdrop-blur-sm border border-emerald-500/30 group-hover:border-emerald-400 transition-all icon-glow">
                <svg className="w-10 h-10 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
            </div>
          </Link>

          <Link to="/admin/live-board" className="stat-card group cursor-pointer">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-purple-400 mb-2 uppercase tracking-wide">Recent Rounds</h3>
                <p className="text-5xl font-bold text-white mb-2">{recentRounds?.length || 0}</p>
                <p className="text-xs text-slate-400">Last 10 patrols</p>
              </div>
              <div className="p-4 bg-purple-500/20 rounded-2xl backdrop-blur-sm border border-purple-500/30 group-hover:border-purple-400 transition-all icon-glow">
                <svg className="w-10 h-10 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                </svg>
              </div>
            </div>
          </Link>
        </div>

        {/* Live Floor Map */}
        {checkpoints && checkpoints.length > 0 && (
          <div className="card-premium mb-8">
            <h2 className="text-2xl font-bold gradient-text mb-6 flex items-center">
              <svg className="w-7 h-7 mr-3 text-cyan-400 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
              </svg>
              Live Floor Monitoring
              <span className="ml-3 text-xs font-normal text-slate-400 flex items-center">
                <span className="w-2 h-2 bg-neon-green rounded-full mr-2 animate-pulse"></span>
                Real-time patrol tracking
              </span>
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

        {/* Quick Actions */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
          <Link to="/admin/checkpoints" className="card-premium group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-cyan-500/20 rounded-xl mr-4 group-hover:bg-cyan-500/30 transition-colors icon-glow">
                <svg className="w-8 h-8 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-cyan-400 transition-colors">Checkpoints</h3>
                <p className="text-xs text-slate-400">Manage locations</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/guards" className="card-premium group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-emerald-500/20 rounded-xl mr-4 group-hover:bg-emerald-500/30 transition-colors icon-glow">
                <svg className="w-8 h-8 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-emerald-400 transition-colors">Guards</h3>
                <p className="text-xs text-slate-400">Manage guards</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/schedule" className="card-premium group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-purple-500/20 rounded-xl mr-4 group-hover:bg-purple-500/30 transition-colors icon-glow">
                <svg className="w-8 h-8 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-purple-400 transition-colors">Schedule</h3>
                <p className="text-xs text-slate-400">Manage shifts</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/qr-codes" className="card-premium group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-pink-500/20 rounded-xl mr-4 group-hover:bg-pink-500/30 transition-colors icon-glow">
                <svg className="w-8 h-8 text-pink-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-pink-400 transition-colors">QR Codes</h3>
                <p className="text-xs text-slate-400">Download & print</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/reports" className="card-premium group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-amber-500/20 rounded-xl mr-4 group-hover:bg-amber-500/30 transition-colors icon-glow">
                <svg className="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-amber-400 transition-colors">Reports</h3>
                <p className="text-xs text-slate-400">View analytics</p>
              </div>
            </div>
          </Link>
        </div>

        {/* Recent Activity */}
        {recentRounds && recentRounds.length > 0 && (
          <div className="card-premium">
            <h2 className="text-2xl font-bold gradient-text mb-6 flex items-center">
              <svg className="w-7 h-7 mr-3 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Recent Patrol Rounds
            </h2>
            <div className="overflow-x-auto">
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
                    <tr key={round.id}>
                      <td className="font-mono text-cyan-400">#{round.id}</td>
                      <td className="font-medium">{round.assigned_guard?.name || 'N/A'}</td>
                      <td className="text-slate-400 text-sm">
                        {new Date(round.scheduled_for).toLocaleString()}
                      </td>
                      <td>
                        <span className="text-sm font-medium text-slate-300">
                          {round.status === 'complete' ? 'Complete' : round.status === 'missed' ? 'Missed' : 'Pending'}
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
