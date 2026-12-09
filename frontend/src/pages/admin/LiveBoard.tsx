import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useQuery } from '@tanstack/react-query'
import { roundsApi, checkpointsApi } from '../../api/rounds'
import { adminApi } from '../../api/admin'
import FloorMap from '../../components/FloorMap'

interface SSEEvent {
  type: string
  data: any
}

export default function LiveBoard() {
  const { logout } = useAuth()
  const [events, setEvents] = useState<SSEEvent[]>([])
  const [connected, setConnected] = useState(false)

  // Fetch initial data
  const { data: guards = [] } = useQuery({
    queryKey: ['guards'],
    queryFn: adminApi.getGuards,
    refetchInterval: 30000,
  })

  const { data: checkpoints = [] } = useQuery({
    queryKey: ['checkpoints'],
    queryFn: () => checkpointsApi.getAll(),
  })

  const { data: activeRounds = [] } = useQuery({
    queryKey: ['activeRounds'],
    queryFn: async () => {
      const response = await roundsApi.getRoundHistory(50)
      return response.filter(r => r.status === 'active')
    },
    refetchInterval: 10000,
  })

  // Connect to SSE
  useEffect(() => {
    const apiUrl = (import.meta as any).env?.VITE_API_URL || 'http://localhost:5000/api'
    const eventSource = new EventSource(`${apiUrl}/events`, {
      withCredentials: true,
    })

    eventSource.onopen = () => {
      console.log('SSE Connected')
      setConnected(true)
    }

    eventSource.addEventListener('connected', (e: MessageEvent) => {
      console.log('Connected event:', e.data)
    })

    eventSource.addEventListener('round_started', (e: MessageEvent) => {
      const data = JSON.parse(e.data)
      console.log('Round started:', data)
      setEvents(prev => [{ type: 'round_started', data }, ...prev].slice(0, 50))
    })

    eventSource.addEventListener('checkpoint_scanned', (e: MessageEvent) => {
      const data = JSON.parse(e.data)
      console.log('Checkpoint scanned:', data)
      setEvents(prev => [{ type: 'checkpoint_scanned', data }, ...prev].slice(0, 50))
    })

    eventSource.addEventListener('round_ended', (e: MessageEvent) => {
      const data = JSON.parse(e.data)
      console.log('Round ended:', data)
      setEvents(prev => [{ type: 'round_ended', data }, ...prev].slice(0, 50))
    })

    eventSource.addEventListener('scan', (e: MessageEvent) => {
      const data = JSON.parse(e.data)
      console.log('Scan event:', data)
      setEvents(prev => [{ type: 'scan', data }, ...prev].slice(0, 50))
    })

    eventSource.onerror = (error) => {
      console.error('SSE Error:', error)
      setConnected(false)
    }

    return () => {
      eventSource.close()
      setConnected(false)
    }
  }, [])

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
          <svg className="w-5 h-5 text-cyan-400" fill="currentColor" viewBox="0 0 20 20">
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
    <div className="min-h-screen bg-gradient-to-br from-deep-navy via-slate-dark to-deep-navy">
      {/* Animated Background Orbs */}
      <div className="fixed top-0 left-0 w-96 h-96 bg-cyber-blue/10 rounded-full blur-3xl animate-float"></div>
      <div className="fixed bottom-0 right-0 w-96 h-96 bg-electric-purple/10 rounded-full blur-3xl animate-float" style={{animationDelay: '2s'}}></div>

      {/* Header */}
      <header className="backdrop-blur-xl bg-slate-900/50 border-b border-slate-700/50 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center">
            <div className="flex items-center space-x-4">
              <Link
                to="/admin"
                className="text-cyan-400 hover:text-cyan-300 font-semibold flex items-center transition-colors"
              >
                <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                Back
              </Link>
              <div>
                <h1 className="text-3xl font-bold gradient-text">
                  Live Monitoring Board
                </h1>
                <p className="text-sm text-slate-400 mt-1 flex items-center">
                  <span className={`w-2 h-2 rounded-full mr-2 ${connected ? 'bg-neon-green animate-pulse' : 'bg-red-500'}`}></span>
                  {connected ? 'Connected' : 'Disconnected'} - Real-time patrol tracking
                </p>
              </div>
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
        {/* Stats Row */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-cyan-400 mb-1 uppercase tracking-wide">Active Guards</h3>
                <p className="text-4xl font-bold text-white">{guards.filter(g => g.status === 'approved').length}</p>
              </div>
              <div className="p-3 bg-cyan-500/20 rounded-xl icon-glow">
                <svg className="w-8 h-8 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
              <div className="p-3 bg-emerald-500/20 rounded-xl icon-glow">
                <svg className="w-8 h-8 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </div>
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-purple-400 mb-1 uppercase tracking-wide">Checkpoints</h3>
                <p className="text-4xl font-bold text-white">{checkpoints.length}</p>
              </div>
              <div className="p-3 bg-purple-500/20 rounded-xl icon-glow">
                <svg className="w-8 h-8 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
              <div className="p-3 bg-amber-500/20 rounded-xl icon-glow">
                <svg className="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
            </div>
          </div>
        </div>

        {/* Floor Map */}
        {checkpoints.length > 0 && (
          <div className="card-premium backdrop-blur-2xl mb-6">
            <h2 className="text-2xl font-bold gradient-text mb-4 flex items-center">
              <svg className="w-7 h-7 mr-3 text-cyan-400 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
          <div className="card-premium backdrop-blur-2xl">
            <h2 className="text-2xl font-bold gradient-text mb-4 flex items-center">
              <svg className="w-7 h-7 mr-3 text-cyan-400 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              Live Event Feed
              <span className={`ml-auto text-xs font-normal flex items-center ${connected ? 'text-neon-green' : 'text-red-400'}`}>
                <span className={`w-2 h-2 rounded-full mr-2 ${connected ? 'bg-neon-green animate-pulse' : 'bg-red-500'}`}></span>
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
                    className="flex items-start p-4 bg-slate-800/50 rounded-xl border border-slate-700/50 hover:border-cyan-500/30 transition-all"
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
          <div className="card-premium backdrop-blur-2xl">
            <h2 className="text-2xl font-bold gradient-text mb-4 flex items-center">
              <svg className="w-7 h-7 mr-3 text-cyan-400 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
                    <div className="mt-3 p-2 bg-slate-900/50 rounded-lg">
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-400">Progress:</span>
                        <span className="font-semibold text-white">
                          {round.scanned_checkpoints}/{round.total_checkpoints}
                        </span>
                      </div>
                      <div className="mt-2 w-full bg-slate-800 rounded-full h-2">
                        <div
                          className="bg-gradient-to-r from-emerald-500 to-green-500 h-2 rounded-full transition-all"
                          style={{ width: `${(round.scanned_checkpoints / round.total_checkpoints) * 100}%` }}
                        ></div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
