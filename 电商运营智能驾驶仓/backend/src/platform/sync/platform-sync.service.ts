import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type Redis from 'ioredis';
import { Repository } from 'typeorm';
import { REDIS_CLIENT } from '../../redis/redis.constants';
import { PlatformAdapterRegistry } from '../adapters/platform-adapter.registry';
import { PlatformConnection } from '../entities/platform-connection.entity';
import { PlatformSyncJob } from '../entities/platform-sync-job.entity';
import { SiteNotification } from '../entities/site-notification.entity';
import { DASHBOARD_CACHE_KEY, PLATFORM_SYNC_STREAM } from './sync-queue.constants';

export interface SyncJobView {
  jobId: number;
  status: string;
  jobType?: string;
  title?: string;
  connectionId?: number;
  platformCode?: string | null;
  storeName?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  errorMessage?: string | null;
  stats?: Record<string, unknown> | null;
}

@Injectable()
export class PlatformSyncService {
  private readonly logger = new Logger(PlatformSyncService.name);

  constructor(
    @InjectRepository(PlatformConnection)
    private readonly connectionRepository: Repository<PlatformConnection>,
    @InjectRepository(PlatformSyncJob)
    private readonly jobRepository: Repository<PlatformSyncJob>,
    @InjectRepository(SiteNotification)
    private readonly notificationRepository: Repository<SiteNotification>,
    private readonly adapterRegistry: PlatformAdapterRegistry,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly configService: ConfigService,
  ) {}

  async triggerSync(
    jobType: 'full' | 'incremental',
    connectionId?: number,
  ): Promise<{ jobId: number; status: 'pending'; connectionId: number }> {
    const connection = await this.resolveConnectionForSync(connectionId);
    if (connection.connectionStatus !== 'connected') {
      throw new BadRequestException('平台未连接，无法同步');
    }
    if (!connection.syncEnabled) {
      throw new BadRequestException('同步已关闭，请先启用同步');
    }

    const job = await this.jobRepository.save(
      this.jobRepository.create({
        connectionId: connection.id,
        jobType,
        status: 'pending',
        startedAt: null,
        finishedAt: null,
        statsJson: null,
        errorMessage: null,
      }),
    );

    await this.ensureRedisReady();
    await this.redis.xadd(PLATFORM_SYNC_STREAM, '*', 'jobId', String(job.id));

    return {
      jobId: Number(job.id),
      status: 'pending',
      connectionId: Number(connection.id),
    };
  }

  async getJob(jobId: number): Promise<SyncJobView> {
    const job = await this.jobRepository.findOne({ where: { id: String(jobId) } });
    if (!job) {
      throw new NotFoundException('同步任务不存在');
    }
    const connection = await this.connectionRepository.findOne({
      where: { id: job.connectionId },
    });
    return this.toJobView(job, connection);
  }

  private toJobView(
    job: PlatformSyncJob,
    connection: PlatformConnection | null,
  ): SyncJobView {
    const platformCode = connection?.platformCode ?? null;
    const storeName = connection?.storeName ?? null;
    return {
      jobId: Number(job.id),
      status: job.status,
      jobType: job.jobType,
      title: buildSyncJobTitle(job.jobType, platformCode, storeName),
      connectionId: Number(job.connectionId),
      platformCode,
      storeName,
      startedAt: job.startedAt ? job.startedAt.toISOString() : null,
      finishedAt: job.finishedAt ? job.finishedAt.toISOString() : null,
      errorMessage: job.errorMessage,
      stats: job.statsJson,
    };
  }

  async processJob(jobId: string): Promise<void> {
    const job = await this.jobRepository.findOne({ where: { id: jobId } });
    if (!job) {
      this.logger.warn(`sync job missing: ${jobId}`);
      return;
    }
    if (job.status === 'success' || job.status === 'failed') {
      return;
    }

    const startedAt = new Date();
    job.status = 'running';
    job.startedAt = startedAt;
    job.errorMessage = null;
    await this.jobRepository.save(job);

    const connection = await this.connectionRepository.findOne({
      where: { id: job.connectionId },
    });
    if (!connection) {
      await this.failJob(job, '平台连接不存在', null);
      return;
    }

    try {
      if (this.configService.get<string>('PLATFORM_SYNC_FORCE_FAIL') === '1') {
        throw new Error('forced sync failure for observability test');
      }

      const jobType = job.jobType === 'incremental' ? 'incremental' : 'full';
      const adapter = this.adapterRegistry.resolve(connection.platformCode);
      const stats = await adapter.pullAndPersist(connection.id, jobType);
      const finishedAt = new Date();

      job.status = 'success';
      job.finishedAt = finishedAt;
      job.statsJson = { ...stats, platformCode: connection.platformCode };
      job.errorMessage = null;
      await this.jobRepository.save(job);

      connection.lastSyncAt = finishedAt;
      connection.lastSyncStatus = 'success';
      connection.lastErrorMessage = null;
      connection.updatedAt = finishedAt;
      await this.connectionRepository.save(connection);

      await this.invalidateDashboardCache();
    } catch (error) {
      const message =
        error instanceof Error ? error.message.slice(0, 512) : '同步失败';
      await this.failJob(job, message, connection);
    }
  }

