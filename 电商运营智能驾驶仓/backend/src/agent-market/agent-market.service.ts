import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { AuditLog } from '../task/entities/audit-log.entity';
import { AgentCatalog } from './entities/agent-catalog.entity';
import { AgentUsageDaily } from './entities/agent-usage-daily.entity';

export interface AgentCatalogView {
  id: number;
  agentCode: string;
  name: string;
  description: string | null;
  tools: string[];
  keywords: string[];
  enabled: boolean;
  quotaDaily: number;
  sortOrder: number;
  todayUsage: number;
  remainingQuota: number | null;
  updatedAt: string;
}

export interface EnabledAgentSpec {
  agentCode: string;
  name: string;
  tools: string[];
  keywords: string[];
}

@Injectable()
export class AgentMarketService {
  constructor(
    @InjectRepository(AgentCatalog)
    private readonly catalogRepository: Repository<AgentCatalog>,
    @InjectRepository(AgentUsageDaily)
    private readonly usageRepository: Repository<AgentUsageDaily>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
  ) {}

  async listCatalog(): Promise<{ list: AgentCatalogView[] }> {
    const rows = await this.catalogRepository.find({
      order: { sortOrder: 'ASC', agentCode: 'ASC' },
    });
    const today = todayDateString();
    const usageRows = await this.usageRepository.find({
      where: { usageDate: today },
    });
    const usageMap = new Map(
      usageRows.map((row) => [row.agentCode, row.callCount]),
    );
    return {
      list: rows.map((row) => toView(row, usageMap.get(row.agentCode) ?? 0)),
    };
  }

  /** Worker / 协作：仅返回已启用且未超日配额的专家 */
  async listEnabledForCollab(): Promise<{ list: EnabledAgentSpec[] }> {
    const { list } = await this.listCatalog();
    return {
      list: list
        .filter((item) => item.enabled)
        .filter(
          (item) =>
            item.quotaDaily <= 0 ||
            item.todayUsage < item.quotaDaily,
        )
        .map((item) => ({
          agentCode: item.agentCode,
          name: item.name,
          tools: item.tools,
          keywords: item.keywords,
        })),
    };
  }

  async updateAgent(
    agentCode: string,
    body: { enabled?: boolean; quotaDaily?: number; sortOrder?: number },
    user: RequestUser,
  ): Promise<AgentCatalogView> {
    const row = await this.catalogRepository.findOne({
      where: { agentCode },
    });
    if (!row) throw new NotFoundException(`Agent 不存在: ${agentCode}`);

    if (body.enabled !== undefined) row.enabled = body.enabled;
    if (body.quotaDaily !== undefined) {
      if (!Number.isFinite(body.quotaDaily) || body.quotaDaily < 0) {
        throw new BadRequestException('quotaDaily 须为 >= 0 的整数；0 表示不限');
      }
      row.quotaDaily = Math.trunc(body.quotaDaily);
    }
    if (body.sortOrder !== undefined) {
      row.sortOrder = Math.trunc(body.sortOrder);
    }
    row.updatedAt = new Date();
    const saved = await this.catalogRepository.save(row);

    await this.auditLogRepository.save(
      this.auditLogRepository.create({
        userId: String(user.id),
        action: 'agent_market.catalog.update',
        module: 'agent_market',
        traceId: null,
        inputSummary: JSON.stringify({
          agentCode,
          enabled: saved.enabled,
          quotaDaily: saved.quotaDaily,
          sortOrder: saved.sortOrder,
        }).slice(0, 512),
        toolResultSummary: null,
        outputSummary: 'success=true',
        success: true,
      }),
    );

    const today = todayDateString();
    const usage = await this.usageRepository.findOne({
      where: { agentCode, usageDate: today },
    });
    return toView(saved, usage?.callCount ?? 0);
  }

  async recordUsage(agentCodes: string[]): Promise<void> {
    const unique = [...new Set(agentCodes.map((c) => c.trim()).filter(Boolean))];
    if (unique.length === 0) return;
    const today = todayDateString();
    for (const code of unique) {
      const existing = await this.usageRepository.findOne({
        where: { agentCode: code, usageDate: today },
      });
      if (existing) {
        existing.callCount += 1;
        existing.updatedAt = new Date();
        await this.usageRepository.save(existing);
      } else {
        await this.usageRepository.save(
          this.usageRepository.create({
            agentCode: code,
            usageDate: today,
            callCount: 1,
          }),
        );
      }
    }
  }
}

function todayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function toView(row: AgentCatalog, todayUsage: number): AgentCatalogView {
  const tools = Array.isArray(row.toolsJson) ? row.toolsJson : [];
  const keywords = Array.isArray(row.keywordsJson) ? row.keywordsJson : [];
  const remaining =
    row.quotaDaily <= 0
      ? null
      : Math.max(0, row.quotaDaily - todayUsage);
  return {
    id: Number(row.id),
    agentCode: row.agentCode,
    name: row.name,
    description: row.description,
    tools: tools.map(String),
    keywords: keywords.map(String),
    enabled: row.enabled,
    quotaDaily: row.quotaDaily,
    sortOrder: row.sortOrder,
    todayUsage,
    remainingQuota: remaining,
    updatedAt: row.updatedAt.toISOString(),
  };
}
