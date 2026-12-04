import axios from 'axios'
import { getToken, http } from './request'

/** 后台 E12 接口封装：统一返回解包后的 data */

export interface PageResult<T> {
  total: number
  page: number
  size: number
  list: T[]
  counts?: Record<string, number>
}

export interface PageQuery {
  page?: number
  size?: number
}

export interface AuditArtistItem {
  id: number
  userId: number
  name: string
  city: string
  district: string | null
  years: number
  styles: string[]
  status: 'pending' | 'approved' | 'rejected' | 'disabled'
  statusLabel: string
  rejectReason: string | null
  submittedAt: string
  auditAt: string | null
  worksCount: number
  coverPath: string | null
  phoneMasked: string | null
  accountStatus: string
}

export interface AuditArtistDetail extends Omit<AuditArtistItem, 'worksCount' | 'coverPath'> {
  intro: string | null
  idCardMasked: string
  hasIdCard: boolean
  submittedAt: string
  updatedAt: string
  user: {
    nickname: string | null
    avatarUrl: string | null
    phoneMasked: string | null
    status: string
    createdAt: string
    lastLoginAt: string | null
  }
  works: {
    id: number
    fileId: number | null
    type: string
    title: string
    styles: string[]
    status: string
    path: string
  }[]
  logs: {
    id: number
    action: string
    reason: string | null
    operator: string
    createdAt: string
  }[]
}

export interface AdminUserItem {
  userId: number
  nickname: string | null
  role: 'artist' | 'customer' | null
  status: 'active' | 'disabled'
  phoneMasked: string | null
  createdAt: string
  lastLoginAt: string | null
  credit: { score: number; level: string } | null
  artist: { id: number; name: string; city: string; status: string; auditAt: string | null } | null
  customer: { id: number; nickname: string | null; city: string | null; status: string } | null
  publishedDemands: number
  completedDemands: number
}

export interface AdminUserDetail {
  userId: number
  openid: string
  unionid: string | null
  nickname: string | null
  avatarUrl: string | null
  role: string | null
  status: string
  phoneMasked: string | null
  createdAt: string
  updatedAt: string
  lastLoginAt: string | null
  credit: {
    score: number
    level: string
    events: unknown
    createdAt: string | null
    updatedAt: string | null
  } | null
  counts: {
    portfolios: number
    demands: number
    publishedDemands: number
    completedDemands: number
    responses: number
    serviceOrders: number
    notifications: number
    reports: number
  }
  artist: {
    id: number
    userId: number
    name: string
    city: string
    district: string | null
    years: number
    styles: string[]
    intro: string | null
    status: string
    profileCompleted: boolean
    rejectReason: string | null
    lat: number | null
    lng: number | null
    auditAt: string | null
    idCardMasked: string
    hasIdCard: boolean
    createdAt: string
    updatedAt: string
  } | null
  customer: {
    id: number
    userId: number
    nickname: string | null
    city: string | null
    district: string | null
    status: string
    createdAt: string
    updatedAt: string
  } | null
}

export interface AdminPointItem {
  userId: number
  nickname: string | null
  openid: string
  role: string | null
  status: string
  points: number
  artistName: string | null
  customerNickname: string | null
  createdAt: string
  lastLoginAt: string | null
}

export interface PointLogItem {
  id: number
  delta: number
  balance: number
  reason: string
  operator: string
  createdAt: string
}

export interface AdminPointDetail extends AdminPointItem {
  logs: PointLogItem[]
}

export interface AdminDemandItem {
  id: number
  city: string
  district: string
  serviceDate: string
  serviceType: string
  headcount: number
  budgetMin: number
  budgetMax: number
  status: 'pending' | 'selected' | 'closed'
  source: 'customer' | 'ops'
  customer: { id: number; nickname: string | null; city: string | null }
  targetArtist: { id: number; name: string } | null
  responseCount: number
  selectedArtist: { id: number; name: string } | null
  expireAt: string | null
  closedAt: string | null
  declineReason: string | null
  createdAt: string
}

export interface AdminServiceOrderItem {
  id: number
  demandId: number
  demandSource: 'customer' | 'ops'
  city: string
  district: string
  serviceDate: string
  serviceType: string
  headcount: number
  status: 'pending' | 'confirmed' | 'finished' | 'cancelled'
  initiatorRole: 'artist' | 'customer'
  confirmedAt: string | null
  finishTime: string | null
  cancelBy: string | null
  cancelReason: string | null
  createdAt: string
  customer: { id: number; nickname: string | null; userId: number }
  artist: { id: number; name: string; city: string; userId: number }
}

