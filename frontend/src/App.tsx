import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './hooks/useAuth'
import { AppShell } from './components/layout/AppShell'
import { ToastContainer } from './components/ui/Toast'

const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const AdminRegister = lazy(() => import('./pages/AdminRegister'))
const Scan = lazy(() => import('./pages/Scan'))
const GuardDashboard = lazy(() => import('./pages/guard/Dashboard'))
const PatrolRound = lazy(() => import('./pages/guard/PatrolRound'))
const GuardLeaveRequest = lazy(() => import('./pages/guard/LeaveRequest'))
const GuardIncidents = lazy(() => import('./pages/guard/Incidents'))
const GuardShifts = lazy(() => import('./pages/guard/Shifts'))
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'))
const CheckpointManagement = lazy(() => import('./pages/admin/Checkpoints'))
const QRCodeDownload = lazy(() => import('./pages/admin/QRCodeDownload'))
const LiveBoard = lazy(() => import('./pages/admin/LiveBoard'))
const GuardManagement = lazy(() => import('./pages/admin/GuardManagement'))
const GuardApproval = lazy(() => import('./pages/admin/GuardApproval'))
const IncidentManagement = lazy(() => import('./pages/admin/IncidentManagement'))
const Reports = lazy(() => import('./pages/admin/Reports'))
const ShiftTemplates = lazy(() => import('./pages/admin/ShiftTemplates'))
const ScheduleManagement = lazy(() => import('./pages/admin/ScheduleManagement'))
const LeaveManagement = lazy(() => import('./pages/admin/LeaveManagement'))
const RoutesManagement = lazy(() => import('./pages/admin/Routes'))
const Notifications = lazy(() => import('./pages/admin/Notifications'))
const AuditLogs = lazy(() => import('./pages/admin/AuditLogs'))
const NotFound = lazy(() => import('./pages/NotFound'))

function PageFallback() {
  return (
    <div className="flex flex-col items-center justify-center min-h-dvh bg-page">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mb-4"></div>
      <p className="text-slate-400">Loading...</p>
    </div>
  )
}

function App() {

  return (
    <Suspense fallback={<PageFallback />}>
      <ToastContainer />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/admin/register" element={<AdminRegister />} />
        <Route path="/scan" element={<Scan />} />

        <Route path="/guard" element={<ProtectedRoute><GuardDashboard /></ProtectedRoute>} />
        <Route path="/guard/shifts" element={<ProtectedRoute><GuardShifts /></ProtectedRoute>} />
        <Route path="/guard/patrol/:roundId" element={<ProtectedRoute useShell={false}><PatrolRound /></ProtectedRoute>} />
        <Route path="/guard/incidents" element={<ProtectedRoute><GuardIncidents /></ProtectedRoute>} />
        <Route path="/guard/leave-request" element={<ProtectedRoute><GuardLeaveRequest /></ProtectedRoute>} />

        <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
        <Route path="/admin/checkpoints" element={<AdminRoute><CheckpointManagement /></AdminRoute>} />
        <Route path="/admin/routes" element={<AdminRoute><RoutesManagement /></AdminRoute>} />
        <Route path="/admin/qr-codes" element={<AdminRoute><QRCodeDownload /></AdminRoute>} />
        <Route path="/admin/live-board" element={<AdminRoute><LiveBoard /></AdminRoute>} />
        <Route path="/admin/incidents" element={<AdminRoute><IncidentManagement /></AdminRoute>} />
        <Route path="/admin/guards" element={<AdminRoute><GuardManagement /></AdminRoute>} />
        <Route path="/admin/guards/approval" element={<AdminRoute><GuardApproval /></AdminRoute>} />
        <Route path="/admin/roster" element={<Navigate to="/admin/schedule" replace />} />
        <Route path="/admin/reports" element={<AdminRoute><Reports /></AdminRoute>} />
        <Route path="/admin/shift-templates" element={<AdminRoute><ShiftTemplates /></AdminRoute>} />
        <Route path="/admin/schedule" element={<AdminRoute><ScheduleManagement /></AdminRoute>} />
        <Route path="/admin/leave-requests" element={<AdminRoute><LeaveManagement /></AdminRoute>} />
        <Route path="/admin/notifications" element={<AdminRoute><Notifications /></AdminRoute>} />
        <Route path="/admin/audit-logs" element={<AdminRoute><AuditLogs /></AdminRoute>} />

        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}

function ProtectedRoute({ children, useShell = true }: { children: React.ReactNode; useShell?: boolean }) {
  const { user, loading } = useAuth()


  if (loading) {
    return <PageFallback />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  // If admin tries to access guard routes, redirect to admin dashboard
  if (user.role === 'admin') {
    return <Navigate to="/admin" replace />
  }

  // If guard is not approved, they shouldn't access routes
  if (user.status !== 'approved') {
    return <Navigate to="/login" replace />
  }

  return useShell ? <AppShell role="guard">{children}</AppShell> : <>{children}</>
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()


  if (loading) {
    return <PageFallback />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (user.role !== 'admin') {
    return <Navigate to="/guard" replace />
  }

  return <AppShell role="admin">{children}</AppShell>
}

export default App
