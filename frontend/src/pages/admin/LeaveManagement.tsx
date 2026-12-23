import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiClient as api } from '../../api/client';
import PromptDialog from '../../components/PromptDialog';
import { toast } from '../../components/ui/Toast';

interface LeaveRequest {
  id: number;
  guard_id: number;
  guard_name: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: string;
  reviewed_by?: number;
  reviewed_at?: string;
  review_notes?: string;
  created_at: string;
}

export default function LeaveManagement() {
  const queryClient = useQueryClient();
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  useEffect(() => {
    fetchLeaveRequests();
  }, []);

  const fetchLeaveRequests = async () => {
    try {
      setLoading(true);
      const response = await api.get('/leave-requests');
      setLeaveRequests(response.data.leave_requests || []);
    } catch (error) {
      console.error('Failed to fetch leave requests:', error);
    } finally {
      setLoading(false);
    }
  };

  const [reviewDialog, setReviewDialog] = useState<{ id: number; action: 'approve' | 'reject' } | null>(null);

  const handleReview = (id: number, action: 'approve' | 'reject') => {
    setReviewDialog({ id, action });
  };

  const confirmReview = async (notes: string) => {
    if (!reviewDialog) return;
    try {
      await api.post(`/leave-requests/${reviewDialog.id}/review`, {
        action: reviewDialog.action,
        review_notes: notes || null
      });
      toast.success(`Leave request ${reviewDialog.action === 'approve' ? 'approved' : 'rejected'}`);
      setReviewDialog(null);
      fetchLeaveRequests();
      queryClient.invalidateQueries({ queryKey: ['adminNavBadges'] });
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to review leave request');
    }
  };

  const filteredRequests = leaveRequests.filter(req => {
    if (filter === 'all') return true;
    return req.status === filter;
  });

  return (
    <div className="min-h-screen bg-page text-white p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
              Leave Management
            </h1>
            <p className="text-gray-400 mt-1">Approve or reject leave requests</p>
          </div>
          <button
            onClick={() => window.history.back()}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors"
          >
            ← Back
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="flex gap-2 mb-6">
          {(['all', 'pending', 'approved', 'rejected'] as const).map(status => (
            <button
              key={status}
              onClick={() => setFilter(status)}
              className={`px-4 py-2 rounded-lg transition-colors ${
                filter === status
                  ? 'bg-cyan-500 text-white'
                  : 'bg-card text-gray-400 hover:bg-gray-700'
              }`}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
              {status !== 'all' && (
                <span className="ml-2 bg-page/50 px-2 py-0.5 rounded text-xs">
                  {leaveRequests.filter(r => r.status === status).length}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Leave Requests List */}
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-accent"></div>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="bg-card rounded-lg p-12 text-center">
            <div className="text-gray-400 text-lg">No {filter !== 'all' ? filter : ''} leave requests found</div>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredRequests.map(request => (
              <div
                key={request.id}
                className="bg-card rounded-lg p-5 border border-gray-700 hover:border-gray-600 transition-colors"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="font-semibold text-lg">{request.guard_name}</h3>
                      <span className={`text-xs px-3 py-1 rounded-full ${
                        request.status === 'pending' ? 'bg-yellow-500/20 text-yellow-400' :
                        request.status === 'approved' ? 'bg-green-500/20 text-green-400' :
                        'bg-red-500/20 text-red-400'
                      }`}>
                        {request.status.toUpperCase()}
                      </span>
                    </div>

                    <div className="space-y-2 text-sm text-gray-300">
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        <span className="font-mono">{request.start_date} to {request.end_date}</span>
                      </div>

                      {request.reason && (
                        <div className="flex items-start gap-2">
                          <svg className="w-4 h-4 text-gray-400 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                          <span>{request.reason}</span>
                        </div>
                      )}

                      {request.review_notes && (
                        <div className="mt-3 p-3 bg-gray-700/50 rounded border border-gray-600">
                          <div className="text-xs text-gray-400 mb-1">Review Notes:</div>
                          <div>{request.review_notes}</div>
                        </div>
                      )}
                    </div>
                  </div>

                  {request.status === 'pending' && (
                    <div className="flex gap-2 ml-4">
                      <button
                        onClick={() => handleReview(request.id, 'approve')}
                        className="px-4 py-2 bg-green-500/20 hover:bg-green-500/30 text-green-400 rounded transition-colors text-sm"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleReview(request.id, 'reject')}
                        className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded transition-colors text-sm"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <PromptDialog
        isOpen={!!reviewDialog}
        title={reviewDialog?.action === 'approve' ? 'Approve Leave Request' : 'Reject Leave Request'}
        message="Enter review notes (optional):"
        placeholder="Optional notes..."
        confirmText={reviewDialog?.action === 'approve' ? 'Approve' : 'Reject'}
        onConfirm={confirmReview}
        onClose={() => setReviewDialog(null)}
      />
    </div>
  );
}
