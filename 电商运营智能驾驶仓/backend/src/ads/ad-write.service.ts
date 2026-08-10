import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { PlatformConnection } from '../platform/entities/platform-connection.entity';
import { Product } from '../platform/entities/product.entity';
import { SettingsService } from '../settings/settings.service';
import { AuditLog } from '../task/entities/audit-log.entity';
import {
  AdCampaignSnapshot,
  AdWriteActionType,
} from './adapters/ad-write.adapter';
import {
  MockAdWriteAdapter,
  toCampaignSnapshot,
} from './adapters/mock-ad-write.adapter';
import { AdCampaign } from './entities/ad-campaign.entity';
import { AdWriteRequest } from './entities/ad-write-request.entity';

export interface AdWritePolicyView {
  enabled: boolean;
  allowActions: string[];
  allowConnectionIds: string[] | '*';
  maxDailyBudgetCent: number | null;
  minTargetRoas: number | null;
  envKillSwitch: boolean;
  canApply: boolean;
  note: string;
}

export interface AdCampaignView {
  id: number;
  connectionId: number;
  productId: number | null;
  name: string;
  status: string;
  dailyBudgetCent: number;
  targetRoas: number | null;
  mockRealizedRoas: number | null;
  externalRef: string | null;
  mode: 'mock_local';
  createdAt: string;
  updatedAt: string;
}

export interface AdWriteRequestView {
  id: number;
  campaignId: number | null;
  connectionId: number;
  productId: number | null;
  actionType: string;
  status: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  adapterName: string;
  mode: 'mock_local';
  appliedAt: string | null;
  rolledBackAt: string | null;
  createdBy: number | null;
  createdAt: string;
}

@Injectable()
export class AdWriteService {
  constructor(
    @InjectRepository(AdCampaign)
    private readonly campaignRepository: Repository<AdCampaign>,
    @InjectRepository(AdWriteRequest)
    private readonly writeRequestRepository: Repository<AdWriteRequest>,
    @InjectRepository(PlatformConnection)
    private readonly connectionRepository: Repository<PlatformConnection>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    private readonly settingsService: SettingsService,
    private readonly writeAdapter: MockAdWriteAdapter,
  ) {}

  async getPolicy(): Promise<AdWritePolicyView> {
    const policy = await this.settingsService.getAdWritePolicy();
    return {
      enabled: policy.enabled,
      allowActions: policy.allowActions,
      allowConnectionIds: policy.allowConnectionIds,
      maxDailyBudgetCent: policy.maxDailyBudgetCent,
      minTargetRoas: policy.minTargetRoas,
      envKillSwitch: policy.envKillSwitch,
      canApply: policy.enabled && !policy.envKillSwitch,
      note: '当前为 Mock 本地投放镜像，不会调用真实广告平台接口',
    };
  }

  async listCampaigns(take = 50): Promise<{
    policy: AdWritePolicyView;
    list: AdCampaignView[];
  }> {
    const rows = await this.campaignRepository.find({
      order: { createdAt: 'DESC' },
      take: Math.min(100, Math.max(1, take)),
    });
    return {
      policy: await this.getPolicy(),
      list: rows.map(toCampaignView),
    };
  }

  async listWrites(take = 30): Promise<{
    policy: AdWritePolicyView;
    list: AdWriteRequestView[];
  }> {
    const rows = await this.writeRequestRepository.find({
      order: { createdAt: 'DESC' },
      take: Math.min(50, Math.max(1, take)),
    });
    return {
      policy: await this.getPolicy(),
      list: rows.map(toWriteView),
    };
  }

  async createPreview(
    user: RequestUser,
    body: {
      actionType: AdWriteActionType;
      connectionId: number;
      productId?: number;
      campaignId?: number;
      name?: string;
      dailyBudgetCent: number;
      targetRoas?: number;
    },
  ): Promise<AdWriteRequestView> {
    await this.assertActionAllowed(body.actionType, body.connectionId, {
      forApply: false,
    });
    await this.requireConnection(body.connectionId);
    if (body.productId != null) {
      await this.requireProduct(body.productId);
    }

    const policy = await this.settingsService.getAdWritePolicy();
    this.assertBudgetAndRoas(body.dailyBudgetCent, body.targetRoas, policy);

    let before: AdCampaignSnapshot | null = null;
    let after: AdCampaignSnapshot;

    if (body.actionType === 'create_plan') {
      const name = body.name?.trim();
      if (!name) throw new BadRequestException('创建计划需提供名称');
      after = {
        id: null,
        connectionId: body.connectionId,
        productId: body.productId ?? null,
        name,
        status: 'active',
        dailyBudgetCent: Math.trunc(body.dailyBudgetCent),
        targetRoas: body.targetRoas ?? null,
        mockRealizedRoas: null,
        externalRef: null,
      };
    } else {
      if (body.campaignId == null) {
        throw new BadRequestException('调整预算需指定 campaignId');
      }
      const campaign = await this.requireCampaign(body.campaignId);
      if (Number(campaign.connectionId) !== body.connectionId) {
        throw new BadRequestException('connectionId 与广告计划不匹配');
      }
      before = toCampaignSnapshot(campaign);
      after = {
        ...before,
        dailyBudgetCent: Math.trunc(body.dailyBudgetCent),
        targetRoas:
          body.targetRoas !== undefined ? body.targetRoas : before.targetRoas,
      };
    }

    const saved = await this.writeRequestRepository.save(
      this.writeRequestRepository.create({
        campaignId:
          body.actionType === 'adjust_budget' && body.campaignId != null
            ? String(body.campaignId)
            : null,
        connectionId: String(body.connectionId),
        productId:
          body.productId != null
            ? String(body.productId)
            : before?.productId != null
              ? String(before.productId)
              : null,
        actionType: body.actionType,
        status: 'preview',
        beforeJson: before ? snapshotToJson(before) : {},
        afterJson: snapshotToJson(after),
        adapterName: this.writeAdapter.name,
        createdBy: String(user.id),
      }),
    );

    await this.audit(user, 'ad.write.preview', {
      requestId: saved.id,
      actionType: body.actionType,
      dailyBudgetCent: body.dailyBudgetCent,
      targetRoas: body.targetRoas ?? null,
    });

    return toWriteView(saved);
  }

