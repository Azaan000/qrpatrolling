import { ReactNode, useState, useCallback } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient, useIsFetching, useQuery } from '@tanstack/react-query'
import {
  LayoutDashboard, Radio, MapPin, Route, QrCode,
  AlertTriangle, Users, UserCheck, Calendar,
  Clock, FileText, Menu, X, LogOut, RefreshCw, Bell, ShieldCheck, KeyRound, User as UserIcon
} from 'lucide-react'
import { Icon } from '../ui/Icon'
import { useAuth } from '../../hooks/useAuth'
import { useSSE } from '../../hooks/useSSE'
import { apiClient } from '../../api/client'
import PromptDialog from '../PromptDialog'
import ChangePasswordModal from '../ChangePasswordModal'
import { toast } from '../ui/Toast'

interface AppShellProps {
  children: ReactNode
  role: 'admin' | 'guard'
}

const adminNavItems = [
  { icon: LayoutDashboard, label: 'Dashboard', path: '/admin' },
  { icon: Radio, label: 'Live Board', path: '/admin/live-board' },
  { icon: MapPin, label: 'Checkpoints', path: '/admin/checkpoints' },
  { icon: Route, label: 'Routes', path: '/admin/routes' },
  { icon: QrCode, label: 'QR Codes', path: '/admin/qr-codes' },
  { icon: AlertTriangle, label: 'Incidents', path: '/admin/incidents' },
  { icon: Users, label: 'Guards', path: '/admin/guards' },
  { icon: UserCheck, label: 'Approvals', path: '/admin/guards/approval' },
  { icon: Calendar, label: 'Schedule', path: '/admin/schedule' },
  { icon: Clock, label: 'Shift Templates', path: '/admin/shift-templates' },
  { icon: FileText, label: 'Leave Requests', path: '/admin/leave-requests' },
  { icon: Bell, label: 'Notifications', path: '/admin/notifications' },
  { icon: FileText, label: 'Reports', path: '/admin/reports' },
  { icon: ShieldCheck, label: 'Audit Logs', path: '/admin/audit-logs' },
]

const guardNavItems = [
  { icon: LayoutDashboard, label: 'Home', path: '/guard' },
  { icon: Calendar, label: 'Shifts', path: '/guard/shifts' },
  { icon: AlertTriangle, label: 'Incidents', path: '/guard/incidents' },
  { icon: FileText, label: 'Leave', path: '/guard/leave-request' },
  { icon: UserIcon, label: 'Profile', path: '/guard/profile' },
]

