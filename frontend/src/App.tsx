import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './hooks/useAuth'
import Login from './pages/Login'
import Register from './pages/Register'
import AdminRegister from './pages/AdminRegister'
import Scan from './pages/Scan'
import GuardDashboard from './pages/guard/Dashboard'
import PatrolRound from './pages/guard/PatrolRound'
import GuardLeaveRequest from './pages/guard/LeaveRequest'
import GuardIncidents from './pages/guard/Incidents'
import AdminDashboard from './pages/admin/Dashboard'
import CheckpointManagement from './pages/admin/Checkpoints'
import QRCodeDownload from './pages/admin/QRCodeDownload'
import LiveBoard from './pages/admin/LiveBoard'
import GuardManagement from './pages/admin/GuardManagement'
import GuardApproval from './pages/admin/GuardApproval'
import IncidentManagement from './pages/admin/IncidentManagement'
import Reports from './pages/admin/Reports'
import RosterManagement from './pages/admin/RosterManagement'
import ShiftTemplates from './pages/admin/ShiftTemplates'
import ScheduleManagement from './pages/admin/ScheduleManagement'
import LeaveManagement from './pages/admin/LeaveManagement'
import RoutesManagement from './pages/admin/Routes'

function App() {

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/admin/register" element={<AdminRegister />} />
      <Route path="/scan" element={<Scan />} />

      <Route path="/guard" element={<ProtectedRoute><GuardDashboard /></ProtectedRoute>} />
      <Route path="/guard/patrol/:roundId" element={<ProtectedRoute><PatrolRound /></ProtectedRoute>} />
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
      <Route path="/admin/roster" element={<AdminRoute><RosterManagement /></AdminRoute>} />
      <Route path="/admin/reports" element={<AdminRoute><Reports /></AdminRoute>} />
      <Route path="/admin/shift-templates" element={<AdminRoute><ShiftTemplates /></AdminRoute>} />
      <Route path="/admin/schedule" element={<AdminRoute><ScheduleManagement /></AdminRoute>} />
      <Route path="/admin/leave-requests" element={<AdminRoute><LeaveManagement /></AdminRoute>} />

      <Route path="/" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()


  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-cyan-500 mb-4"></div>
        <p className="text-gray-600">Loading...</p>
      </div>
    )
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

  return <>{children}</>
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()


  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-cyan-500 mb-4"></div>
        <p className="text-gray-600">Loading...</p>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (user.role !== 'admin') {
    return <Navigate to="/guard" replace />
  }

  return <>{children}</>
}

export default App