export interface AdminPortfolioItem {
  id: number
  artistId: number
  type: string
  title: string
  styles: string[]
  sort: number
  status: 'pending' | 'online' | 'offline' | 'rejected'
  createdAt: string
  path: string
  artist: { id: number; name: string; city: string; status: string }
}

export interface AuditLogItem {
  id: number
  targetType: 'artist' | 'portfolio' | 'user' | 'report'
  targetId: number
  action: string
  reason: string | null
  operator: { id: number; username: string; role: string }
  createdAt: string
}

/** 看板单日指标（E13-03）：比率均为 0–1 */
export interface DashboardDay {
  date: string
  registrations: number
  artistPageUv: number
  demands: number
  responses: number
  responseRate: number
  serviceOrders: number
  completionRate: number
  retentionD7: number
}

export interface DashboardStats {
  from: string
  to: string
  days: number
  totals: Omit<DashboardDay, 'date'>
  series: DashboardDay[]
  counts: {
    pendingArtists: number
    disabledUsers: number
    pendingOrders: number
    finishedOrders: number
  }
}

type Query = Record<string, unknown>

/** 数据看板（E13-03）：区间默认最近 14 天，含当天时服务端实时聚合 */
export function fetchDashboardStats(params: { from?: string; to?: string }) {
  return http.get<DashboardStats>('/api/admin/stats/dashboard', params)
}

/** 手动重跑聚合（E13-02）：单日或区间，幂等 */
export function runStatsAggregate(payload: { date?: string; from?: string; to?: string }) {
  return http.post<{ days: number; rows: DashboardDay[] }>('/api/admin/stats/aggregate', payload)
}

/** 化妆师审核列表（E12-02） */
export function fetchArtistAudits(params: Query) {
  return http.get<PageResult<AuditArtistItem>>('/api/admin/audits/artists', params)
}

/** 化妆师审核详情（E12-03） */
export function fetchArtistAuditDetail(id: number | string) {
  return http.get<AuditArtistDetail>(`/api/admin/audits/artists/${id}`)
}

/** 解密查看身份证（E12-03）：服务端写 audit_log */
export function revealArtistIdCard(id: number | string) {
  return http.post<{ idCard: string }>(`/api/admin/audits/artists/${id}/reveal`)
}

/** 审核通过 / 驳回（E12-03） */
export function approveArtist(id: number, reason?: string) {
  return http.post(`/api/admin/audits/artists/${id}/approve`, reason ? { reason } : undefined)
}
export function rejectArtist(id: number, reason: string) {
  return http.post(`/api/admin/audits/artists/${id}/reject`, { reason })
}

/** 批量通过 / 驳回（E12-10） */
export function batchAuditArtists(payload: { ids: number[]; action: 'approve' | 'reject'; reason?: string }) {
  return http.post<{ success: number[]; failed: { id: number; message: string }[]; total: number }>(
    '/api/admin/audits/artists/batch',
    payload,
  )
}

/** 已通过化妆师下拉（E12-07） */
export function fetchArtistOptions(keyword?: string) {
  return http.get<{ list: { id: number; name: string; city: string; district: string | null; years: number }[] }>(
    '/api/admin/artists/options',
    keyword ? { keyword } : undefined,
  )
}

/** 客户下拉（E12-07） */
export function fetchCustomerOptions(keyword?: string) {
  return http.get<{ list: { id: number; userId: number; nickname: string | null; city: string | null; district: string | null }[] }>(
    '/api/admin/customers/options',
    keyword ? { keyword } : undefined,
  )
}

/** 宣传图输入 JSON（后台预览用） */
export interface AdminUserPosterJson {
  name: string
  pinyin: string
  level: string
  levelName: string
  growthTag: string
  certified: boolean
  city: string
  areas: string[]
  years: number
  serviceCount: number
  rating: string | null
  workCount: number
  skills: string[]
  intro: string
  availability: Array<{
    date: string
    weekday: string
    status: 'open' | 'booked'
  }>
  photos: Array<{
    url: string
    role: 'hero' | 'avatar' | 'work'
    orientation: 'portrait' | 'landscape' | 'square' | null
    tags: string[]
    focus: { x: number; y: number } | null
  }>
  qrCodeUrl: string
  logoUrl: string
  year: number
}

/** 用户列表（E12-04） */
export function fetchUsers(params: Query) {
  return http.get<PageResult<AdminUserItem>>('/api/admin/users', params)
}

/** 封禁 / 解封（E12-04） */
export function setUserStatus(id: number, payload: { status: 'active' | 'disabled'; reason?: string }) {
  return http.post(`/api/admin/users/${id}/status`, payload)
}

