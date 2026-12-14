import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { roundsApi } from '../../api/rounds'
import QRScannerEnhanced from '../../components/QRScannerEnhanced'
import FloorMap from '../../components/FloorMap'
import ConfirmDialog from '../../components/ConfirmDialog'
import IncidentReportDialog from '../../components/IncidentReportDialog'
import { scanQueue } from '../../utils/offlineQueue'
import { scanHistory } from '../../utils/scanHistory'
import { useSSE } from '../../hooks/useSSE'

export default function PatrolRound() {
  const { roundId } = useParams<{ roundId: string }>()
  const navigate = useNavigate()
  const [notes, setNotes] = useState('')
  const [showScanner, setShowScanner] = useState(false)
  const [showIncidentDialog, setShowIncidentDialog] = useState(false)
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<{ id: number; name: string } | null>(null)
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null)
  const [showEndDialog, setShowEndDialog] = useState(false)
  const [queuedScans, setQueuedScans] = useState(0)
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [scanError, setScanError] = useState<string | null>(null)

  const { data: roundStatus, refetch } = useQuery({
    queryKey: ['roundStatus', roundId],
    queryFn: roundsApi.getCurrentRound,
    // Removed refetchInterval - using SSE instead
    enabled: !!roundId,
  })

  // Connect to SSE for real-time updates
  const { isConnected: sseConnected } = useSSE({
    onEvent: (event) => {
      // Refetch round status when scan events occur
      if (event.type === 'scan' || event.type === 'scan_recorded') {
        // Check if this scan is for our current round
        const scanData = event.data
        if (scanData.round_id === Number(roundId)) {
          refetch()
        }
      }

      // Handle round ended event
      if (event.type === 'round_ended') {
        const roundData = event.data
        if (roundData.round_id === Number(roundId)) {
          refetch()
        }
      }
    },
    onConnected: () => {
      console.log('Connected to real-time updates')
    },
    onError: (error) => {
      console.warn('SSE connection error:', error)
    }
  })

  const scanMutation = useMutation({
    mutationFn: (qrCode: string) => {
      return roundsApi.scanCheckpoint(Number(roundId), {
        qr_code: qrCode,
        latitude: location?.latitude,
        longitude: location?.longitude,
        notes: notes || undefined,
      })
    },
    onSuccess: (data, qrCode) => {
      setNotes('')
      setShowScanner(false)
      setScanError(null)

      // Add to scan history
      if (data && data.checkpoint_name) {
        scanHistory.addScan(
          data.checkpoint_id,
          data.checkpoint_name,
          qrCode,
          Number(roundId)
        )
      }

      refetch()
    },
    onError: (error: any, qrCode) => {
      const errorMsg = error.response?.data?.error || 'Failed to scan checkpoint'
      setScanError(errorMsg)

      // If offline or network error, queue the scan
      if (!navigator.onLine || error.message === 'Network Error') {
        scanQueue.addScan(
          Number(roundId),
          qrCode,
          location || undefined,
          notes || undefined
        )
        setQueuedScans(scanQueue.getQueueCount())
        setScanError('Offline: Scan queued for later submission')
        setNotes('')
        setShowScanner(false)
      }
    },
  })

  const endRoundMutation = useMutation({
    mutationFn: () => roundsApi.endRound(Number(roundId)),
    onSuccess: () => {
      navigate('/guard')
    },
  })

  const simulateScanMutation = useMutation({
    mutationFn: () => roundsApi.simulateScan(Number(roundId)),
    onSuccess: (data) => {
      refetch()
      if (data?.is_complete) {
        navigate('/guard')
      }
    },
    onError: (error: any) => {
      alert(error.response?.data?.error || error.message || 'Failed to simulate scan')
    },
  })

  // Get all checkpoints for the floor map
  const { data: allCheckpoints = [] } = useQuery({
    queryKey: ['checkpoints'],
    queryFn: () => roundsApi.getCurrentRound().then(data => [
      ...data.remaining_checkpoints,
      ...data.missed_checkpoints,
      ...(data.next_checkpoint ? [data.next_checkpoint] : [])
    ]),
    staleTime: 60000
  })

  useEffect(() => {
    // Get user's location
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocation({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          })
        },
        (error) => {
          console.warn('Location access denied:', error)
        }
      )
    }

    // Monitor online/offline status
    const handleOnline = () => {
      setIsOnline(true)
      processQueuedScans()
    }

    const handleOffline = () => {
      setIsOnline(false)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    // Initial queue check
    setQueuedScans(scanQueue.getQueueCount())

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // Process queued scans when back online
  const processQueuedScans = async () => {
    const queue = scanQueue.getQueue()

    for (const queuedScan of queue) {
      try {
        await roundsApi.scanCheckpoint(queuedScan.roundId, {
          qr_code: queuedScan.qrCode,
          latitude: queuedScan.latitude,
          longitude: queuedScan.longitude,
          notes: queuedScan.notes,
        })

        scanQueue.removeScan(queuedScan.id)
        setQueuedScans(scanQueue.getQueueCount())
      } catch (error) {
        console.error('Failed to process queued scan:', error)

        // If retry limit reached, it will be removed by incrementRetry
        if (!scanQueue.incrementRetry(queuedScan.id)) {
          console.warn('Max retries reached for scan:', queuedScan.id)
        }
      }
    }

    if (!scanQueue.isEmpty()) {
      refetch()
    }
  }

  const handleScan = (qrCode: string) => {
    setScanError(null)
    scanMutation.mutate(qrCode)
  }

  const handleScanError = (error: string) => {
    setScanError(error)
  }

  const handleEndRound = () => {
    setShowEndDialog(true)
  }

  const handleReportIncident = (checkpoint?: { id: number; name: string }) => {
    if (checkpoint) {
      setSelectedCheckpoint(checkpoint)
    } else if (next_checkpoint) {
      setSelectedCheckpoint({ id: next_checkpoint.id, name: next_checkpoint.name })
    }
    setShowIncidentDialog(true)
  }

  const confirmEndRound = () => {
    endRoundMutation.mutate()
  }

  if (!roundStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-cyan-500 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-400">Loading patrol round...</p>
        </div>
      </div>
    )
  }

  const { round, next_checkpoint, missed_checkpoints, remaining_checkpoints, scans } = roundStatus
  const totalCheckpoints = scans.length + remaining_checkpoints.length
  const progress = totalCheckpoints > 0 ? (scans.length / totalCheckpoints) * 100 : 0

  // Calculate guard position (last scanned checkpoint)
  const guardPosition = scans.length > 0
    ? (() => {
        const lastScan = scans[scans.length - 1]
        const checkpoint = allCheckpoints.find(cp => cp.id === lastScan.checkpoint_id)
        if (!checkpoint) return undefined

        // Use default positions from FloorMap
        const defaultPositions: { [key: number]: { x: number; y: number } } = {
          1: { x: 345, y: 945 },
          2: { x: 100, y: 700 },
          3: { x: 310, y: 262 },
          4: { x: 715, y: 238 },
          5: { x: 1275, y: 218 },
          6: { x: 1325, y: 905 }
        }

        return defaultPositions[checkpoint.sequence] || undefined
      })()
    : undefined

  return (
    <div className="min-h-screen bg-gradient-to-br from-deep-navy via-slate-dark to-deep-navy pb-20 relative overflow-x-hidden overflow-y-auto">
      {/* Animated Background Orbs */}
      <div className="fixed top-0 left-0 w-96 h-96 bg-cyber-blue/10 rounded-full blur-3xl animate-float"></div>
      <div className="fixed bottom-0 right-0 w-96 h-96 bg-electric-purple/10 rounded-full blur-3xl animate-float" style={{animationDelay: '2s'}}></div>

      {/* Header */}
      <header className="backdrop-blur-xl bg-slate-900/50 border-b border-slate-700/50 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <button
              onClick={() => navigate('/guard')}
              className="text-cyan-400 hover:text-cyan-300 font-semibold flex items-center transition-colors"
            >
              <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Back
            </button>
            <div className="text-center flex-1">
              <h1 className="text-lg font-bold gradient-text">
                Patrol Round #{round.id}
              </h1>
              <p className="text-sm text-slate-400 flex items-center justify-center">
                <span className="w-2 h-2 bg-neon-green rounded-full mr-2 animate-pulse"></span>
                Started: {round.started_at ? new Date(round.started_at).toLocaleTimeString() : 'N/A'}
              </p>
            </div>
            <div className="w-20"></div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8 relative z-10">
        {/* Floor Map */}
        {allCheckpoints.length > 0 && (
          <div className="mb-6">
            <div className="card-premium backdrop-blur-2xl">
              <h2 className="text-lg font-bold gradient-text mb-4 flex items-center">
                <svg className="w-6 h-6 mr-2 text-cyan-400 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
                Floor Map - Live Position
              </h2>
              <FloorMap
                checkpoints={allCheckpoints.map(cp => ({
                  ...cp,
                  x: 0,
                  y: 0,
                  sequence: cp.sequence || cp.id
                }))}
                scans={scans.map(s => ({
                  checkpoint_id: s.checkpoint_id,
                  timestamp: s.server_time || s.client_time || s.timestamp || new Date().toISOString()
                }))}
                currentCheckpointId={next_checkpoint?.id}
                guardPosition={guardPosition}
                showRoute={true}
                interactive={false}
              />
            </div>
          </div>
        )}
        {/* Progress */}
        <div className="card-premium backdrop-blur-2xl mb-6">
          <div className="flex justify-between items-center mb-3">
            <span className="text-sm font-semibold text-cyan-300 uppercase tracking-wide">
              Progress
            </span>
            <span className="text-sm font-semibold text-cyan-300">
              {scans.length} / {totalCheckpoints}
            </span>
          </div>
          <div className="w-full bg-slate-900/50 rounded-full h-6 border border-slate-700/50 overflow-hidden">
            <div
              className="bg-gradient-to-r from-cyan-500 to-purple-500 h-6 rounded-full transition-all duration-500 flex items-center justify-end pr-2"
              style={{ width: `${progress}%` }}
            >
              {progress > 10 && (
                <span className="text-xs font-bold text-white">{Math.round(progress)}%</span>
              )}
            </div>
          </div>
        </div>

        {/* Missed Checkpoints Alert */}
        {missed_checkpoints.length > 0 && (
          <div className="card-premium backdrop-blur-2xl mb-6 bg-gradient-to-br from-amber-500/10 to-orange-500/10 border-2 border-amber-500/50">
            <div className="flex items-start">
              <div className="p-3 bg-amber-500/20 rounded-xl mr-4 icon-glow">
                <svg className="w-6 h-6 text-amber-400" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-amber-300 text-lg mb-2">
                  Missed Checkpoints ({missed_checkpoints.length})
                </h3>
                <ul className="space-y-2">
                  {missed_checkpoints.map((cp) => (
                    <li key={cp.id} className="text-sm text-amber-200 flex items-center">
                      <span className="w-2 h-2 bg-amber-400 rounded-full mr-2"></span>
                      {cp.name} - {cp.location || 'No location'}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Next Checkpoint */}
        {next_checkpoint && (
          <div className="card-premium backdrop-blur-2xl mb-6 bg-gradient-to-br from-cyan-500/10 to-purple-500/10 border-2 border-cyan-500/50">
            <div className="flex items-start mb-4">
              <div className="p-4 bg-cyan-500/20 rounded-2xl mr-4 icon-glow">
                <svg className="w-8 h-8 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-bold gradient-text mb-2">
                  Next Checkpoint
                </h2>
                <p className="text-2xl font-bold text-white mb-2">
                  {next_checkpoint.name}
                </p>
                {next_checkpoint.location && (
                  <p className="text-slate-300 flex items-center mb-1">
                    <svg className="w-4 h-4 mr-2 text-cyan-400" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                    </svg>
                    {next_checkpoint.location}
                  </p>
                )}
                {next_checkpoint.floor && (
                  <p className="text-slate-300 flex items-center">
                    <svg className="w-4 h-4 mr-2 text-cyan-400" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M10.707 2.293a1 1 0 00-1.414 0l-7 7a1 1 0 001.414 1.414L4 10.414V17a1 1 0 001 1h2a1 1 0 001-1v-2a1 1 0 011-1h2a1 1 0 011 1v2a1 1 0 001 1h2a1 1 0 001-1v-6.586l.293.293a1 1 0 001.414-1.414l-7-7z" />
                    </svg>
                    Floor: {next_checkpoint.floor}
                  </p>
                )}
                {next_checkpoint.instructions && (
                  <div className="mt-3 p-3 bg-cyan-500/10 border-l-4 border-cyan-500 rounded">
                    <p className="text-sm font-semibold text-cyan-300 mb-1">📋 Instructions:</p>
                    <p className="text-sm text-slate-300">{next_checkpoint.instructions}</p>
                  </div>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowScanner(true)}
                className="flex-1 px-6 py-3 bg-gradient-to-r from-cyan-500 to-purple-500 hover:from-cyan-600 hover:to-purple-600 text-white rounded-xl transition-all shadow-lg shadow-cyan-500/20 font-semibold flex items-center justify-center"
              >
                <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                </svg>
                Scan QR Code
              </button>
              <button
                onClick={() => handleReportIncident({ id: next_checkpoint.id, name: next_checkpoint.name })}
                className="px-6 py-3 bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white rounded-xl transition-all shadow-lg shadow-orange-500/20 font-semibold flex items-center justify-center"
                title="Report Incident"
              >
                <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                Report Issue
              </button>
            </div>
          </div>
        )}

        {/* QR Scanner */}
        <div className="card-premium backdrop-blur-2xl mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold gradient-text flex items-center">
              <svg className="w-6 h-6 mr-2 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
              </svg>
              Scan Checkpoint
            </h2>

            {/* Online/Offline Status & Queue */}
            <div className="flex items-center gap-2">
              {queuedScans > 0 && (
                <div className="flex items-center px-3 py-1 bg-amber-500/20 border border-amber-500/30 rounded-lg">
                  <svg className="w-4 h-4 mr-1 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span className="text-xs font-semibold text-amber-300">{queuedScans} queued</span>
                </div>
              )}

              {/* SSE Connection Status */}
              <div className={`flex items-center px-3 py-1 rounded-lg ${
                sseConnected
                  ? 'bg-cyan-500/20 border border-cyan-500/30'
                  : 'bg-slate-700/20 border border-slate-700/30'
              }`}>
                <span className={`w-2 h-2 rounded-full mr-2 ${
                  sseConnected ? 'bg-cyan-400 animate-pulse' : 'bg-slate-500'
                }`}></span>
                <span className={`text-xs font-semibold ${
                  sseConnected ? 'text-cyan-300' : 'text-slate-400'
                }`}>
                  {sseConnected ? 'Live' : 'Connecting...'}
                </span>
              </div>

              {/* Network Status */}
              <div className={`flex items-center px-3 py-1 rounded-lg ${
                isOnline
                  ? 'bg-emerald-500/20 border border-emerald-500/30'
                  : 'bg-rose-500/20 border border-rose-500/30'
              }`}>
                <span className={`w-2 h-2 rounded-full mr-2 ${
                  isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                }`}></span>
                <span className={`text-xs font-semibold ${
                  isOnline ? 'text-emerald-300' : 'text-rose-300'
                }`}>
                  {isOnline ? 'Online' : 'Offline'}
                </span>
              </div>
            </div>
          </div>

          {/* Error Display */}
          {scanError && (
            <div className={`mb-4 p-3 rounded-xl border ${
              scanError.includes('queued')
                ? 'bg-amber-500/10 border-amber-500/30'
                : 'bg-rose-500/10 border-rose-500/30'
            }`}>
              <p className={`text-sm font-semibold flex items-center ${
                scanError.includes('queued') ? 'text-amber-300' : 'text-rose-300'
              }`}>
                <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                {scanError}
              </p>
            </div>
          )}

          {/* Demo Simulate Button */}
          <div className="mb-4">
            <button
              onClick={() => simulateScanMutation.mutate()}
              className="btn bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-bold py-3 w-full border-2 border-purple-400/50"
              disabled={simulateScanMutation.isPending || !next_checkpoint}
            >
              <svg className="w-5 h-5 inline-block mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              {simulateScanMutation.isPending ? 'Simulating...' : 'Simulate Next Scan'}
              <span className="ml-2 text-xs opacity-75">(Test Mode)</span>
            </button>
          </div>

          {/* Enhanced QR Scanner */}
          {showScanner ? (
            <div className="space-y-4">
              <QRScannerEnhanced
                onScan={handleScan}
                onError={handleScanError}
                disabled={scanMutation.isPending}
              />

              <div>
                <label className="block text-sm font-semibold text-cyan-300 mb-2">
                  Notes (optional)
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="input"
                  rows={3}
                  placeholder="Add any notes about this checkpoint..."
                  disabled={scanMutation.isPending}
                />
              </div>

              <button
                onClick={() => setShowScanner(false)}
                className="btn btn-secondary w-full"
                disabled={scanMutation.isPending}
              >
                Close Scanner
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                setShowScanner(true)
                setScanError(null)
              }}
              className="btn btn-primary text-lg py-4 w-full"
              disabled={scanMutation.isPending}
            >
              <svg className="w-6 h-6 inline-block mr-2 icon-glow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
              </svg>
              Open Scanner
            </button>
          )}

          {scanMutation.isPending && (
            <div className="mt-4 text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-cyan-400 mx-auto"></div>
              <p className="text-sm text-slate-400 mt-2">Processing scan...</p>
            </div>
          )}
        </div>

        {/* Scanned Checkpoints */}
        {scans.length > 0 && (
          <div className="card-premium backdrop-blur-2xl mb-6">
            <h2 className="text-lg font-bold gradient-text mb-4">
              Scanned Checkpoints ({scans.length})
            </h2>
            <div className="space-y-3">
              {scans.slice().reverse().map((scan) => (
                <div
                  key={scan.id}
                  className="flex items-center justify-between p-4 bg-gradient-to-r from-emerald-500/10 to-green-500/10 rounded-xl border border-emerald-500/30 backdrop-blur-sm"
                >
                  <div className="flex items-center flex-1">
                    <div className="p-2 bg-emerald-500/20 rounded-lg mr-3 icon-glow">
                      <svg className="w-5 h-5 text-emerald-400" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-semibold text-white">
                        {scan.checkpoint_name}
                      </p>
                      <p className="text-sm text-slate-400">
                        {new Date(scan.server_time || scan.client_time || scan.timestamp || Date.now()).toLocaleTimeString()}
                      </p>
                    </div>
                  </div>
                  <svg className="w-6 h-6 text-neon-green" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Remaining Checkpoints */}
        {remaining_checkpoints.length > 0 && (
          <div className="card-premium backdrop-blur-2xl mb-6">
            <h2 className="text-lg font-bold gradient-text mb-4">
              Remaining Checkpoints ({remaining_checkpoints.length})
            </h2>
            <div className="space-y-3">
              {remaining_checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="p-4 bg-slate-800/50 rounded-xl border border-slate-700/50 backdrop-blur-sm hover:border-slate-600 transition-colors"
                >
                  <p className="font-semibold text-white mb-1">
                    {cp.name}
                  </p>
                  {cp.location && (
                    <p className="text-sm text-slate-400">
                      {cp.location}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* End Round Button */}
        <button
          onClick={handleEndRound}
          disabled={endRoundMutation.isPending}
          className="w-full btn btn-danger text-lg py-4 font-bold"
        >
          {endRoundMutation.isPending ? (
            <span className="flex items-center justify-center">
              <div className="spinner rounded-full h-6 w-6 mr-3"></div>
              Ending Round...
            </span>
          ) : (
            <span className="flex items-center justify-center">
              <svg className="w-6 h-6 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
              End Patrol Round
            </span>
          )}
        </button>
      </main>

      {/* End Round Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showEndDialog}
        onClose={() => setShowEndDialog(false)}
        onConfirm={confirmEndRound}
        title="End Patrol Round"
        message={`Are you sure you want to end this patrol round?\n\nScanned: ${roundStatus?.scans.length || 0}/${(roundStatus?.scans.length || 0) + (roundStatus?.remaining_checkpoints.length || 0)} checkpoints\n\nEnding the round will finalize your patrol and you won't be able to scan any more checkpoints.`}
        confirmText="Yes, End Round"
        cancelText="Cancel"
        type="warning"
        isLoading={endRoundMutation.isPending}
      />

      {/* Incident Report Dialog */}
      {showIncidentDialog && selectedCheckpoint && (
        <IncidentReportDialog
          isOpen={showIncidentDialog}
          onClose={() => {
            setShowIncidentDialog(false)
            setSelectedCheckpoint(null)
          }}
          checkpointId={selectedCheckpoint.id}
          checkpointName={selectedCheckpoint.name}
          roundId={Number(roundId)}
        />
      )}
    </div>
  )
}
