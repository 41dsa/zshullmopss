import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { decryptCredential } from '../common/crypto/credential-crypto';
import { PlatformConnection } from './entities/platform-connection.entity';
import { PlatformService } from './platform.service';

describe('PlatformService', () => {
  const KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const connectionRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<PlatformConnection[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<PlatformConnection | null>>(),
    create: jest.fn((value: PlatformConnection) => value),
    save: jest.fn(async (value: PlatformConnection) => ({ ...value, id: value.id ?? '1' })),
  };
  const configService = {
    getOrThrow: jest.fn().mockReturnValue(KEY),
  };

  let service: PlatformService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PlatformService(
      connectionRepository as unknown as Repository<PlatformConnection>,
      configService as unknown as ConfigService,
    );
  });

  it('stores encrypted credential and returns connected view without plaintext', async () => {
    connectionRepository.findOne.mockResolvedValue(null);
    const view = await service.upsertConnection(
      {
        platformCode: 'douyin',
        storeName: '旗舰店',
        authCredential: 'secret-token-abc',
        syncEnabled: true,
      },
      1,
    );

    expect(view.connectionStatus).toBe('connected');
    expect(view.hasCredential).toBe(true);
    expect(JSON.stringify(view)).not.toContain('secret-token-abc');

    const savedArg = connectionRepository.save.mock.calls[0][0] as PlatformConnection;
    expect(savedArg.authCredentialEnc).not.toContain('secret-token-abc');
    expect(decryptCredential(savedArg.authCredentialEnc, KEY)).toBe('secret-token-abc');
  });

  it('upserts by platformCode so a second platform can coexist', async () => {
    connectionRepository.findOne.mockResolvedValue(null);
    await service.upsertConnection(
      {
        platformCode: 'pinduoduo',
        storeName: '拼多多店',
        authCredential: 'pdd-token',
        syncEnabled: true,
      },
      1,
    );
    const savedArg = connectionRepository.save.mock.calls[0][0] as PlatformConnection;
    expect(savedArg.platformCode).toBe('pinduoduo');
    expect(connectionRepository.findOne).toHaveBeenCalledWith({
      where: { platformCode: 'pinduoduo' },
    });
  });

  it('updates sync settings without re-submitting credential when already stored', async () => {
    connectionRepository.findOne.mockResolvedValue({
      id: '1',
      platformCode: 'douyin',
      storeName: '旗舰店',
      authCredentialEnc: 'enc-existing',
      syncEnabled: true,
      connectionStatus: 'connected',
    } as PlatformConnection);

    const view = await service.upsertConnection(
      {
        platformCode: 'douyin',
        storeName: '旗舰店-改',
        syncEnabled: false,
      },
      1,
    );

    expect(view.syncEnabled).toBe(false);
    expect(view.storeName).toBe('旗舰店-改');
    const savedArg = connectionRepository.save.mock.calls[0][0] as PlatformConnection;
    expect(savedArg.authCredentialEnc).toBe('enc-existing');
  });
});
