import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '../../api/client'
import { Checkpoint } from '../../api/rounds'

interface QRCodeData {
  checkpoint: Checkpoint
  qr_image: string
}

export default function QRCodeDownload() {
  const { logout } = useAuth()
  const [selectedCheckpoints, setSelectedCheckpoints] = useState<number[]>([])

  const { data: qrData, isLoading } = useQuery({
    queryKey: ['qrData'],
    queryFn: async () => {
      const response = await apiClient.get('/checkpoints/qr-data')
      return response.data.checkpoints as QRCodeData[]
    },
  })

  const handleSelectAll = () => {
    if (qrData) {
      if (selectedCheckpoints.length === qrData.length) {
        setSelectedCheckpoints([])
      } else {
        setSelectedCheckpoints(qrData.map(item => item.checkpoint.id))
      }
    }
  }

  const handleToggleCheckpoint = (id: number) => {
    setSelectedCheckpoints(prev =>
      prev.includes(id) ? prev.filter(cpId => cpId !== id) : [...prev, id]
    )
  }

  const handleDownloadPDF = async () => {
    try {
      const response = await apiClient.get('/checkpoints/qr-sheet', {
        responseType: 'blob',
      })
      const url = window.URL.createObjectURL(new Blob([response.data]))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', 'checkpoint_qr_codes.pdf')
      document.body.appendChild(link)
      link.click()
      link.remove()
    } catch (error) {
      console.error('Failed to download PDF:', error)
      alert('Failed to download PDF. Please try again.')
    }
  }

  const handleDownloadSelected = () => {
    if (!qrData || selectedCheckpoints.length === 0) return

    selectedCheckpoints.forEach(id => {
      const item = qrData.find(d => d.checkpoint.id === id)
      if (item) {
        const link = document.createElement('a')
        link.href = item.qr_image
        link.download = `checkpoint_${item.checkpoint.sequence}_${item.checkpoint.name.replace(/\s+/g, '_')}.png`
        link.click()
      }
    })
  }

  const handlePrint = () => {
    window.print()
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-deep-navy via-slate-dark to-deep-navy">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-cyan-500 mx-auto mb-4"></div>
          <p className="text-slate-400">Loading QR codes...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-deep-navy via-slate-dark to-deep-navy">
      {/* Animated Background Orbs */}
      <div className="fixed top-0 left-0 w-96 h-96 bg-cyber-blue/10 rounded-full blur-3xl animate-float"></div>
      <div className="fixed bottom-0 right-0 w-96 h-96 bg-electric-purple/10 rounded-full blur-3xl animate-float" style={{animationDelay: '2s'}}></div>

      {/* Header - hide on print */}
      <header className="backdrop-blur-xl bg-slate-900/50 border-b border-slate-700/50 sticky top-0 z-40 print:hidden">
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
                  QR Code Downloads
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Download or print checkpoint QR codes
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
        {/* Action Buttons */}
        <div className="flex flex-wrap gap-4 mb-6 print:hidden">
          <button
            onClick={handleSelectAll}
            className="btn btn-secondary"
          >
            <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
            </svg>
            {selectedCheckpoints.length === qrData?.length ? 'Deselect All' : 'Select All'}
          </button>

          <button
            onClick={handleDownloadSelected}
            disabled={selectedCheckpoints.length === 0}
            className="btn btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Download Selected ({selectedCheckpoints.length})
          </button>

          <button
            onClick={handleDownloadPDF}
            className="btn btn-primary"
          >
            <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            Download All (PDF)
          </button>

          <button
            onClick={handlePrint}
            className="btn btn-secondary"
          >
            <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
            </svg>
            Print
          </button>
        </div>

        {/* QR Code Grid */}
        {qrData && qrData.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 print:grid-cols-2">
            {qrData.map((item) => (
              <div
                key={item.checkpoint.id}
                className={`card-premium backdrop-blur-2xl cursor-pointer transition-all print:break-inside-avoid print:mb-6 ${
                  selectedCheckpoints.includes(item.checkpoint.id)
                    ? 'ring-4 ring-cyan-500 ring-offset-4 ring-offset-slate-900'
                    : ''
                }`}
                onClick={() => handleToggleCheckpoint(item.checkpoint.id)}
              >
                {/* Selection Indicator */}
                <div className="absolute top-4 right-4 print:hidden">
                  {selectedCheckpoints.includes(item.checkpoint.id) ? (
                    <div className="w-8 h-8 bg-cyan-500 rounded-full flex items-center justify-center icon-glow">
                      <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                      </svg>
                    </div>
                  ) : (
                    <div className="w-8 h-8 border-2 border-slate-600 rounded-full"></div>
                  )}
                </div>

                {/* Checkpoint Info */}
                <div className="mb-4">
                  <div className="flex items-center mb-2">
                    <div className="p-2 bg-cyan-500/20 rounded-lg mr-3 icon-glow">
                      <span className="text-2xl font-bold text-cyan-400">#{item.checkpoint.sequence}</span>
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-lg">{item.checkpoint.name}</h3>
                      {item.checkpoint.location && (
                        <p className="text-sm text-slate-400">{item.checkpoint.location}</p>
                      )}
                    </div>
                  </div>

                  {item.checkpoint.floor && (
                    <p className="text-sm text-slate-300 mb-2">
                      <span className="font-semibold text-cyan-300">Floor:</span> {item.checkpoint.floor}
                    </p>
                  )}
                </div>

                {/* QR Code Image */}
                <div className="bg-white p-4 rounded-xl mb-4 flex items-center justify-center">
                  <img
                    src={item.qr_image}
                    alt={`QR code for ${item.checkpoint.name}`}
                    className="w-full max-w-xs"
                  />
                </div>

                {/* QR Code Value */}
                <div className="p-3 bg-slate-900/50 rounded-lg border border-slate-700/50">
                  <p className="text-xs text-slate-500 uppercase font-semibold mb-1">QR Code</p>
                  <p className="font-mono text-xs text-cyan-400 break-all">{item.checkpoint.qr_code}</p>
                </div>

                {/* Instructions */}
                {item.checkpoint.instructions && (
                  <div className="mt-4 p-3 bg-slate-800/50 rounded-lg border border-slate-700/50 print:block">
                    <p className="text-xs text-slate-500 uppercase font-semibold mb-1">Instructions</p>
                    <p className="text-xs text-slate-300">{item.checkpoint.instructions}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="card-premium backdrop-blur-2xl text-center py-12">
            <svg className="w-16 h-16 text-slate-600 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
            </svg>
            <p className="text-slate-400 text-lg">No checkpoints available</p>
            <p className="text-slate-500 text-sm mt-2">Create checkpoints first to generate QR codes</p>
            <Link to="/admin/checkpoints" className="btn btn-primary mt-6 inline-flex">
              Go to Checkpoint Management
            </Link>
          </div>
        )}
      </main>

      {/* Print Styles */}
      <style>{`
        @media print {
          body {
            background: white !important;
          }
          .print\\:hidden {
            display: none !important;
          }
          .card-premium {
            background: white !important;
            border: 2px solid #333 !important;
            box-shadow: none !important;
            page-break-inside: avoid;
          }
          .gradient-text {
            background: none !important;
            color: #000 !important;
          }
        }
      `}</style>
    </div>
  )
}
