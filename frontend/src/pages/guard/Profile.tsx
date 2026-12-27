import { useState, useEffect } from 'react'
import { KeyRound, Phone, Mail, BadgeCheck, Shield, Calendar, LogOut } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { authApi } from '../../api/client'
import ChangePasswordModal from '../../components/ChangePasswordModal'
import { toast } from '../../components/ui/Toast'
import { formatLocalDate } from '../../utils/dateTime'

export default function GuardProfile() {
  const { user, logout, updateUserState } = useAuth()
  const [phone, setPhone] = useState(user?.phone || '')
  const [saving, setSaving] = useState(false)
  const [showPasswordModal, setShowPasswordModal] = useState(false)

  useEffect(() => {
    setPhone(user?.phone || '')
  }, [user?.phone])

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const updated = await authApi.updateProfile({ phone: phone.trim() })
      updateUserState(updated)
      toast.success('Phone number updated')
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to update phone number')
    } finally {
      setSaving(false)
    }
  }

  const guardCode = user?.guard_id || (user?.id ? `GRD-${String(user.id).padStart(4, '0')}` : '—')

  return (
    <div className="bg-page">
      <main className="max-w-2xl mx-auto px-4 py-6 sm:px-6 space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-50">My Profile</h2>
          <p className="text-sm text-slate-400 mt-0.5">
            View your guard ID, contact info, and security settings
          </p>
        </div>

        {/* Identity Card */}
        <div className="card space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-accent/20 border border-accent/40 flex items-center justify-center text-accent text-2xl font-bold shrink-0">
              {(user?.name || 'G').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-xl font-bold text-slate-50 truncate">{user?.name || 'Guard'}</h3>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-accent/15 text-accent border border-accent/30 font-semibold">
                  {guardCode}
                </span>
                <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold capitalize">
                  {user?.status || 'Approved'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-border">
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-700/70">
              <p className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
                <BadgeCheck className="w-3.5 h-3.5 text-accent" /> Guard ID
              </p>
              <p className="font-mono text-sm font-semibold text-slate-100">{guardCode}</p>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-700/70">
              <p className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
                <Shield className="w-3.5 h-3.5 text-accent" /> Role
              </p>
              <p className="text-sm font-semibold text-slate-100 capitalize">{user?.role || 'Guard'}</p>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-700/70">
              <p className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
                <Mail className="w-3.5 h-3.5 text-accent" /> Email / Login
              </p>
              <p className="text-sm font-semibold text-slate-100 truncate">{user?.email || '—'}</p>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-700/70">
              <p className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
                <Calendar className="w-3.5 h-3.5 text-accent" /> Joined
              </p>
              <p className="text-sm font-semibold text-slate-100">
                {user?.created_at ? formatLocalDate(user.created_at) : '—'}
              </p>
            </div>
          </div>
        </div>

        {/* Contact Number */}
        <form onSubmit={handleSavePhone} className="card space-y-4">
          <div className="flex items-center gap-2">
            <Phone className="w-5 h-5 text-accent" />
            <h3 className="text-lg font-bold text-slate-50">Contact Phone Number</h3>
          </div>
          <p className="text-xs text-slate-400">
            Admins can see this number on Guard Management and the Live Board in case they need to reach you during a shift.
          </p>
          <div>
            <label htmlFor="guard-phone" className="block text-sm font-medium text-slate-300 mb-1.5">
              Phone Number
            </label>
            <input
              id="guard-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={30}
              className="input"
              placeholder="e.g., +92 300 1234567"
            />
          </div>
          <button
            type="submit"
            disabled={saving || phone.trim() === (user?.phone || '').trim()}
            className="w-full sm:w-auto btn btn-primary font-semibold"
          >
            {saving ? 'Saving...' : 'Save Phone Number'}
          </button>
        </form>

        {/* Security & Account */}
        <div className="card space-y-3">
          <h3 className="text-lg font-bold text-slate-50">Security &amp; Account</h3>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => setShowPasswordModal(true)}
              className="flex-1 btn btn-secondary flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4 text-accent" />
              <span>Reset / Change Password</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="btn bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/40 flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </main>

      <ChangePasswordModal isOpen={showPasswordModal} onClose={() => setShowPasswordModal(false)} />
    </div>
  )
}
