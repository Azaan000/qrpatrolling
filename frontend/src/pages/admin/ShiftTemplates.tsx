import { useState, useEffect } from 'react';
import { apiClient as api } from '../../api/client';
import ConfirmDialog from '../../components/ConfirmDialog';

interface ShiftTemplate {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
  break_duration: number;
  color: string;
  active: boolean;
  created_at: string;
}

export default function ShiftTemplates() {
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ShiftTemplate | null>(null);
  const [deleteDialog, setDeleteDialog] = useState<{ show: boolean; templateId: number; templateName: string } | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    start_time: '',
    end_time: '',
    break_duration: 0,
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
      if (editingTemplate) {
        await api.put(`/shift-templates/${editingTemplate.id}`, formData);
      } else {
        await api.post('/shift-templates', formData);
      }
      setShowCreateModal(false);
      setEditingTemplate(null);
      resetForm();
      fetchTemplates();
    } catch (error: any) {
      alert(error.response?.data?.error || 'Failed to save shift template');
    }
  };

  const handleEdit = (template: ShiftTemplate) => {
    setEditingTemplate(template);
    setFormData({
      name: template.name,
      start_time: template.start_time,
      end_time: template.end_time,
      break_duration: template.break_duration,
      color: template.color
    });
    setShowCreateModal(true);
  };

  const handleDelete = async (id: number, name: string) => {
    setDeleteDialog({ show: true, templateId: id, templateName: name });
  };

  const confirmDelete = async () => {
    if (deleteDialog) {
      try {
        await api.delete(`/shift-templates/${deleteDialog.templateId}`);
        setDeleteDialog(null);
        fetchTemplates();
      } catch (error: any) {
        alert(error.response?.data?.error || 'Failed to delete shift template');
      }
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      start_time: '',
      end_time: '',
      break_duration: 0,
      color: '#3B82F6'
    });
  };

  const isOvernightShift = (start: string, end: string) => {
    return end < start;
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white p-6">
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
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-cyan-500"></div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {templates.map((template) => (
              <div
                key={template.id}
                className="bg-gray-800 rounded-lg p-5 hover:bg-gray-750 transition-colors border border-gray-700"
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
                      <span className="text-xs bg-purple-500/20 text-purple-400 px-2 py-0.5 rounded">
                        Overnight
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-gray-300">
                    <span className="text-gray-400">Break:</span>
                    <span>{template.break_duration} min</span>
                  </div>
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    onClick={() => handleEdit(template)}
                    className="flex-1 px-3 py-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 rounded transition-colors text-sm"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => handleDelete(template.id, template.name)}
                    className="flex-1 px-3 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded transition-colors text-sm"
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
          <div className="bg-gray-800 rounded-xl p-6 max-w-md w-full">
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
                <div className="text-sm text-purple-400 bg-purple-500/10 px-3 py-2 rounded">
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

      {/* Delete Confirmation Dialog */}
      {deleteDialog && (
        <ConfirmDialog
          isOpen={deleteDialog.show}
          onClose={() => setDeleteDialog(null)}
          onConfirm={confirmDelete}
          title="Deactivate Shift Template"
          message={`Are you sure you want to deactivate "${deleteDialog.templateName}"?\n\nThis will prevent the shift template from being used for new schedules. Existing schedules using this template will not be affected.`}
          confirmText="Yes, Deactivate"
          cancelText="Cancel"
          type="warning"
        />
      )}
    </div>
  );
}
