import { Injectable, OnModuleInit } from '@nestjs/common';
import { PlatformAdapter } from './platform-adapter';
import { MockPlatformAdapter } from './mock.adapter';

/**
 * 按 platform_code 解析 Adapter；未单独注册的平台回落到 mock（便于本地双平台演示）。
 * 后续真实 Adapter 在此 register 即可，无需改同步调用链。
 */
@Injectable()
export class PlatformAdapterRegistry implements OnModuleInit {
  private readonly adapters = new Map<string, PlatformAdapter>();

  constructor(private readonly mockAdapter: MockPlatformAdapter) {}

  onModuleInit(): void {
    this.register(this.mockAdapter);
    // 平台码别名 → Mock（真对接前差异化数据由 Mock 按 connection.platformCode 写入）
    for (const code of ['douyin', 'pinduoduo', 'xiaohongshu']) {
      this.adapters.set(code, this.mockAdapter);
    }
  }

  register(adapter: PlatformAdapter): void {
    this.adapters.set(adapter.name, adapter);
  }

  resolve(platformCode: string): PlatformAdapter {
    const code = platformCode.trim().toLowerCase();
    return this.adapters.get(code) ?? this.mockAdapter;
  }
}
