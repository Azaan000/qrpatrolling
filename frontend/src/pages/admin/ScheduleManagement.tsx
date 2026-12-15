import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, dateFnsLocalizer, View } from 'react-big-calendar';
import { format, parse, startOfWeek, getDay } from 'date-fns';
import { enUS } from 'date-fns/locale';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import { apiClient as api } from '../../api/client';
import CreateScheduleModal from '../../components/schedule/CreateScheduleModal';
import ConfirmDialog from '../../components/ConfirmDialog';

const locales = {
  'en-US': enUS
};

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
  status: string;
  notes?: string;
}

interface CalendarEvent {
  id: number;
  title: string;
  start: Date;
  end: Date;
  resource: Schedule;
}

export default function ScheduleManagement() {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [view, setView] = useState<View>('week');
  const [date, setDate] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<any>(null);
  const [deleteDialog, setDeleteDialog] = useState<{ show: boolean; event: CalendarEvent | null }>({
    show: false,
    event: null,
  });

  useEffect(() => {
    fetchSchedules();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, view]);

  const fetchSchedules = async () => {
    try {
      setLoading(true);

      // Calculate date range based on current view
      const startDate = new Date(date);
      const endDate = new Date(date);

      if (view === 'week') {
        startDate.setDate(date.getDate() - 7);
        endDate.setDate(date.getDate() + 14);
      } else if (view === 'month') {
        startDate.setDate(1);
        endDate.setMonth(date.getMonth() + 1, 0);
      } else {
        // day view
        endDate.setDate(date.getDate() + 1);
      }

      const response = await api.get('/schedules', {
        params: {
          start_date: format(startDate, 'yyyy-MM-dd'),
          end_date: format(endDate, 'yyyy-MM-dd')
        }
      });

      const fetchedSchedules = response.data.schedules || [];
      setSchedules(fetchedSchedules);

      // Convert to calendar events
      const calendarEvents: CalendarEvent[] = fetchedSchedules.map((schedule: Schedule) => {
        const scheduleDate = new Date(schedule.scheduled_date + 'T00:00:00');
        const [startHour, startMin] = schedule.start_time.split(':').map(Number);
        const [endHour, endMin] = schedule.end_time.split(':').map(Number);

        const start = new Date(scheduleDate);
        start.setHours(startHour, startMin, 0, 0);

        const end = new Date(scheduleDate);
        // Handle overnight shifts
        if (endHour < startHour) {
          end.setDate(end.getDate() + 1);
        }
        end.setHours(endHour, endMin, 0, 0);

        return {
          id: schedule.id,
          title: `${schedule.guard_name} - ${schedule.shift_template_name || 'Shift'}`,
          start,
          end,
          resource: schedule
        };
      });

      setEvents(calendarEvents);
    } catch (error) {
      console.error('Failed to fetch schedules:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectSlot = ({ start, end }: { start: Date; end: Date }) => {
    setSelectedSlot({ start, end });
    setShowCreateModal(true);
  };

  const handleSelectEvent = (event: CalendarEvent) => {
    setDeleteDialog({ show: true, event });
  };

  const confirmDeleteSchedule = async () => {
    if (deleteDialog.event) {
      try {
        await api.delete(`/schedules/${deleteDialog.event.id}`);
        setDeleteDialog({ show: false, event: null });
        fetchSchedules();
      } catch (error: any) {
        alert(error.response?.data?.error || 'Failed to delete schedule');
      }
    }
  };

  const eventStyleGetter = (event: CalendarEvent) => {
    const color = event.resource.shift_template_color || '#3B82F6';
    return {
      style: {
        backgroundColor: color,
        borderRadius: '5px',
        opacity: 0.9,
        color: 'white',
        border: '0px',
        display: 'block'
      }
    };
  };

  return (
    <div className="min-h-screen bg-page text-white p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center mb-4">
            <Link
              to="/admin"
              className="text-accent hover:text-accent font-semibold flex items-center transition-colors mr-4"
            >
              <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Back
            </Link>
            <div className="flex-1">
              <h1 className="text-3xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
                Schedule Management
              </h1>
              <p className="text-gray-400 mt-1">Manage guard shifts and schedules</p>
            </div>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => setShowCreateModal(true)}
              className="px-4 py-2 bg-cyan-500 hover:bg-cyan-600 rounded-lg transition-colors"
            >
              + Create Schedule
            </button>
            <button
              onClick={() => window.location.href = '/admin/shift-templates'}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors"
            >
              Shift Templates
            </button>
          </div>
        </div>

        {/* Calendar */}
        <div className="bg-card rounded-xl p-6 shadow-2xl">
          {loading ? (
            <div className="flex items-center justify-center h-96">
              <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-accent"></div>
            </div>
          ) : (
            <div style={{ height: '700px' }} className="schedule-calendar">
              <Calendar
                localizer={localizer}
                events={events}
                startAccessor="start"
                endAccessor="end"
                view={view}
                onView={setView}
                date={date}
                onNavigate={setDate}
                onSelectSlot={handleSelectSlot}
                onSelectEvent={handleSelectEvent}
                eventPropGetter={eventStyleGetter}
                selectable
                popup
                style={{ height: '100%' }}
              />
            </div>
          )}
        </div>

        {/* Stats */}
        <div className="grid grid-cols-4 gap-4 mt-6">
          <div className="bg-card rounded-lg p-4">
            <div className="text-gray-400 text-sm">Total Schedules</div>
            <div className="text-2xl font-bold text-accent mt-1">{schedules.length}</div>
          </div>
          <div className="bg-card rounded-lg p-4">
            <div className="text-gray-400 text-sm">This Week</div>
            <div className="text-2xl font-bold text-danger-500 mt-1">
              {schedules.filter(s => {
                const scheduleDate = new Date(s.scheduled_date);
                const weekStart = new Date();
                weekStart.setDate(weekStart.getDate() - weekStart.getDay());
                const weekEnd = new Date(weekStart);
                weekEnd.setDate(weekStart.getDate() + 7);
                return scheduleDate >= weekStart && scheduleDate < weekEnd;
              }).length}
            </div>
          </div>
          <div className="bg-card rounded-lg p-4">
            <div className="text-gray-400 text-sm">Scheduled</div>
            <div className="text-2xl font-bold text-green-400 mt-1">
              {schedules.filter(s => s.status === 'scheduled').length}
            </div>
          </div>
          <div className="bg-card rounded-lg p-4">
            <div className="text-gray-400 text-sm">Completed</div>
            <div className="text-2xl font-bold text-info mt-1">
              {schedules.filter(s => s.status === 'completed').length}
            </div>
          </div>
        </div>
      </div>

      {/* Create Schedule Modal */}
      <CreateScheduleModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSuccess={fetchSchedules}
        selectedDate={selectedSlot?.start}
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
        .schedule-calendar .rbc-time-slot,
        .schedule-calendar .rbc-day-slot {
          border-color: rgba(75, 85, 99, 0.3);
        }
        .schedule-calendar .rbc-today {
          background-color: rgba(6, 182, 212, 0.1);
        }
        .schedule-calendar .rbc-toolbar button {
          color: white;
          background: rgba(31, 41, 55, 0.8);
          border: 1px solid rgba(75, 85, 99, 0.5);
        }
        .schedule-calendar .rbc-toolbar button:hover {
          background: rgba(55, 65, 81, 0.8);
        }
        .schedule-calendar .rbc-toolbar button.rbc-active {
          background: rgba(6, 182, 212, 0.3);
          border-color: #06B6D4;
        }
        .schedule-calendar .rbc-time-content {
          border-color: rgba(75, 85, 99, 0.3);
        }
        .schedule-calendar .rbc-current-time-indicator {
          background-color: #06B6D4;
        }
        .schedule-calendar .rbc-event {
          padding: 2px 5px;
          font-size: 0.875rem;
        }
        .schedule-calendar .rbc-event-label {
          font-size: 0.75rem;
        }
        .schedule-calendar .rbc-toolbar-label {
          color: white;
          font-weight: 600;
        }
        .schedule-calendar .rbc-time-header-content {
          border-color: rgba(75, 85, 99, 0.5);
        }
        .schedule-calendar .rbc-timeslot-group {
          border-color: rgba(75, 85, 99, 0.2);
        }
      `}</style>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={deleteDialog.show}
        onClose={() => setDeleteDialog({ show: false, event: null })}
        onConfirm={confirmDeleteSchedule}
        title="Delete Schedule"
        message={deleteDialog.event ? `Schedule Details:\n\nGuard: ${deleteDialog.event.resource.guard_name}\nShift: ${deleteDialog.event.resource.shift_template_name || 'Custom'}\nDate: ${deleteDialog.event.resource.scheduled_date}\nTime: ${deleteDialog.event.resource.start_time} - ${deleteDialog.event.resource.end_time}\nStatus: ${deleteDialog.event.resource.status}\n\nAre you sure you want to delete this schedule? This action cannot be undone.` : ''}
        confirmText="Yes, Delete"
        cancelText="Cancel"
        type="danger"
      />
    </div>
  );
}
