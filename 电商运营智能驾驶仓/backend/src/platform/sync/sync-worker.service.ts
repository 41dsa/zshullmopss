import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../../redis/redis.constants';
import { PlatformSyncService } from './platform-sync.service';
import {
  PLATFORM_SYNC_GROUP,
  PLATFORM_SYNC_STREAM,
} from './sync-queue.constants';

@Injectable()
export class SyncWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SyncWorkerService.name);
  private readonly consumerName = `sync-worker-${process.pid}`;
  private running = false;
  private loopPromise: Promise<void> | null = null;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly platformSyncService: PlatformSyncService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.running = true;
    try {
      await this.ensureGroup();
      this.loopPromise = this.consumeLoop();
      this.logger.log(
        `sync worker started stream=${PLATFORM_SYNC_STREAM} group=${PLATFORM_SYNC_GROUP}`,
      );
    } catch (error) {
      this.logger.error(
        `sync worker failed to start: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.running = false;
    if (this.loopPromise) {
      await this.loopPromise.catch(() => undefined);
    }
  }

  private async ensureGroup(): Promise<void> {
    await this.ensureRedisReady();
    try {
      await this.redis.xgroup(
        'CREATE',
        PLATFORM_SYNC_STREAM,
        PLATFORM_SYNC_GROUP,
        '0',
        'MKSTREAM',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('BUSYGROUP')) {
        throw error;
      }
    }
  }

  private async consumeLoop(): Promise<void> {
    while (this.running) {
      try {
        await this.ensureRedisReady();
        const result = (await this.redis.xreadgroup(
          'GROUP',
          PLATFORM_SYNC_GROUP,
          this.consumerName,
          'COUNT',
          1,
          'BLOCK',
          2000,
          'STREAMS',
          PLATFORM_SYNC_STREAM,
          '>',
        )) as Array<[string, Array<[string, string[]]>]> | null;

        if (!result) {
          continue;
        }

        for (const [, messages] of result) {
          for (const [messageId, fields] of messages) {
            const jobId = readField(fields, 'jobId');
            if (jobId) {
              await this.platformSyncService.processJob(jobId);
            } else {
              this.logger.warn(`sync message missing jobId: ${messageId}`);
            }
            await this.redis.xack(PLATFORM_SYNC_STREAM, PLATFORM_SYNC_GROUP, messageId);
          }
        }
      } catch (error) {
        if (!this.running) {
          break;
        }
        this.logger.warn(
          `sync worker loop error: ${error instanceof Error ? error.message : String(error)}`,
        );
        await sleep(1000);
      }
    }
  }

  private async ensureRedisReady(): Promise<void> {
    if (this.redis.status === 'ready') {
      return;
    }
    if (this.redis.status === 'connecting') {
      await new Promise<void>((resolve, reject) => {
        this.redis.once('ready', () => resolve());
        this.redis.once('error', (err) => reject(err));
      });
      return;
    }
    await this.redis.connect();
  }
}

function readField(fields: string[], key: string): string | null {
  for (let index = 0; index < fields.length; index += 2) {
    if (fields[index] === key) {
      return fields[index + 1] ?? null;
    }
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
