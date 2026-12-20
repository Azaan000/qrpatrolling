import { useState, useEffect, useRef } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { Camera, Flashlight, Keyboard, SwitchCamera } from 'lucide-react'

interface QRScannerFullscreenProps {
  isOpen: boolean
  onClose: () => void
  onScan: (qrCode: string) => void
  onError?: (error: string) => void
  disabled?: boolean
}

export default function QRScannerFullscreen({
  isOpen,
  onClose,
  onScan,
  disabled = false
}: QRScannerFullscreenProps) {
  const [manualCode, setManualCode] = useState('')
  const [showManualEntry, setShowManualEntry] = useState(false)
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment')
  const [torchOn, setTorchOn] = useState(false)
  const [torchSupported, setTorchSupported] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [isStarting, setIsStarting] = useState(false)
  const scannerRef = useRef<Html5Qrcode | null>(null)

  const onScanRef = useRef(onScan)
  const onCloseRef = useRef(onClose)
  onScanRef.current = onScan
  onCloseRef.current = onClose

  useEffect(() => {
    if (!isOpen || disabled || showManualEntry) return

    let cancelled = false
    let handled = false
    const scanner = new Html5Qrcode('fullscreen-qr-reader')
    scannerRef.current = scanner

    const startCamera = async () => {
      setIsStarting(true)
      setCameraError(null)
      setTorchOn(false)
      setTorchSupported(false)

      try {
        await scanner.start(
          { facingMode },
          {
            fps: 10,
            qrbox: { width: 240, height: 240 },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            if (handled || cancelled) return
            handled = true

            if (navigator.vibrate) {
              navigator.vibrate([200, 100, 200])
            }
            onScanRef.current(decodedText)
            onCloseRef.current()
          },
          () => {
            // Ignore per-frame NotFoundException noise
          }
        )

        if (cancelled) return

        // Check if torch/flashlight is supported on the active track
        try {
          const caps = scanner.getRunningTrackCameraCapabilities()
          const torchFeature = caps?.torchFeature?.()
          setTorchSupported(Boolean(torchFeature?.isSupported?.()))
        } catch {
          setTorchSupported(false)
        }
      } catch (err: any) {
        if (!cancelled) {
          setCameraError(
            err?.message?.includes('Permission')
              ? 'Camera permission denied. Please allow camera access or enter the code manually.'
              : 'Could not start camera. Try switching camera or enter the code manually.'
          )
        }
      } finally {
        if (!cancelled) setIsStarting(false)
      }
    }

    startCamera()

    return () => {
      cancelled = true
      const current = scannerRef.current
      scannerRef.current = null
      if (current) {
        current
          .stop()
          .then(() => current.clear())
          .catch(() => {
            try {
              current.clear()
            } catch {
              // Ignore cleanup errors when already stopped
            }
          })
      }
    }
  }, [isOpen, disabled, showManualEntry, facingMode])

  const handleToggleTorch = async () => {
    const current = scannerRef.current
    if (!current || !torchSupported) return
    try {
      const caps = current.getRunningTrackCameraCapabilities()
      const torchFeature = caps?.torchFeature?.()
      if (torchFeature?.isSupported?.()) {
        const next = !torchOn
        await torchFeature.apply(next)
        setTorchOn(next)
      }
    } catch {
      // Ignore torch toggle errors
    }
  }

  const handleFlipCamera = () => {
    setFacingMode(prev => (prev === 'environment' ? 'user' : 'environment'))
  }

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (manualCode.trim()) {
      onScan(manualCode.trim())
      setManualCode('')
      onClose()
    }
  }

  const handleClose = () => {
    setShowManualEntry(false)
    setManualCode('')
    setCameraError(null)
    onClose()
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 bg-page flex flex-col">
      {/* Header */}
      <header
        className="bg-card border-b border-border flex items-center justify-between px-4 py-3"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center gap-2">
          <Camera className="w-5 h-5 text-accent" />
          <h2 className="text-lg font-bold text-slate-50">Scan QR Code</h2>
        </div>
        <button
          onClick={handleClose}
          className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
          aria-label="Close scanner"
        >
          <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden={true}>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </header>

      {/* Scanner content */}
      <main className="flex-1 flex flex-col overflow-y-auto">
        {showManualEntry ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <form onSubmit={handleManualSubmit} className="w-full max-w-md card">
              <label className="block text-sm font-semibold text-accent mb-2">
                Enter QR Code Manually
              </label>
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                className="input mb-4 text-lg"
                placeholder="Enter code..."
                autoFocus
                disabled={disabled}
              />
              <div className="flex gap-3">
                <button
                  type="submit"
                  className="flex-1 btn bg-accent hover:bg-accent/90 text-slate-900 font-bold"
                  disabled={!manualCode.trim() || disabled}
                >
                  Submit
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualEntry(false)}
                  className="flex-1 btn btn-secondary"
                >
                  Back to Camera
                </button>
              </div>
            </form>
          </div>
        ) : (
          <>
            <div className="flex-1 flex flex-col items-center justify-center p-4 gap-4">
              {cameraError ? (
                <div className="card max-w-md w-full text-center border-danger/50">
                  <p className="text-red-300 text-sm mb-4">{cameraError}</p>
                  <button
                    type="button"
                    onClick={handleFlipCamera}
                    className="btn btn-secondary text-sm py-2 px-4"
                  >
                    Retry / Switch Camera
                  </button>
                </div>
              ) : (
                <div className="relative w-full max-w-md rounded-2xl overflow-hidden border-2 border-border bg-black">
                  <div id="fullscreen-qr-reader" className="w-full" />
                  {isStarting && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-page/80">
                      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-accent mb-2"></div>
                      <p className="text-xs text-slate-300">Starting {facingMode === 'environment' ? 'back' : 'front'} camera...</p>
                    </div>
                  )}
                </div>
              )}

              {/* Clean Camera Controls */}
              <div className="flex items-center justify-center gap-3 w-full max-w-md">
                <button
                  type="button"
                  onClick={handleFlipCamera}
                  className="flex-1 btn btn-secondary py-2.5 px-4 text-sm flex items-center justify-center gap-2"
                >
                  <SwitchCamera className="w-4 h-4 text-accent" />
                  <span>{facingMode === 'environment' ? 'Back Camera' : 'Front Camera'}</span>
                </button>

                {torchSupported && (
                  <button
                    type="button"
                    onClick={handleToggleTorch}
                    className={`btn py-2.5 px-4 text-sm flex items-center justify-center gap-2 border ${
                      torchOn
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                        : 'btn-secondary'
                    }`}
                  >
                    <Flashlight className="w-4 h-4" />
                    <span>{torchOn ? 'Light On' : 'Light'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Manual entry toggle (dev only) */}
            {(import.meta as any).env?.DEV && (
              <div
                className="p-4 border-t border-border bg-card/50"
                style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
              >
                <button
                  onClick={() => setShowManualEntry(true)}
                  className="w-full btn btn-secondary flex items-center justify-center gap-2"
                >
                  <Keyboard className="w-5 h-5 text-slate-300" />
                  <span>Enter Code Manually</span>
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
