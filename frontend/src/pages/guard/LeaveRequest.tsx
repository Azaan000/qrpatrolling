import { format } from 'date-fns';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient as api } from '../../api/client';

export default function GuardLeaveRequest() {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    start_date: '',
    end_date: '',
    reason: ''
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
    } catch (error: any) {
      setError(error.response?.data?.error || 'Failed to submit leave request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-page text-white p-6">
      <div className="max-w-2xl mx-auto">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
              Request Leave
            </h1>
            <p className="text-gray-400 mt-1">Submit a leave request for approval</p>
          </div>
          <Link
            to="/guard"
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors"
          >
            ← Back
          </Link>
        </div>

        <div className="bg-card rounded-xl p-6">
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
      </div>
    </div>
  );
}
