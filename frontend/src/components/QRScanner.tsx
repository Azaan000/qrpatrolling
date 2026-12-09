import { useState, useEffect } from 'react'
import { Html5QrcodeScanner } from 'html5-qrcode'

interface QRScannerProps {
  onScan: (qrCode: string) => void
  onError?: (error: string) => void
}

export default function QRScanner({ onScan, onError }: QRScannerProps) {
  const [scanning, setScanning] = useState(false)

  useEffect(() => {
    let scanner: Html5QrcodeScanner | null = null

    if (scanning) {
      scanner = new Html5QrcodeScanner(
        'qr-reader',
        {
          fps: 10,
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0,
        },
        false
      )

      scanner.render(
        (decodedText) => {
          onScan(decodedText)
          scanner?.clear()
          setScanning(false)
        },
        (error) => {
          // Ignore frame processing errors
          if (!error.includes('NotFoundException')) {
            console.warn('QR scan error:', error)
          }
        }
      )
    }

    return () => {
      if (scanner) {
        scanner.clear().catch(console.error)
      }
    }
  }, [scanning, onScan])

  if (!scanning) {
    return (
      <div className="text-center">
        <button
          onClick={() => setScanning(true)}
          className="btn btn-primary text-lg py-4 px-8 w-full"
        >
          <svg
            className="w-6 h-6 inline-block mr-2"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"
            />
          </svg>
          Start QR Scanner
        </button>
      </div>
    )
  }

  return (
    <div>
      <div id="qr-reader" className="rounded-lg overflow-hidden"></div>
      <button
        onClick={() => setScanning(false)}
        className="btn btn-secondary w-full mt-4"
      >
        Cancel Scan
      </button>
    </div>
  )
}
