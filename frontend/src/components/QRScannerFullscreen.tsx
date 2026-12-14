import { useState, useEffect, useRef } from 'react'
import { Html5QrcodeScanner } from 'html5-qrcode'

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
  const scannerRef = useRef<Html5QrcodeScanner | null>(null)

  // Parents pass new callback functions on every render. Keeping them in refs
  // stops the camera from restarting each time.
  const onScanRef = useRef(onScan)
  const onCloseRef = useRef(onClose)
  onScanRef.current = onScan
  onCloseRef.current = onClose

  // Initialize camera scanner when opened
  useEffect(() => {
    if (isOpen && !disabled && !showManualEntry) {
      const scanner = new Html5QrcodeScanner(
        'fullscreen-qr-reader',
        {
          fps: 10,
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0,
          showTorchButtonIfSupported: true,
        },
        false
      )

      let handled = false

      scanner.render(
        (decodedText) => {
          // The camera can report the same code on several frames
          if (handled) return
          handled = true

          // Closing unmounts the scanner; the effect cleanup clears it
          onScanRef.current(decodedText)
          onCloseRef.current()

          // Vibration feedback
          if (navigator.vibrate) {
            navigator.vibrate([200, 100, 200])
          }
        },
        (error) => {
          if (!error.includes('NotFoundException')) {
            console.warn('QR scan error:', error)
          }
        }
      )

      scannerRef.current = scanner

      return () => {
        if (scannerRef.current) {
          scannerRef.current.clear().catch(console.error)
          scannerRef.current = null
        }
      }
    }
  }, [isOpen, disabled, showManualEntry])

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (manualCode.trim()) {
      onScan(manualCode.trim())
      setManualCode('')
      onClose()
    }
  }

  const handleClose = () => {
    if (scannerRef.current) {
      scannerRef.current.clear().catch(console.error)
      scannerRef.current = null
    }
    setShowManualEntry(false)
    setManualCode('')
    onClose()
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 bg-page flex flex-col">
      {/* Header with close button */}
      <header
        className="bg-card border-b border-border flex items-center justify-between px-4 py-3"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <h2 className="text-lg font-bold text-slate-50">Scan QR Code</h2>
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
            <form onSubmit={handleManualSubmit} className="w-full max-w-md">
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
            <div className="flex-1 flex items-center justify-center p-4">
              <div
                id="fullscreen-qr-reader"
                className="w-full max-w-md"
                style={{ maxHeight: '80vh' }}
              ></div>
            </div>

            {/* Manual entry toggle */}
            <div className="p-4 border-t border-border bg-card/50">
              <button
                onClick={() => setShowManualEntry(true)}
                className="w-full btn btn-secondary"
              >
                <svg className="w-5 h-5 mr-2 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden={true}>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                Enter Code Manually
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
