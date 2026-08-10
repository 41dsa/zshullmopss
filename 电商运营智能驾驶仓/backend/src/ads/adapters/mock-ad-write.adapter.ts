import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AdCampaign } from '../entities/ad-campaign.entity';
import {
  AdCampaignSnapshot,
  AdWriteAdapter,
  AdWriteActionType,
  AdWritePatch,
  AdWriteResult,
} from './ad-write.adapter';

@Injectable()
export class MockAdWriteAdapter implements AdWriteAdapter {
  readonly name = 'mock_ad_write';

  constructor(
    @InjectRepository(AdCampaign)
    private readonly campaignRepository: Repository<AdCampaign>,
  ) {}

  async applyLocal(patch: AdWritePatch, actorUserId: number): Promise<AdWriteResult> {
    if (patch.actionType === 'create_plan') {
      const snap = patch.snapshot;
      const mockRoas =
        snap.targetRoas == null
          ? null
          : Math.round(Math.max(0.1, snap.targetRoas * 0.92) * 100) / 100;
      const saved = await this.campaignRepository.save(
        this.campaignRepository.create({
          connectionId: String(snap.connectionId),
          productId: snap.productId == null ? null : String(snap.productId),
          name: snap.name.slice(0, 128),
          status: 'active',
          dailyBudgetCent: String(Math.max(0, Math.trunc(snap.dailyBudgetCent))),
          targetRoas: snap.targetRoas == null ? null : String(snap.targetRoas),
          mockRealizedRoas: mockRoas == null ? null : String(mockRoas),
          externalRef: `mock_ad_${Date.now()}`,
          rawJson: { mode: 'mock_local', createdVia: 'ad.write' },
          createdBy: String(actorUserId),
        }),
      );
      return {
        adapter: this.name,
        mode: 'mock_local',
        campaign: toCampaignSnapshot(saved),
      };
    }

    if (patch.snapshot.id == null) {
      throw new BadRequestException('调整预算需指定广告计划');
    }
    const campaign = await this.requireCampaign(patch.snapshot.id);
    campaign.dailyBudgetCent = String(
      Math.max(0, Math.trunc(patch.snapshot.dailyBudgetCent)),
    );
    if (patch.snapshot.targetRoas != null) {
      campaign.targetRoas = String(patch.snapshot.targetRoas);
      campaign.mockRealizedRoas = String(
        Math.round(Math.max(0.1, patch.snapshot.targetRoas * 0.92) * 100) / 100,
      );
    }
    campaign.updatedAt = new Date();
    const saved = await this.campaignRepository.save(campaign);
    return {
      adapter: this.name,
      mode: 'mock_local',
      campaign: toCampaignSnapshot(saved),
    };
  }

  async rollbackLocal(
    actionType: AdWriteActionType,
    before: AdCampaignSnapshot | null,
    after: AdCampaignSnapshot,
  ): Promise<AdWriteResult | null> {
    if (actionType === 'create_plan') {
      if (after.id == null) return null;
      const campaign = await this.campaignRepository.findOne({
        where: { id: String(after.id) },
      });
      if (!campaign) return null;
      campaign.status = 'archived';
      campaign.updatedAt = new Date();
      const saved = await this.campaignRepository.save(campaign);
      return {
        adapter: this.name,
        mode: 'mock_local',
        campaign: toCampaignSnapshot(saved),
      };
    }

    if (!before || before.id == null) {
      throw new BadRequestException('回滚缺少调整前快照');
    }
    const campaign = await this.requireCampaign(before.id);
    campaign.dailyBudgetCent = String(Math.max(0, Math.trunc(before.dailyBudgetCent)));
    campaign.targetRoas = before.targetRoas == null ? null : String(before.targetRoas);
    campaign.mockRealizedRoas =
      before.mockRealizedRoas == null ? null : String(before.mockRealizedRoas);
    campaign.status = before.status;
    campaign.updatedAt = new Date();
    const saved = await this.campaignRepository.save(campaign);
    return {
      adapter: this.name,
      mode: 'mock_local',
      campaign: toCampaignSnapshot(saved),
    };
  }

  private async requireCampaign(campaignId: number): Promise<AdCampaign> {
    const campaign = await this.campaignRepository.findOne({
      where: { id: String(campaignId) },
    });
    if (!campaign) throw new NotFoundException('广告计划不存在');
    return campaign;
  }
}

export function toCampaignSnapshot(row: AdCampaign): AdCampaignSnapshot {
  return {
    id: Number(row.id),
    connectionId: Number(row.connectionId),
    productId: row.productId == null ? null : Number(row.productId),
    name: row.name,
    status: row.status,
    dailyBudgetCent: Number(row.dailyBudgetCent || 0),
    targetRoas: row.targetRoas == null || row.targetRoas === '' ? null : Number(row.targetRoas),
    mockRealizedRoas:
      row.mockRealizedRoas == null || row.mockRealizedRoas === ''
        ? null
        : Number(row.mockRealizedRoas),
    externalRef: row.externalRef,
  };
}
