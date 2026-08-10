import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { parseBatchTexts } from '../content/content-batch.util';
import { ContentItem } from '../content/entities/content-item.entity';
import {
  MockPlatformWriteAdapter,
  toSnapshot,
} from '../platform/adapters/mock-write.adapter';
import {
  PlatformWriteActionType,
  PlatformWriteSnapshot,
} from '../platform/adapters/platform-write.adapter';
import { CompetitorSnapshot } from '../platform/entities/competitor-snapshot.entity';
import { ProductOperationLog } from '../platform/entities/product-operation-log.entity';
import { ProductWriteRequest } from '../platform/entities/product-write-request.entity';
import { Product } from '../platform/entities/product.entity';
import { SettingsService } from '../settings/settings.service';
import { AuditLog } from '../task/entities/audit-log.entity';
import {
  applyPricingStrategy,
  isPricingStrategy,
  PricingResolveResult,
  PricingStrategy,
} from './pricing-strategy.util';

export interface ProductWriteRequestView {
  id: number;
  productId: number;
  connectionId: number;
  actionType: string;
  status: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  contentItemId: number | null;
  adapterName: string;
  mode: 'mock_local';
  appliedAt: string | null;
  rolledBackAt: string | null;
  createdBy: number | null;
  createdAt: string;
}

export interface ProductWritePolicyView {
  enabled: boolean;
  allowActions: string[];
  allowConnectionIds: string[] | '*';
  envKillSwitch: boolean;
  canApply: boolean;
  priceFloorCent: number | null;
  priceCeilingCent: number | null;
  note: string;
}

