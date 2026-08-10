export type RoleCode = 'operator' | 'ops_lead' | 'boss' | 'admin'

export type PageId =
  | 'dashboard'
  | 'ai-assistant'
  | 'data-center'
  | 'product-center'
  | 'ads-center'
  | 'content-center'
  | 'task-center'
  | 'settings'

export interface AuthUser {
  id: number
  username: string
  displayName: string
  roleCodes: RoleCode[]
}

export interface ApiEnvelope<T> {
  code: number
  message: string
  data: T
}
