import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { roundsApi } from '../../api/rounds'
import QRScanner from '../../components/QRScanner'

export default function PatrolRound() {
  const { roundId } = useParams<{ roundId: string }>()
  const navigate = useNavigate()
  const [notes, setNotes] = useState('')
  const [showScanner, setShowScanner] = useState(false)
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null)

  const { data: roundStatus, refetch } = useQuery({
    queryKey: ['roundStatus', roundId],
    queryFn: roundsApi.getCurrentRound,
    refetchInterval: 5000,
    enabled: !!roundId,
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
    onSuccess: () => {
      setNotes('')
      setShowScanner(false)
      refetch()
    },
    onError: (error: any) => {
      alert(error.response?.data?.error || 'Failed to scan checkpoint')
    },
  })

  const endRoundMutation = useMutation({
    mutationFn: () => roundsApi.endRound(Number(roundId)),
    onSuccess: () => {
      navigate('/guard')
    },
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

  const handleEndRound = () => {
    if (confirm('Are you sure you want to end this patrol round?')) {
      endRoundMutation.mutate()
    }
  }

  if (!roundStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 dark:bg-gray-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-400">Loading patrol round...</p>
        </div>
      </div>
    )
  }

  const { round, next_checkpoint, missed_checkpoints, remaining_checkpoints, scans } = roundStatus
  const progress = (round.scanned_checkpoints / round.total_checkpoints) * 100

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-900 pb-20">
      {/* Header */}
      <header className="bg-white dark:bg-gray-800 shadow sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <button
              onClick={() => navigate('/guard')}
              className="text-blue-600 hover:text-blue-700"
            >
              ← Back
            </button>
            <div className="text-center flex-1">
              <h1 className="text-lg font-bold text-gray-900 dark:text-white">
                Patrol Round #{round.id}
              </h1>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Started: {new Date(round.start_time).toLocaleTimeString()}
              </p>
            </div>
            <div className="w-16"></div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
        {/* Progress */}
        <div className="card mb-6">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Progress
            </span>
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {round.scanned_checkpoints} / {round.total_checkpoints}
            </span>
          </div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-4">
            <div
              className="bg-blue-600 h-4 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            ></div>
          </div>
        </div>

        {/* Missed Checkpoints Alert */}
        {missed_checkpoints.length > 0 && (
          <div className="card bg-yellow-50 dark:bg-yellow-900/20 border-2 border-yellow-500 mb-6">
            <div className="flex items-start">
              <svg className="w-6 h-6 text-yellow-600 mr-2 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <div>
                <h3 className="font-bold text-yellow-900 dark:text-yellow-100">
                  Missed Checkpoints ({missed_checkpoints.length})
                </h3>
                <ul className="mt-2 space-y-1">
                  {missed_checkpoints.map((cp) => (
                    <li key={cp.id} className="text-sm text-yellow-800 dark:text-yellow-200">
                      • {cp.name} - {cp.location || 'No location'}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Next Checkpoint */}
        {next_checkpoint && (
          <div className="card mb-6 bg-blue-50 dark:bg-blue-900/20 border-2 border-blue-500">
            <h2 className="text-lg font-bold text-blue-900 dark:text-blue-100 mb-3">
              📍 Next Checkpoint
            </h2>
            <div className="space-y-2">
              <p className="text-xl font-bold text-gray-900 dark:text-white">
                {next_checkpoint.name}
              </p>
              {next_checkpoint.location && (
                <p className="text-gray-700 dark:text-gray-300">
                  📌 {next_checkpoint.location}
                </p>
              )}
              {next_checkpoint.floor && (
                <p className="text-gray-700 dark:text-gray-300">
                  🏢 Floor: {next_checkpoint.floor}
                </p>
              )}
              {next_checkpoint.instructions && (
                <div className="mt-3 p-3 bg-white dark:bg-gray-800 rounded">
                  <p className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Instructions:
                  </p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {next_checkpoint.instructions}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* QR Scanner */}
        <div className="card mb-6">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
            Scan Checkpoint QR Code
          </h2>

          {!showScanner ? (
            <button
              onClick={() => setShowScanner(true)}
              className="w-full btn btn-primary text-lg py-4"
              disabled={scanMutation.isPending}
            >
              <svg className="w-6 h-6 inline-block mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
              </svg>
              Scan QR Code
            </button>
          ) : (
            <div>
              <QRScanner onScan={handleScan} />

              <div className="mt-4">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Notes (optional)
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="input"
                  rows={3}
                  placeholder="Add any notes about this checkpoint..."
                />
              </div>
            </div>
          )}

          {scanMutation.isPending && (
            <div className="mt-4 text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
              <p className="text-sm text-gray-600 dark:text-gray-400 mt-2">Processing scan...</p>
            </div>
          )}
        </div>

        {/* Scanned Checkpoints */}
        {scans.length > 0 && (
          <div className="card mb-6">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
              Scanned Checkpoints ({scans.length})
            </h2>
            <div className="space-y-2">
              {scans.slice().reverse().map((scan) => (
                <div
                  key={scan.id}
                  className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 rounded"
                >
                  <div>
                    <p className="font-medium text-gray-900 dark:text-white">
                      ✓ {scan.checkpoint_name}
                    </p>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {new Date(scan.timestamp).toLocaleTimeString()}
                    </p>
                  </div>
                  <svg className="w-6 h-6 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Remaining Checkpoints */}
        {remaining_checkpoints.length > 0 && (
          <div className="card mb-6">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
              Remaining Checkpoints ({remaining_checkpoints.length})
            </h2>
            <div className="space-y-2">
              {remaining_checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="p-3 bg-gray-50 dark:bg-gray-700 rounded"
                >
                  <p className="font-medium text-gray-900 dark:text-white">
                    {cp.name}
                  </p>
                  {cp.location && (
                    <p className="text-sm text-gray-600 dark:text-gray-400">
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
          className="w-full btn btn-danger text-lg py-4"
        >
          {endRoundMutation.isPending ? 'Ending...' : 'End Patrol Round'}
        </button>
      </main>
    </div>
  )
}
