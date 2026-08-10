/** Redis Stream：平台数据同步任务队列 */
export const PLATFORM_SYNC_STREAM = 'platform:sync';
export const PLATFORM_SYNC_GROUP = 'platform-sync-workers';
/** 首页概览缓存键前缀；同步成功后 DEL，供后续 Dashboard 使用 */
export const DASHBOARD_CACHE_KEY = 'dashboard:overview';