@Injectable()
export class ProductWriteService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(ProductWriteRequest)
    private readonly writeRequestRepository: Repository<ProductWriteRequest>,
    @InjectRepository(ContentItem)
    private readonly contentItemRepository: Repository<ContentItem>,
    @InjectRepository(ProductOperationLog)
    private readonly operationLogRepository: Repository<ProductOperationLog>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    @InjectRepository(CompetitorSnapshot)
    private readonly competitorRepository: Repository<CompetitorSnapshot>,
    private readonly settingsService: SettingsService,
    private readonly writeAdapter: MockPlatformWriteAdapter,
  ) {}

  async getPolicy(): Promise<ProductWritePolicyView> {
    const policy = await this.settingsService.getPlatformWritePolicy();
    return {
      enabled: policy.enabled,
      allowActions: policy.allowActions,
      allowConnectionIds: policy.allowConnectionIds,
      envKillSwitch: policy.envKillSwitch,
      canApply: policy.enabled && !policy.envKillSwitch,
      priceFloorCent: policy.priceFloorCent,
      priceCeilingCent: policy.priceCeilingCent,
      note: '当前为 Mock 本地镜像写，不会调用真实平台发布接口',
    };
  }

  async listByProduct(
    productId: number,
    take = 20,
  ): Promise<{ policy: ProductWritePolicyView; list: ProductWriteRequestView[] }> {
    await this.requireProduct(productId);
    const rows = await this.writeRequestRepository.find({
      where: { productId: String(productId) },
      order: { createdAt: 'DESC' },
      take: Math.min(50, Math.max(1, take)),
    });
    return {
      policy: await this.getPolicy(),
      list: rows.map(toView),
    };
  }

  async createPreview(
    productId: number,
    user: RequestUser,
    body: {
      actionType: PlatformWriteActionType;
      proposedValue?: string;
      contentItemId?: number;
      pricingStrategy?: string;
    },
  ): Promise<ProductWriteRequestView> {
    const product = await this.requireProduct(productId);
    const actionType = body.actionType;
    await this.assertActionAllowed(actionType, product.connectionId, { forApply: false });

    const beforeSnap = toSnapshot(product);
    let afterSnap: PlatformWriteSnapshot;
    let pricingMeta: PricingResolveResult | null = null;

    if (actionType === 'price') {
      pricingMeta = await this.resolvePriceChange(productId, body);
      afterSnap = {
        ...beforeSnap,
        priceCent: pricingMeta.priceCent,
      };
    } else {
      const proposedValue = await this.resolveProposedValue(productId, body);
      afterSnap = projectAfter(beforeSnap, actionType, proposedValue);
    }

    const afterJson = snapshotToJson(afterSnap);
    if (pricingMeta) {
      afterJson.pricing = {
        strategy: pricingMeta.strategy,
        sourcePriceCent: pricingMeta.sourcePriceCent,
        clamped: pricingMeta.clamped,
        floorCent: pricingMeta.floorCent,
        ceilingCent: pricingMeta.ceilingCent,
      };
    }

    const saved = await this.writeRequestRepository.save(
      this.writeRequestRepository.create({
        productId: product.id,
        connectionId: product.connectionId,
        actionType,
        status: 'preview',
        beforeJson: snapshotToJson(beforeSnap),
        afterJson,
        contentItemId: body.contentItemId != null ? String(body.contentItemId) : null,
        adapterName: this.writeAdapter.name,
        createdBy: String(user.id),
      }),
    );

    await this.logOpAndAudit(user, product.id, 'product.write.preview', {
      requestId: saved.id,
      actionType,
      contentItemId: body.contentItemId ?? null,
      pricingStrategy: pricingMeta?.strategy ?? null,
      priceCent: pricingMeta?.priceCent ?? null,
    });

    return toView(saved);
  }

  async apply(
    productId: number,
    requestId: number,
    user: RequestUser,
  ): Promise<ProductWriteRequestView> {
    const product = await this.requireProduct(productId);
    const request = await this.requireRequest(productId, requestId);
    if (request.status !== 'preview') {
      throw new BadRequestException('仅预览状态的写入请求可应用');
    }

    await this.assertActionAllowed(
      request.actionType as PlatformWriteActionType,
      product.connectionId,
      { forApply: true },
    );

    const after = jsonToSnapshot(request.afterJson);
    if (request.actionType === 'price') {
      await this.assertPriceWithinBounds(after.priceCent);
    }
    const value = valueFromAfter(request.actionType as PlatformWriteActionType, after);
    await this.writeAdapter.applyLocal(product.id, {
      actionType: request.actionType as PlatformWriteActionType,
      value,
    });

    request.status = 'applied';
    request.appliedAt = new Date();
    request.updatedAt = new Date();
    const saved = await this.writeRequestRepository.save(request);

    await this.logOpAndAudit(user, product.id, 'product.write.apply', {
      requestId: saved.id,
      actionType: saved.actionType,
      adapter: this.writeAdapter.name,
      mode: 'mock_local',
    });

    return toView(saved);
  }

  async rollback(
    productId: number,
    requestId: number,
    user: RequestUser,
  ): Promise<ProductWriteRequestView> {
    await this.requireProduct(productId);
    const request = await this.requireRequest(productId, requestId);
    if (request.status !== 'applied') {
      throw new BadRequestException('仅已应用的写入请求可回滚');
    }

    const policy = await this.settingsService.getPlatformWritePolicy();
    if (policy.envKillSwitch) {
      throw new ForbiddenException('环境变量已硬熔断平台写入（含回滚）');
    }

    const before = jsonToSnapshot(request.beforeJson);
    await this.writeAdapter.rollbackLocal(String(productId), before);

    request.status = 'rolled_back';
    request.rolledBackAt = new Date();
    request.updatedAt = new Date();
    const saved = await this.writeRequestRepository.save(request);

    await this.logOpAndAudit(user, String(productId), 'product.write.rollback', {
      requestId: saved.id,
      actionType: saved.actionType,
      adapter: this.writeAdapter.name,
      mode: 'mock_local',
    });

    return toView(saved);
  }

  private async resolvePriceChange(
    productId: number,
    body: {
      proposedValue?: string;
      pricingStrategy?: string;
    },
  ): Promise<PricingResolveResult> {
    const strategyRaw = (body.pricingStrategy || 'manual').trim().toLowerCase();
    if (!isPricingStrategy(strategyRaw)) {
      throw new BadRequestException(`不支持的调价策略: ${body.pricingStrategy}`);
    }
    const strategy: PricingStrategy = strategyRaw;
    const policy = await this.settingsService.getPlatformWritePolicy();
    const competitors = await this.competitorRepository.find({
      where: { productId: String(productId) },
      order: { capturedAt: 'DESC' },
      take: 50,
    });
    const competitorPricesCent = competitors
      .map((row) =>
        row.competitorPriceCent == null || row.competitorPriceCent === ''
          ? NaN
          : Number(row.competitorPriceCent),
      )
      .filter((value) => Number.isFinite(value) && value >= 0);

    try {
      return applyPricingStrategy({
        strategy,
        proposedRaw: body.proposedValue,
        competitorPricesCent,
        bounds: {
          floorCent: policy.priceFloorCent,
          ceilingCent: policy.priceCeilingCent,
        },
      });
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : '调价策略计算失败',
      );
    }
  }

  private async assertPriceWithinBounds(priceCent: number | null): Promise<void> {
    if (priceCent == null || !Number.isSafeInteger(priceCent) || priceCent < 0) {
      throw new BadRequestException('预览快照中价格无效');
    }
    const policy = await this.settingsService.getPlatformWritePolicy();
    if (policy.priceFloorCent != null && priceCent < policy.priceFloorCent) {
      throw new ForbiddenException(
        `拟调价低于下限 ${policy.priceFloorCent} 分；请重新预览`,
      );
    }
    if (policy.priceCeilingCent != null && priceCent > policy.priceCeilingCent) {
      throw new ForbiddenException(
        `拟调价高于上限 ${policy.priceCeilingCent} 分；请重新预览`,
      );
    }
  }

  private async resolveProposedValue(
    productId: number,
    body: {
      actionType: PlatformWriteActionType;
      proposedValue?: string;
      contentItemId?: number;
    },
  ): Promise<string> {
    if (body.contentItemId != null) {
      const content = await this.contentItemRepository.findOne({
        where: { id: String(body.contentItemId) },
      });
      if (!content || content.productId !== String(productId)) {
        throw new NotFoundException('关联内容不存在或不属于该商品');
      }
      if (content.adoptionStatus !== 'adopted') {
        throw new BadRequestException('仅可采用状态的内容生成写入预览');
      }
      const expectedType =
        body.actionType === 'title'
          ? 'title'
          : body.actionType === 'detail'
            ? 'description'
            : null;
      if (expectedType && content.contentType !== expectedType) {
        throw new BadRequestException(
          `动作 ${body.actionType} 需关联 content_type=${expectedType} 的内容`,
        );
      }
      if (body.actionType === 'main_image' || body.actionType === 'price') {
        throw new BadRequestException(
          body.actionType === 'price'
            ? '调价不支持内容项，请使用 proposedValue 或定价策略'
            : '主图写入暂不支持内容项，请直接传 proposedValue',
        );
      }
      const texts = parseBatchTexts(content.contentText);
      const text = (texts[0] || content.contentText || '').trim();
      if (!text) throw new BadRequestException('内容文本为空');
      return text.slice(0, body.actionType === 'detail' ? 20000 : 256);
    }

    const proposed = body.proposedValue?.trim();
    if (!proposed) {
      throw new BadRequestException('请提供 proposedValue 或 contentItemId');
    }
    return proposed.slice(0, body.actionType === 'detail' ? 20000 : 1024);
  }

  private async assertActionAllowed(
    actionType: PlatformWriteActionType,
    connectionId: string,
    opts: { forApply: boolean },
  ): Promise<void> {
    const policy = await this.settingsService.getPlatformWritePolicy();
    if (policy.envKillSwitch) {
      throw new ForbiddenException('环境变量 PLATFORM_WRITE_DISABLED 已硬熔断平台写入');
    }
    if (opts.forApply && !policy.enabled) {
      throw new ForbiddenException('平台写入总开关已关闭；请在系统设置开启 platform_write.enabled');
    }
    if (!policy.allowActions.includes(actionType)) {
      throw new ForbiddenException(`动作 ${actionType} 不在白名单 platform_write.allow_actions`);
    }
    if (
      policy.allowConnectionIds !== '*' &&
      !policy.allowConnectionIds.includes(String(connectionId))
    ) {
      throw new ForbiddenException('当前店铺连接不在 platform_write.allow_connection_ids 白名单');
    }
  }

  private async requireProduct(productId: number): Promise<Product> {
    const product = await this.productRepository.findOne({
      where: { id: String(productId) },
    });
    if (!product) throw new NotFoundException('商品不存在');
    return product;
  }

  private async requireRequest(
    productId: number,
    requestId: number,
  ): Promise<ProductWriteRequest> {
    const request = await this.writeRequestRepository.findOne({
      where: { id: String(requestId), productId: String(productId) },
    });
    if (!request) throw new NotFoundException('写入请求不存在');
    return request;
  }

  private async logOpAndAudit(
    user: RequestUser,
    productId: string,
    action: string,
    detail: Record<string, unknown>,
  ): Promise<void> {
    const summary = Object.entries(detail)
      .map(([key, value]) => `${key}=${value}`)
      .join(';')
      .slice(0, 512);
    await this.operationLogRepository.save(
      this.operationLogRepository.create({
        productId: String(productId),
        operatorId: String(user.id),
        actionType: action,
        actionDetail: summary,
        refId: detail.requestId != null ? String(detail.requestId) : null,
      }),
    );
    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(user.id),
        action,
        module: 'product',
        traceId: null,
        inputSummary: summary,
        toolResultSummary: null,
        outputSummary: 'mode=mock_local',
        success: true,
      }),
    );
  }
}

