import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { PlatformAdapter } from '../adapters/platform-adapter';
import { PlatformAdapterRegistry } from '../adapters/platform-adapter.registry';
import { PlatformConnection } from '../entities/platform-connection.entity';
import { PlatformSyncJob } from '../entities/platform-sync-job.entity';
import { SiteNotification } from '../entities/site-notification.entity';
import { PlatformSyncService } from './platform-sync.service';

describe('PlatformSyncService', () => {
  const connectionRepository = {
    find: jest.fn<(...args: unknown[]) => Promise<PlatformConnection[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<PlatformConnection | null>>(),
    save: jest.fn(async (value: PlatformConnection) => value),
  };
  const jobRepository = {
    create: jest.fn((value: PlatformSyncJob) => value),
    save: jest.fn(async (value: PlatformSyncJob) => ({
      ...value,
      id: value.id ?? '9',
    })),
    findOne: jest.fn<(...args: unknown[]) => Promise<PlatformSyncJob | null>>(),
  };
  const notificationRepository = {
    manager: {
      query: jest.fn<(...args: unknown[]) => Promise<Array<{ user_id: string }>>>(),
    },
    create: jest.fn((value: SiteNotification) => value),
    save: jest.fn(async (value: SiteNotification | SiteNotification[]) => value),
  };
  const platformAdapter: PlatformAdapter = {
    name: 'mock',
    pullAndPersist: jest.fn(async () => ({
      salesDays: 7,
      orderDays: 7,
      trafficDays: 7,
      products: 3,
      productDailyRows: 21,
      dataUpdatedAt: '2026-08-10T01:00:00.000Z',
      adapter: 'mock',
    })),
  };
  const adapterRegistry = {
    resolve: jest.fn(() => platformAdapter),
  };
  const redis = {
    status: 'ready',
    connect: jest.fn(async () => undefined),
    xadd: jest.fn(async () => '1-0'),
    keys: jest.fn(async () => ['dashboard:overview:all', 'dashboard:overview:dod:all']),
    del: jest.fn(async () => 1),
  };
  const configService = {
    get: jest.fn().mockReturnValue('0'),
  };

  let service: PlatformSyncService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PlatformSyncService(
      connectionRepository as unknown as Repository<PlatformConnection>,
      jobRepository as unknown as Repository<PlatformSyncJob>,
      notificationRepository as unknown as Repository<SiteNotification>,
      adapterRegistry as unknown as PlatformAdapterRegistry,
      redis as never,
      configService as unknown as ConfigService,
    );
  });

  it('creates pending job and enqueues redis stream message', async () => {
    connectionRepository.find.mockResolvedValue([
      {
        id: '1',
        connectionStatus: 'connected',
        syncEnabled: true,
      } as PlatformConnection,
    ]);

    const result = await service.triggerSync('full');
    expect(result).toEqual({ jobId: 9, status: 'pending', connectionId: 1 });
    expect(redis.xadd).toHaveBeenCalled();
    expect(jobRepository.save).toHaveBeenCalled();
  });

  it('requires connectionId when multiple connections exist', async () => {
    connectionRepository.find.mockResolvedValue([
      { id: '1', connectionStatus: 'connected', syncEnabled: true } as PlatformConnection,
      { id: '2', connectionStatus: 'connected', syncEnabled: true } as PlatformConnection,
    ]);
    await expect(service.triggerSync('full')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects when sync disabled', async () => {
    connectionRepository.find.mockResolvedValue([
      {
        id: '1',
        connectionStatus: 'connected',
        syncEnabled: false,
      } as PlatformConnection,
    ]);
    await expect(service.triggerSync('incremental')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('marks job failed and writes sync_failed notification', async () => {
    configService.get.mockReturnValue('1');
    const job = {
      id: '3',
      connectionId: '1',
      jobType: 'full',
      status: 'pending',
      startedAt: null,
      finishedAt: null,
      statsJson: null,
      errorMessage: null,
    } as PlatformSyncJob;
    const connection = {
      id: '1',
      platformCode: 'douyin',
      lastSyncAt: null,
      lastSyncStatus: null,
      lastErrorMessage: null,
      updatedAt: new Date(),
    } as PlatformConnection;

    jobRepository.findOne.mockResolvedValue(job);
    connectionRepository.findOne.mockResolvedValue(connection);
    notificationRepository.manager.query.mockResolvedValue([{ user_id: '1' }]);

    await service.processJob('3');

    expect(job.status).toBe('failed');
    expect(connection.lastSyncStatus).toBe('failed');
    expect(notificationRepository.save).toHaveBeenCalled();
    const saved = notificationRepository.save.mock.calls[0][0] as SiteNotification[];
    expect(saved[0].notifyType).toBe('sync_failed');
  });

  it('marks job success and invalidates dashboard cache', async () => {
    configService.get.mockReturnValue('0');
    const job = {
      id: '4',
      connectionId: '1',
      jobType: 'full',
      status: 'pending',
      startedAt: null,
      finishedAt: null,
      statsJson: null,
      errorMessage: null,
    } as PlatformSyncJob;
    const connection = {
      id: '1',
      platformCode: 'douyin',
      lastSyncAt: null,
      lastSyncStatus: null,
      lastErrorMessage: null,
      updatedAt: new Date(),
    } as PlatformConnection;

    jobRepository.findOne.mockResolvedValue(job);
    connectionRepository.findOne.mockResolvedValue(connection);

    await service.processJob('4');

    expect(job.status).toBe('success');
    expect(connection.lastSyncStatus).toBe('success');
    expect(adapterRegistry.resolve).toHaveBeenCalledWith('douyin');
    expect(platformAdapter.pullAndPersist).toHaveBeenCalledWith('1', 'full');
    expect(redis.keys).toHaveBeenCalled();
    expect(redis.del).toHaveBeenCalled();
  });
});
