import { format } from 'date-fns';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient as api } from '../../api/client';
import { toast } from '../../components/ui/Toast';
import { formatLocalDate } from '../../utils/dateTime';

interface LeaveItem {
  id: number;
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  review_notes?: string | null;
  reviewer_name?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

const statusBadgeClass: Record<string, string> = {
  pending: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
  approved: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40',
  rejected: 'bg-red-500/20 text-red-300 border border-red-500/40',
};

export default function GuardLeaveRequest() {
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    start_date: '',
    end_date: '',
    reason: ''
  });

  const { data: myLeaves = [], isLoading: loadingLeaves } = useQuery({
    queryKey: ['guardLeaveRequests'],
    queryFn: async () => {
      const response = await api.get('/leave-requests');
      return (response.data.leave_requests || []) as LeaveItem[];
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/leave-requests/${id}`);
    },
    onSuccess: () => {
      toast.success('Leave request cancelled');
      queryClient.invalidateQueries({ queryKey: ['guardLeaveRequests'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.error || 'Failed to cancel leave request');
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess(false);
    setLoading(true);

    try {
      await api.post('/leave-requests', formData);
      setSuccess(true);
      setFormData({ start_date: '', end_date: '', reason: '' });
      queryClient.invalidateQueries({ queryKey: ['guardLeaveRequests'] });
    } catch (error: any) {
      setError(error.response?.data?.error || 'Failed to submit leave request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-page text-white px-4 py-6 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
              Request Leave
            </h2>
            <p className="text-slate-400 text-sm mt-1">Submit a leave request and track approval status</p>
          </div>
        </div>

        <div className="bg-card rounded-xl p-6 border border-border">
          {success && (
            <div className="mb-4 p-4 bg-green-500/20 border border-green-500/50 rounded-lg text-green-400">
              Leave request submitted successfully! You will be notified once it's reviewed.
            </div>
          )}

          {error && (
            <div className="mb-4 p-4 bg-red-500/20 border border-red-500/50 rounded-lg text-red-400">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Start Date *</label>
              <input
                type="date"
                value={formData.start_date}
                onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                required
                min={format(new Date(), 'yyyy-MM-dd')}
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">End Date *</label>
              <input
                type="date"
                value={formData.end_date}
                onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                required
                min={formData.start_date || format(new Date(), 'yyyy-MM-dd')}
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Reason *</label>
              <textarea
                value={formData.reason}
                onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                rows={4}
                placeholder="Please explain the reason for your leave request..."
                required
              />
            </div>

            <button
              type="submit"
              className="w-full px-4 py-3 bg-cyan-500 hover:bg-cyan-600 rounded-lg transition-colors disabled:opacity-50 font-semibold"
              disabled={loading}
            >
              {loading ? 'Submitting...' : 'Submit Leave Request'}
            </button>
          </form>
        </div>

        {/* My Leave Requests */}
        <div className="bg-card rounded-xl p-6 border border-border">
          <h3 className="text-lg font-bold text-slate-50 mb-4">
            My Leave Requests ({myLeaves.length})
          </h3>

          {loadingLeaves ? (
            <p className="text-sm text-slate-400 py-4 text-center">Loading leave requests...</p>
          ) : myLeaves.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">You haven't submitted any leave requests yet.</p>
          ) : (
            <div className="space-y-3">
              {myLeaves.map((lr) => (
                <div key={lr.id} className="p-4 rounded-xl bg-page/60 border border-border space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-100">
                      {lr.start_date} → {lr.end_date} ({lr.days_count} day{lr.days_count !== 1 ? 's' : ''})
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase ${statusBadgeClass[lr.status] || ''}`}>
                      {lr.status}
                    </span>
                  </div>
                  <p className="text-sm text-slate-300">{lr.reason}</p>
                  {lr.review_notes && (
                    <p className="text-xs text-slate-400 bg-slate-800/70 px-3 py-2 rounded-lg">
                      Admin note: {lr.review_notes}
                    </p>
                  )}
                  <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                    <span>
                      Submitted {formatLocalDate(lr.created_at)}
                      {lr.reviewer_name ? ` · Reviewed by ${lr.reviewer_name}` : ''}
                    </span>
                    {lr.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => cancelMutation.mutate(lr.id)}
                        disabled={cancelMutation.isPending}
                        className="text-red-400 hover:text-red-300 font-semibold"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