/** 用户详情（E12-04 扩展） */
export function fetchUserDetail(id: number) {
  return http.get<AdminUserDetail>(`/api/admin/users/${id}`)
}

/** 宣传图输入 JSON（仅化妆师有数据） */
export function fetchUserPosterJson(id: number) {
  return http.get<AdminUserPosterJson>(`/api/admin/users/${id}/poster-json`)
}

/** 通用积分用户列表 */
export function fetchPoints(params: Query) {
  return http.get<PageResult<AdminPointItem>>('/api/admin/points', params)
}

/** 用户积分详情与流水 */
export function fetchPointDetail(userId: number) {
  return http.get<AdminPointDetail>(`/api/admin/points/${userId}`)
}

/** 调整用户积分（delta 正增负减） */
export function adjustPoints(userId: number, payload: { delta: number; reason: string }) {
  return http.post(`/api/admin/points/${userId}/adjust`, payload)
}

/** 需求列表 / 详情（E12-05） */
export function fetchDemands(params: Query) {
  return http.get<PageResult<AdminDemandItem>>('/api/admin/demands', params)
}
export function fetchDemandDetail(id: number) {
  return http.get<{
    id: number
    city: string
    district: string
    serviceDate: string
    serviceType: string
    headcount: number
    budgetMin: number
    budgetMax: number
    stylePrefs: string[]
    remark: string | null
    status: string
    source: string
    declineReason: string | null
    createdAt: string
    customer: { id: number; userId: number; nickname: string | null; city: string | null; district: string | null; status: string }
    targetArtist: { id: number; name: string; city: string; status: string } | null
    serviceOrder: { id: number; status: string; createdAt: string } | null
    responses: {
      id: number
      status: string
      source: string
      note: string | null
      createdAt: string
      artist: { id: number; name: string; city: string; district: string | null; years: number }
    }[]
  }>(`/api/admin/demands/${id}`)
}

/** 运营代发布（E12-07） */
export function createOpsDemand(payload: Record<string, unknown>) {
  return http.post<AdminDemandItem>('/api/admin/demands', payload)
}

/** 运营代响应（E12-07） */
export function createOpsResponse(demandId: number, payload: { artistId: number; note?: string }) {
  return http.post(`/api/admin/demands/${demandId}/responses`, payload)
}

/** 服务记录列表 / 详情（E12-06） */
export function fetchServiceOrders(params: Query) {
  return http.get<PageResult<AdminServiceOrderItem>>('/api/admin/service-orders', params)
}
export function fetchServiceOrderDetail(id: number) {
  return http.get<Record<string, any>>(`/api/admin/service-orders/${id}`)
}

/** 作品列表 / 下架恢复（E12-08） */
export function fetchPortfolios(params: Query) {
  return http.get<PageResult<AdminPortfolioItem>>('/api/admin/portfolios', params)
}
export function setPortfolioStatus(id: number, payload: { action: 'offline' | 'restore'; reason?: string }) {
  return http.post<{ id: number; status: string }>(`/api/admin/portfolios/${id}/status`, payload)
}

/** 举报处理（E14-04） */
export interface AdminReportItem {
  id: number
  targetType: 'portfolio' | 'artist'
  targetId: number
  targetLabel: string
  targetStatus: string | null
  reporter: { id: number; nickname: string }
  reason: string
  status: 'pending' | 'handled' | 'rejected'
  handleOperator: number | null
  handleResult: string | null
  createdAt: string
}

export function fetchReports(params: Query) {
  return http.get<PageResult<AdminReportItem>>('/api/admin/reports', params)
}

export function handleReport(
  id: number,
  payload: { action: 'dismiss' | 'offline' | 'ban'; note?: string },
) {
  return http.post<{ id: number; status: string; handleResult: string }>(
    `/api/admin/reports/${id}/handle`,
    payload,
  )
}

/** 意见反馈 */
export interface AdminFeedbackItem {
  id: number
  type: string
  typeLabel: string
  content: string
  status: 'pending' | 'handled' | 'ignored'
  handleResult: string | null
  imageCount: number
  user: { id: number; nickname: string; role: string | null; openid: string }
  createdAt: string
  updatedAt: string
}

export interface AdminFeedbackDetail extends AdminFeedbackItem {
  images: { fileId: number; sort: number; url: string | null }[]
}

export function fetchFeedbacks(params: Query) {
  return http.get<PageResult<AdminFeedbackItem>>('/api/admin/feedbacks', params)
}

