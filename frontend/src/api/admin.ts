import { apiClient } from './client'

export interface Guard {
  id: number
  username: string
  name: string
  email?: string
  phone?: string
  device_id?: string
  active: boolean
  status?: string
  created_at: string
}

export interface Site {
  id: number
  name: string
  location?: string
  active: boolean
}

export interface Report {
  date: string
  guard_id?: string
  guard_name: string
  rounds_completed: number
  rounds_incomplete?: number
  rounds_missed?: number
  total_rounds?: number
  checkpoints_scanned: number
  missed_checkpoints: number
  completion_rate: number
}

export const adminApi = {
  // Guards
  getGuards: async (): Promise<Guard[]> => {
    const response = await apiClient.get('/admin/guards')
    return response.data.guards || []
  },

  createGuard: async (data: { username: string; name: string; password: string }): Promise<Guard> => {
    const response = await apiClient.post('/admin/guards', data)
    return response.data
  },

  updateGuard: async (id: number, data: Partial<Guard>): Promise<Guard> => {
    const response = await apiClient.put(`/admin/guards/${id}`, data)
    return response.data
  },

  deleteGuard: async (id: number): Promise<void> => {
    await apiClient.delete(`/admin/guards/${id}`)
  },

  // Sites
  getSites: async (): Promise<Site[]> => {
    const response = await apiClient.get('/sites')
    return response.data
  },

  createSite: async (data: { name: string; location?: string }): Promise<Site> => {
    const response = await apiClient.post('/sites', data)
    return response.data
  },

  // Reports
  getReports: async (startDate: string, endDate: string): Promise<Report[]> => {
    const response = await apiClient.get('/reports', {
      params: { start_date: startDate, end_date: endDate }
    })
    return response.data.reports || response.data || []
  },

  exportReports: async (startDate: string, endDate: string): Promise<Blob> => {
    const response = await apiClient.get('/reports/export', {
      params: { start_date: startDate, end_date: endDate },
      responseType: 'blob'
    })
    return response.data
  },

  // Audit Log
  getAuditLog: async (page = 1, limit = 50): Promise<any> => {
    const response = await apiClient.get('/admin/audit', {
      params: { page, limit }
    })
    return response.data
  },
}