  private async resolveConnectionForSync(
    connectionId?: number,
  ): Promise<PlatformConnection> {
    if (connectionId != null) {
      const connection = await this.connectionRepository.findOne({
        where: { id: String(connectionId) },
      });
      if (!connection) {
        throw new NotFoundException('平台连接不存在');
      }
      return connection;
    }

    const rows = await this.connectionRepository.find({
      order: { id: 'ASC' },
    });
    if (rows.length === 0) {
      throw new BadRequestException('请先配置平台连接');
    }
    if (rows.length > 1) {
      throw new BadRequestException('存在多个平台连接，请指定 connectionId');
    }
    return rows[0];
  }

  private async failJob(
    job: PlatformSyncJob,
    message: string,
    connection: PlatformConnection | null,
  ): Promise<void> {
    const finishedAt = new Date();
    job.status = 'failed';
    job.finishedAt = finishedAt;
    job.errorMessage = message;
    await this.jobRepository.save(job);

    if (connection) {
      connection.lastSyncAt = finishedAt;
      connection.lastSyncStatus = 'failed';
      connection.lastErrorMessage = message;
      connection.updatedAt = finishedAt;
      await this.connectionRepository.save(connection);
      await this.notifyAdminsSyncFailed(job, message);
    }

    this.logger.error(`sync job ${job.id} failed: ${message}`);
  }

  private async notifyAdminsSyncFailed(job: PlatformSyncJob, message: string): Promise<void> {
    const adminRows: Array<{ user_id: string }> = await this.notificationRepository.manager.query(
      `SELECT DISTINCT ur.user_id
       FROM sys_user_role ur
       INNER JOIN sys_role r ON r.id = ur.role_id
       WHERE r.role_code = 'admin'`,
    );

    if (adminRows.length === 0) {
      return;
    }

    const title = '平台数据同步失败';
    const content = `任务 #${job.id} 失败：${message}`.slice(0, 512);
    await this.notificationRepository.save(
      adminRows.map((row) =>
        this.notificationRepository.create({
          userId: String(row.user_id),
          title,
          content,
          notifyType: 'sync_failed',
          refType: 'platform_sync_job',
          refId: job.id,
          isRead: false,
        }),
      ),
    );
  }

  private async invalidateDashboardCache(): Promise<void> {
    try {
      await this.ensureRedisReady();
      const keys = await this.redis.keys(`${DASHBOARD_CACHE_KEY}*`);
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
    } catch (error) {
      this.logger.warn(
        `dashboard cache invalidate skipped: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async ensureRedisReady(): Promise<void> {
    if (this.redis.status === 'ready' || this.redis.status === 'connecting') {
      if (this.redis.status === 'connecting') {
        await new Promise<void>((resolve, reject) => {
          this.redis.once('ready', () => resolve());
          this.redis.once('error', (err) => reject(err));
        });
      }
      return;
    }
    await this.redis.connect();
  }
}

const PLATFORM_TITLE_LABELS: Record<string, string> = {
  douyin: '抖音',
  pinduoduo: '拼多多',
  xiaohongshu: '小红书',
};

function buildSyncJobTitle(
  jobType: string,
  platformCode: string | null,
  storeName: string | null,
): string {
  const platform =
    platformCode && PLATFORM_TITLE_LABELS[platformCode]
      ? PLATFORM_TITLE_LABELS[platformCode]
      : platformCode || '平台';
  const store = storeName?.trim() ? `「${storeName.trim()}」` : '';
  const typeLabel = jobType === 'incremental' ? '增量同步' : '全量同步';
  return `${platform}${store}${typeLabel}`;
}
