/** 平台写适配器：与只读 PlatformAdapter 隔离，禁止经读同步路径写入。 */
export type PlatformWriteActionType = 'title' | 'main_image' | 'detail' | 'price';

export interface PlatformWritePatch {
  actionType: PlatformWriteActionType;
  /** 标题 → product_name；主图/详情 → raw_json.platformWrite；价格 → price_cent（分，字符串整数） */
  value: string;
}

export interface PlatformWriteSnapshot {
  productName: string;
  mainImageUrl: string | null;
  detailHtml: string | null;
  priceCent: number | null;
  rawJson: Record<string, unknown> | null;
}

export interface PlatformWriteResult {
  adapter: string;
  mode: 'mock_local';
  snapshot: PlatformWriteSnapshot;
}

export interface PlatformWriteAdapter {
  readonly name: string;
  /**
   * 将变更应用到本地商品镜像（MVP Mock）。
   * 不得发起真实平台 HTTP 写请求。
   */
  applyLocal(
    productId: string,
    patch: PlatformWritePatch,
  ): Promise<PlatformWriteResult>;

  /** 按 before 快照回滚本地镜像 */
  rollbackLocal(
    productId: string,
    before: PlatformWriteSnapshot,
  ): Promise<PlatformWriteResult>;
}

export const PLATFORM_WRITE_ADAPTER = Symbol('PLATFORM_WRITE_ADAPTER');
