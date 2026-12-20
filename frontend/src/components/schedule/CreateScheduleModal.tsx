import { useState, useEffect } from 'react';
import { apiClient as api } from '../../api/client';
import { format } from 'date-fns';

interface Guard {
  id: number;
  name: string;
  email: string;
  status: string;
}

interface ShiftTemplate {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
  rounds_per_shift?: number;
  round_interval_minutes?: number | null;
  color: string;
}

interface CreateScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  selectedDate?: Date;
}

export default function CreateScheduleModal({ isOpen, onClose, onSuccess, selectedDate }: CreateScheduleModalProps) {
  const [guards, setGuards] = useState<Guard[]>([]);
  const [shiftTemplates, setShiftTemplates] = useState<ShiftTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    guard_id: '',
    scheduled_date: selectedDate ? format(selectedDate, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
    shift_template_id: '',
    start_time: '',
    end_time: '',
    rounds_per_shift: '',
    round_interval_minutes: '',
    notes: ''
  });

  useEffect(() => {
    if (isOpen) {
      fetchGuards();
      fetchShiftTemplates();
    }
  }, [isOpen]);

  useEffect(() => {
    if (selectedDate) {
      setFormData(prev => ({ ...prev, scheduled_date: format(selectedDate, 'yyyy-MM-dd') }));
    }
  }, [selectedDate]);

  const fetchGuards = async () => {
    try {
      const response = await api.get('/admin/guards');
      // The endpoint returns { guards: [...] }
      const list: Guard[] = response.data.guards || [];
      setGuards(list.filter(g => !g.status || g.status === 'approved'));
    } catch (error) {
      console.error('Failed to fetch guards:', error);
    }
  };

  const fetchShiftTemplates = async () => {
    try {
      const response = await api.get('/shift-templates', { params: { active_only: true } });
      setShiftTemplates(response.data.shift_templates || []);
    } catch (error) {
      console.error('Failed to fetch shift templates:', error);
    }
  };

  const handleShiftTemplateChange = (templateId: string) => {
    const template = shiftTemplates.find(t => t.id === parseInt(templateId));
    if (template) {
      setFormData({
        ...formData,
        shift_template_id: templateId,
        start_time: template.start_time,
        end_time: template.end_time,
        rounds_per_shift: template.rounds_per_shift ? String(template.rounds_per_shift) : '',
        round_interval_minutes: template.round_interval_minutes ? String(template.round_interval_minutes) : ''
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await api.post('/schedules', {
        guard_id: parseInt(formData.guard_id),
        scheduled_date: formData.scheduled_date,
        shift_template_id: formData.shift_template_id ? parseInt(formData.shift_template_id) : null,
        start_time: formData.start_time,
        end_time: formData.end_time,
        rounds_per_shift: formData.rounds_per_shift ? parseInt(formData.rounds_per_shift) : null,
        round_interval_minutes: formData.round_interval_minutes ? parseInt(formData.round_interval_minutes) : null,
        notes: formData.notes || null
      });

      onSuccess();
      onClose();
      resetForm();
    } catch (error: any) {
      setError(error.response?.data?.error || 'Failed to create schedule');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setFormData({
      guard_id: '',
      scheduled_date: format(new Date(), 'yyyy-MM-dd'),
      shift_template_id: '',
      start_time: '',
      end_time: '',
      rounds_per_shift: '',
      round_interval_minutes: '',
      notes: ''
    });
    setError('');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4">
      <div className="bg-card rounded-xl p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Create Schedule</h2>
          <button
            onClick={() => { onClose(); resetForm(); }}
            className="text-gray-400 hover:text-white"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg text-red-400 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Guard *</label>
            <select
              value={formData.guard_id}
              onChange={(e) => setFormData({ ...formData, guard_id: e.target.value })}
              className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
              required
            >
              <option value="">Select a guard</option>
              {guards.map(guard => (
                <option key={guard.id} value={guard.id}>
                  {guard.name} ({guard.email})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Date *</label>
            <input
              type="date"
              value={formData.scheduled_date}
              onChange={(e) => setFormData({ ...formData, scheduled_date: e.target.value })}
              className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Shift Template (optional)</label>
            <select
              value={formData.shift_template_id}
              onChange={(e) => handleShiftTemplateChange(e.target.value)}
              className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
            >
              <option value="">Select template (or enter times manually)</option>
              {shiftTemplates.map(template => (
                <option key={template.id} value={template.id}>
                  {template.name} ({template.start_time} - {template.end_time})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Start Time *</label>
              <input
                type="time"
                value={formData.start_time}
                onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">End Time *</label>
              <input
                type="time"
                value={formData.end_time}
                onChange={(e) => setFormData({ ...formData, end_time: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                required
              />
            </div>
          </div>

          {formData.start_time && formData.end_time && formData.end_time < formData.start_time && (
            <div className="text-sm text-info bg-info/10 px-3 py-2 rounded">
              ⏰ This is an overnight shift (crosses midnight)
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Rounds per Shift</label>
              <input
                type="number"
                min="1"
                max="48"
                value={formData.rounds_per_shift}
                onChange={(e) => setFormData({ ...formData, rounds_per_shift: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                placeholder="Template default"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Interval (min, optional)</label>
              <input
                type="number"
                min="15"
                max="720"
                value={formData.round_interval_minutes}
                onChange={(e) => setFormData({ ...formData, round_interval_minutes: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                placeholder="Auto-space"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Notes</label>
            <textarea
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
              rows={3}
              placeholder="Optional notes..."
            />
          </div>

          <div className="flex gap-3 mt-6">
            <button
              type="button"
              onClick={() => { onClose(); resetForm(); }}
              className="flex-1 px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2 bg-cyan-500 hover:bg-cyan-600 rounded-lg transition-colors disabled:opacity-50"
              disabled={loading}
            >
              {loading ? 'Creating...' : 'Create Schedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
