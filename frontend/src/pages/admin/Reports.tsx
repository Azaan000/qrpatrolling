import { format, subDays } from 'date-fns'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { adminApi } from '../../api/admin'
import { toast } from '../../components/ui/Toast'
import { checkpointsApi } from '../../api/rounds'
import FloorMap from '../../components/FloorMap'

export default function Reports() {
  const [startDate, setStartDate] = useState(
    format(subDays(new Date(), 7), 'yyyy-MM-dd')
  )
  const [endDate, setEndDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)

  const { data: routes = [] } = useQuery({
    queryKey: ['routes'],
    queryFn: () => adminApi.getRoutes(),
  })

  const { data: checkpoints = [] } = useQuery({
    queryKey: ['checkpoints'],
    queryFn: () => checkpointsApi.getAll(),
  })

  const { data: reports = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ['reports', startDate, endDate, selectedRouteId],
    queryFn: () => adminApi.getReports(startDate, endDate, selectedRouteId || undefined),
    enabled: !!startDate && !!endDate,
  })

  const handleGenerateReport = async () => {
    if (!startDate || !endDate) {
      toast.error('Please select both start and end dates')
      return
    }
    if (startDate > endDate) {
      toast.error('Start date must be before or equal to end date')
      return
    }
    setIsGeneratingPdf(true)
    try {
      const result = await refetch()
      if (result.isError) {
        toast.error('Failed to generate report')
        return
      }
      const rows = result.data || []
      if (rows.length === 0) {
        toast.error('No patrol records found for this date range')
        return
      }
      const blob = await adminApi.exportReportsPdf(startDate, endDate, selectedRouteId || undefined)
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `patrol-report-${startDate}-to-${endDate}.pdf`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
      toast.success(`PDF report downloaded (${rows.length} record${rows.length === 1 ? '' : 's'})`)
    } catch {
      toast.error('Failed to generate PDF report')
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  const handleExport = async () => {
    try {
      setIsExporting(true)
      const blob = await adminApi.exportReports(startDate, endDate, selectedRouteId || undefined)
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `patrol-report-${startDate}-to-${endDate}.csv`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch (error) {
      toast.error('Failed to export reports')
    } finally {
      setIsExporting(false)
    }
  }

  // Get selected route details
  const selectedRoute = routes.find(r => r.id === selectedRouteId)

  // Get checkpoints for the selected route in sequence order
  const routeCheckpoints = selectedRoute
    ? selectedRoute.checkpoint_sequence
        .map(cpId => checkpoints.find(cp => cp.id === cpId))
        .filter((cp): cp is NonNullable<typeof cp> => cp !== undefined)
    : []

  const totalRounds = reports.reduce((sum, r) => sum + (r.rounds_completed || 0), 0)
  const totalScanned = reports.reduce((sum, r) => sum + (r.checkpoints_scanned || 0), 0)
  const totalMissed = reports.reduce((sum, r) => sum + (r.missed_checkpoints || 0), 0)
  const avgCompletion = reports.length > 0
    ? (reports.reduce((sum, r) => sum + (r.completion_rate || 0), 0) / reports.length).toFixed(1)
    : '0.0'

  return (
    <div className="min-h-screen bg-gradient-to-br from-page via-page to-page">
      {/* Background Glows */}

      {/* Header */}
      <header className=" bg-card/50 border-b border-border/50 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <Link
                to="/admin"
                className="text-accent hover:text-accent font-semibold flex items-center transition-colors"
              >
                <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                Back
              </Link>
              <div>
                <h1 className="text-3xl font-bold text-slate-50">
                  Patrol Reports & Analytics
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Historical performance and inspection compliance metrics
                </p>
              </div>
            </div>
            <button
              onClick={handleExport}
              disabled={isExporting || reports.length === 0}
              className="btn btn-primary flex items-center"
            >
              <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              {isExporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8 relative z-10">
        {/* Date Filter Card */}
        <div className="card  mb-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 items-end">
            <div>
              <label className="block text-sm font-semibold text-slate-300 mb-2">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-4 py-2.5 bg-card/80 border border-border/60 rounded-xl text-white focus:outline-none focus:border-accent transition-colors"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-300 mb-2">
                End Date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-4 py-2.5 bg-card/80 border border-border/60 rounded-xl text-white focus:outline-none focus:border-accent transition-colors"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-300 mb-2">
                Route Filter
              </label>
              <select
                value={selectedRouteId || ''}
                onChange={(e) => setSelectedRouteId(e.target.value ? Number(e.target.value) : null)}
                className="w-full px-4 py-2.5 bg-card/80 border border-border/60 rounded-xl text-white focus:outline-none focus:border-accent transition-colors"
              >
                <option value="">All Routes</option>
                {routes.map(route => (
                  <option key={route.id} value={route.id}>
                    {route.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <button
                type="button"
                onClick={handleGenerateReport}
                disabled={isFetching || isGeneratingPdf}
                className="btn btn-primary w-full py-2.5 flex items-center justify-center font-semibold disabled:opacity-60"
              >
                <svg className={`w-5 h-5 mr-2 ${isFetching || isGeneratingPdf ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                {isFetching || isGeneratingPdf ? 'Generating PDF...' : 'Generate PDF Report'}
              </button>
            </div>
          </div>
        </div>

        {/* Route Map Visualization */}
        {selectedRoute && routeCheckpoints.length > 0 && (
          <div className="card  mb-8">
            <div className="mb-4">
              <h2 className="text-xl font-bold text-white flex items-center">
                <svg className="w-6 h-6 mr-2 text-accent " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
                Route Map: {selectedRoute.name}
              </h2>
              {selectedRoute.description && (
                <p className="text-sm text-slate-400 mt-1">{selectedRoute.description}</p>
              )}
              <p className="text-sm text-slate-300 mt-2">
                <span className="font-semibold text-accent">{routeCheckpoints.length}</span> checkpoints in sequence
              </p>
            </div>
            <FloorMap
              checkpoints={routeCheckpoints}
              showRoute={true}
              interactive={false}
            />
          </div>
        )}

        {/* Summary Statistics */}
        {!isLoading && reports.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
            <div className="stat-card">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-accent mb-1 uppercase tracking-wide">Rounds Completed</h3>
                  <p className="text-4xl font-bold text-white">{totalRounds}</p>
                </div>
                <div className="p-3 bg-cyan-500/20 rounded-xl ">
                  <svg className="w-8 h-8 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="stat-card">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-emerald-400 mb-1 uppercase tracking-wide">Scanned Points</h3>
                  <p className="text-4xl font-bold text-white">{totalScanned}</p>
                </div>
                <div className="p-3 bg-emerald-500/20 rounded-xl ">
                  <svg className="w-8 h-8 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="stat-card">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-amber-400 mb-1 uppercase tracking-wide">Missed Points</h3>
                  <p className="text-4xl font-bold text-white">{totalMissed}</p>
                </div>
                <div className="p-3 bg-amber-500/20 rounded-xl ">
                  <svg className="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="stat-card">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-info mb-1 uppercase tracking-wide">Avg Compliance</h3>
                  <p className="text-4xl font-bold text-white">{avgCompletion}%</p>
                </div>
                <div className="p-3 bg-info/20 rounded-xl ">
                  <svg className="w-8 h-8 text-info" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Reports Table Card */}
        {isLoading ? (
          <div className="card text-center py-16">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-cyan-400 mx-auto mb-4"></div>
            <p className="text-slate-400">Loading patrol reports...</p>
          </div>
        ) : reports.length > 0 ? (
          <div className="card ">
            <h2 className="text-xl font-bold text-white mb-6 flex items-center">
              <svg className="w-6 h-6 mr-2 text-accent " fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Conducted Patrol Log & Compliance Breakdown
            </h2>
            {/* Mobile Card View */}
            <div className="md:hidden space-y-3">
              {reports.map((report, idx) => (
                <div key={idx} className="p-4 rounded-xl border border-border bg-page/60 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-white">{report.guard_name}</div>
                      <div className="text-xs text-slate-400">{report.date}</div>
                    </div>
                    {report.guard_id && (
                      <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-cyan-500/20 text-accent border border-accent/30">
                        {report.guard_id}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-xs bg-card/60 rounded-lg p-2.5 border border-border/50">
                    <div>
                      <div className="text-slate-400">Rounds</div>
                      <div className="font-bold text-emerald-400 mt-0.5">
                        {report.rounds_completed}
                        {report.total_rounds && report.total_rounds > report.rounds_completed ? `/${report.total_rounds}` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Scanned</div>
                      <div className="font-bold text-slate-200 mt-0.5">{report.checkpoints_scanned}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Missed</div>
                      <div className={`font-bold mt-0.5 ${report.missed_checkpoints > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
                        {report.missed_checkpoints}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 bg-slate-700/60 rounded-full h-2 overflow-hidden">
                      <div
                        className={`h-2 rounded-full ${
                          report.completion_rate >= 90 ? 'bg-emerald-500' :
                          report.completion_rate >= 50 ? 'bg-amber-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.min(100, report.completion_rate)}%` }}
                      ></div>
                    </div>
                    <span className={`text-xs font-bold ${
                      report.completion_rate >= 90 ? 'text-emerald-400' :
                      report.completion_rate >= 50 ? 'text-amber-400' : 'text-rose-400'
                    }`}>
                      {report.completion_rate.toFixed(1)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-700/50">
                <thead className="bg-card/60">
                  <tr>
                    <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                      Date
                    </th>
                    <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                      Guard
                    </th>
                    <th className="px-6 py-3.5 text-center text-xs font-semibold text-slate-300 uppercase tracking-wider">
                      Completed Rounds
                    </th>
                    <th className="px-6 py-3.5 text-center text-xs font-semibold text-slate-300 uppercase tracking-wider">
                      Checkpoints Scanned
                    </th>
                    <th className="px-6 py-3.5 text-center text-xs font-semibold text-slate-300 uppercase tracking-wider">
                      Missed Checkpoints
                    </th>
                    <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider">
                      Compliance Rate
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50 bg-card/30">
                  {reports.map((report, idx) => (
                    <tr key={idx} className="hover:bg-card/40 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-white">
                        {report.date}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center space-x-2">
                          <span className="font-semibold text-white">{report.guard_name}</span>
                          {report.guard_id && (
                            <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-cyan-500/20 text-accent border border-accent/30">
                              {report.guard_id}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-center font-bold text-white">
                        <span className="text-emerald-400 font-bold">{report.rounds_completed}</span>
                        {report.total_rounds && report.total_rounds > report.rounds_completed && (
                          <span className="text-slate-400 text-xs font-normal ml-1">/ {report.total_rounds}</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-center text-slate-200">
                        {report.checkpoints_scanned}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-center">
                        <span className={report.missed_checkpoints > 0 ? 'text-amber-400 font-semibold' : 'text-slate-400'}>
                          {report.missed_checkpoints}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center space-x-3">
                          <div className="w-28 bg-slate-700/60 rounded-full h-2.5 overflow-hidden">
                            <div
                              className={`h-2.5 rounded-full ${
                                report.completion_rate >= 90
                                  ? 'bg-emerald-500'
                                  : report.completion_rate >= 50
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.min(100, report.completion_rate)}%` }}
                            ></div>
                          </div>
                          <span className={`text-sm font-bold ${
                            report.completion_rate >= 90
                              ? 'text-emerald-400'
                              : report.completion_rate >= 50
                              ? 'text-amber-400'
                              : 'text-rose-400'
                          }`}>
                            {report.completion_rate.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="card text-center py-16">
            <svg
              className="w-16 h-16 mx-auto text-slate-600 mb-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            <p className="text-lg font-semibold text-slate-300">No patrol reports found</p>
            <p className="text-sm text-slate-500 mt-1">
              Adjust the date range above to view conducted patrol activity.
            </p>
          </div>
        )}
      </main>
    </div>
  )
}