  async apply(requestId: number, user: RequestUser): Promise<AdWriteRequestView> {
    const request = await this.requireRequest(requestId);
    if (request.status !== 'preview') {
      throw new BadRequestException('仅预览状态的投放请求可应用');
    }

    await this.assertActionAllowed(
      request.actionType as AdWriteActionType,
      Number(request.connectionId),
      { forApply: true },
    );

    const after = jsonToSnapshot(request.afterJson);
    const policy = await this.settingsService.getAdWritePolicy();
    this.assertBudgetAndRoas(after.dailyBudgetCent, after.targetRoas, policy);

    const result = await this.writeAdapter.applyLocal(
      {
        actionType: request.actionType as AdWriteActionType,
        snapshot: after,
      },
      user.id,
    );

    request.status = 'applied';
    request.campaignId = String(result.campaign.id);
    request.afterJson = snapshotToJson(result.campaign);
    request.appliedAt = new Date();
    request.updatedAt = new Date();
    const saved = await this.writeRequestRepository.save(request);

    await this.audit(user, 'ad.write.apply', {
      requestId: saved.id,
      actionType: saved.actionType,
      campaignId: result.campaign.id,
      adapter: this.writeAdapter.name,
      mode: 'mock_local',
      mockRealizedRoas: result.campaign.mockRealizedRoas,
    });

    return toWriteView(saved);
  }

  async rollback(
    requestId: number,
    user: RequestUser,
  ): Promise<AdWriteRequestView> {
    const request = await this.requireRequest(requestId);
    if (request.status !== 'applied') {
      throw new BadRequestException('仅已应用的投放请求可回滚');
    }

    const policy = await this.settingsService.getAdWritePolicy();
    if (policy.envKillSwitch) {
      throw new ForbiddenException('环境变量已硬熔断广告写入（含回滚）');
    }

    const before =
      Object.keys(request.beforeJson || {}).length > 0
        ? jsonToSnapshot(request.beforeJson)
        : null;
    const after = jsonToSnapshot(request.afterJson);
    await this.writeAdapter.rollbackLocal(
      request.actionType as AdWriteActionType,
      before,
      after,
    );

    request.status = 'rolled_back';
    request.rolledBackAt = new Date();
    request.updatedAt = new Date();
    const saved = await this.writeRequestRepository.save(request);

    await this.audit(user, 'ad.write.rollback', {
      requestId: saved.id,
      actionType: saved.actionType,
      campaignId: saved.campaignId,
      adapter: this.writeAdapter.name,
      mode: 'mock_local',
    });

    return toWriteView(saved);
  }

  private assertBudgetAndRoas(
    dailyBudgetCent: number,
    targetRoas: number | null | undefined,
    policy: {
      maxDailyBudgetCent: number | null;
      minTargetRoas: number | null;
    },
  ): void {
    if (!Number.isSafeInteger(dailyBudgetCent) || dailyBudgetCent < 0) {
      throw new BadRequestException('日预算须为非负整数（分）');
    }
    if (
      policy.maxDailyBudgetCent != null &&
      dailyBudgetCent > policy.maxDailyBudgetCent
    ) {
      throw new ForbiddenException(
        `日预算超过上限 ${policy.maxDailyBudgetCent} 分`,
      );
    }
    if (targetRoas != null) {
      if (!Number.isFinite(targetRoas) || targetRoas < 0) {
        throw new BadRequestException('目标 ROAS 无效');
      }
      if (policy.minTargetRoas != null && targetRoas < policy.minTargetRoas) {
        throw new ForbiddenException(
          `目标 ROAS 低于下限 ${policy.minTargetRoas}`,
        );
      }
    }
  }

