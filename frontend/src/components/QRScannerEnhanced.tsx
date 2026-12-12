import { useState, useEffect, useRef } from 'react'
import { Html5QrcodeScanner } from 'html5-qrcode'
import jsQR from 'jsqr'

interface QRScannerEnhancedProps {
  onScan: (qrCode: string) => void
  onError?: (error: string) => void
  disabled?: boolean
}

type ScanMode = 'manual' | 'camera' | 'upload'

export default function QRScannerEnhanced({ onScan, onError, disabled = false }: QRScannerEnhancedProps) {
  const [mode, setMode] = useState<ScanMode>('manual')
  const [manualCode, setManualCode] = useState('')
  const [scanning, setScanning] = useState(false)
  const [uploading, setUploading] = useState(false)
  const scannerRef = useRef<Html5QrcodeScanner | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Camera scanner
  useEffect(() => {
    if (mode === 'camera' && scanning) {
      const scanner = new Html5QrcodeScanner(
        'qr-reader',
        {
          fps: 10,
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0,
          showTorchButtonIfSupported: true,
        },
        false
      )

      scanner.render(
        (decodedText) => {
          onScan(decodedText)
          scanner.clear()
          setScanning(false)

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
        }
      }
    }
  }, [mode, scanning, onScan])

  // Handle manual code submission
  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (manualCode.trim()) {
      onScan(manualCode.trim())
      setManualCode('')

      // Vibration feedback
      if (navigator.vibrate) {
        navigator.vibrate([200, 100, 200])
      }
    }
  }

  // Handle file upload
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploading(true)

    try {
      const image = new Image()
      const reader = new FileReader()

      reader.onload = (event) => {
        image.onload = () => {
          const canvas = document.createElement('canvas')
          const context = canvas.getContext('2d')
          if (!context) {
            onError?.('Failed to process image')
            setUploading(false)
            return
          }

          canvas.width = image.width
          canvas.height = image.height
          context.drawImage(image, 0, 0)

          const imageData = context.getImageData(0, 0, canvas.width, canvas.height)
          const code = jsQR(imageData.data, imageData.width, imageData.height)

          if (code) {
            onScan(code.data)

            // Vibration feedback
            if (navigator.vibrate) {
              navigator.vibrate([200, 100, 200])
            }
          } else {
            onError?.('No QR code found in image')
          }

          setUploading(false)
        }

        image.src = event.target?.result as string
      }

      reader.readAsDataURL(file)
    } catch (error) {
      console.error('File upload error:', error)
      onError?.('Failed to read QR code from image')
      setUploading(false)
    }

    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  return (
    <div className="space-y-4">
      {/* Mode Selector */}
      <div className="grid grid-cols-3 gap-2 p-1 bg-slate-900/50 rounded-xl border border-slate-700/50">
        <button
          type="button"
          onClick={() => {
            setMode('manual')
            setScanning(false)
          }}
          disabled={disabled}
          className={`py-2 px-3 rounded-lg font-semibold text-sm transition-all ${
            mode === 'manual'
              ? 'bg-gradient-to-r from-cyan-500 to-blue-500 text-white shadow-lg'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
          }`}
        >
          <svg className="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
          </svg>
          Enter Code
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('camera')
            setScanning(false)
          }}
          disabled={disabled}
          className={`py-2 px-3 rounded-lg font-semibold text-sm transition-all ${
            mode === 'camera'
              ? 'bg-gradient-to-r from-cyan-500 to-blue-500 text-white shadow-lg'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
          }`}
        >
          <svg className="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          Camera
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('upload')
            setScanning(false)
          }}
          disabled={disabled}
          className={`py-2 px-3 rounded-lg font-semibold text-sm transition-all ${
            mode === 'upload'
              ? 'bg-gradient-to-r from-cyan-500 to-blue-500 text-white shadow-lg'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
          }`}
        >
          <svg className="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          Upload
        </button>
      </div>

      {/* Manual Input Mode */}
      {mode === 'manual' && (
        <div className="space-y-3">
          <form onSubmit={handleManualSubmit}>
            <label className="block text-sm font-semibold text-cyan-300 mb-2">
              Enter QR Code
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Type or paste QR code..."
                disabled={disabled}
                className="flex-1 px-4 py-3 bg-slate-800/80 border border-slate-700/60 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition-colors font-mono text-sm"
                autoFocus
              />
              <button
                type="submit"
                disabled={disabled || !manualCode.trim()}
                className="btn btn-primary px-6 whitespace-nowrap"
              >
                Submit
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              💡 Fastest method: Type or paste the code from the checkpoint sticker
            </p>
          </form>
        </div>
      )}

      {/* Camera Mode */}
      {mode === 'camera' && (
        <div className="space-y-3">
          {!scanning ? (
            <button
              onClick={() => setScanning(true)}
              disabled={disabled}
              className="btn btn-primary w-full text-lg py-4"
            >
              <svg className="w-6 h-6 inline-block mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
              </svg>
              Start Camera Scanner
            </button>
          ) : (
            <div>
              <div id="qr-reader" className="rounded-xl overflow-hidden border-2 border-cyan-500/50 shadow-lg"></div>
              <button
                onClick={() => setScanning(false)}
                className="btn btn-secondary w-full mt-3"
              >
                Cancel Scan
              </button>
            </div>
          )}
          <p className="text-xs text-slate-400">
            📱 Point your camera at the QR code on the checkpoint
          </p>
        </div>
      )}

      {/* Upload Mode */}
      {mode === 'upload' && (
        <div className="space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            disabled={disabled || uploading}
            className="hidden"
            id="qr-file-upload"
          />
          <label
            htmlFor="qr-file-upload"
            className={`block w-full py-8 px-6 border-2 border-dashed rounded-xl text-center cursor-pointer transition-all ${
              disabled || uploading
                ? 'border-slate-700 bg-slate-900/30 cursor-not-allowed'
                : 'border-cyan-500/50 bg-slate-900/50 hover:border-cyan-500 hover:bg-slate-800/50'
            }`}
          >
            {uploading ? (
              <div className="space-y-2">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-cyan-400 mx-auto"></div>
                <p className="text-sm text-slate-400">Processing image...</p>
              </div>
            ) : (
              <div className="space-y-2">
                <svg className="w-12 h-12 mx-auto text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <div>
                  <p className="text-cyan-300 font-semibold">Click to upload QR code image</p>
                  <p className="text-xs text-slate-400 mt-1">JPG, PNG, or any image format</p>
                </div>
              </div>
            )}
          </label>
          <p className="text-xs text-slate-400">
            📸 Upload a photo if the QR code won't scan or camera doesn't work
          </p>
        </div>
      )}
    </div>
  )
}
