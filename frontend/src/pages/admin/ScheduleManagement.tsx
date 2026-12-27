import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, dateFnsLocalizer, View } from 'react-big-calendar';
import {
  format,
  parse,
  startOfWeek,
  endOfWeek,
  addWeeks,
  subWeeks,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  getDay,
  isToday,
  isTomorrow,
  parseISO,
} from 'date-fns';
import { enUS } from 'date-fns/locale';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import { apiClient as api } from '../../api/client';
import CreateScheduleModal from '../../components/schedule/CreateScheduleModal';
import ConfirmDialog from '../../components/ConfirmDialog';
import { toast } from '../../components/ui/Toast';

const locales = { 'en-US': enUS };

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek,
  getDay,
  locales,
});

interface Schedule {
  id: number;
  guard_id: number;
  guard_name: string;
  scheduled_date: string;
  start_time: string;
  end_time: string;
  shift_template_name?: string;
  shift_template_color?: string;
  route_name?: string;
  rounds_per_shift?: number;
  expected_rounds?: number;
  status: string;
  notes?: string;
}

interface CalendarEvent {
  id: number;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  resource: Schedule;
}

function formatTime12h(hhmm?: string): string {
  if (!hhmm) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

function isOvernightShift(startTime: string, endTime: string): boolean {
  if (!startTime || !endTime) return false;
  return endTime <= startTime;
}

export default function ScheduleManagement() {
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [displayMode, setDisplayMode] = useState<'board' | 'calendar'>('board');
  const [calendarView, setCalendarView] = useState<View>('month');
  const [date, setDate] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'scheduled' | 'completed' | 'no_show'>('all');
  const [allowHistoryDelete, setAllowHistoryDelete] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);
  const [deleteDialog, setDeleteDialog] = useState<{ show: boolean; schedule: Schedule | null }>({
    show: false,
    schedule: null,
  });

  useEffect(() => {
    fetchSchedules();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, displayMode, calendarView]);

  const fetchSchedules = async () => {
    try {
      setLoading(true);
      const startDate =
        displayMode === 'calendar' && calendarView === 'month'
          ? startOfMonth(date)
          : startOfWeek(date, { weekStartsOn: 0 });
      const endDate =
        displayMode === 'calendar' && calendarView === 'month'
          ? endOfMonth(date)
          : endOfWeek(date, { weekStartsOn: 0 });

      const response = await api.get('/schedules', {
        params: {
          start_date: format(startDate, 'yyyy-MM-dd'),
          end_date: format(endDate, 'yyyy-MM-dd'),
        },
      });
      setSchedules(response.data.schedules || []);
    } catch (error) {
      console.error('Failed to fetch schedules:', error);
    } finally {
      setLoading(false);
    }
  };

  const filteredSchedules = useMemo(() => {
    return schedules.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchGuard = (s.guard_name || '').toLowerCase().includes(q);
        const matchShift = (s.shift_template_name || '').toLowerCase().includes(q);
        const matchRoute = (s.route_name || '').toLowerCase().includes(q);
        if (!matchGuard && !matchShift && !matchRoute) return false;
      }
      return true;
    });
  }, [schedules, searchQuery, statusFilter]);

  // Group schedules by Date -> Shift signature (time + template + route)
  const groupedByDate = useMemo(() => {
    const dateMap = new Map<
      string,
      Map<
        string,
        {
          key: string;
          shiftName: string;
          color: string;
          startTime: string;
          endTime: string;
          overnight: boolean;
          routeName?: string;
          roundsCount: number;
          items: Schedule[];
        }
      >
    >();

    const sorted = [...filteredSchedules].sort((a, b) => {
      if (a.scheduled_date !== b.scheduled_date) return a.scheduled_date.localeCompare(b.scheduled_date);
      if (a.start_time !== b.start_time) return a.start_time.localeCompare(b.start_time);
      return (a.guard_name || '').localeCompare(b.guard_name || '');
    });

    for (const s of sorted) {
      if (!dateMap.has(s.scheduled_date)) {
        dateMap.set(s.scheduled_date, new Map());
      }
      const shiftMap = dateMap.get(s.scheduled_date)!;
      const shiftName = s.shift_template_name || 'Custom Shift';
      const shiftKey = `${s.start_time}|${s.end_time}|${shiftName}|${s.route_name || ''}`;
      if (!shiftMap.has(shiftKey)) {
        shiftMap.set(shiftKey, {
          key: shiftKey,
          shiftName,
          color: s.shift_template_color || '#3B82F6',
          startTime: s.start_time,
          endTime: s.end_time,
          overnight: isOvernightShift(s.start_time, s.end_time),
          routeName: s.route_name,
          roundsCount: s.expected_rounds || s.rounds_per_shift || 1,
          items: [],
        });
      }
      shiftMap.get(shiftKey)!.items.push(s);
    }

    return Array.from(dateMap.entries()).map(([dateStr, shiftMap]) => ({
      dateStr,
      shifts: Array.from(shiftMap.values()),
    }));
  }, [filteredSchedules]);

  // Keep calendar events anchored on their assigned scheduled_date so overnight shifts never span awkwardly
  const calendarEvents: CalendarEvent[] = useMemo(() => {
    return filteredSchedules.map((schedule) => {
      const base = new Date(`${schedule.scheduled_date}T00:00:00`);
      const [startHour, startMin] = schedule.start_time.split(':').map(Number);
      const start = new Date(base);
      start.setHours(startHour || 0, startMin || 0, 0, 0);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const overnightTag = isOvernightShift(schedule.start_time, schedule.end_time) ? ' (+1d)' : '';
      return {
        id: schedule.id,
        title: `${formatTime12h(schedule.start_time)}–${formatTime12h(schedule.end_time)}${overnightTag} · ${schedule.guard_name}`,
        start,
        end,
        allDay: false,
        resource: schedule,
      };
    });
  }, [filteredSchedules]);

  const confirmDeleteSchedule = async () => {
    if (!deleteDialog.schedule) return;
    try {
      const isHistory = deleteDialog.schedule.status !== 'scheduled';
      await api.delete(`/schedules/${deleteDialog.schedule.id}`, {
        params: isHistory && allowHistoryDelete ? { force: 'true' } : undefined,
      });
      setDeleteDialog({ show: false, schedule: null });
      toast.success('Schedule deleted');
      fetchSchedules();
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to delete schedule');
    }
  };

  const eventStyleGetter = (event: CalendarEvent) => ({
    style: {
      backgroundColor:
        event.resource.status === 'no_show'
          ? '#DC2626'
          : event.resource.shift_template_color || '#3B82F6',
      borderRadius: '6px',
      opacity: 0.95,
      color: 'white',
      border: '0px',
      fontSize: '0.75rem',
      padding: '2px 6px',
    },
  });

  const periodLabel = useMemo(() => {
    if (displayMode === 'calendar' && calendarView === 'month') {
      return format(date, 'MMMM yyyy');
    }
    const ws = startOfWeek(date, { weekStartsOn: 0 });
    const we = endOfWeek(date, { weekStartsOn: 0 });
    return `${format(ws, 'MMM d')} – ${format(we, 'MMM d, yyyy')}`;
  }, [date, displayMode, calendarView]);

  const handlePrev = () => {
    if (displayMode === 'calendar' && calendarView === 'month') {
      setDate((d) => subMonths(d, 1));
    } else {
      setDate((d) => subWeeks(d, 1));
    }
  };

  const handleNext = () => {
    if (displayMode === 'calendar' && calendarView === 'month') {
      setDate((d) => addMonths(d, 1));
    } else {
      setDate((d) => addWeeks(d, 1));
    }
  };

  const formatDateHeading = (dateStr: string) => {
    const parsed = parseISO(dateStr);
    const base = format(parsed, 'EEEE, MMM d, yyyy');
    if (isToday(parsed)) return { label: 'Today', sub: base, highlight: true };
    if (isTomorrow(parsed)) return { label: 'Tomorrow', sub: base, highlight: false };
    return { label: format(parsed, 'EEEE'), sub: format(parsed, 'MMM d, yyyy'), highlight: false };
  };

  return (
    <div className="bg-page text-white px-4 py-6 sm:px-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
              Schedule Management
            </h2>
            <p className="text-slate-400 text-sm mt-1">
              Assign shifts, exact start/end times, and multiple guards per shift
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => {
                setSelectedDate(undefined);
                setShowCreateModal(true);
              }}
              className="px-4 py-2 bg-cyan-500 hover:bg-cyan-600 rounded-lg transition-colors font-medium"
            >
              + Create Schedule
            </button>
            <button
              onClick={() => navigate('/admin/shift-templates')}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors font-medium"
            >
              Shift Templates
            </button>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="bg-card rounded-xl p-4 border border-border mb-6 flex flex-wrap items-center justify-between gap-4">
          {/* Date navigation */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setDate(new Date())}
              className="px-3 py-1.5 text-sm bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg font-medium"
            >
              Today
            </button>
            <button
              onClick={handlePrev}
              className="px-3 py-1.5 text-sm bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg"
              aria-label="Previous period"
            >
              ←
            </button>
            <span className="px-2 text-sm sm:text-base font-semibold text-slate-100 min-w-[170px] text-center">
              {periodLabel}
            </span>
            <button
              onClick={handleNext}
              className="px-3 py-1.5 text-sm bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg"
              aria-label="Next period"
            >
              →
            </button>
          </div>

          {/* Search & Filter */}
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search guard or shift..."
              className="px-3 py-1.5 text-sm bg-slate-800 border border-slate-600 rounded-lg text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-400"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-1.5 text-sm bg-slate-800 border border-slate-600 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
            >
              <option value="all">All Status</option>
              <option value="scheduled">Scheduled</option>
              <option value="completed">Completed</option>
              <option value="no_show">Missed</option>
            </select>

            <label
              className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs sm:text-sm rounded-lg border cursor-pointer select-none transition-colors ${
                allowHistoryDelete
                  ? 'bg-red-500/15 border-red-500/50 text-red-200'
                  : 'bg-slate-800 border-slate-600 text-slate-300 hover:border-slate-500'
              }`}
              title="Enable deleting Completed or Missed shifts (disabled by default to prevent accidents)"
            >
              <input
                type="checkbox"
                checked={allowHistoryDelete}
                onChange={(e) => setAllowHistoryDelete(e.target.checked)}
                className="accent-red-500 w-4 h-4 rounded"
              />
              <span>Allow deleting Completed / Missed</span>
            </label>

            {/* View Toggle */}
            <div className="inline-flex rounded-lg bg-slate-800 p-0.5 border border-slate-700">
              <button
                type="button"
                onClick={() => setDisplayMode('board')}
                className={`px-3 py-1 text-sm rounded-md font-medium transition-colors ${
                  displayMode === 'board'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Shift Board
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('calendar')}
                className={`px-3 py-1 text-sm rounded-md font-medium transition-colors ${
                  displayMode === 'calendar'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Calendar
              </button>
            </div>
          </div>
        </div>

        {/* Main Content */}
        {loading ? (
          <div className="bg-card rounded-xl border border-border flex items-center justify-center h-80">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-accent"></div>
          </div>
        ) : displayMode === 'board' ? (
          groupedByDate.length === 0 ? (
            <div className="bg-card rounded-xl border border-border p-10 text-center">
              <p className="text-slate-300 text-lg font-medium mb-2">
                No shifts scheduled for {periodLabel}
              </p>
              <p className="text-slate-400 text-sm mb-5">
                Click "+ Create Schedule" to assign one or more guards to a shift.
              </p>
              <button
                onClick={() => {
                  setSelectedDate(new Date());
                  setShowCreateModal(true);
                }}
                className="px-4 py-2 bg-cyan-500 hover:bg-cyan-600 rounded-lg font-medium text-sm"
              >
                + Create Schedule
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {groupedByDate.map(({ dateStr, shifts }) => {
                const heading = formatDateHeading(dateStr);
                return (
                  <div
                    key={dateStr}
                    className={`bg-card rounded-xl border p-4 sm:p-5 ${
                      heading.highlight ? 'border-cyan-500/60' : 'border-border'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-700/70">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`text-base sm:text-lg font-bold ${
                            heading.highlight ? 'text-cyan-400' : 'text-slate-100'
                          }`}
                        >
                          {heading.label}
                        </span>
                        <span className="text-xs sm:text-sm text-slate-400">{heading.sub}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(parseISO(dateStr));
                          setShowCreateModal(true);
                        }}
                        className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                      >
                        + Add Shift on This Day
                      </button>
                    </div>

                    <div className="space-y-3">
                      {shifts.map((group) => (
                        <div
                          key={group.key}
                          className="rounded-lg bg-slate-900/60 border border-slate-700/80 p-3.5 sm:p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{ backgroundColor: group.color }}
                              />
                              <span className="font-semibold text-slate-100 text-sm sm:text-base">
                                {group.shiftName}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-md bg-slate-800 border border-slate-600 text-cyan-300 font-mono text-xs sm:text-sm font-semibold">
                                {formatTime12h(group.startTime)} – {formatTime12h(group.endTime)}
                                {group.overnight ? ' (+1 day)' : ''}
                              </span>
                              {group.routeName && (
                                <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-xs">
                                  Route: {group.routeName}
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-slate-400">
                              {group.items.length} guard{group.items.length === 1 ? '' : 's'} · {group.roundsCount} round{group.roundsCount === 1 ? '' : 's'}/guard
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {group.items.map((item) => (
                              <div
                                key={item.id}
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-600/80 text-sm"
                              >
                                <span className="font-medium text-slate-100">{item.guard_name}</span>
                                <span
                                  className={`text-[11px] px-1.5 py-0.5 rounded font-semibold ${
                                    item.status === 'completed'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : item.status === 'no_show'
                                      ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                                      : 'bg-sky-500/20 text-sky-300'
                                  }`}
                                >
                                  {item.status === 'no_show' ? 'Missed' : item.status === 'completed' ? 'Completed' : item.status === 'scheduled' ? 'Scheduled' : item.status}
                                </span>
                                {(item.status === 'scheduled' || allowHistoryDelete) && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteDialog({ show: true, schedule: item })}
                                    className="text-slate-400 hover:text-red-400 font-bold leading-none ml-0.5"
                                    title={`Remove ${item.guard_name} from this shift`}
                                    aria-label={`Remove ${item.guard_name} from this shift`}
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="bg-card rounded-xl p-3 sm:p-6 shadow-2xl border border-border">
            <div className="schedule-calendar h-[560px] sm:h-[680px]">
              <Calendar
                localizer={localizer}
                events={calendarEvents}
                startAccessor="start"
                endAccessor="end"
                allDayAccessor="allDay"
                view={calendarView}
                views={['month', 'agenda']}
                onView={setCalendarView}
                date={date}
                onNavigate={setDate}
                toolbar={false}
                onSelectSlot={({ start }) => {
                  setSelectedDate(start);
                  setShowCreateModal(true);
                }}
                onSelectEvent={(ev) => {
                  if (ev.resource.status !== 'scheduled' && !allowHistoryDelete) {
                    toast.info('Enable "Allow deleting Completed / Missed" above to delete past shifts');
                    return;
                  }
                  setDeleteDialog({ show: true, schedule: ev.resource });
                }}
                eventPropGetter={eventStyleGetter}
                selectable
                popup
                style={{ height: '100%' }}
              />
            </div>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mt-6">
          <div className="bg-card rounded-lg p-4 border border-border/50">
            <div className="text-gray-400 text-sm">Shown Schedules</div>
            <div className="text-2xl font-bold text-accent mt-1">{filteredSchedules.length}</div>
          </div>
          <div className="bg-card rounded-lg p-4 border border-border/50">
            <div className="text-gray-400 text-sm">Active Days</div>
            <div className="text-2xl font-bold text-cyan-400 mt-1">{groupedByDate.length}</div>
          </div>
          <div className="bg-card rounded-lg p-4 border border-border/50">
            <div className="text-gray-400 text-sm">Scheduled</div>
            <div className="text-2xl font-bold text-green-400 mt-1">
              {filteredSchedules.filter((s) => s.status === 'scheduled').length}
            </div>
          </div>
          <div className="bg-card rounded-lg p-4 border border-border/50">
            <div className="text-gray-400 text-sm">Completed</div>
            <div className="text-2xl font-bold text-info mt-1">
              {filteredSchedules.filter((s) => s.status === 'completed').length}
            </div>
          </div>
          <div className="bg-card rounded-lg p-4 border border-red-500/30">
            <div className="text-gray-400 text-sm">Missed</div>
            <div className="text-2xl font-bold text-red-400 mt-1">
              {filteredSchedules.filter((s) => s.status === 'no_show').length}
            </div>
          </div>
        </div>
      </div>

      {/* Create Schedule Modal */}
      <CreateScheduleModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSuccess={fetchSchedules}
        selectedDate={selectedDate}
      />

      <style>{`
        .schedule-calendar .rbc-calendar {
          background: transparent;
          color: white;
        }
        .schedule-calendar .rbc-header {
          background: rgba(31, 41, 55, 0.5);
          border-color: rgba(75, 85, 99, 0.5);
          color: #9CA3AF;
          padding: 10px;
          font-weight: 600;
        }
        .schedule-calendar .rbc-month-view,
        .schedule-calendar .rbc-day-bg,
        .schedule-calendar .rbc-month-row,
        .schedule-calendar .rbc-agenda-view table {
          border-color: rgba(75, 85, 99, 0.35);
        }
        .schedule-calendar .rbc-off-range-bg {
          background: rgba(15, 23, 42, 0.55);
        }
        .schedule-calendar .rbc-today {
          background-color: rgba(6, 182, 212, 0.12);
        }
        .schedule-calendar .rbc-show-more {
          color: #22D3EE;
          font-weight: 600;
        }
      `}</style>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={deleteDialog.show}
        onClose={() => setDeleteDialog({ show: false, schedule: null })}
        onConfirm={confirmDeleteSchedule}
        title="Delete Schedule"
        message={
          deleteDialog.schedule
            ? `Schedule Details:\n\nGuard: ${deleteDialog.schedule.guard_name}\nShift: ${deleteDialog.schedule.shift_template_name || 'Custom'}\nDate: ${deleteDialog.schedule.scheduled_date}\nTime: ${formatTime12h(deleteDialog.schedule.start_time)} – ${formatTime12h(deleteDialog.schedule.end_time)}${isOvernightShift(deleteDialog.schedule.start_time, deleteDialog.schedule.end_time) ? ' (+1 day)' : ''}\nStatus: ${deleteDialog.schedule.status === 'no_show' ? 'Missed' : deleteDialog.schedule.status}${deleteDialog.schedule.status !== 'scheduled' ? '\n\n⚠️ This shift is already ' + (deleteDialog.schedule.status === 'no_show' ? 'Missed' : deleteDialog.schedule.status) + '. Deleting it removes it from the schedule (completed patrol logs remain in Reports).' : ''}\n\nAre you sure you want to delete this schedule?`
            : ''
        }
        confirmText="Yes, Delete"
        cancelText="Cancel"
        type="danger"
      />
    </div>
  );
}
