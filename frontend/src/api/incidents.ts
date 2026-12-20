import { apiClient } from './client'

export interface Incident {
  id: number
  checkpoint_id: number
  checkpoint_name?: string
  round_id?: number
  scan_id?: number
  reported_by: number
  reporter_name?: string
  incident_type: 'equipment_malfunction' | 'safety_hazard' | 'suspicious_activity' | 'maintenance_needed' | 'security_breach' | 'other'
  severity: 'low' | 'medium' | 'high' | 'critical'
  status: 'reported' | 'in_progress' | 'resolved' | 'closed'
  title: string
  description: string
  photo_data?: string
  resolved_by?: number
  resolver_name?: string
  resolved_at?: string
  resolution_notes?: string
  created_at: string
  updated_at: string
}

export interface CreateIncidentRequest {
  checkpoint_id: number
  round_id?: number
  scan_id?: number
  incident_type: string
  severity?: string
  title: string
  description: string
  photo_data?: string
}

export interface IncidentStats {
  total: number
  open: number
  by_status: Record<string, number>
  by_severity: Record<string, number>
  by_type: Record<string, number>
}

export const incidentsApi = {
  // Create a new incident
  createIncident: async (data: CreateIncidentRequest): Promise<Incident> => {
    const response = await apiClient.post('/incidents', data)
    return response.data
  },

  // Get all incidents with filters
  getIncidents: async (filters?: {
    checkpoint_id?: number
    status?: string
    severity?: string
    round_id?: number
    page?: number
    per_page?: number
  }): Promise<{ incidents: Incident[]; total: number; pages: number; current_page: number }> => {
    const response = await apiClient.get('/incidents', { params: filters })
    return response.data
  },

  // Get a specific incident
  getIncident: async (incidentId: number): Promise<Incident> => {
    const response = await apiClient.get(`/incidents/${incidentId}`)
    return response.data
  },

  // Update incident (admin only)
  updateIncident: async (incidentId: number, data: Partial<Incident>): Promise<Incident> => {
    const response = await apiClient.patch(`/incidents/${incidentId}`, data)
    return response.data
  },

  // Delete incident (admin only)
  deleteIncident: async (incidentId: number): Promise<void> => {
    await apiClient.delete(`/incidents/${incidentId}`)
  },

  // Get incidents for a specific checkpoint
  getCheckpointIncidents: async (checkpointId: number): Promise<Incident[]> => {
    const response = await apiClient.get(`/checkpoints/${checkpointId}/incidents`)
    return response.data
  },

  // Get incident statistics (admin only)
  getIncidentStats: async (): Promise<IncidentStats> => {
    const response = await apiClient.get('/incidents/stats')
    return response.data
  }
}
