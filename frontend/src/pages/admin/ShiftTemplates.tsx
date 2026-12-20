import { useState, useEffect } from 'react';
import { apiClient as api } from '../../api/client';
import ConfirmDialog from '../../components/ConfirmDialog';
import { toast } from '../../components/ui/Toast';

interface ShiftTemplate {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
  break_duration: number;
  rounds_per_shift: number;
  round_interval_minutes: number | null;
  color: string;
  active: boolean;
  created_at: string;
}

export default function ShiftTemplates() {
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ShiftTemplate | null>(null);
  const [deleteDialog, setDeleteDialog] = useState<{
    show: boolean;
    templateId: number;
    templateName: string;
    permanent: boolean;
  } | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    start_time: '',
    end_time: '',
    break_duration: 0,
    rounds_per_shift: 1,
    round_interval_minutes: '',
    color: '#3B82F6'
  });

  useEffect(() => {
    fetchTemplates();
  }, []);

  const fetchTemplates = async () => {
    try {
      setLoading(true);
      const response = await api.get('/shift-templates', {
        params: { active_only: false }
      });
      setTemplates(response.data.shift_templates || []);
    } catch (error) {
      console.error('Failed to fetch shift templates:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...formData,
        rounds_per_shift: Math.max(1, Number(formData.rounds_per_shift) || 1),
        round_interval_minutes: formData.round_interval_minutes
          ? Number(formData.round_interval_minutes)
          : null,
      };
      if (editingTemplate) {
        await api.put(`/shift-templates/${editingTemplate.id}`, payload);
      } else {
        await api.post('/shift-templates', payload);
      }
      setShowCreateModal(false);
      setEditingTemplate(null);
      resetForm();
      fetchTemplates();
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to save shift template');
    }
  };

  const handleEdit = (template: ShiftTemplate) => {
    setEditingTemplate(template);
    setFormData({
      name: template.name,
      start_time: template.start_time,
      end_time: template.end_time,
      break_duration: template.break_duration,
      rounds_per_shift: template.rounds_per_shift || 1,
      round_interval_minutes: template.round_interval_minutes ? String(template.round_interval_minutes) : '',
      color: template.color
    });
    setShowCreateModal(true);
  };

  const handleDelete = (id: number, name: string, permanent = false) => {
    setDeleteDialog({ show: true, templateId: id, templateName: name, permanent });
  };

  const handleReactivate = async (id: number) => {
    try {
      await api.put(`/shift-templates/${id}`, { active: true });
      fetchTemplates();
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to reactivate shift template');
    }
  };

  const confirmDelete = async () => {
    if (deleteDialog) {
      try {
        await api.delete(`/shift-templates/${deleteDialog.templateId}`, {
          params: deleteDialog.permanent ? { permanent: true } : undefined,
        });
        setDeleteDialog(null);
        fetchTemplates();
      } catch (error: any) {
        toast.error(error.response?.data?.error || 'Failed to delete shift template');
      }
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      start_time: '',
      end_time: '',
      break_duration: 0,
      rounds_per_shift: 1,
      round_interval_minutes: '',
      color: '#3B82F6'
    });
  };

  const isOvernightShift = (start: string, end: string) => {
    return end < start;
  };

  return (
    <div className="min-h-screen bg-page text-white p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
              Shift Templates
            </h1>
            <p className="text-gray-400 mt-1">Manage reusable shift templates</p>
          </div>
          <button
            onClick={() => {
              setEditingTemplate(null);
              resetForm();
              setShowCreateModal(true);
            }}
            className="px-4 py-2 bg-cyan-500 hover:bg-cyan-600 rounded-lg transition-colors"
          >
            + Create Template
          </button>
        </div>

        {/* Templates Grid */}
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-accent"></div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {templates.map((template) => (
              <div
                key={template.id}
                className="bg-card rounded-lg p-5 hover:bg-gray-750 transition-colors border border-gray-700"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: template.color }}
                    />
                    <h3 className="font-semibold text-lg">{template.name}</h3>
                  </div>
                  {!template.active && (
                    <span className="text-xs bg-red-500/20 text-red-400 px-2 py-1 rounded">
                      Inactive
                    </span>
                  )}
                </div>

                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2 text-gray-300">
                    <span className="text-gray-400">Time:</span>
                    <span className="font-mono">{template.start_time} - {template.end_time}</span>
                    {isOvernightShift(template.start_time, template.end_time) && (
                      <span className="text-xs bg-info/20 text-info px-2 py-0.5 rounded">
                        Overnight
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-gray-300">
                    <span className="text-gray-400">Break:</span>
                    <span>{template.break_duration} min</span>
                  </div>
                  <div className="flex items-center gap-2 text-gray-300">
                    <span className="text-gray-400">Patrols:</span>
                    <span className="font-semibold text-cyan-300">
                      {template.rounds_per_shift || 1} round{(template.rounds_per_shift || 1) > 1 ? 's' : ''}
                    </span>
                    {template.round_interval_minutes && (
                      <span className="text-xs text-gray-400">
                        (every {template.round_interval_minutes} min)
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    onClick={() => handleEdit(template)}
                    className="flex-1 px-3 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 text-accent rounded transition-colors text-sm"
                  >
                    Edit
                  </button>
                  {template.active ? (
                    <button
                      onClick={() => handleDelete(template.id, template.name, false)}
                      className="flex-1 px-3 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 rounded transition-colors text-sm"
                    >
                      Deactivate
                    </button>
                  ) : (
                    <button
                      onClick={() => handleReactivate(template.id)}
                      className="flex-1 px-3 py-2 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 rounded transition-colors text-sm"
                    >
                      Reactivate
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(template.id, template.name, true)}
                    className="px-3 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded transition-colors text-sm"
                    title="Permanently delete"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}

            {templates.length === 0 && (
              <div className="col-span-full text-center py-12 text-gray-400">
                No shift templates yet. Create your first one!
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-xl p-6 max-w-md w-full">
            <h2 className="text-xl font-bold mb-4">
              {editingTemplate ? 'Edit' : 'Create'} Shift Template
            </h2>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                  placeholder="e.g., Morning Shift"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium mb-1">Start Time</label>
                  <input
                    type="time"
                    value={formData.start_time}
                    onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">End Time</label>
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

              <div>
                <label className="block text-sm font-medium mb-1">Break Duration (minutes)</label>
                <input
                  type="number"
                  value={formData.break_duration}
                  onChange={(e) => setFormData({ ...formData, break_duration: parseInt(e.target.value) || 0 })}
                  className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                  min="0"
                  max="120"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium mb-1">Rounds per Shift</label>
                  <input
                    type="number"
                    value={formData.rounds_per_shift}
                    onChange={(e) => setFormData({ ...formData, rounds_per_shift: Math.max(1, parseInt(e.target.value) || 1) })}
                    className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                    min="1"
                    max="48"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Interval (min, optional)</label>
                  <input
                    type="number"
                    value={formData.round_interval_minutes}
                    onChange={(e) => setFormData({ ...formData, round_interval_minutes: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none"
                    min="15"
                    max="720"
                    placeholder="Auto-space"
                  />
                </div>
              </div>
              <p className="text-xs text-gray-400 -mt-2">
                Leave Interval blank to evenly space rounds across the shift, or set e.g. 120 for every 2 hours.
              </p>

              <div>
                <label className="block text-sm font-medium mb-1">Color</label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                    className="w-16 h-10 bg-gray-700 rounded-lg cursor-pointer"
                  />
                  <input
                    type="text"
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                    className="flex-1 px-3 py-2 bg-gray-700 rounded-lg focus:ring-2 focus:ring-cyan-500 outline-none font-mono"
                    placeholder="#3B82F6"
                  />
                </div>
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditingTemplate(null);
                    resetForm();
                  }}
                  className="flex-1 px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 bg-cyan-500 hover:bg-cyan-600 rounded-lg transition-colors"
                >
                  {editingTemplate ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete / Deactivate Confirmation Dialog */}
      {deleteDialog && (
        <ConfirmDialog
          isOpen={deleteDialog.show}
          onClose={() => setDeleteDialog(null)}
          onConfirm={confirmDelete}
          title={deleteDialog.permanent ? 'Permanently Delete Shift Template' : 'Deactivate Shift Template'}
          message={
            deleteDialog.permanent
              ? `Permanently delete "${deleteDialog.templateName}"?\n\nThis cannot be undone. Historical schedules will remain intact, but this template will be removed completely.`
              : `Are you sure you want to deactivate "${deleteDialog.templateName}"?\n\nThis will prevent the shift template from being used for new schedules. Existing schedules using this template will not be affected.`
          }
          confirmText={deleteDialog.permanent ? 'Delete Permanently' : 'Yes, Deactivate'}
          cancelText="Cancel"
          type={deleteDialog.permanent ? 'danger' : 'warning'}
        />
      )}
    </div>
  );
}
