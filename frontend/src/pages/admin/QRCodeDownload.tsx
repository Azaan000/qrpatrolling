import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../../api/client'
import { Checkpoint } from '../../api/rounds'
import ConfirmDialog from '../../components/ConfirmDialog'
import { toast } from '../../components/ui/Toast'

interface QRCodeData {
  checkpoint: Checkpoint
  qr_image: string
}

interface RouteOption {
  id: number
  name: string
  checkpoint_sequence: number[]
}

export default function QRCodeDownload() {
  const queryClient = useQueryClient()
  const [selectedCheckpoints, setSelectedCheckpoints] = useState<number[]>([])
  const [selectedRouteId, setSelectedRouteId] = useState<string>('all')
  const [regenDialog, setRegenDialog] = useState<{ show: boolean; checkpoint: Checkpoint | null }>({
    show: false,
    checkpoint: null,
  })

  const publicAppUrl =
    (import.meta as any).env?.VITE_PUBLIC_APP_URL ||
    (window.location.origin.startsWith('http') &&
    !window.location.origin.includes('tauri.localhost') &&
    window.location.origin !== 'https://localhost'
      ? window.location.origin
      : 'https://qrpatrolling.vercel.app')

  const { data: qrData, isLoading } = useQuery({
    queryKey: ['qrData', publicAppUrl],
    queryFn: async () => {
      const response = await apiClient.get('/checkpoints/qr-data', {
        params: { host: publicAppUrl },
      })
      return response.data.checkpoints as QRCodeData[]
    },
  })

  const { data: routes = [] } = useQuery({
    queryKey: ['routes'],
    queryFn: async () => {
      const response = await apiClient.get('/routes')
      return (response.data.routes || []) as RouteOption[]
    },
  })

  const regenerateMutation = useMutation({
    mutationFn: async (checkpointId: number) => {
      await apiClient.post(`/checkpoints/${checkpointId}/regenerate-token`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['qrData'] })
      setRegenDialog({ show: false, checkpoint: null })
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Failed to regenerate QR code')
    },
  })

  const filteredQrData = useMemo(() => {
    if (!qrData) return []
    if (selectedRouteId === 'all') return qrData
    const route = routes.find(r => String(r.id) === selectedRouteId)
    if (!route) return qrData
    const seqOrder = new Map(route.checkpoint_sequence.map((id, idx) => [id, idx]))
    return qrData
      .filter(item => seqOrder.has(item.checkpoint.id))
      .sort((a, b) => (seqOrder.get(a.checkpoint.id) ?? 0) - (seqOrder.get(b.checkpoint.id) ?? 0))
  }, [qrData, routes, selectedRouteId])

  const handleSelectAll = () => {
    const visibleIds = filteredQrData.map(item => item.checkpoint.id)
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedCheckpoints.includes(id))
    if (allSelected) {
      setSelectedCheckpoints([])
    } else {
      setSelectedCheckpoints(visibleIds)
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
        params: { host: publicAppUrl },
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
      toast.error('Failed to download PDF. Please try again.')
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
      <div className="min-h-dvh flex items-center justify-center bg-page">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
          <p className="text-slate-400">Loading QR codes...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-page">
      <main className="max-w-7xl mx-auto px-4 py-6 sm:py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-50">
              QR Code Downloads
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Download, print, or regenerate signed QR codes for checkpoints and routes
            </p>
          </div>
          {routes.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="route-filter" className="text-xs font-semibold text-slate-400 uppercase">
                Route:
              </label>
              <select
                id="route-filter"
                value={selectedRouteId}
                onChange={(e) => {
                  setSelectedRouteId(e.target.value)
                  setSelectedCheckpoints([])
                }}
                className="input py-2 px-3 w-auto text-sm"
              >
                <option value="all">All Checkpoints ({qrData?.length || 0})</option>
                {routes.map(route => (
                  <option key={route.id} value={String(route.id)}>
                    {route.name} ({route.checkpoint_sequence.length})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-3 mb-6 print:hidden">
          <button
            onClick={handleSelectAll}
            className="btn btn-secondary"
          >
            <svg className="w-5 h-5 mr-2 inline-block" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
            </svg>
            {filteredQrData.length > 0 && filteredQrData.every(i => selectedCheckpoints.includes(i.checkpoint.id))
              ? 'Deselect All'
              : 'Select All'}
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
        {filteredQrData.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 print:grid-cols-2">
            {filteredQrData.map((item) => (
              <div
                key={item.checkpoint.id}
                className={`card relative cursor-pointer transition-all print:break-inside-avoid print:mb-6 ${
                  selectedCheckpoints.includes(item.checkpoint.id)
                    ? 'ring-4 ring-cyan-500 ring-offset-4 ring-offset-slate-900'
                    : ''
                }`}
                onClick={() => handleToggleCheckpoint(item.checkpoint.id)}
              >
                {/* Selection Indicator */}
                <div className="absolute top-4 right-4 print:hidden">
                  {selectedCheckpoints.includes(item.checkpoint.id) ? (
                    <div className="w-8 h-8 bg-cyan-500 rounded-full flex items-center justify-center ">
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
                    <div className="p-2 bg-cyan-500/20 rounded-lg mr-3 ">
                      <span className="text-2xl font-bold text-accent">#{item.checkpoint.sequence}</span>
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
                      <span className="font-semibold text-accent">Floor:</span> {item.checkpoint.floor}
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
                <div className="p-3 bg-card/50 rounded-lg border border-border/50">
                  <p className="text-xs text-slate-500 uppercase font-semibold mb-1">QR Code</p>
                  <p className="font-mono text-xs text-accent break-all">{item.checkpoint.qr_code}</p>
                </div>

                {/* Instructions */}
                {item.checkpoint.instructions && (
                  <div className="mt-4 p-3 bg-card/50 rounded-lg border border-border/50 print:block">
                    <p className="text-xs text-slate-500 uppercase font-semibold mb-1">Instructions</p>
                    <p className="text-xs text-slate-300">{item.checkpoint.instructions}</p>
                  </div>
                )}

                {/* Per-checkpoint actions */}
                <div className="mt-4 flex gap-2 print:hidden" onClick={(e) => e.stopPropagation()}>
                  <a
                    href={item.qr_image}
                    download={`checkpoint_${item.checkpoint.sequence}_${item.checkpoint.name.replace(/\s+/g, '_')}.png`}
                    className="btn btn-secondary flex-1 py-2 text-xs text-center"
                  >
                    Download PNG
                  </a>
                  <button
                    type="button"
                    onClick={() => setRegenDialog({ show: true, checkpoint: item.checkpoint })}
                    className="btn btn-warning flex-1 py-2 text-xs"
                  >
                    Regenerate QR
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="card  text-center py-12">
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

      <ConfirmDialog
        isOpen={regenDialog.show}
        title="Regenerate QR Code"
        message={`Regenerate QR code for "${regenDialog.checkpoint?.name}"? Any previously printed or photographed QR stickers for this checkpoint will immediately stop working.`}
        confirmText="Yes, Regenerate"
        cancelText="Cancel"
        type="warning"
        isLoading={regenerateMutation.isPending}
        onConfirm={() => {
          if (regenDialog.checkpoint) {
            regenerateMutation.mutate(regenDialog.checkpoint.id)
          }
        }}
        onClose={() => setRegenDialog({ show: false, checkpoint: null })}
      />

      {/* Print Styles */}
      <style>{`
        @media print {
          body {
            background: white !important;
          }
          .print\\:hidden {
            display: none !important;
          }
          .card {
            background: white !important;
            border: 2px solid #333 !important;
            box-shadow: none !important;
            page-break-inside: avoid;
          }
          .text-slate-50 {
            background: none !important;
            color: #000 !important;
          }
        }
      `}</style>
    </div>
  )
}