export function fetchFeedbackDetail(id: number) {
  return http.get<AdminFeedbackDetail>(`/api/admin/feedbacks/${id}`)
}

export function handleFeedback(
  id: number,
  payload: { action: 'handled' | 'ignored'; note?: string },
) {
  return http.post<{ id: number; status: 'handled' | 'ignored'; handleResult: string }>(
    `/api/admin/feedbacks/${id}/handle`,
    payload,
  )
}

/** AI 模型配置 */
export interface AiConfigInfo {
  provider: string
  model: string
  baseURL: string
  apiKeyConfigured: boolean
  apiKeyMask: string | null
  source: 'database' | 'env'
}

export interface AiTestResult {
  ok: boolean
  model: string
  latencyMs: number
  preview: string
}

export type AiProvider = 'deepseek' | 'zhipu' | 'openai' | 'tongyi' | 'claude'

export function fetchAiConfig(provider?: AiProvider) {
  return http.get<AiConfigInfo>('/api/admin/ai/config', provider ? { provider } : undefined)
}

export function updateAiConfig(payload: {
  provider?: AiProvider
  model?: string
  baseURL?: string
  apiKey?: string
}) {
  return http.put<AiConfigInfo>('/api/admin/ai/config', payload)
}

export function testAiConnection(provider?: AiProvider) {
  return http.post<AiTestResult>('/api/admin/ai/test', provider ? { provider } : {})
}

export interface AiPageResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export type AiTemplateProvider = 'deepseek' | 'zhipu'

export interface AiTemplateItem {
  id: number
  code: string
  scene: 'brochure_a4'
  name: string
  version: number
  provider: AiTemplateProvider
  prePrompt: string
  prompt: string
  referenceFileIds: unknown
  enabled: boolean
  createdAt: string
  updatedAt: string
}

export interface AiTemplatePayload {
  code: string
  scene: AiTemplateItem['scene']
  name: string
  provider?: AiTemplateProvider
  prePrompt?: string
  prompt: string
  referenceFileIds: number[]
  enabled?: boolean
}

export interface AiReferenceFile {
  id: number
  scene: string
  mimeType: string
  size: number
  url: string
}

export interface AiGenerationTaskItem {
  id: number
  userId: number
  scene: AiTemplateItem['scene']
  provider: string | null
  model: string | null
  templateVersion: string | null
  idempotencyKey: string
  inputSnapshot: unknown
  status: 'queued' | 'running' | 'succeeded' | 'failed'
  step: string | null
  resultFileIds: unknown
  resultUrls: Array<{ fileId: number; mimeType: string; url: string }>
  aiGenerated: boolean
  tokens: number
  latencyMs: number
  error: string | null
  traceId: string | null
  createdAt: string
  updatedAt: string
  user: { id: number; nickname: string | null }
}

export function fetchAiTemplates(params: Record<string, unknown> = {}) {
  return http.get<AiPageResult<AiTemplateItem>>('/api/admin/ai/templates', params)
}

export function createAiTemplate(payload: AiTemplatePayload) {
  return http.post<AiTemplateItem>('/api/admin/ai/templates', payload)
}

export function updateAiTemplate(id: number, payload: Partial<AiTemplatePayload>) {
  return http.put<AiTemplateItem>(`/api/admin/ai/templates/${id}`, payload)
}

export function setAiTemplateEnabled(id: number, enabled: boolean) {
  return http.post<{ id: number; enabled: boolean }>(
    `/api/admin/ai/templates/${id}/${enabled ? 'enable' : 'disable'}`,
    {},
  )
}

export function deleteAiTemplate(id: number) {
  return http.delete<{ id: number }>(`/api/admin/ai/templates/${id}`)
}

export interface AiTemplateDefaultData {
  scene: AiTemplateItem['scene']
  data: Record<string, unknown>
  updatedAt: string
}

export function fetchAiTemplateDefaultData(scene: AiTemplateItem['scene'] = 'brochure_a4') {
  return http.get<AiTemplateDefaultData>('/api/admin/ai/templates/default-data', { scene })
}

export function updateAiTemplateDefaultData(payload: {
  scene: AiTemplateItem['scene']
  data: Record<string, unknown>
}) {
  return http.put<AiTemplateDefaultData>('/api/admin/ai/templates/default-data', payload)
}

export interface AiTemplateTestResult {
  templateId: number
  templateVersion: string
  pageTitle: string
  warnings: string[]
  model: string
  tokens: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
  }
  latencyMs: number
  pdf: { fileId: number; url: string }
  html: { fileId: number; url: string }
}

