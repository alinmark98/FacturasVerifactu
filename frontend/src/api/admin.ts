import { apiClient } from './client'

// ── DTOs ──────────────────────────────────────────────────────────────────────

export interface PlatformStats {
  totalIssuers:      number
  activeIssuers:     number
  inactiveIssuers:   number
  issuersWithCert:   number
  activeSessions:    number
  totalInvoices:     number
  issuedInvoices:    number
  acceptedByAeat:    number
  rejectedByAeat:    number
  pendingSubmission: number
  totalCustomers:    number
  expiredRecords:    number
  expiredInvoices:   number
  expiredAuditLogs:  number
}

export interface AdminIssuerSummary {
  id:               string
  taxId:            string
  name:             string
  tradeName:        string | null
  email:            string
  phone:            string | null
  city:             string
  isActive:         boolean
  hasCertificate:   boolean
  hasActiveSession: boolean
  invoiceCount:     number
  customerCount:    number
  createdAt:        string
}

export interface AuditLogSummary {
  id:         string
  entityType: string
  action:     string
  userEmail:  string
  ipAddress:  string | null
  createdAt:  string
}

export interface AdminIssuerDetail {
  id:               string
  taxId:            string
  name:             string
  tradeName:        string | null
  email:            string
  phone:            string | null
  address:          string
  postalCode:       string
  city:             string
  provinceCode:     string
  countryCode:      string
  isActive:         boolean
  hasCertificate:   boolean
  certThumbprint:   string | null
  hasActiveSession: boolean
  sessionExpiresAt: string | null
  invoiceCount:     number
  customerCount:    number
  acceptedByAeat:   number
  rejectedByAeat:   number
  pendingAeat:      number
  createdAt:        string
  recentAuditLogs:  AuditLogSummary[]
}

export interface AdminAuditLog {
  id:          string
  entityType:  string
  entityId:    string
  action:      string
  userId:      string
  userEmail:   string
  ipAddress:   string | null
  userAgent:   string | null
  changesJson: string
  createdAt:   string
}

export interface PagedResult<T> {
  items:       T[]
  total:       number
  page:        number
  pageSize:    number
  totalPages:  number
  hasNext:     boolean
  hasPrev:     boolean
}

export interface AuditLogFilters {
  page?:       number
  pageSize?:   number
  userEmail?:  string
  action?:     string
  entityType?: string
  from?:       string
  to?:         string
}

// ── API client ─────────────────────────────────────────────────────────────────

export const adminApi = {
  getStats: async (): Promise<PlatformStats> => {
    const { data } = await apiClient.get<PlatformStats>('/admin/stats')
    return data
  },

  getIssuers: async (
    page = 1,
    pageSize = 25,
    search?: string
  ): Promise<PagedResult<AdminIssuerSummary>> => {
    const { data } = await apiClient.get<PagedResult<AdminIssuerSummary>>('/admin/issuers', {
      params: { page, pageSize, search },
    })
    return data
  },

  getIssuer: async (id: string): Promise<AdminIssuerDetail> => {
    const { data } = await apiClient.get<AdminIssuerDetail>(`/admin/issuers/${id}`)
    return data
  },

  lockIssuer: async (id: string): Promise<void> => {
    await apiClient.post(`/admin/issuers/${id}/lock`)
  },

  unlockIssuer: async (id: string): Promise<void> => {
    await apiClient.post(`/admin/issuers/${id}/unlock`)
  },

  revokeIssuerSessions: async (id: string): Promise<void> => {
    await apiClient.post(`/admin/issuers/${id}/revoke-sessions`)
  },

  revokeAllSessions: async (): Promise<void> => {
    await apiClient.post('/admin/security/revoke-all-sessions')
  },

  getAuditLog: async (filters: AuditLogFilters = {}): Promise<PagedResult<AdminAuditLog>> => {
    const { data } = await apiClient.get<PagedResult<AdminAuditLog>>('/admin/audit', {
      params: filters,
    })
    return data
  },

  getSecurityEvents: async (
    page = 1,
    pageSize = 50
  ): Promise<PagedResult<AdminAuditLog>> => {
    const { data } = await apiClient.get<PagedResult<AdminAuditLog>>(
      '/admin/security/events',
      { params: { page, pageSize } }
    )
    return data
  },
}