function toView(row: ProductWriteRequest): ProductWriteRequestView {
  return {
    id: Number(row.id),
    productId: Number(row.productId),
    connectionId: Number(row.connectionId),
    actionType: row.actionType,
    status: row.status,
    before: row.beforeJson,
    after: row.afterJson,
    contentItemId: row.contentItemId == null ? null : Number(row.contentItemId),
    adapterName: row.adapterName,
    mode: 'mock_local',
    appliedAt: row.appliedAt ? row.appliedAt.toISOString() : null,
    rolledBackAt: row.rolledBackAt ? row.rolledBackAt.toISOString() : null,
    createdBy: row.createdBy == null ? null : Number(row.createdBy),
    createdAt: row.createdAt.toISOString(),
  };
}

function snapshotToJson(snap: PlatformWriteSnapshot): Record<string, unknown> {
  return {
    productName: snap.productName,
    mainImageUrl: snap.mainImageUrl,
    detailHtml: snap.detailHtml,
    priceCent: snap.priceCent,
    rawJson: snap.rawJson,
  };
}

function jsonToSnapshot(raw: Record<string, unknown>): PlatformWriteSnapshot {
  const priceRaw = raw.priceCent;
  const priceCent =
    priceRaw == null || priceRaw === ''
      ? null
      : Number.isFinite(Number(priceRaw))
        ? Number(priceRaw)
        : null;
  return {
    productName: String(raw.productName ?? ''),
    mainImageUrl: raw.mainImageUrl == null ? null : String(raw.mainImageUrl),
    detailHtml: raw.detailHtml == null ? null : String(raw.detailHtml),
    priceCent,
    rawJson:
      raw.rawJson && typeof raw.rawJson === 'object' && !Array.isArray(raw.rawJson)
        ? (raw.rawJson as Record<string, unknown>)
        : null,
  };
}

