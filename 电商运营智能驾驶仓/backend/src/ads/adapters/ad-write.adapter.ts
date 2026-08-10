export type AdWriteActionType = 'create_plan' | 'adjust_budget';

export interface AdCampaignSnapshot {
  id: number | null;
  connectionId: number;
  productId: number | null;
  name: string;
  status: string;
  dailyBudgetCent: number;
  targetRoas: number | null;
  mockRealizedRoas: number | null;
  externalRef: string | null;
}

export interface AdWritePatch {
  actionType: AdWriteActionType;
  snapshot: AdCampaignSnapshot;
}

export interface AdWriteResult {
  adapter: string;
  mode: 'mock_local';
  campaign: AdCampaignSnapshot;
}

export interface AdWriteAdapter {
  readonly name: string;
  applyLocal(patch: AdWritePatch, actorUserId: number): Promise<AdWriteResult>;
  rollbackLocal(
    actionType: AdWriteActionType,
    before: AdCampaignSnapshot | null,
    after: AdCampaignSnapshot,
  ): Promise<AdWriteResult | null>;
}
