export interface SyncPullStats {
  salesDays: number;
  orderDays: number;
  trafficDays: number;
  products: number;
  productDailyRows: number;
  dataUpdatedAt: string;
  adapter: string;
}

export interface PlatformAdapter {
  readonly name: string;
  /**
   * 只读拉取（或模拟）销售/订单/流量/商品并写入本地表。
   * 禁止任何平台写操作。
   */
  pullAndPersist(connectionId: string, jobType: 'full' | 'incremental'): Promise<SyncPullStats>;
}

export const PLATFORM_ADAPTER = Symbol('PLATFORM_ADAPTER');