function projectAfter(
  before: PlatformWriteSnapshot,
  actionType: PlatformWriteActionType,
  value: string,
): PlatformWriteSnapshot {
  const nextRaw = { ...(before.rawJson ?? {}) } as Record<string, unknown>;
  const platformWrite = {
    ...((nextRaw.platformWrite as Record<string, unknown> | undefined) ?? {}),
  };
  if (actionType === 'title') {
    return { ...before, productName: value.slice(0, 256) };
  }
  if (actionType === 'main_image') {
    platformWrite.mainImageUrl = value.slice(0, 1024);
    nextRaw.platformWrite = platformWrite;
    return {
      ...before,
      mainImageUrl: value.slice(0, 1024),
      rawJson: nextRaw,
    };
  }
  if (actionType === 'price') {
    const cents = Number(value);
    return {
      ...before,
      priceCent: Number.isSafeInteger(cents) ? cents : before.priceCent,
    };
  }
  platformWrite.detailHtml = value.slice(0, 20000);
  nextRaw.platformWrite = platformWrite;
  return {
    ...before,
    detailHtml: value.slice(0, 20000),
    rawJson: nextRaw,
  };
}

function valueFromAfter(
  actionType: PlatformWriteActionType,
  after: PlatformWriteSnapshot,
): string {
  if (actionType === 'title') return after.productName;
  if (actionType === 'main_image') return after.mainImageUrl ?? '';
  if (actionType === 'price') {
    if (after.priceCent == null) throw new BadRequestException('预览快照缺少价格');
    return String(after.priceCent);
  }
  return after.detailHtml ?? '';
}
