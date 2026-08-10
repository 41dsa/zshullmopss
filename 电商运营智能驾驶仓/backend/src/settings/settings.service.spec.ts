import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { decryptCredential } from '../common/crypto/credential-crypto';
import { AiConfig } from './entities/ai-config.entity';
import { SettingsService } from './settings.service';

describe('SettingsService', () => {
  const KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const store: AiConfig[] = [];

  const aiConfigRepository = {
    find: jest.fn(async () => [...store]),
    create: jest.fn((value: Partial<AiConfig>) => value as AiConfig),
    save: jest.fn(async (value: AiConfig) => {
      const index = store.findIndex((row) => row.configKey === value.configKey);
      const saved = {
        ...value,
        id: value.id ?? String(store.length + 1),
      } as AiConfig;
      if (index >= 0) {
        store[index] = saved;
      } else {
        store.push(saved);
      }
      return saved;
    }),
  };

  const configService = {
    getOrThrow: jest.fn().mockReturnValue(KEY),
  };

  let service: SettingsService;

  beforeEach(() => {
    jest.clearAllMocks();
    store.length = 0;
    service = new SettingsService(
      aiConfigRepository as unknown as Repository<AiConfig>,
      configService as unknown as ConfigService,
    );
  });

  it('lists masked api key and never returns plaintext secret', async () => {
    await service.upsertAiConfig(
      {
        items: [
          { configKey: 'llm.model', configValue: 'deepseek-chat' },
          { configKey: 'llm.api_key', configValue: 'sk-secret-abcdef' },
        ],
      },
      1,
    );

    const listed = await service.listAiConfig();
    const apiKeyItem = listed.list.find((item) => item.configKey === 'llm.api_key');
    expect(apiKeyItem?.hasValue).toBe(true);
    expect(apiKeyItem?.configValueMasked).toContain('****');
    expect(JSON.stringify(listed)).not.toContain('sk-secret-abcdef');

    const runtime = await service.getAiRuntime();
    expect(runtime.apiKey).toBe('sk-secret-abcdef');
    expect(runtime.model).toBe('deepseek-chat');
  });

  it('keeps encrypted api key when update omits new key', async () => {
    await service.upsertAiConfig(
      { items: [{ configKey: 'llm.api_key', configValue: 'sk-keep-me' }] },
      1,
    );
    const encBefore = store.find((row) => row.configKey === 'llm.api_key')!.configValue;

    await service.upsertAiConfig(
      {
        items: [
          { configKey: 'llm.temperature', configValue: '0.5' },
          { configKey: 'llm.api_key', configValue: '' },
        ],
      },
      1,
    );

    const encAfter = store.find((row) => row.configKey === 'llm.api_key')!.configValue;
    expect(encAfter).toBe(encBefore);
    expect(decryptCredential(encAfter, KEY)).toBe('sk-keep-me');
    expect((await service.getAiRuntime()).temperature).toBe(0.5);
  });

  it('rejects invalid temperature', async () => {
    await expect(
      service.upsertAiConfig(
        { items: [{ configKey: 'llm.temperature', configValue: '9' }] },
        1,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