export function AppShell({ children, role }: AppShellProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isFetching = useIsFetching()
  const { logout, user } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [liveAlert, setLiveAlert] = useState<{ title: string; path: string } | null>(null)
  const [showNewSiteModal, setShowNewSiteModal] = useState(false)
  const [showPasswordModal, setShowPasswordModal] = useState(false)

  const playAdminAlertTone = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = 784
      gain.gain.value = 0.08
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.16)
    } catch {
      // Ignore audio errors
    }
  }

  const handleSSEEvent = useCallback((event: { type: string; data: any }) => {
    if (event.type === 'scan' || event.type === 'scan_recorded') {
      queryClient.invalidateQueries({ queryKey: ['activeRound'] })
      queryClient.invalidateQueries({ queryKey: ['activeRounds'] })
      queryClient.invalidateQueries({ queryKey: ['recentRounds'] })
      queryClient.invalidateQueries({ queryKey: ['allRounds'] })
      queryClient.invalidateQueries({ queryKey: ['roundDetails'] })
    } else if (event.type === 'round_started' || event.type === 'round_ended') {
      queryClient.invalidateQueries({ queryKey: ['activeRound'] })
      queryClient.invalidateQueries({ queryKey: ['roundHistory'] })
      queryClient.invalidateQueries({ queryKey: ['activeRounds'] })
      queryClient.invalidateQueries({ queryKey: ['recentRounds'] })
      queryClient.invalidateQueries({ queryKey: ['allRounds'] })
      queryClient.invalidateQueries({ queryKey: ['roundDetails'] })
      queryClient.invalidateQueries({ queryKey: ['guards'] })
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
    } else if (event.type === 'incident_reported' || event.type === 'incident_updated') {
      queryClient.invalidateQueries({ queryKey: ['incidents'] })
      queryClient.invalidateQueries({ queryKey: ['incidentStats'] })
      queryClient.invalidateQueries({ queryKey: ['adminNavBadges'] })
      queryClient.invalidateQueries({ queryKey: ['guardIncidents'] })
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      if (role === 'admin' && event.type === 'incident_reported') {
        playAdminAlertTone()
        setLiveAlert({
          title: `New Incident: ${event.data?.title || 'Reported by guard'}`,
          path: '/admin/incidents',
        })
      }
    } else if (event.type === 'guard_registered') {
      queryClient.invalidateQueries({ queryKey: ['pendingGuards'] })
      queryClient.invalidateQueries({ queryKey: ['adminNavBadges'] })
      if (role === 'admin') {
        playAdminAlertTone()
        setLiveAlert({
          title: `New Guard Signup: ${event.data?.name || 'Pending approval'}`,
          path: '/admin/guards/approval',
        })
      }
    } else if (event.type === 'leave_requested') {
      queryClient.invalidateQueries({ queryKey: ['leaveRequests'] })
      queryClient.invalidateQueries({ queryKey: ['adminNavBadges'] })
      if (role === 'admin') {
        playAdminAlertTone()
        setLiveAlert({
          title: `New Leave Request from ${event.data?.guard_name || 'Guard'}`,
          path: '/admin/leave-requests',
        })
      }
    } else if (event.type === 'leave_reviewed') {
      queryClient.invalidateQueries({ queryKey: ['guardLeaveRequests'] })
      if (role === 'guard' && event.data?.guard_id === user?.id) {
        const approved = event.data?.status === 'approved'
        toast[approved ? 'success' : 'error'](
          `Your leave request (${event.data?.start_date} to ${event.data?.end_date}) was ${event.data?.status}.`
        )
      }
    }
  }, [queryClient, role, user?.id])

  const { isConnected: sseConnected } = useSSE({
    onEvent: handleSSEEvent,
  })

  const { data: sitesData } = useQuery({
    queryKey: ['adminSites'],
    queryFn: async () => {
      const res = await apiClient.get('/admin/sites')
      return res.data as { sites: Array<{ id: number; name: string }>; active_site_id: number }
    },
    enabled: role === 'admin',
    retry: false,
  })

  const { data: navBadges } = useQuery({
    queryKey: ['adminNavBadges'],
    queryFn: async () => {
      const [incRes, guardRes, leaveRes] = await Promise.allSettled([
        apiClient.get('/incidents/stats'),
        apiClient.get('/admin/guards/pending'),
        apiClient.get('/leave-requests', { params: { status: 'pending' } }),
      ])
      const incidents = incRes.status === 'fulfilled' ? Number(incRes.value.data?.open || 0) : 0
      const approvals = guardRes.status === 'fulfilled' && Array.isArray(guardRes.value.data) ? guardRes.value.data.length : 0
      const leaves = leaveRes.status === 'fulfilled' ? (leaveRes.value.data?.leave_requests || []).length : 0
      return { incidents, approvals, leaves }
    },
    enabled: role === 'admin',
    refetchInterval: 30000,
    retry: false,
  })

  const handleRefresh = () => {
    queryClient.invalidateQueries()
  }

  const isActive = (path: string) => location.pathname === path

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  if (role === 'guard') {
    // Guard layout: native document scroll with sticky top bar + fixed bottom tab navigation
    return (
      <div className="min-h-dvh bg-page flex flex-col">
        {/* Top bar */}
        <header className="bg-card border-b border-border sticky top-0 shrink-0 z-40" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img src="/logo.png" alt="QR Patrol" className="w-7 h-7 rounded-lg object-cover" />
              <h1 className="text-lg font-bold text-slate-50">QR Patrol</h1>
              <span
                className={`w-2 h-2 rounded-full ${sseConnected ? 'bg-success animate-pulse' : 'bg-slate-500'}`}
                title={sseConnected ? 'Live updates connected' : 'Live updates reconnecting'}
              />
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={handleRefresh}
                className="p-2 hover:bg-slate-700 rounded-lg transition-colors text-slate-300 hover:text-accent"
                aria-label="Refresh data"
                title="Refresh data"
              >
                <Icon icon={RefreshCw} size={19} className={isFetching > 0 ? 'animate-spin text-accent' : ''} />
              </button>
              <button
                onClick={() => setShowPasswordModal(true)}
                className="p-2 hover:bg-slate-700 rounded-lg transition-colors text-slate-400 hover:text-accent"
                aria-label="Change Password"
                title="Change Password"
              >
                <Icon icon={KeyRound} size={19} />
              </button>
              <button
                onClick={handleLogout}
                className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
                aria-label="Logout"
              >
                <Icon icon={LogOut} size={20} className="text-slate-400" />
              </button>
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 pb-20" style={{ paddingBottom: 'max(5rem, env(safe-area-inset-bottom))' }}>{children}</main>

        <ChangePasswordModal isOpen={showPasswordModal} onClose={() => setShowPasswordModal(false)} />

        {/* Bottom tab navigation */}
        <nav
          className="fixed bottom-0 left-0 right-0 bg-card border-t border-border z-40"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="flex items-center justify-around px-2 py-2">
            {guardNavItems.map((item) => {
              const active = isActive(item.path)
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex flex-col items-center justify-center px-3 py-2 rounded-lg transition-colors min-w-[64px] ${
                    active ? 'text-accent bg-accent/10' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon icon={item.icon} size={24} aria-hidden={true} />
                  <span className="text-xs mt-1 font-medium">{item.label}</span>
                </Link>
              )
            })}
          </div>
        </nav>
      </div>
    )
  }

  const getBadgeCount = (path: string) => {
    if (!navBadges) return 0
    if (path === '/admin/incidents') return navBadges.incidents
    if (path === '/admin/guards/approval') return navBadges.approvals
    if (path === '/admin/leave-requests') return navBadges.leaves
    return 0
  }

  const totalPendingBadges = (navBadges?.incidents || 0) + (navBadges?.approvals || 0) + (navBadges?.leaves || 0)

  const handleSiteSwitch = async (siteId: number) => {
    await apiClient.post(`/admin/sites/${siteId}/switch`)
    await queryClient.invalidateQueries()
  }

  const handleCreateSite = () => {
    setShowNewSiteModal(true)
  }

  const confirmCreateSite = async (name: string) => {
    try {
      await apiClient.post('/admin/sites', { name, switch_to: true })
      setShowNewSiteModal(false)
      toast.success(`Switched to new site "${name}"`)
      await queryClient.invalidateQueries()
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to create site')
    }
  }

  // Admin layout: sidebar navigation
  return (
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden bg-page flex">
      {/* Sidebar - desktop */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:h-full bg-card border-r border-border shrink-0">
        <div className="p-6 border-b border-border flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="QR Patrol" className="w-10 h-10 rounded-xl object-cover border border-accent/30" />
            <div>
              <h1 className="text-xl font-bold text-slate-50">QR Patrol</h1>
              <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${sseConnected ? 'bg-success animate-pulse' : 'bg-slate-500'}`}
                  title={sseConnected ? 'Live updates connected' : 'Live updates reconnecting'}
                />
                Admin Panel
              </p>
            </div>
          </div>
          <button
            onClick={handleRefresh}
            className="p-2 hover:bg-slate-800 rounded-lg transition-colors text-slate-300 hover:text-accent"
            aria-label="Refresh data"
            title="Refresh data"
          >
            <Icon icon={RefreshCw} size={18} className={isFetching > 0 ? 'animate-spin text-accent' : ''} />
          </button>
        </div>

        {sitesData?.sites && (
          <div className="px-4 py-3 border-b border-border flex items-center gap-2">
            <select
              value={sitesData.active_site_id || ''}
              onChange={(e) => handleSiteSwitch(Number(e.target.value))}
              className="flex-1 text-xs bg-slate-800 text-slate-200 border border-slate-700 rounded-lg px-2.5 py-1.5 outline-none focus:border-accent"
              aria-label="Active site"
            >
              {sitesData.sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCreateSite}
              className="px-2 py-1.5 text-xs bg-accent/20 text-accent hover:bg-accent/30 rounded-lg font-semibold"
              title="Add new site"
            >
              + Site
            </button>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto p-4 space-y-1">
          {adminNavItems.map((item) => {
            const active = isActive(item.path)
            const badge = getBadgeCount(item.path)
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                  active
                    ? 'bg-accent text-page font-semibold'
                    : 'text-slate-300 hover:text-slate-50 hover:bg-slate-800/60'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon icon={item.icon} size={20} aria-hidden={true} />
                <span className="flex-1">{item.label}</span>
                {badge > 0 && (
                  <span
                    className={`px-2 py-0.5 text-xs font-bold rounded-full ${
                      active
                        ? 'bg-page/20 text-page'
                        : item.path === '/admin/incidents'
                          ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </Link>
            )
          })}
        </nav>

        <div className="p-4 border-t border-border">
          <div className="mb-3 px-2">
            <p className="text-sm font-medium text-slate-300">{user?.name || 'Admin'}</p>
            <p className="text-xs text-slate-500">{user?.email}</p>
          </div>
          <button
            onClick={() => setShowPasswordModal(true)}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-slate-300 hover:text-slate-50 hover:bg-slate-800/60 transition-colors mb-1"
          >
            <Icon icon={KeyRound} size={18} aria-hidden={true} />
            <span>Change Password</span>
          </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-slate-300 hover:text-slate-50 hover:bg-slate-800/60 transition-colors"
          >
            <Icon icon={LogOut} size={20} aria-hidden={true} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile sidebar drawer */}
      {sidebarOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 z-50"
          onClick={() => setSidebarOpen(false)}
        >
          <aside
            className="absolute left-0 top-0 bottom-0 w-64 bg-card border-r border-border flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-border flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-slate-50">QR Patrol</h1>
                <p className="text-sm text-slate-400 mt-1">Admin Panel</p>
              </div>
              <button
                onClick={() => setSidebarOpen(false)}
                className="p-2 hover:bg-slate-700 rounded-lg"
                aria-label="Close menu"
              >
                <Icon icon={X} size={20} className="text-slate-400" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-4 space-y-1">
              {adminNavItems.map((item) => {
                const active = isActive(item.path)
                const badge = getBadgeCount(item.path)
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                      active
                        ? 'bg-accent text-page font-semibold'
                        : 'text-slate-300 hover:text-slate-50 hover:bg-card'
                    }`}
                    aria-current={active ? 'page' : undefined}
                  >
                    <Icon icon={item.icon} size={20} aria-hidden={true} />
                    <span className="flex-1">{item.label}</span>
                    {badge > 0 && (
                      <span
                        className={`px-2 py-0.5 text-xs font-bold rounded-full ${
                          active
                            ? 'bg-page/20 text-page'
                            : item.path === '/admin/incidents'
                              ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        }`}
                      >
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </Link>
                )
              })}
            </nav>

            <div className="p-4 border-t border-border">
              <div className="mb-3 px-2">
                <p className="text-sm font-medium text-slate-300">{user?.name || 'Admin'}</p>
                <p className="text-xs text-slate-500">{user?.email}</p>
              </div>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-slate-300 hover:text-slate-50 hover:bg-slate-800/60 transition-colors"
              >
                <Icon icon={LogOut} size={20} aria-hidden={true} />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-full">
        {/* Mobile header */}
        <header className="lg:hidden bg-card border-b border-border sticky top-0 shrink-0 z-30" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSidebarOpen(true)}
                className="relative p-2 hover:bg-slate-700 rounded-lg transition-colors"
                aria-label="Open menu"
              >
                <Icon icon={Menu} size={24} className="text-slate-400" />
                {totalPendingBadges > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
                )}
              </button>
              <div className="flex items-center gap-2">
                <img src="/logo.png" alt="QR Patrol" className="w-7 h-7 rounded-lg object-cover" />
                <h1 className="text-lg font-bold text-slate-50">QR Patrol</h1>
                <span
                  className={`w-2 h-2 rounded-full ${sseConnected ? 'bg-success animate-pulse' : 'bg-slate-500'}`}
                  title={sseConnected ? 'Live updates connected' : 'Live updates reconnecting'}
                />
              </div>
            </div>
            <button
              onClick={handleRefresh}
              className="p-2 hover:bg-slate-700 rounded-lg transition-colors text-slate-300 hover:text-accent"
              aria-label="Refresh data"
              title="Refresh data"
            >
              <Icon icon={RefreshCw} size={20} className={isFetching > 0 ? 'animate-spin text-accent' : ''} />
            </button>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 lg:min-h-0 lg:overflow-y-auto lg:will-change-scroll">
          {liveAlert && (
            <div className="mx-4 mt-4 sm:mx-6 lg:mx-8 p-3 rounded-xl bg-amber-500/15 border border-amber-400 text-amber-200 flex items-center justify-between gap-3 animate-slide-in">
              <Link to={liveAlert.path} onClick={() => setLiveAlert(null)} className="text-sm font-semibold hover:underline flex items-center gap-2">
                <Icon icon={AlertTriangle} size={18} className="text-amber-400 shrink-0" />
                <span>{liveAlert.title}</span>
              </Link>
              <button
                type="button"
                onClick={() => setLiveAlert(null)}
                className="text-xs px-2 py-1 rounded hover:bg-amber-500/20"
                aria-label="Dismiss alert"
              >
                ✕
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
      <PromptDialog
        isOpen={showNewSiteModal}
        title="Add New Site"
        message="Enter the name of the new site or building:"
        placeholder="e.g., Warehouse B"
        required={true}
        confirmText="Create Site"
        onConfirm={confirmCreateSite}
        onClose={() => setShowNewSiteModal(false)}
      />
      <ChangePasswordModal isOpen={showPasswordModal} onClose={() => setShowPasswordModal(false)} />
    </div>
  )
}