export function testAiTemplate(id: number) {
  return http.post<AiTemplateTestResult>(`/api/admin/ai/templates/${id}/test`, {})
}

export function fetchAiReferenceFiles() {
  return http.get<AiReferenceFile[]>('/api/admin/ai/reference-files')
}

export function fetchAiTasks(params: Record<string, unknown> = {}) {
  return http.get<AiPageResult<AiGenerationTaskItem>>('/api/admin/ai/tasks', params)
}

interface UploadSignResult {
  fileId: number
  uploadPath: string
  method: string
  headers?: Record<string, string>
}

/** 后台参考图上传：先签名，再 PUT 二进制；scene 固定为 ai_reference。 */
export async function uploadAiReference(file: File): Promise<number> {
  const sign = await http.post<UploadSignResult>('/api/upload/sign', {
    scene: 'ai_reference',
    fileName: file.name,
    mimeType: file.type,
    size: file.size,
  })
  const baseURL = import.meta.env.VITE_API_BASE || ''
  const response = await fetch(`${baseURL}${sign.uploadPath}`, {
    method: 'PUT',
    body: file,
    headers: sign.headers ?? {},
  })
  if (!response.ok) throw new Error(`上传失败：HTTP ${response.status}`)
  return sign.fileId
}

/** 后台导航菜单：接口下发树形结构，前端只做展示与排序 */
export interface AdminMenu {
  id: number
  parentId: number | null
  code: string
  name: string
  path: string | null
  icon: string | null
  sort: number
  children: AdminMenu[]
}

export function fetchAdminMenus() {
  return http.get<AdminMenu[]>('/api/admin/menus')
}

export function createAdminMenu(payload: {
  name: string
  sort: number
  parentId: number | null
}) {
  return http.post<AdminMenu>('/api/admin/menus', payload)
}

export function updateAdminMenu(
  id: number,
  payload: { name: string; sort: number; parentId: number | null },
) {
  return http.put<AdminMenu>(`/api/admin/menus/${id}`, payload)
}

/** 审核日志（E12-09） */
export function fetchAuditLogs(params: Query) {
  return http.get<PageResult<AuditLogItem>>('/api/admin/audit-logs', params)
}

/** 导出 xlsx：绕开统一响应拦截（响应体是二进制） */
export async function downloadArtistAudits(params: Query) {
  const res = await axios.get('/api/admin/audits/artists/export', {
    baseURL: import.meta.env.VITE_API_BASE || '',
    params,
    responseType: 'blob',
    headers: { Authorization: `Bearer ${getToken()}` },
  })
  const disposition = (res.headers['content-disposition'] as string | undefined) || ''
  const matched = /filename=\"?([^\";]+)\"?/.exec(disposition)
  const filename = matched ? matched[1] : 'artists.xlsx'
  const url = URL.createObjectURL(res.data as Blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export const STATUS_OPTIONS = {
  audit: [
    { value: 'pending', label: '待审核' },
    { value: 'approved', label: '已通过' },
    { value: 'rejected', label: '已驳回' },
    { value: 'disabled', label: '已停用' },
  ],
  demand: [
    { value: 'pending', label: '待响应' },
    { value: 'selected', label: '已选定' },
    { value: 'closed', label: '已关闭' },
  ],
  order: [
    { value: 'pending', label: '待确认' },
    { value: 'confirmed', label: '已确认' },
    { value: 'finished', label: '已完成' },
    { value: 'cancelled', label: '已取消' },
  ],
  portfolio: [
    { value: 'pending', label: '待审核' },
    { value: 'online', label: '在线' },
    { value: 'offline', label: '已下架' },
    { value: 'rejected', label: '已驳回' },
  ],
  report: [
    { value: 'pending', label: '待处理' },
    { value: 'handled', label: '已处理' },
    { value: 'rejected', label: '未成立' },
  ],
  feedback: [
    { value: 'pending', label: '待处理' },
    { value: 'handled', label: '已处理' },
    { value: 'ignored', label: '已忽略' },
  ],
} as const

export const FEEDBACK_TYPE_OPTIONS = [
  { value: 'bug', label: '功能异常' },
  { value: 'account', label: '账号问题' },
  { value: 'order', label: '订单/预约' },
  { value: 'content', label: '化妆师/作品' },
  { value: 'other', label: '其他建议' },
] as const

export const SERVICE_TYPES = [
  { value: 'bridal', label: '新娘跟妆' },
  { value: 'daily', label: '日常妆' },
  { value: 'event', label: '活动妆' },
  { value: 'photo', label: '写真妆' },
] as const
