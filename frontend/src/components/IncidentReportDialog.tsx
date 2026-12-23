import { useState, useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { incidentsApi, CreateIncidentRequest } from '../api/incidents'
import { checkpointsApi } from '../api/rounds'
import { toast } from './ui/Toast'

interface IncidentReportDialogProps {
  isOpen: boolean
  onClose: () => void
  checkpointId?: number
  checkpointName?: string
  roundId?: number
  scanId?: number
}

const incidentTypes = [
  { value: 'equipment_malfunction', label: 'Equipment Malfunction', icon: '⚙️' },
  { value: 'safety_hazard', label: 'Safety Hazard', icon: '⚠️' },
  { value: 'suspicious_activity', label: 'Suspicious Activity', icon: '👁️' },
  { value: 'maintenance_needed', label: 'Maintenance Needed', icon: '🔧' },
  { value: 'security_breach', label: 'Security Breach', icon: '🚨' },
  { value: 'other', label: 'Other', icon: '📝' }
]

const severityLevels = [
  { value: 'low', label: 'Low', color: 'text-accent bg-cyan-500/20' },
  { value: 'medium', label: 'Medium', color: 'text-amber-400 bg-amber-500/20' },
  { value: 'high', label: 'High', color: 'text-orange-400 bg-orange-500/20' },
  { value: 'critical', label: 'Critical', color: 'text-red-400 bg-red-500/20' }
]

export default function IncidentReportDialog({
  isOpen,
  onClose,
  checkpointId,
  checkpointName,
  roundId,
  scanId
}: IncidentReportDialogProps) {
  const queryClient = useQueryClient()
  const { data: checkpoints = [], isLoading: loadingCheckpoints } = useQuery({
    queryKey: ['checkpoints'],
    queryFn: () => checkpointsApi.getAll(),
    enabled: isOpen && !checkpointId,
  })

  const [formData, setFormData] = useState<CreateIncidentRequest>({
    checkpoint_id: checkpointId || 0,
    round_id: roundId,
    scan_id: scanId,
    incident_type: 'other',
    severity: 'medium',
    title: '',
    description: ''
  })

  useEffect(() => {
    if (!isOpen) return
    const defaultCpId = checkpointId || checkpoints[0]?.id || 0
    setFormData(prev => ({
      ...prev,
      checkpoint_id: checkpointId ? checkpointId : (prev.checkpoint_id || defaultCpId),
      round_id: roundId,
      scan_id: scanId,
    }))
  }, [isOpen, checkpointId, roundId, scanId, checkpoints])

  const createMutation = useMutation({
    mutationFn: incidentsApi.createIncident,
    onError: () => {}, // shown inside the dialog
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incidents'] })
      queryClient.invalidateQueries({ queryKey: ['guardIncidents'] })
      queryClient.invalidateQueries({ queryKey: ['incidentStats'] })
      queryClient.invalidateQueries({ queryKey: ['adminNavBadges'] })
      queryClient.invalidateQueries({ queryKey: ['checkpointIncidents'] })
      toast.success('Incident reported successfully')
      onClose()
      // Reset form
      setFormData({
        checkpoint_id: checkpointId || checkpoints[0]?.id || 0,
        round_id: roundId,
        scan_id: scanId,
        incident_type: 'other',
        severity: 'medium',
        title: '',
        description: ''
      })
    }
  })

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const maxW = 800
        const scale = img.width > maxW ? maxW / img.width : 1
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          const compressed = canvas.toDataURL('image/jpeg', 0.7)
          setFormData(prev => ({ ...prev, photo_data: compressed }))
        }
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (formData.checkpoint_id && formData.title.trim() && formData.description.trim()) {
      createMutation.mutate(formData)
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl shadow-2xl max-w-2xl w-full border-2 border-accent/30 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="p-6 border-b border-border/50">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold bg-gradient-to-r from-accent to-cyan-400 bg-clip-text text-transparent">
                Report Incident
              </h2>
              {checkpointName && (
                <p className="text-slate-400 text-sm mt-1">
                  Checkpoint: {checkpointName}
                </p>
              )}
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-slate-700/50 rounded-lg transition-colors"
            >
              <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Checkpoint Selection (when not tied to a specific checkpoint) */}
          {!checkpointId && (
            <div>
              <label className="block text-sm font-semibold text-slate-300 mb-2">
                Checkpoint / Location *
              </label>
              {loadingCheckpoints ? (
                <p className="text-sm text-slate-400">Loading checkpoints...</p>
              ) : checkpoints.length === 0 ? (
                <p className="text-sm text-red-400">No checkpoints configured for this site yet.</p>
              ) : (
                <select
                  value={formData.checkpoint_id || ''}
                  onChange={(e) => setFormData({ ...formData, checkpoint_id: Number(e.target.value) })}
                  className="w-full px-4 py-3 bg-card/50 border-2 border-border rounded-xl text-white focus:outline-none focus:border-accent transition-colors"
                  required
                >
                  <option value="">Select a checkpoint...</option>
                  {checkpoints.map((cp) => (
                    <option key={cp.id} value={cp.id}>
                      #{cp.sequence ?? cp.id} {cp.name}{cp.location ? ` (${cp.location})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* Incident Type */}
          <div>
            <label className="block text-sm font-semibold text-slate-300 mb-3">
              Incident Type *
            </label>
            <div className="grid grid-cols-2 gap-3">
              {incidentTypes.map((type) => (
                <button
                  key={type.value}
                  type="button"
                  onClick={() => setFormData({ ...formData, incident_type: type.value })}
                  className={`p-3 rounded-xl border-2 transition-all ${
                    formData.incident_type === type.value
                      ? 'border-accent bg-accent/10'
                      : 'border-border bg-card/50 hover:border-slate-600'
                  }`}
                >
                  <div className="text-2xl mb-1">{type.icon}</div>
                  <div className="text-sm font-medium text-slate-300">{type.label}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Severity */}
          <div>
            <label className="block text-sm font-semibold text-slate-300 mb-3">
              Severity *
            </label>
            <div className="grid grid-cols-4 gap-3">
              {severityLevels.map((level) => (
                <button
                  key={level.value}
                  type="button"
                  onClick={() => setFormData({ ...formData, severity: level.value })}
                  className={`p-3 rounded-xl border-2 transition-all ${
                    formData.severity === level.value
                      ? `border-current ${level.color}`
                      : 'border-border bg-card/50 hover:border-slate-600 text-slate-400'
                  }`}
                >
                  <div className="text-xs font-bold uppercase">{level.label}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-sm font-semibold text-slate-300 mb-2">
              Incident Title *
            </label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="Brief description of the incident"
              className="w-full px-4 py-3 bg-card/50 border-2 border-border rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-accent transition-colors"
              required
              maxLength={200}
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-semibold text-slate-300 mb-2">
              Detailed Description *
            </label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Provide detailed information about what you observed..."
              rows={5}
              className="w-full px-4 py-3 bg-card/50 border-2 border-border rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-accent transition-colors resize-none"
              required
            />
          </div>

          {/* Photo Proof */}
          <div>
            <label className="block text-sm font-semibold text-slate-300 mb-2">
              Photo Proof (optional)
            </label>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoChange}
              className="block w-full text-sm text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-accent/20 file:text-accent hover:file:bg-accent/30"
            />
            {formData.photo_data && (
              <div className="mt-2 flex items-center gap-3">
                <img
                  src={formData.photo_data}
                  alt="Incident preview"
                  className="h-20 w-20 object-cover rounded-lg border border-border"
                />
                <button
                  type="button"
                  onClick={() => setFormData(prev => ({ ...prev, photo_data: undefined }))}
                  className="text-xs text-rose-400 hover:underline"
                >
                  Remove photo
                </button>
              </div>
            )}
          </div>

          {/* Error Message */}
          {createMutation.isError && (
            <div className="p-4 bg-red-500/10 border-2 border-red-500/30 rounded-xl">
              <p className="text-red-400 text-sm">
                Failed to submit incident report. Please try again.
              </p>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-6 py-3 bg-slate-700/50 hover:bg-slate-700 text-white rounded-xl transition-colors font-semibold"
              disabled={createMutation.isPending}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!formData.checkpoint_id || !formData.title.trim() || !formData.description.trim() || createMutation.isPending}
              className="flex-1 px-6 py-3 bg-gradient-to-r from-accent to-orange-500 hover:from-coral-600 hover:to-orange-600 text-white rounded-xl transition-all font-semibold disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-accent/20"
            >
              {createMutation.isPending ? (
                <span className="flex items-center justify-center">
                  <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Submitting...
                </span>
              ) : (
                'Submit Report'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
