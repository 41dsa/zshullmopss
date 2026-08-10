import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  decryptCredential,
  encryptCredential,
} from '../common/crypto/credential-crypto';
import {
  AI_CONFIG_ALLOWED_KEYS,
  AI_CONFIG_DEFS,
  AI_CONFIG_SECRET_KEYS,
} from './ai-config.constants';
import { UpsertAiConfigDto } from './dto/upsert-ai-config.dto';
import { AiConfig } from './entities/ai-config.entity';

export interface AiConfigListItem {
  configKey: string;
  configValueMasked: string;
  description: string | null;
  hasValue: boolean;
}

export interface AiConfigRuntime {
  mode: string;
  model: string;
  temperature: number;
  baseUrl: string;
  apiKey: string;
  timeoutSeconds: number;
}

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(AiConfig)
    private readonly aiConfigRepository: Repository<AiConfig>,
    private readonly configService: ConfigService,
  ) {}

  async listAiConfig(): Promise<{ list: AiConfigListItem[] }> {
    await this.ensureDefaults();
    const rows = await this.aiConfigRepository.find({ order: { configKey: 'ASC' } });
    const byKey = new Map(rows.map((row) => [row.configKey, row]));

    return {
      list: AI_CONFIG_DEFS.map((def) => {
        const row = byKey.get(def.key);
        const raw = row?.configValue ?? def.defaultValue;
        const isSecret = AI_CONFIG_SECRET_KEYS.has(def.key);
        const plain = isSecret ? this.safeDecrypt(raw) : raw;
        const hasValue = Boolean(plain);
        return {
          configKey: def.key,
          description: row?.description ?? def.description,
          hasValue,
          configValueMasked: isSecret
            ? hasValue
              ? this.maskSecret(plain)
              : ''
            : plain,
        };
      }),
    };
  }

  async getAiRuntime(): Promise<AiConfigRuntime> {
    await this.ensureDefaults();
    const map = await this.loadPlainMap();
    const temperature = Number(map.get('llm.temperature') ?? '0.3');
    const timeoutSeconds = Number(map.get('llm.timeout_seconds') ?? '30');
    return {
      mode: (map.get('llm.mode') || 'http').trim() || 'http',
      model: (map.get('llm.model') || 'deepseek-chat').trim() || 'deepseek-chat',
      temperature: Number.isFinite(temperature) ? temperature : 0.3,
      baseUrl: (map.get('llm.base_url') || '').trim(),
      apiKey: (map.get('llm.api_key') || '').trim(),
      timeoutSeconds: Number.isFinite(timeoutSeconds) ? timeoutSeconds : 30,
    };
  }

  async upsertAiConfig(
    dto: UpsertAiConfigDto,
    actorUserId: number,
  ): Promise<{ success: true }> {
    await this.ensureDefaults();
    const now = new Date();
    const existing = await this.aiConfigRepository.find();
    const byKey = new Map(existing.map((row) => [row.configKey, row]));

    for (const item of dto.items) {
      const key = item.configKey.trim();
      if (!AI_CONFIG_ALLOWED_KEYS.has(key)) {
        throw new BadRequestException(`不支持的配置键: ${key}`);
      }
      const nextValue = this.normalizeValue(key, item.configValue, byKey.get(key));
      const def = AI_CONFIG_DEFS.find((entry) => entry.key === key)!;
      const row = byKey.get(key);
      if (row) {
        row.configValue = nextValue;
        row.description = def.description;
        row.updatedBy = String(actorUserId);
        row.updatedAt = now;
        await this.aiConfigRepository.save(row);
      } else {
        await this.aiConfigRepository.save(
          this.aiConfigRepository.create({
            configKey: key,
            configValue: nextValue,
            description: def.description,
            updatedBy: String(actorUserId),
            updatedAt: now,
          }),
        );
      }
    }

    return { success: true };
  }

  private async ensureDefaults(): Promise<void> {
    const existing = await this.aiConfigRepository.find();
    const existingKeys = new Set(existing.map((row) => row.configKey));
    const now = new Date();
    for (const def of AI_CONFIG_DEFS) {
      if (existingKeys.has(def.key)) continue;
      await this.aiConfigRepository.save(
        this.aiConfigRepository.create({
          configKey: def.key,
          configValue: def.defaultValue,
          description: def.description,
          updatedBy: null,
          updatedAt: now,
        }),
      );
    }
  }

  private async loadPlainMap(): Promise<Map<string, string>> {
    const rows = await this.aiConfigRepository.find();
    const map = new Map<string, string>();
    for (const def of AI_CONFIG_DEFS) {
      map.set(def.key, def.defaultValue);
    }
    for (const row of rows) {
      if (!AI_CONFIG_ALLOWED_KEYS.has(row.configKey)) continue;
      const isSecret = AI_CONFIG_SECRET_KEYS.has(row.configKey);
      map.set(row.configKey, isSecret ? this.safeDecrypt(row.configValue) : row.configValue);
    }
    return map;
  }

  private normalizeValue(
    key: string,
    rawInput: string,
    existing: AiConfig | undefined,
  ): string {
    const trimmed = rawInput.trim();

    if (key === 'llm.mode') {
      const mode = trimmed.toLowerCase();
      if (mode !== 'mock' && mode !== 'http') {
        throw new BadRequestException('llm.mode 仅支持 mock 或 http');
      }
      return mode;
    }

    if (key === 'llm.temperature') {
      const value = Number(trimmed);
      if (!Number.isFinite(value) || value < 0 || value > 2) {
        throw new BadRequestException('llm.temperature 需在 0–2 之间');
      }
      return String(value);
    }

    if (key === 'llm.timeout_seconds') {
      const value = Number(trimmed);
      if (!Number.isFinite(value) || value < 1 || value > 300) {
        throw new BadRequestException('llm.timeout_seconds 需在 1–300 之间');
      }
      return String(Math.round(value));
    }

    if (key === 'llm.model') {
      if (!trimmed) {
        throw new BadRequestException('llm.model 不能为空');
      }
      if (trimmed.length > 128) {
        throw new BadRequestException('llm.model 过长');
      }
      return trimmed;
    }

    if (key === 'llm.base_url') {
      if (trimmed.length > 512) {
        throw new BadRequestException('llm.base_url 过长');
      }
      return trimmed;
    }

    if (key === 'llm.api_key') {
      if (!trimmed) {
        // 留空：沿用已存密钥
        if (existing?.configValue) {
          return existing.configValue;
        }
        return '';
      }
      const credentialsKey = this.configService.getOrThrow<string>('CREDENTIALS_KEY');
      return encryptCredential(trimmed, credentialsKey);
    }

    return trimmed;
  }

  private safeDecrypt(stored: string): string {
    if (!stored) return '';
    try {
      const credentialsKey = this.configService.getOrThrow<string>('CREDENTIALS_KEY');
      return decryptCredential(stored, credentialsKey);
    } catch {
      // 兼容历史明文或损坏密文：按明文返回（密钥类勿写入日志）
      return stored;
    }
  }

  private maskSecret(plain: string): string {
    if (plain.length <= 4) return '****';
    return `${plain.slice(0, 2)}****${plain.slice(-2)}`;
  }
}
