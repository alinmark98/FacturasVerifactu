import { apiClient } from './client'

export interface TeamMember {
  id:             string
  email:          string
  role:           string   // 'Owner' | 'Manager' | 'Accountant' | 'Viewer'
  isActive:       boolean
  emailConfirmed: boolean
  invitePending:  boolean
  createdAt:      string
}

export const INVITABLE_ROLES = ['Manager', 'Accountant', 'Viewer'] as const
export type InvitableRole = (typeof INVITABLE_ROLES)[number]

export const ROLE_LABELS: Record<string, string> = {
  Owner:      'Propietario',
  Manager:    'Gestor',
  Accountant: 'Contable',
  Viewer:     'Visor',
}

export const teamApi = {
  list: async (): Promise<TeamMember[]> => {
    const { data } = await apiClient.get<TeamMember[]>('/team')
    return data
  },

  invite: async (email: string, role: InvitableRole): Promise<{ message: string; userId: string }> => {
    const { data } = await apiClient.post('/team/invite', { email, role })
    return data
  },

  changeRole: async (userId: string, role: string): Promise<void> => {
    await apiClient.put(`/team/${userId}/role`, { role })
  },

  deactivate: async (userId: string): Promise<void> => {
    await apiClient.post(`/team/${userId}/deactivate`)
  },

  activate: async (userId: string): Promise<void> => {
    await apiClient.post(`/team/${userId}/activate`)
  },

  remove: async (userId: string): Promise<void> => {
    await apiClient.delete(`/team/${userId}`)
  },
}
