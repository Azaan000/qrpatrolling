import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { roundsApi, checkpointsApi, Checkpoint } from '../../api/rounds'
import QRScannerFullscreen from '../../components/QRScannerFullscreen'
import FloorMap from '../../components/FloorMap'
import ConfirmDialog from '../../components/ConfirmDialog'
import IncidentReportDialog from '../../components/IncidentReportDialog'
import { scanHistory } from '../../utils/scanHistory'
import { scanQueue } from '../../utils/offlineQueue'
import { useSSE } from '../../hooks/useSSE'

function playScanFeedback(success: boolean) {
  try {
    if (navigator.vibrate) {
      navigator.vibrate(success ? 100 : [80, 60, 80])
    }
  } catch {
    // Ignore vibration errors
  }
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = success ? 880 : 280
    gain.gain.value = 0.08
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + (success ? 0.12 : 0.22))
  } catch {
    // Ignore audio errors
  }
}

export default function PatrolRound() {
  const { roundId } = useParams<{ roundId: string }>()
  const navigate = useNavigate()
  const [notes, setNotes] = useState('')
  const [showScanner, setShowScanner] = useState(false)
  const [showFloorMap, setShowFloorMap] = useState(false)
  const [showIncidentDialog, setShowIncidentDialog] = useState(false)
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<{ id: number; name: string } | null>(null)
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null)
  const [showEndDialog, setShowEndDialog] = useState(false)
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [queuedCount, setQueuedCount] = useState(() => scanQueue.getQueueCount())
  const [isSyncing, setIsSyncing] = useState(false)
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const { data: roundStatus, refetch, isError } = useQuery({
    queryKey: ['roundStatus', roundId],
    queryFn: roundsApi.getCurrentRound,
    // Removed refetchInterval - using SSE instead
    enabled: !!roundId,
    staleTime: 0, // patrol progress must never be served from an old cache
  })

  // Connect to SSE for real-time updates
  useSSE({
    onEvent: (event) => {
      // Refetch round status when scan events occur
      if (event.type === 'scan' || event.type === 'scan_recorded') {
        const scanData = event.data
        const eventRoundId = scanData?.scan?.round_id ?? scanData?.round?.id ?? scanData?.round_id
        if (eventRoundId === Number(roundId)) {
          refetch()
        }
      }

      // Handle round ended event
      if (event.type === 'round_ended') {
        const roundData = event.data
        const eventRoundId = roundData?.round?.id ?? roundData?.round_id
        if (eventRoundId === Number(roundId)) {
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
      setQueuedNotice(null)
      setShowScanner(false)
      playScanFeedback(true)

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
    onError: (error: any, qrCode: string) => {
      console.error('Scan error:', error)
      playScanFeedback(false)
      // Queue locally on network failure / offline (not on 4xx validation rejections)
      if (!error.response || !navigator.onLine) {
        scanQueue.addScan(
          Number(roundId),
          qrCode,
          location || undefined,
          notes || undefined
        )
        setQueuedCount(scanQueue.getQueueCount())
        setQueuedNotice('Offline: scan saved locally and will sync automatically when online.')
        setShowScanner(false)
      }
      refetch()
    },
  })

  const syncOfflineQueue = useCallback(async () => {
    const items = scanQueue.getQueue()
    if (items.length === 0 || !navigator.onLine || isSyncing) return
    setIsSyncing(true)
    try {
      for (const item of items) {
        try {
          await roundsApi.scanCheckpoint(item.roundId, {
            qr_code: item.qrCode,
            latitude: item.latitude,
            longitude: item.longitude,
            notes: item.notes,
            idempotency_key: item.idempotencyKey,
            client_time: item.timestamp,
          })
          scanQueue.removeScan(item.id)
        } catch (err: any) {
          if (err.response && err.response.status >= 400 && err.response.status < 500) {
            // Permanent validation error - drop from queue
            scanQueue.removeScan(item.id)
          } else {
            scanQueue.incrementRetry(item.id)
          }
        }
      }
      setQueuedCount(scanQueue.getQueueCount())
      if (scanQueue.getQueueCount() === 0) {
        setQueuedNotice(null)
      }
      refetch()
    } finally {
      setIsSyncing(false)
    }
  }, [isSyncing, refetch])

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      syncOfflineQueue()
    }
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [syncOfflineQueue])

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  const endRoundMutation = useMutation({
    mutationFn: () => roundsApi.endRound(Number(roundId)),
    onSuccess: () => {
      navigate('/guard')
    },
    onError: (error: any) => {
      setShowEndDialog(false)
      alert(error.response?.data?.error || 'Failed to end the round. Please try again.')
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

  // Full checkpoint list for the floor map (includes already-scanned ones)
  const { data: siteCheckpoints = [] } = useQuery({
    queryKey: ['checkpoints'],
    queryFn: () => checkpointsApi.getAll(),
    staleTime: 60000,
    retry: false,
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
  }, [])

  const handleScan = (qrCode: string) => {
    scanMutation.mutate(qrCode)
  }

  const handleScanError = (error: string) => {
    console.error('Scanner error:', error)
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

  // The request failed, or the round is already closed
  if ((isError && !roundStatus) || (roundStatus && !roundStatus.round)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-page p-4">
        <div className="card max-w-md w-full text-center">
          <p className="text-slate-300 mb-4">No active patrol round could be loaded.</p>
          <button onClick={() => navigate('/guard')} className="btn btn-secondary w-full">
            Back to Dashboard
          </button>
        </div>
      </div>
    )
  }

  if (!roundStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-page">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-400">Loading patrol round...</p>
        </div>
      </div>
    )
  }

  const { round, next_checkpoint, missed_checkpoints = [], remaining_checkpoints = [], scans = [] } = roundStatus

  // Checkpoints belonging to this round, without duplicates
  const pending = [
    ...remaining_checkpoints,
    ...missed_checkpoints,
    ...(next_checkpoint ? [next_checkpoint] : []),
  ]
  const roundIds = new Set([...pending.map(cp => cp.id), ...scans.map(s => s.checkpoint_id)])
  const byId = new Map<number, Checkpoint>(
    [...pending, ...siteCheckpoints.filter(cp => roundIds.has(cp.id))].map(cp => [cp.id, cp])
  )
  const allCheckpoints = [...byId.values()]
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
          6: { x: 1325, y: 905 },
          7: { x: 700, y: 905 }
        }

        return defaultPositions[checkpoint.sequence] || undefined
      })()
    : undefined

  return (
    <div className="min-h-dvh bg-page pb-20 overflow-x-hidden overflow-y-auto" style={{ paddingBottom: 'max(5rem, env(safe-area-inset-bottom))' }}>
      {/* Header */}
      <header className="bg-card border-b border-border sticky top-0 z-40" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <button
              onClick={() => navigate('/guard')}
              className="text-accent hover:text-accent font-semibold flex items-center transition-colors"
              aria-label="Back to dashboard"
            >
              <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Back
            </button>
            <div className="text-center flex-1">
              <h1 className="text-lg font-bold text-slate-50">
                Patrol Round #{round.id}
              </h1>
              <p className="text-sm text-slate-400 flex items-center justify-center">
                <span className="w-2 h-2 bg-success rounded-full mr-2 animate-pulse"></span>
                Started: {round.started_at ? new Date(round.started_at).toLocaleTimeString() : 'N/A'}
              </p>
            </div>
            <div className="w-20"></div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8 relative z-10">
        {(!isOnline || queuedCount > 0 || queuedNotice) && (
          <div className="mb-4 p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-200">
            <span>
              {!isOnline
                ? `Offline mode (${queuedCount} queued)`
                : queuedNotice || `${queuedCount} offline scan${queuedCount === 1 ? '' : 's'} pending sync`}
            </span>
            {isOnline && queuedCount > 0 && (
              <button
                onClick={syncOfflineQueue}
                disabled={isSyncing}
                className="btn btn-secondary text-xs py-1.5 px-3"
              >
                {isSyncing ? 'Syncing...' : 'Sync Now'}
              </button>
            )}
          </div>
        )}

        {scanMutation.isPending && (
          <div role="status" className="card mb-6 text-center text-slate-300">
            Submitting scan...
          </div>
        )}
        {scanMutation.isError && !queuedNotice && (
          <div role="alert" className="mb-6 p-4 bg-danger/10 border border-danger text-red-300 rounded-xl">
            Scan not recorded:{' '}
            {(scanMutation.error as any).response?.data?.error ||
              (scanMutation.error as any).response?.data?.reason ||
              ((scanMutation.error as any).response?.status
                ? `Server error (${(scanMutation.error as any).response.status})`
                : (scanMutation.error as any).message || 'please check your connection and scan again.')}
          </div>
        )}

        {/* Next Checkpoint - Primary Card */}
        {next_checkpoint && (
          <div className="card mb-6 border-2 border-accent/50">
            <div className="flex items-start mb-4">
              <div className="p-4 bg-accent/20 rounded-2xl mr-4">
                <svg className="w-8 h-8 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden={true}>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <div className="flex-1">
                <h2 className="text-sm font-semibold text-accent uppercase tracking-wide mb-1">
                  Next Checkpoint
                </h2>
                <p className="text-2xl font-bold text-slate-50 mb-2">
                  {next_checkpoint.name}
                </p>
                {next_checkpoint.location && (
                  <p className="text-slate-300 flex items-center mb-1">
                    <svg className="w-4 h-4 mr-2 text-accent" fill="currentColor" viewBox="0 0 20 20" aria-hidden={true}>
                      <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                    </svg>
                    {next_checkpoint.location}
                  </p>
                )}
                {next_checkpoint.floor && (
                  <p className="text-slate-300 flex items-center">
                    <svg className="w-4 h-4 mr-2 text-accent" fill="currentColor" viewBox="0 0 20 20" aria-hidden={true}>
                      <path d="M10.707 2.293a1 1 0 00-1.414 0l-7 7a1 1 0 001.414 1.414L4 10.414V17a1 1 0 001 1h2a1 1 0 001-1v-2a1 1 0 011-1h2a1 1 0 011 1v2a1 1 0 001 1h2a1 1 0 001-1v-6.586l.293.293a1 1 0 001.414-1.414l-7-7z" />
                    </svg>
                    Floor: {next_checkpoint.floor}
                  </p>
                )}
                {next_checkpoint.instructions && (
                  <div className="mt-3 p-3 bg-accent/10 border-l-4 border-accent rounded">
                    <p className="text-sm font-semibold text-accent mb-1">📋 Instructions:</p>
                    <p className="text-sm text-slate-300">{next_checkpoint.instructions}</p>
                  </div>
                )}
                {(() => {
                  const minWalk = next_checkpoint.min_walk_seconds || 0
                  if (minWalk <= 0 || scans.length === 0) return null
                  const lastScan = scans[scans.length - 1]
                  const lastTimeStr = lastScan.server_time || lastScan.client_time || lastScan.timestamp
                  if (!lastTimeStr) return null
                  const normalized = lastTimeStr.endsWith('Z') || lastTimeStr.includes('+') ? lastTimeStr : `${lastTimeStr}Z`
                  const elapsedSec = Math.floor((nowMs - new Date(normalized).getTime()) / 1000)
                  const remainingSec = Math.max(0, minWalk - elapsedSec)
                  return (
                    <div className={`mt-3 text-xs font-semibold px-3 py-1.5 rounded-lg inline-block ${
                      remainingSec > 0
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    }`}>
                      {remainingSec > 0
                        ? `Min walk time: ready in ${remainingSec}s`
                        : 'Walk time satisfied — ready to scan'}
                    </div>
                  )
                })()}
              </div>
            </div>

            {/* Primary Action: Large Scan Button */}
            <button
              onClick={() => setShowScanner(true)}
              className="w-full px-6 py-4 bg-accent hover:bg-accent/90 text-slate-900 rounded-xl transition-all shadow-lg shadow-accent/20 font-bold text-lg flex items-center justify-center mb-3"
              style={{ minHeight: '56px' }}
            >
              <svg className="w-6 h-6 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden={true}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
              </svg>
              Scan QR Code
            </button>

            {/* Secondary Action: Report Issue */}
            <button
              onClick={() => handleReportIncident({ id: next_checkpoint.id, name: next_checkpoint.name })}
              className="w-full px-4 py-3 bg-warning/10 hover:bg-warning/20 text-warning border border-warning/30 rounded-xl transition-all font-semibold flex items-center justify-center"
            >
              <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden={true}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              Report Issue
            </button>
          </div>
        )}

        {/* Progress */}
        <div className="card mb-6">
          <div className="flex justify-between items-center mb-3">
            <span className="text-sm font-semibold text-accent uppercase tracking-wide">
              Progress
            </span>
            <span className="text-sm font-semibold text-accent">
              {scans.length} / {totalCheckpoints}
            </span>
          </div>
          <div className="w-full bg-card/50 rounded-full h-6 border border-border/50 overflow-hidden">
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

        {/* Remaining Checkpoints */}
        {remaining_checkpoints.length > 0 && (
          <div className="card mb-6">
            <h2 className="text-lg font-bold text-slate-50 mb-4">
              Remaining Checkpoints ({remaining_checkpoints.length})
            </h2>
            <div className="space-y-3">
              {remaining_checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="p-4 bg-card/50 rounded-xl border border-border hover:border-slate-600 transition-colors"
                >
                  <p className="font-semibold text-slate-50 mb-1">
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

        {/* Scanned Checkpoints */}
        {scans.length > 0 && (
          <div className="card mb-6">
            <h2 className="text-lg font-bold text-slate-50 mb-4">
              Scanned Checkpoints ({scans.length})
            </h2>
            <div className="space-y-3">
              {scans.slice().reverse().map((scan) => (
                <div
                  key={scan.id}
                  className="flex items-center justify-between p-4 bg-success/10 rounded-xl border border-success/30"
                >
                  <div className="flex items-center flex-1">
                    <div className="p-2 bg-success/20 rounded-lg mr-3">
                      <svg className="w-5 h-5 text-success" fill="currentColor" viewBox="0 0 20 20" aria-hidden={true}>
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-50">
                        {scan.checkpoint_name}
                      </p>
                      <p className="text-sm text-slate-400">
                        {new Date(scan.server_time || scan.client_time || scan.timestamp || Date.now()).toLocaleTimeString()}
                      </p>
                    </div>
                  </div>
                  <svg className="w-6 h-6 text-success" fill="currentColor" viewBox="0 0 20 20" aria-hidden={true}>
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Missed Checkpoints Alert */}
        {missed_checkpoints.length > 0 && (
          <div className="card mb-6 bg-warning/10 border-2 border-warning/50">
            <div className="flex items-start">
              <div className="p-3 bg-warning/20 rounded-xl mr-4">
                <svg className="w-6 h-6 text-warning" fill="currentColor" viewBox="0 0 20 20" aria-hidden={true}>
                  <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
              </div>
              <div>
                <h3 className="font-bold text-warning text-lg mb-2">
                  Missed Checkpoints ({missed_checkpoints.length})
                </h3>
                <ul className="space-y-2">
                  {missed_checkpoints.map((cp) => (
                    <li key={cp.id} className="text-sm text-slate-300 flex items-center">
                      <span className="w-2 h-2 bg-warning rounded-full mr-2"></span>
                      {cp.name} - {cp.location || 'No location'}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Floor Map - Collapsible */}
        {allCheckpoints.length > 0 && (
          <div className="mb-6">
            <button
              onClick={() => setShowFloorMap(!showFloorMap)}
              className="w-full card flex items-center justify-between p-4 hover:border-accent/50 transition-colors"
            >
              <div className="flex items-center">
                <svg className="w-6 h-6 mr-2 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden={true}>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
                <span className="text-lg font-bold text-slate-50">Show Floor Map</span>
              </div>
              <svg
                className={`w-5 h-5 text-accent transition-transform ${showFloorMap ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden={true}
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {showFloorMap && (
              <div className="card mt-2">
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
                  missedCheckpointIds={missed_checkpoints.map(cp => cp.id)}
                  guardPosition={guardPosition}
                  showRoute={true}
                  interactive={true}
                />
              </div>
            )}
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
              <svg className="w-6 h-6 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden={true}>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
              End Patrol Round
            </span>
          )}
        </button>

        {/* Test Mode Simulate Button */}
        <button
          onClick={() => simulateScanMutation.mutate()}
          className="mt-4 w-full btn bg-info/20 hover:bg-info/30 text-info border border-info/30 font-semibold py-3"
          disabled={simulateScanMutation.isPending || !next_checkpoint}
        >
          <svg className="w-5 h-5 inline-block mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden={true}>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          {simulateScanMutation.isPending ? 'Simulating...' : 'Simulate Next Scan (Test Mode)'}
        </button>
      </main>

      {/* Fullscreen QR Scanner */}
      <QRScannerFullscreen
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
        onScan={handleScan}
        onError={handleScanError}
        disabled={scanMutation.isPending}
      />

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
