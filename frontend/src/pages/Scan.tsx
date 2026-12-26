import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { apiClient } from '../api/client'
import { useAuth } from '../hooks/useAuth'
import { formatLocalDateTime } from '../utils/dateTime'

export default function Scan() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user, loading } = useAuth()
  const submittedRef = useRef<string | null>(null)
  const [status, setStatus] = useState<'scanning' | 'success' | 'error'>('scanning')
  const [message, setMessage] = useState('Processing scan...')
  const [scanData, setScanData] = useState<any>(null)

  useEffect(() => {
    // The session is still being restored; `user` is not known yet
    if (loading) return

    const performScan = async () => {
      // Extract URL parameters
      const token = searchParams.get('t')
      const checkpointId = searchParams.get('cp')
      const nonce = searchParams.get('n')

      if (!token || !checkpointId || !nonce) {
        setStatus('error')
        setMessage('Invalid QR code: missing required parameters')
        return
      }

      if (!user) {
        setStatus('error')
        setMessage('You must be logged in to scan checkpoints')
        setTimeout(() => navigate('/login'), 2000)
        return
      }

      // Never send the same QR code twice (effects can run more than once)
      const scanKey = searchParams.toString()
      if (submittedRef.current === scanKey) return
      submittedRef.current = scanKey

      try {
        // Generate idempotency key
        const idempotencyKey = `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

        // POST to /rounds/scan
        const response = await apiClient.post('/rounds/scan', {
          token,
          checkpoint_id: checkpointId,
          nonce,
          idempotency_key: idempotencyKey,
          client_time: new Date().toISOString()
        })

        setStatus('success')
        setScanData(response.data)

        if (response.data.action === 'round_started') {
          setMessage('Round started successfully!')
        } else if (response.data.action === 'checkpoint_scanned') {
          setMessage(`Checkpoint scanned successfully!`)
        } else if (response.data.action === 'round_complete') {
          setMessage('Round completed successfully!')
        } else if (response.data.action === 'round_incomplete') {
          setMessage('Round closed (incomplete)')
        } else {
          setMessage('Scan successful!')
        }

        // Redirect to guard dashboard after 2 seconds
        setTimeout(() => {
          if (user.role === 'guard') {
            navigate('/guard')
          }
        }, 2000)

      } catch (error: any) {
        setStatus('error')

        if (error.response?.status === 422) {
          // Validation error from backend
          setMessage(error.response.data?.reason || 'Scan rejected by server')
        } else if (error.response?.status === 401) {
          setMessage('Authentication required')
          setTimeout(() => navigate('/login'), 2000)
        } else {
          setMessage(error.response?.data?.error || 'Scan failed')
        }
      }
    }

    performScan()
  }, [searchParams, navigate, user, loading])

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 p-4">
      <div className="card max-w-md w-full text-center">
        {status === 'scanning' && (
          <>
            <div className="spinner w-16 h-16 rounded-full mx-auto mb-6"></div>
            <h2 className="text-2xl font-bold text-slate-50 mb-2">Processing Scan</h2>
            <p className="text-slate-400">{message}</p>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-4 border-emerald-500 flex items-center justify-center mx-auto mb-6">
              <svg className="w-8 h-8 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-emerald-400 mb-2">Success!</h2>
            <p className="text-slate-300 mb-4">{message}</p>
            {scanData?.scan && (
              <div className="text-left bg-card/50 rounded-lg p-4 mt-4">
                <div className="text-sm text-slate-400 mb-1">Checkpoint</div>
                <div className="text-white font-semibold mb-3">
                  {scanData.scan.checkpoint?.name || `Checkpoint ${scanData.scan.checkpoint_id}`}
                </div>
                <div className="text-sm text-slate-400 mb-1">Time</div>
                <div className="text-white">
                  {formatLocalDateTime(scanData.scan.server_time)}
                </div>
              </div>
            )}
            <p className="text-slate-500 text-sm mt-4">Redirecting to dashboard...</p>
          </>
        )}

        {status === 'error' && (
          <>
            <div className="w-16 h-16 rounded-full bg-rose-500/20 border-4 border-rose-500 flex items-center justify-center mx-auto mb-6">
              <svg className="w-8 h-8 text-rose-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-rose-400 mb-2">Scan Failed</h2>
            <p className="text-slate-300">{message}</p>
            <button
              onClick={() => navigate('/guard')}
              className="btn btn-secondary mt-6"
            >
              Return to Dashboard
            </button>
          </>
        )}
      </div>
    </div>
  )
}
