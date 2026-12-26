import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { roundsApi, checkpointsApi, Checkpoint } from '../../api/rounds'
import QRScannerFullscreen from '../../components/QRScannerFullscreen'
const FloorMap = lazy(() => import('../../components/FloorMap'))
import ConfirmDialog from '../../components/ConfirmDialog'
import IncidentReportDialog from '../../components/IncidentReportDialog'
import { toast } from '../../components/ui/Toast'
import { formatLocalTime } from '../../utils/dateTime'
import { scanHistory } from '../../utils/scanHistory'
import { scanQueue } from '../../utils/offlineQueue'
import { useSSE } from '../../hooks/useSSE'

type PatrolSoundKind = 'checkpoint' | 'complete' | 'error'

function playPatrolSound(kind: PatrolSoundKind) {
  try {
    if (navigator.vibrate) {
      if (kind === 'complete') {
        navigator.vibrate([120, 60, 120, 60, 220])
      } else if (kind === 'checkpoint') {
        navigator.vibrate(90)
      } else {
        navigator.vibrate([80, 60, 80])
      }
    }
  } catch {
    // Ignore vibration errors
  }
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime

    const playTone = (freq: number, startOffset: number, duration: number, type: OscillatorType = 'sine', peakGain = 0.1) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, now + startOffset)
      gain.gain.setValueAtTime(0.001, now + startOffset)
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + startOffset)
      osc.stop(now + startOffset + duration + 0.02)
    }

    if (kind === 'checkpoint') {
      // Crisp two-tone confirmation chime
      playTone(659.25, 0, 0.1, 'sine', 0.1)
      playTone(987.77, 0.09, 0.14, 'sine', 0.11)
    } else if (kind === 'complete') {
      // Distinct 4-note ascending fanfare for whole patrol completion
      playTone(523.25, 0, 0.11, 'triangle', 0.11)
      playTone(659.25, 0.1, 0.11, 'triangle', 0.11)
      playTone(783.99, 0.2, 0.11, 'triangle', 0.12)
      playTone(1046.5, 0.31, 0.28, 'triangle', 0.14)
    } else {
      // Low descending error tone
      playTone(300, 0, 0.12, 'sawtooth', 0.07)
      playTone(210, 0.12, 0.18, 'sawtooth', 0.07)
    }
  } catch {
    // Ignore audio errors
  }
}

