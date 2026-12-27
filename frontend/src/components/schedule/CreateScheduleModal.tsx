import { useState, useEffect } from 'react';
import { apiClient as api } from '../../api/client';
import { format, addDays, parseISO } from 'date-fns';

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

interface PatrolRoute {
  id: number;
  name: string;
  description?: string;
  checkpoint_sequence: number[];
  is_active: boolean;
  is_default: boolean;
}

interface CheckpointItem {
  id: number;
  name: string;
  order?: number;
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
  const [routes, setRoutes] = useState<PatrolRoute[]>([]);
  const [checkpoints, setCheckpoints] = useState<CheckpointItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [repeatEnabled, setRepeatEnabled] = useState(false);
  const [repeatEndDate, setRepeatEndDate] = useState(() => format(addDays(new Date(), 6), 'yyyy-MM-dd'));
  const [repeatDays, setRepeatDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [roundMode, setRoundMode] = useState<'split' | 'per_guard'>('split');

  const [formData, setFormData] = useState({
    guard_ids: [] as number[],
    scheduled_date: selectedDate ? format(selectedDate, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
    shift_template_id: '',
    route_id: '',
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
      fetchRoutesAndCheckpoints();
    }
  }, [isOpen]);

  useEffect(() => {
    if (selectedDate) {
      setFormData(prev => ({ ...prev, scheduled_date: format(selectedDate, 'yyyy-MM-dd') }));
      setRepeatEndDate(format(addDays(selectedDate, 6), 'yyyy-MM-dd'));
    }
  }, [selectedDate]);

  const fetchGuards = async () => {
    try {
      const response = await api.get('/admin/guards');
      // The endpoint returns { guards: [...] }
      const list: Guard[] = response.data.guards || [];
      setGuards(list.filter((g: any) => g.role !== 'admin' && (!g.status || g.status === 'approved')));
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

  const fetchRoutesAndCheckpoints = async () => {
    try {
      const [routesRes, cpRes] = await Promise.all([
        api.get('/routes'),
        api.get('/checkpoints'),
      ]);
      const activeRoutes = (routesRes.data.routes || []).filter((r: PatrolRoute) => r.is_active !== false);
      setRoutes(activeRoutes);
      setCheckpoints(cpRes.data.checkpoints || cpRes.data || []);
    } catch (error) {
      console.error('Failed to fetch routes:', error);
    }
  };

  const selectedRoute = routes.find(r => r.id === parseInt(formData.route_id));
  const selectedRouteCheckpoints = selectedRoute
    ? (selectedRoute.checkpoint_sequence || [])
        .map(id => checkpoints.find(cp => cp.id === id))
        .filter((cp): cp is CheckpointItem => Boolean(cp))
    : [];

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

  const getRepeatDates = (): string[] => {
    if (!repeatEnabled) return [formData.scheduled_date];
    const start = parseISO(formData.scheduled_date);
    const end = parseISO(repeatEndDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return [];

    const dates: string[] = [];
    let cursor = start;
    while (cursor <= end && dates.length < 90) {
      if (repeatDays.includes(cursor.getDay())) {
        dates.push(format(cursor, 'yyyy-MM-dd'));
      }
      cursor = addDays(cursor, 1);
    }
    return dates;
  };

  const toggleRepeatDay = (day: number) => {
    setRepeatDays(prev =>
      prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day].sort()
    );
  };

  const toggleGuard = (guardId: number) => {
    setFormData(prev => ({
      ...prev,
      guard_ids: prev.guard_ids.includes(guardId)
        ? prev.guard_ids.filter(id => id !== guardId)
        : [...prev.guard_ids, guardId],
    }));
  };

  const totalSchedulesCount = formData.guard_ids.length * (repeatEnabled ? getRepeatDates().length : 1);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (formData.guard_ids.length === 0) {
      setError('Please select at least one guard.');
      return;
    }

    const dates = getRepeatDates();
    if (repeatEnabled && dates.length === 0) {
      setError('Please select a valid end date and at least one day of the week.');
      return;
    }

    setLoading(true);

    try {
      const selectedTemplate = shiftTemplates.find(t => String(t.id) === formData.shift_template_id);
      const effectiveRounds = formData.rounds_per_shift
        ? parseInt(formData.rounds_per_shift)
        : selectedTemplate?.rounds_per_shift || null;
      const guardCount = formData.guard_ids.length;

      if (guardCount > 1 && roundMode === 'split' && effectiveRounds !== null && effectiveRounds < guardCount) {
        setError(`To split across ${guardCount} guards (min 1 round each), enter at least ${guardCount} rounds or switch to "Per Guard".`);
        setLoading(false);
        return;
      }

      const basePayload = {
        shift_template_id: formData.shift_template_id ? parseInt(formData.shift_template_id) : null,
        route_id: formData.route_id ? parseInt(formData.route_id) : null,
        start_time: formData.start_time,
        end_time: formData.end_time,
        round_interval_minutes: formData.round_interval_minutes ? parseInt(formData.round_interval_minutes) : null,
        notes: formData.notes || null
      };

      const schedulesToCreate = formData.guard_ids.flatMap((guardId, idx) => {
        let guardRounds = effectiveRounds;
        if (guardCount > 1 && roundMode === 'split' && effectiveRounds !== null) {
          const base = Math.floor(effectiveRounds / guardCount);
          const extra = idx < effectiveRounds % guardCount ? 1 : 0;
          guardRounds = base + extra;
        }
        return dates.map(d => ({
          ...basePayload,
          rounds_per_shift: guardRounds,
          guard_id: guardId,
          scheduled_date: d,
        }));
      });

      if (schedulesToCreate.length === 1) {
        await api.post('/schedules', schedulesToCreate[0]);
      } else {
        await api.post('/schedules/bulk', { schedules: schedulesToCreate });
      }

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
      guard_ids: [],
      scheduled_date: format(new Date(), 'yyyy-MM-dd'),
      shift_template_id: '',
      route_id: '',
      start_time: '',
      end_time: '',
      rounds_per_shift: '',
      round_interval_minutes: '',
      notes: ''
    });
    setRepeatEnabled(false);
    setRepeatEndDate(format(addDays(new Date(), 6), 'yyyy-MM-dd'));
    setRepeatDays([0, 1, 2, 3, 4, 5, 6]);
    setRoundMode('split');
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
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium">
                Guards * ({formData.guard_ids.length} selected)
              </label>
              {guards.length > 0 && (
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setFormData(prev => ({ ...prev, guard_ids: guards.map(g => g.id) }))}
                    className="text-cyan-400 hover:text-cyan-300"
                  >
                    Select all
                  </button>
                  {formData.guard_ids.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, guard_ids: [] }))}
                      className="text-gray-400 hover:text-gray-200"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="max-h-40 overflow-y-auto bg-gray-700/70 rounded-lg border border-gray-600 divide-y divide-gray-600/50">
              {guards.length === 0 ? (
                <p className="px-3 py-2 text-sm text-gray-400">No approved guards available</p>
              ) : (
                guards.map(guard => {
                  const checked = formData.guard_ids.includes(guard.id);
                  return (
                    <label
                      key={guard.id}
                      className={`flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer transition-colors ${
                        checked ? 'bg-cyan-500/15 text-white' : 'hover:bg-gray-700 text-gray-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleGuard(guard.id)}
                        className="rounded border-gray-500 text-cyan-500 focus:ring-cyan-500"
                      />
                      <span className="truncate">{guard.name}</span>
                      <span className="text-xs text-gray-400 truncate ml-auto">{guard.email}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              {repeatEnabled ? 'Start Date *' : 'Date *'}
            </label>
            <input
              type="date"
              value={formData.scheduled_date}
              onChange={(e) => setFormData({ ...formData, scheduled_date: e.target.value })}
              className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
              required
            />
          </div>

          <div className="p-3 bg-gray-800/70 rounded-lg border border-gray-700 space-y-3">
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={repeatEnabled}
                onChange={(e) => setRepeatEnabled(e.target.checked)}
                className="rounded border-gray-600 text-cyan-500 focus:ring-cyan-500"
              />
              Repeat across multiple days
            </label>

            {repeatEnabled && (
              <div className="space-y-3 pt-1">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-gray-300">End Date *</label>
                    <div className="flex gap-1.5">
                      {[7, 14, 30].map(days => (
                        <button
                          key={days}
                          type="button"
                          onClick={() => {
                            const base = parseISO(formData.scheduled_date);
                            if (!isNaN(base.getTime())) {
                              setRepeatEndDate(format(addDays(base, days - 1), 'yyyy-MM-dd'));
                            }
                          }}
                          className="px-2 py-0.5 text-xs bg-gray-700 hover:bg-gray-600 rounded text-cyan-300"
                        >
                          {days}d
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="date"
                    value={repeatEndDate}
                    min={formData.scheduled_date}
                    onChange={(e) => setRepeatEndDate(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none text-sm"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs text-gray-300 mb-1.5">Days of week</label>
                  <div className="grid grid-cols-7 gap-1">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label, idx) => {
                      const active = repeatDays.includes(idx);
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => toggleRepeatDay(idx)}
                          className={`py-1.5 rounded text-xs font-medium transition-colors ${
                            active
                              ? 'bg-cyan-500 text-white'
                              : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="text-xs text-cyan-300">
                  Will create {getRepeatDates().length} shift(s)
                </p>
              </div>
            )}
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

          {routes.length > 0 && (
            <div>
              <label className="block text-sm font-medium mb-1">Patrol Route (optional)</label>
              <select
                value={formData.route_id}
                onChange={(e) => setFormData({ ...formData, route_id: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
              >
                <option value="">All active checkpoints (default order)</option>
                {routes.map(route => (
                  <option key={route.id} value={route.id}>
                    {route.name} ({route.checkpoint_sequence?.length || 0} checkpoints){route.is_default ? ' · Default' : ''}
                  </option>
                ))}
              </select>
              {selectedRoute && (
                <div className="mt-2 p-2.5 rounded-lg bg-gray-800/80 border border-gray-700 text-xs space-y-1.5">
                  <div className="flex items-center justify-between text-cyan-300 font-semibold">
                    <span>Route Preview: {selectedRoute.name}</span>
                    <span>{selectedRouteCheckpoints.length} stops</span>
                  </div>
                  {selectedRoute.description && (
                    <p className="text-gray-400">{selectedRoute.description}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {selectedRouteCheckpoints.map((cp, idx) => (
                      <span key={cp.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-500/30">
                        <span>{idx + 1}. {cp.name}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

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
              <label className="block text-sm font-medium mb-1">
                {formData.guard_ids.length > 1 && roundMode === 'split' ? 'Total Shift Rounds' : 'Rounds per Shift'}
              </label>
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

          {formData.guard_ids.length > 1 && (
            <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-300 font-medium">Multiple Guards Selected ({formData.guard_ids.length}):</span>
                <div className="inline-flex rounded-md bg-slate-900 p-0.5 border border-slate-700">
                  <button
                    type="button"
                    onClick={() => setRoundMode('split')}
                    className={`px-2 py-0.5 rounded font-medium ${roundMode === 'split' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}
                  >
                    Split Shift Total
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoundMode('per_guard')}
                    className={`px-2 py-0.5 rounded font-medium ${roundMode === 'per_guard' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}
                  >
                    Per Guard
                  </button>
                </div>
              </div>
              {(() => {
                const tpl = shiftTemplates.find(t => String(t.id) === formData.shift_template_id);
                const r = formData.rounds_per_shift ? parseInt(formData.rounds_per_shift) : (tpl?.rounds_per_shift || 1);
                const g = formData.guard_ids.length;
                if (Number.isNaN(r) || r <= 0) return null;
                if (roundMode === 'split') {
                  if (r < g) {
                    return <p className="text-xs text-amber-300">Enter at least {g} rounds so each guard has 1 round, or switch to &quot;Per Guard&quot;.</p>;
                  }
                  const base = Math.floor(r / g);
                  const rem = r % g;
                  return (
                    <p className="text-xs text-cyan-300">
                      {r} total round{r > 1 ? 's' : ''} across {g} guards ({rem === 0 ? `${base} each` : `${base}–${base + 1} each`}).
                    </p>
                  );
                }
                return (
                  <p className="text-xs text-cyan-300">
                    {r} round{r > 1 ? 's' : ''} per guard = {r * g} total rounds per shift.
                  </p>
                );
              })()}
            </div>
          )}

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
              {loading
                ? 'Creating...'
                : totalSchedulesCount > 1
                  ? `Create ${totalSchedulesCount} Schedules`
                  : 'Create Schedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