  private async assertActionAllowed(
    actionType: AdWriteActionType,
    connectionId: number,
    opts: { forApply: boolean },
  ): Promise<void> {
    const policy = await this.settingsService.getAdWritePolicy();
    if (policy.envKillSwitch) {
      throw new ForbiddenException(
        '环境变量 AD_WRITE_DISABLED / PLATFORM_WRITE_DISABLED 已硬熔断广告写入',
      );
    }
    if (opts.forApply && !policy.enabled) {
      throw new ForbiddenException(
        '广告写入总开关已关闭；请在系统设置开启 ad_write.enabled',
      );
    }
    if (!policy.allowActions.includes(actionType)) {
      throw new ForbiddenException(
        `动作 ${actionType} 不在白名单 ad_write.allow_actions`,
      );
    }
    if (
      policy.allowConnectionIds !== '*' &&
      !policy.allowConnectionIds.includes(String(connectionId))
    ) {
      throw new ForbiddenException(
        '当前店铺连接不在 ad_write.allow_connection_ids 白名单',
      );
    }
  }

  private async requireConnection(connectionId: number): Promise<void> {
    const row = await this.connectionRepository.findOne({
      where: { id: String(connectionId) },
    });
    if (!row) throw new NotFoundException('平台连接不存在');
  }

  private async requireProduct(productId: number): Promise<void> {
    const row = await this.productRepository.findOne({
      where: { id: String(productId) },
    });
    if (!row) throw new NotFoundException('商品不存在');
  }

  private async requireCampaign(campaignId: number): Promise<AdCampaign> {
    const row = await this.campaignRepository.findOne({
      where: { id: String(campaignId) },
    });
    if (!row) throw new NotFoundException('广告计划不存在');
    return row;
  }

  private async requireRequest(requestId: number): Promise<AdWriteRequest> {
    const row = await this.writeRequestRepository.findOne({
      where: { id: String(requestId) },
    });
    if (!row) throw new NotFoundException('投放写入请求不存在');
    return row;
  }

  private async audit(
    user: RequestUser,
    action: string,
    detail: Record<string, unknown>,
  ): Promise<void> {
    const summary = Object.entries(detail)
      .map(([key, value]) => `${key}=${value}`)
      .join(';')
      .slice(0, 512);
    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(user.id),
        action,
        module: 'ads',
        traceId: null,
        inputSummary: summary,
        toolResultSummary: null,
        outputSummary: 'mode=mock_local',
        success: true,
      }),
    );
  }
}

function toCampaignView(row: AdCampaign): AdCampaignView {
  const snap = toCampaignSnapshot(row);
  return {
    id: snap.id!,
    connectionId: snap.connectionId,
    productId: snap.productId,
    name: snap.name,
    status: snap.status,
    dailyBudgetCent: snap.dailyBudgetCent,
    targetRoas: snap.targetRoas,
    mockRealizedRoas: snap.mockRealizedRoas,
    externalRef: snap.externalRef,
    mode: 'mock_local',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toWriteView(row: AdWriteRequest): AdWriteRequestView {
  return {
    id: Number(row.id),
    campaignId: row.campaignId == null ? null : Number(row.campaignId),
    connectionId: Number(row.connectionId),
    productId: row.productId == null ? null : Number(row.productId),
    actionType: row.actionType,
    status: row.status,
    before: row.beforeJson,
    after: row.afterJson,
    adapterName: row.adapterName,
    mode: 'mock_local',
    appliedAt: row.appliedAt ? row.appliedAt.toISOString() : null,
    rolledBackAt: row.rolledBackAt ? row.rolledBackAt.toISOString() : null,
    createdBy: row.createdBy == null ? null : Number(row.createdBy),
    createdAt: row.createdAt.toISOString(),
  };
}

function snapshotToJson(snap: AdCampaignSnapshot): Record<string, unknown> {
  return {
    id: snap.id,
    connectionId: snap.connectionId,
    productId: snap.productId,
    name: snap.name,
    status: snap.status,
    dailyBudgetCent: snap.dailyBudgetCent,
    targetRoas: snap.targetRoas,
    mockRealizedRoas: snap.mockRealizedRoas,
    externalRef: snap.externalRef,
  };
}

function jsonToSnapshot(raw: Record<string, unknown>): AdCampaignSnapshot {
  return {
    id: raw.id == null || raw.id === '' ? null : Number(raw.id),
    connectionId: Number(raw.connectionId),
    productId: raw.productId == null || raw.productId === '' ? null : Number(raw.productId),
    name: String(raw.name ?? ''),
    status: String(raw.status ?? 'draft'),
    dailyBudgetCent: Number(raw.dailyBudgetCent ?? 0),
    targetRoas:
      raw.targetRoas == null || raw.targetRoas === ''
        ? null
        : Number(raw.targetRoas),
    mockRealizedRoas:
      raw.mockRealizedRoas == null || raw.mockRealizedRoas === ''
        ? null
        : Number(raw.mockRealizedRoas),
    externalRef: raw.externalRef == null ? null : String(raw.externalRef),
  };
}
