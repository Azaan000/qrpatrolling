import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useQuery } from '@tanstack/react-query'
import { roundsApi, Round } from '../../api/rounds'

export default function GuardDashboard() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [currentTime, setCurrentTime] = useState(new Date())

  const { data: roundStatus, isLoading, refetch } = useQuery({
    queryKey: ['currentRound'],
    queryFn: roundsApi.getCurrentRound,
    refetchInterval: 10000, // Poll every 10 seconds
  })

  const { data: history } = useQuery({
    queryKey: ['roundHistory'],
    queryFn: () => roundsApi.getRoundHistory(5),
  })

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  const handleStartPatrol = async () => {
    try {
      const round = await roundsApi.startRound()
      navigate(`/guard/patrol/${round.id}`)
    } catch (error) {
      console.error('Failed to start patrol:', error)
      alert('Failed to start patrol. Please try again.')
    }
  }

  const handleContinuePatrol = () => {
    if (roundStatus?.round) {
      navigate(`/guard/patrol/${roundStatus.round.id}`)
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-400">Loading...</p>
        </div>
      </div>
    )
  }

  const hasActiveRound = roundStatus?.round?.status === 'active'

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-900">
      {/* Header */}
      <header className="bg-white dark:bg-gray-800 shadow">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                Guard Dashboard
              </h1>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Welcome, {user?.name}
              </p>
            </div>
            <button
              onClick={logout}
              className="btn btn-secondary text-sm"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {/* Current Time */}
        <div className="card mb-6 text-center">
          <div className="text-4xl font-bold text-gray-900 dark:text-white mb-2">
            {currentTime.toLocaleTimeString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit'
            })}
          </div>
          <div className="text-sm text-gray-600 dark:text-gray-400">
            {currentTime.toLocaleDateString('en-US', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            })}
          </div>
        </div>

        {/* Active Round Status */}
        {hasActiveRound && roundStatus && (
          <div className="card mb-6 bg-blue-50 dark:bg-blue-900/20 border-2 border-blue-500">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-blue-900 dark:text-blue-100">
                Active Patrol Round
              </h2>
              <span className="px-3 py-1 bg-blue-600 text-white rounded-full text-sm font-medium">
                In Progress
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">Started</p>
                <p className="font-semibold text-gray-900 dark:text-white">
                  {new Date(roundStatus.round.start_time).toLocaleTimeString()}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">Progress</p>
                <p className="font-semibold text-gray-900 dark:text-white">
                  {roundStatus.round.scanned_checkpoints} / {roundStatus.round.total_checkpoints} checkpoints
                </p>
              </div>
            </div>

            {roundStatus.missed_checkpoints.length > 0 && (
              <div className="mb-4 p-3 bg-yellow-100 dark:bg-yellow-900/30 rounded">
                <p className="text-sm font-medium text-yellow-800 dark:text-yellow-200">
                  ⚠️ {roundStatus.missed_checkpoints.length} checkpoint(s) missed
                </p>
              </div>
            )}

            <button
              onClick={handleContinuePatrol}
              className="w-full btn btn-primary text-lg py-3"
            >
              Continue Patrol →
            </button>
          </div>
        )}

        {/* Start New Patrol */}
        {!hasActiveRound && (
          <div className="card mb-6 text-center">
            <div className="mb-4">
              <svg className="w-16 h-16 mx-auto text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
              Ready to Start Patrol
            </h2>
            <p className="text-gray-600 dark:text-gray-400 mb-6">
              Begin your patrol round by scanning checkpoints
            </p>
            <button
              onClick={handleStartPatrol}
              className="btn btn-primary text-lg py-3 px-8"
            >
              Start New Patrol Round
            </button>
          </div>
        )}

        {/* Recent History */}
        {history && history.length > 0 && (
          <div className="card">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">
              Recent Patrol History
            </h2>
            <div className="space-y-3">
              {history.map((round) => (
                <div
                  key={round.id}
                  className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-700 rounded"
                >
                  <div>
                    <p className="font-medium text-gray-900 dark:text-white">
                      Round #{round.id}
                    </p>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {new Date(round.start_time).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      round.status === 'completed' ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-200' :
                      round.status === 'missed' ? 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-200' :
                      round.status === 'overdue' ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-200' :
                      'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-200'
                    }`}>
                      {round.status}
                    </span>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                      {round.scanned_checkpoints}/{round.total_checkpoints} scanned
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
