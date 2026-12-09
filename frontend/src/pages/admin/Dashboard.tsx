import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useQuery } from '@tanstack/react-query'
import { roundsApi } from '../../api/rounds'
import { checkpointsApi } from '../../api/rounds'
import { adminApi } from '../../api/admin'
import { apiClient } from '../../api/client'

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

          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-cyan-400 mb-2 uppercase tracking-wide">Total Guards</h3>
                <p className="text-5xl font-bold text-white mb-2">{guards?.filter(g => g.status === 'approved').length || 0}</p>
                <p className="text-xs text-slate-400">Active personnel</p>
              </div>
              <div className="p-4 bg-cyan-500/20 rounded-2xl backdrop-blur-sm border border-cyan-500/30 icon-glow">
                <svg className="w-10 h-10 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              </div>
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-emerald-400 mb-2 uppercase tracking-wide">Checkpoints</h3>
                <p className="text-5xl font-bold text-white mb-2">{checkpoints?.length || 0}</p>
                <p className="text-xs text-slate-400">Active locations</p>
              </div>
              <div className="p-4 bg-emerald-500/20 rounded-2xl backdrop-blur-sm border border-emerald-500/30 icon-glow">
                <svg className="w-10 h-10 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-purple-400 mb-2 uppercase tracking-wide">Recent Rounds</h3>
                <p className="text-5xl font-bold text-white mb-2">{recentRounds?.length || 0}</p>
                <p className="text-xs text-slate-400">Last 10 patrols</p>
              </div>
              <div className="p-4 bg-purple-500/20 rounded-2xl backdrop-blur-sm border border-purple-500/30 icon-glow">
                <svg className="w-10 h-10 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                </svg>
              </div>
            </div>
          </div>
        </div>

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

          <Link to="/admin/roster" className="card-premium group hover:scale-105 transition-transform duration-300">
            <div className="flex items-center">
              <div className="p-4 bg-purple-500/20 rounded-xl mr-4 group-hover:bg-purple-500/30 transition-colors icon-glow">
                <svg className="w-8 h-8 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-white group-hover:text-purple-400 transition-colors">Roster</h3>
                <p className="text-xs text-slate-400">Schedule shifts</p>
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
                  </svg>
                </div>
              </div>
            </Link>
          )}

          <div className="card bg-gradient-to-br from-blue-500 to-blue-600 text-white">
            <h3 className="text-lg font-medium mb-2 opacity-90">Total Guards</h3>
            <p className="text-4xl font-bold">{guards?.filter(g => g.active).length || 0}</p>
            <p className="text-sm opacity-75 mt-2">Active guards</p>
          </div>

          <div className="card bg-gradient-to-br from-green-500 to-green-600 text-white">
            <h3 className="text-lg font-medium mb-2 opacity-90">Checkpoints</h3>
            <p className="text-4xl font-bold">{checkpoints?.filter(c => c.active).length || 0}</p>
            <p className="text-sm opacity-75 mt-2">Active checkpoints</p>
          </div>

          <div className="card bg-gradient-to-br from-purple-500 to-purple-600 text-white">
            <h3 className="text-lg font-medium mb-2 opacity-90">Recent Rounds</h3>
            <p className="text-4xl font-bold">{recentRounds?.length || 0}</p>
            <p className="text-sm opacity-75 mt-2">Last 10 rounds</p>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <Link to="/admin/checkpoints" className="card hover:shadow-lg transition-shadow">
            <div className="flex items-center">
              <div className="p-3 bg-blue-100 dark:bg-blue-900 rounded-lg mr-4">
                <svg className="w-8 h-8 text-blue-600 dark:text-blue-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white">Checkpoints</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">Manage locations</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/guards" className="card hover:shadow-lg transition-shadow">
            <div className="flex items-center">
              <div className="p-3 bg-green-100 dark:bg-green-900 rounded-lg mr-4">
                <svg className="w-8 h-8 text-green-600 dark:text-green-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white">Guards</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">Manage guards</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/roster" className="card hover:shadow-lg transition-shadow">
            <div className="flex items-center">
              <div className="p-3 bg-purple-100 dark:bg-purple-900 rounded-lg mr-4">
                <svg className="w-8 h-8 text-purple-600 dark:text-purple-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white">Roster</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">Schedule shifts</p>
              </div>
            </div>
          </Link>

          <Link to="/admin/reports" className="card hover:shadow-lg transition-shadow">
            <div className="flex items-center">
              <div className="p-3 bg-yellow-100 dark:bg-yellow-900 rounded-lg mr-4">
                <svg className="w-8 h-8 text-yellow-600 dark:text-yellow-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white">Reports</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">View analytics</p>
              </div>
            </div>
          </Link>
        </div>

        {/* Recent Activity */}
        {recentRounds && recentRounds.length > 0 && (
          <div className="card">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">
              Recent Patrol Rounds
            </h2>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-800">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Round ID
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Guard
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Start Time
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Progress
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
                  {recentRounds.map((round) => (
                    <tr key={round.id}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-white">
                        #{round.id}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 dark:text-gray-300">
                        {round.guard_name}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 dark:text-gray-300">
                        {new Date(round.start_time).toLocaleString()}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 dark:text-gray-300">
                        {round.scanned_checkpoints}/{round.total_checkpoints}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${
                          round.status === 'completed' ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-200' :
                          round.status === 'active' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-200' :
                          round.status === 'missed' ? 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-200' :
                          'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-200'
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
