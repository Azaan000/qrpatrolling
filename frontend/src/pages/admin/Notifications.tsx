import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../../api/client'
import { Bell, Send, CheckCircle2, AlertTriangle, Clock, X } from 'lucide-react'

interface NotificationSettings {
  provider: string
  mode: string
  phone_id_configured: boolean
  group_id_configured: boolean
  available_providers: string[]
  available_modes: string[]
  extra_notification_phones?: string
  resolved_recipients?: string[]
  round_window_minutes?: number
  round_due_minutes?: number
  timezone?: string
}

interface NotificationItem {
  id: number
  event_type: string
  recipient_phone?: string | null
  recipient_group?: string | null
  message: string
  status: string
  attempts: number
  error_message?: string | null
  created_at: string
  sent_at?: string | null
}

export default function Notifications() {
  const queryClient = useQueryClient()
  const [testPhone, setTestPhone] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [extraPhones, setExtraPhones] = useState('')
  const [notifMode, setNotifMode] = useState('summary_and_exceptions')
  const [roundWindowMinutes, setRoundWindowMinutes] = useState('15')
  const [roundDueMinutes, setRoundDueMinutes] = useState('20')
  const [timezone, setTimezone] = useState('Asia/Karachi')
  const [settingsSaved, setSettingsSaved] = useState(false)

  const { data: settings } = useQuery({
    queryKey: ['notificationSettings'],
    queryFn: async () => {
      const response = await apiClient.get('/notifications/settings')
      return response.data as NotificationSettings
    },
  })

  useEffect(() => {
    if (settings) {
      setExtraPhones(settings.extra_notification_phones || '')
      setNotifMode(settings.mode || 'summary_and_exceptions')
      setRoundWindowMinutes(String(settings.round_window_minutes ?? 15))
      setRoundDueMinutes(String(settings.round_due_minutes ?? 20))
      setTimezone(settings.timezone || 'Asia/Karachi')
    }
  }, [settings])

  const saveSettingsMutation = useMutation({
    mutationFn: async () => {
      const response = await apiClient.put('/notifications/settings', {
        extra_notification_phones: extraPhones,
        mode: notifMode,
        round_window_minutes: Number(roundWindowMinutes) || 15,
        round_due_minutes: Number(roundDueMinutes) || 20,
        timezone,
      })
      return response.data
    },
    onSuccess: () => {
      setSettingsSaved(true)
      setTimeout(() => setSettingsSaved(false), 3000)
      queryClient.invalidateQueries({ queryKey: ['notificationSettings'] })
    },
  })

  const removeRecipientMutation = useMutation({
    mutationFn: async (phone: string) => {
      const response = await apiClient.put('/notifications/settings', {
        remove_recipient_phone: phone,
      })
      return response.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notificationSettings'] })
    },
  })

  const formatLogTime = (iso?: string | null) => {
    if (!iso) return '—'
    const normalized = iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`
    return new Date(normalized).toLocaleString()
  }

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ['notifications', statusFilter],
    queryFn: async () => {
      const response = await apiClient.get('/notifications', {
        params: {
          limit: 50,
          ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
        },
      })
      return (response.data.notifications || []) as NotificationItem[]
    },
    refetchInterval: (query) => {
      const items = (query.state.data || []) as NotificationItem[]
      return items.some((n) => n.status === 'pending') ? 1500 : false
    },
  })

  const testMutation = useMutation({
    mutationFn: async () => {
      const payload = testPhone.trim() ? { recipient_phone: testPhone.trim() } : {}
      const response = await apiClient.post('/notifications/test', payload)
      return response.data
    },
    onSuccess: (data) => {
      setTestFeedback({
        ok: true,
        text: `${data.message || 'Test notification queued'} (ID #${data.notification_id})`,
      })
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
    onError: (err: any) => {
      setTestFeedback({
        ok: false,
        text: err.response?.data?.error || 'Failed to send test notification',
      })
    },
  })

  const statusBadge = (status: string) => {
    if (status === 'sent') return 'badge-success'
    if (status === 'failed') return 'badge-danger'
    return 'badge-warning'
  }

  return (
    <div className="bg-page">
      <main className="max-w-7xl mx-auto px-4 py-6 sm:py-8 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-50 flex items-center gap-3">
              <Bell className="w-7 h-7 text-accent" />
              WhatsApp &amp; Alerts
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Monitor delivery logs, provider status, and test WhatsApp notifications
            </p>
          </div>
        </div>

        {/* Provider Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="stat-card">
            <p className="text-xs font-semibold text-slate-400 uppercase">Provider</p>
            <p className="text-xl font-bold text-slate-50 mt-1 font-mono">
              {settings?.provider || 'mock'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {settings?.provider === 'mock' ? 'Logging only (test mode)' : 'Live WhatsApp API'}
            </p>
          </div>

          <div className="stat-card">
            <p className="text-xs font-semibold text-slate-400 uppercase">Mode</p>
            <p className="text-lg font-bold text-accent mt-1 break-all">
              {settings?.mode || 'summary_and_exceptions'}
            </p>
          </div>

          <div className="stat-card">
            <p className="text-xs font-semibold text-slate-400 uppercase">Phone Number ID</p>
            <p className={`text-lg font-bold mt-1 flex items-center gap-2 ${
              settings?.phone_id_configured ? 'text-emerald-400' : 'text-amber-400'
            }`}>
              {settings?.phone_id_configured ? (
                <>
                  <CheckCircle2 className="w-5 h-5" /> Configured
                </>
              ) : (
                <>
                  <Clock className="w-5 h-5" /> Not Set
                </>
              )}
            </p>
          </div>

          <div className="stat-card">
            <p className="text-xs font-semibold text-slate-400 uppercase">Group ID</p>
            <p className={`text-lg font-bold mt-1 flex items-center gap-2 ${
              settings?.group_id_configured ? 'text-emerald-400' : 'text-slate-400'
            }`}>
              {settings?.group_id_configured ? 'Configured' : 'Not Set'}
            </p>
          </div>
        </div>

        {settings?.provider === 'mock' && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-200 text-sm flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">WhatsApp is currently in Mock Mode</p>
              <p className="text-xs text-amber-200/80 mt-1">
                Notifications are logged to the table below without sending real WhatsApp messages. Once you register your Meta WhatsApp Business number, set{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/30 font-mono">WHATSAPP_PROVIDER=cloud_direct</code>,{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/30 font-mono">WHATSAPP_PHONE_NUMBER_ID</code>, and{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/30 font-mono">WHATSAPP_ACCESS_TOKEN</code> in Railway.
              </p>
            </div>
          </div>
        )}

        {/* Send Test Notification */}
        <div className="card">
          <h3 className="text-lg font-bold text-slate-50 mb-3">Send Test Notification</h3>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              className="input flex-1"
              placeholder="Recipient phone (e.g. 923001234567) — leave blank to use your account phone"
            />
            <button
              type="button"
              onClick={() => testMutation.mutate()}
              disabled={testMutation.isPending}
              className="btn btn-primary flex items-center justify-center gap-2 shrink-0"
            >
              <Send className="w-4 h-4" />
              {testMutation.isPending ? 'Sending...' : 'Send Test'}
            </button>
          </div>
          {testFeedback && (
            <p className={`mt-3 text-sm font-medium ${testFeedback.ok ? 'text-emerald-400' : 'text-red-400'}`}>
              {testFeedback.text}
            </p>
          )}
        </div>

        {/* Recipients & Patrol Settings */}
        <div className="card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-50">Alert Recipients &amp; Patrol Timing</h3>
            {settingsSaved && (
              <span className="text-xs font-semibold text-emerald-400">Saved!</span>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                Extra Client / Supervisor Phones (comma-separated)
              </label>
              <input
                type="text"
                value={extraPhones}
                onChange={(e) => setExtraPhones(e.target.value)}
                className="input w-full"
                placeholder="+923001234567, +923211234567"
              />
              {settings?.resolved_recipients && settings.resolved_recipients.length > 0 && (
                <div className="mt-2">
                  <p className="text-xs text-slate-400 mb-1.5">Active recipients:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {settings.resolved_recipients.map((phone) => (
                      <span
                        key={phone}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-slate-800 border border-border text-slate-200 font-mono"
                      >
                        <span>{phone}</span>
                        <button
                          type="button"
                          onClick={() => removeRecipientMutation.mutate(phone)}
                          disabled={removeRecipientMutation.isPending}
                          className="text-slate-400 hover:text-red-400 transition-colors"
                          title={`Remove ${phone}`}
                          aria-label={`Remove ${phone}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                Notification Mode
              </label>
              <select
                value={notifMode}
                onChange={(e) => setNotifMode(e.target.value)}
                className="input w-full"
              >
                <option value="summary_and_exceptions">Summary &amp; Exceptions (start, complete, missed, SOS)</option>
                <option value="every_scan">Every Scan (all checkpoints + exceptions)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                Round Start Window (min)
              </label>
              <input
                type="number"
                min="1"
                max="240"
                value={roundWindowMinutes}
                onChange={(e) => setRoundWindowMinutes(e.target.value)}
                className="input w-full"
              />
              <p className="text-xs text-slate-500 mt-1">Grace period to start a scheduled round</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                Round Due Limit (min)
              </label>
              <input
                type="number"
                min="1"
                max="480"
                value={roundDueMinutes}
                onChange={(e) => setRoundDueMinutes(e.target.value)}
                className="input w-full"
              />
              <p className="text-xs text-slate-500 mt-1">Minutes before an active round is overdue</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase mb-1.5">
                Site Timezone
              </label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="input w-full"
                placeholder="Asia/Karachi"
              />
              <p className="text-xs text-slate-500 mt-1">IANA timezone (e.g. Asia/Karachi, UTC)</p>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => saveSettingsMutation.mutate()}
              disabled={saveSettingsMutation.isPending}
              className="btn btn-secondary"
            >
              {saveSettingsMutation.isPending ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>

        {/* Notification Logs */}
        <div className="card">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-lg font-bold text-slate-50">Delivery Log ({notifications.length})</h3>
            <div className="flex flex-wrap gap-2">
              {['all', 'sent', 'pending', 'failed'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                    statusFilter === st
                      ? 'bg-accent/20 text-accent border-accent'
                      : 'bg-slate-800 text-slate-300 border-border hover:bg-slate-700'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="py-12 text-center text-slate-400">Loading notifications...</div>
          ) : notifications.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              No notifications recorded yet. Send a test notification above to verify.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden space-y-3">
                {notifications.map((n) => (
                  <div key={n.id} className="p-4 rounded-xl border border-border bg-page/60 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-accent font-semibold">{n.event_type}</span>
                      <span className={`badge ${statusBadge(n.status)}`}>{n.status}</span>
                    </div>
                    <p className="text-sm text-slate-200">{n.message}</p>
                    <div className="text-xs text-slate-400 flex flex-wrap justify-between gap-2">
                      <span>To: {n.recipient_phone || n.recipient_group || 'Default'}</span>
                      <span>{formatLogTime(n.sent_at || n.created_at)}</span>
                    </div>
                    {n.error_message && (
                      <p className="text-xs text-red-400">{n.error_message}</p>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="table-premium">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Recipient</th>
                      <th>Message</th>
                      <th>Status</th>
                      <th>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notifications.map((n) => (
                      <tr key={n.id}>
                        <td className="font-mono text-xs text-accent">{n.event_type}</td>
                        <td className="text-sm text-slate-300">
                          {n.recipient_phone || n.recipient_group || 'Default'}
                        </td>
                        <td className="text-sm text-slate-200 max-w-md">
                          <div>{n.message}</div>
                          {n.error_message && (
                            <div className="text-xs text-red-400 mt-1">{n.error_message}</div>
                          )}
                        </td>
                        <td>
                          <span className={`badge ${statusBadge(n.status)}`}>{n.status}</span>
                        </td>
                        <td className="text-xs text-slate-400 whitespace-nowrap">
                          {formatLogTime(n.sent_at || n.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  )
}