function WalkTimeBadge({ minWalk, lastTimeStr }: { minWalk: number; lastTimeStr: string }) {
  const normalized = lastTimeStr.endsWith('Z') || lastTimeStr.includes('+') ? lastTimeStr : `${lastTimeStr}Z`
  const targetMs = new Date(normalized).getTime() + minWalk * 1000
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, Math.ceil((targetMs - Date.now()) / 1000))
  )

  useEffect(() => {
    const update = () => Math.max(0, Math.ceil((targetMs - Date.now()) / 1000))
    const initial = update()
    setRemainingSec(initial)
    if (initial <= 0) return

    const timer = window.setInterval(() => {
      const next = update()
      setRemainingSec(next)
      if (next <= 0) {
        window.clearInterval(timer)
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [targetMs])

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
}

export default function PatrolRound() {
  const { roundId } = useParams<{ roundId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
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
  const [scanBanner, setScanBanner] = useState<{
    type: 'checkpoint' | 'complete' | 'error'
    title: string
    subtitle?: string
  } | null>(null)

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

      const remainingAfter = (roundStatus?.remaining_checkpoints?.length ?? 0) - 1
      const isRoundComplete = remainingAfter <= 0
      playPatrolSound(isRoundComplete ? 'complete' : 'checkpoint')
      setScanBanner(
        isRoundComplete
          ? {
              type: 'complete',
              title: 'Patrol Round Completed!',
              subtitle: `${data?.checkpoint_name || 'Final checkpoint'} scanned — all checkpoints complete.`,
            }
          : {
              type: 'checkpoint',
              title: `${data?.checkpoint_name || 'Checkpoint'} Scanned`,
              subtitle: `${remainingAfter} checkpoint${remainingAfter === 1 ? '' : 's'} remaining`,
            }
      )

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
      // Queue locally on network failure / offline (not on 4xx validation rejections)
      if (!error.response || !navigator.onLine) {
        playPatrolSound('checkpoint')
        scanQueue.addScan(
          Number(roundId),
          qrCode,
          location || undefined,
          notes || undefined
        )
        setQueuedCount(scanQueue.getQueueCount())
        setQueuedNotice('Offline: scan saved locally and will sync automatically when online.')
        setScanBanner({
          type: 'checkpoint',
          title: 'Saved Offline',
          subtitle: 'Scan queued locally and will sync when connection returns.',
        })
        setShowScanner(false)
      } else {
        playPatrolSound('error')
        setScanBanner({
          type: 'error',
          title: 'Scan Not Accepted',
          subtitle: error.response?.data?.error || 'Check QR code or connection and try again.',
        })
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
    if (navigator.onLine && scanQueue.getQueueCount() > 0) {
      syncOfflineQueue()
    }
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
    if (!scanBanner) return
    const timer = window.setTimeout(() => setScanBanner(null), 5000)
    return () => window.clearTimeout(timer)
  }, [scanBanner])

  const finishAndExitRound = useCallback(() => {
    setShowEndDialog(false)
    queryClient.setQueryData(['activeRound'], null)
    queryClient.setQueryData(['roundStatus', roundId], null)
    queryClient.invalidateQueries({ queryKey: ['activeRound'] })
    queryClient.invalidateQueries({ queryKey: ['roundHistory'] })
    navigate('/guard', { replace: true })
  }, [navigate, queryClient, roundId])

  const endRoundMutation = useMutation({
    mutationFn: () => roundsApi.endRound(Number(roundId)),
    onSuccess: () => {
      playPatrolSound('complete')
      finishAndExitRound()
    },
    onError: (error: any) => {
      const msg = error?.response?.data?.error || ''
      if (error?.response?.status === 400 && /not active/i.test(msg)) {
        finishAndExitRound()
        return
      }
      setShowEndDialog(false)
      toast.error(msg || 'Failed to end the round. Please try again.')
    },
  })

  const simulateScanMutation = useMutation({
    mutationFn: () => roundsApi.simulateScan(Number(roundId)),
    onSuccess: (data) => {
      playPatrolSound(data?.is_complete ? 'complete' : 'checkpoint')
      refetch()
      if (data?.is_complete) {
        finishAndExitRound()
      }
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || error.message || 'Failed to simulate scan')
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
      <div className="min-h-dvh flex items-center justify-center bg-page">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
          <p className="text-slate-400">Loading patrol round...</p>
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
    <div className="min-h-dvh bg-page pb-20 overflow-x-clip" style={{ paddingBottom: 'max(5rem, env(safe-area-inset-bottom))' }}>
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
                Started: {formatLocalTime(round.started_at)}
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

        {scanBanner && (
          <div
            role="status"
            className={`mb-6 p-4 rounded-xl border-2 flex items-center justify-between gap-3 animate-slide-in ${
              scanBanner.type === 'complete'
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : scanBanner.type === 'checkpoint'
                ? 'bg-success/15 border-success/60 text-emerald-200'
                : 'bg-danger/15 border-danger text-red-200'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`p-2 rounded-full shrink-0 ${
                  scanBanner.type === 'error' ? 'bg-danger/20' : 'bg-emerald-500/25'
                }`}
              >
                {scanBanner.type === 'error' ? (
                  <svg className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-6 h-6 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </div>
              <div>
                <p className="font-bold text-base">{scanBanner.title}</p>
                {scanBanner.subtitle && <p className="text-xs opacity-90 mt-0.5">{scanBanner.subtitle}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setScanBanner(null)}
              className="text-xs opacity-70 hover:opacity-100 px-2 py-1"
              aria-label="Dismiss notification"
            >
              ✕
            </button>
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
                  return <WalkTimeBadge minWalk={minWalk} lastTimeStr={lastTimeStr} />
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
            <span className={`text-sm font-semibold uppercase tracking-wide ${
              progress >= 100 ? 'text-emerald-400' : 'text-accent'
            }`}>
              {progress >= 100 ? 'Patrol Complete' : 'Progress'}
            </span>
            <span className={`text-sm font-semibold ${
              progress >= 100 ? 'text-emerald-400' : 'text-accent'
            }`}>
              {scans.length} / {totalCheckpoints}
            </span>
          </div>
          <div className="w-full bg-card/50 rounded-full h-6 border border-border/50 overflow-hidden">
            <div
              className={`h-6 rounded-full transition-all duration-500 flex items-center justify-end pr-2 ${
                progress >= 100
                  ? 'bg-emerald-500'
                  : 'bg-gradient-to-r from-cyan-500 to-emerald-500'
              }`}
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
              {remaining_checkpoints.map((cp) => {
                const isNext = next_checkpoint?.id === cp.id
                return (
                  <div
                    key={cp.id}
                    className={`p-4 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                      isNext
                        ? 'bg-cyan-500/10 border-accent/50'
                        : 'bg-card/50 border-border hover:border-slate-600'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-50 mb-0.5">
                        {cp.name}
                      </p>
                      {cp.location && (
                        <p className="text-sm text-slate-400">
                          {cp.location}
                        </p>
                      )}
                    </div>
                    <span className={`badge shrink-0 ${isNext ? 'badge-primary' : 'badge-warning'}`}>
                      {isNext ? 'Next' : 'Pending'}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Scanned Checkpoints */}
        {scans.length > 0 && (
          <div className="card mb-6">
            <h2 className="text-lg font-bold text-emerald-400 mb-4 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
              Scanned Checkpoints ({scans.length})
            </h2>
            <div className="space-y-3">
              {scans.slice().reverse().map((scan) => (
                <div
                  key={scan.id}
                  className="flex items-center justify-between p-4 bg-emerald-500/15 rounded-xl border border-emerald-500/40"
                >
                  <div className="flex items-center flex-1 min-w-0">
                    <div className="p-2 bg-emerald-500/25 rounded-lg mr-3 shrink-0">
                      <svg className="w-5 h-5 text-emerald-400" fill="currentColor" viewBox="0 0 20 20" aria-hidden={true}>
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-50 truncate">
                        {scan.checkpoint_name}
                      </p>
                      <p className="text-sm text-emerald-200/80">
                        {formatLocalTime(scan.server_time || scan.client_time || scan.timestamp)}
                      </p>
                    </div>
                  </div>
                  <span className="badge badge-success shrink-0 ml-2">Scanned</span>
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
                <Suspense fallback={<div className="py-6 text-center text-sm text-slate-400">Loading floor map...</div>}>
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
                </Suspense>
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

        {/* Test Mode Simulate Button (dev only) */}
        {(import.meta as any).env?.DEV && (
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
        )}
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
