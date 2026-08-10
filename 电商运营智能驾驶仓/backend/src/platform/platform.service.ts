import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { encryptCredential } from '../common/crypto/credential-crypto';
import { UpsertPlatformConnectionDto } from './dto/upsert-platform-connection.dto';
import { PlatformConnection } from './entities/platform-connection.entity';

export interface PlatformConnectionView {
  id: number;
  platformCode: string;
  storeName: string | null;
  connectionStatus: string;
  syncEnabled: boolean;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastErrorMessage: string | null;
  hasCredential: boolean;
}

@Injectable()
export class PlatformService {
  constructor(
    @InjectRepository(PlatformConnection)
    private readonly connectionRepository: Repository<PlatformConnection>,
    private readonly configService: ConfigService,
  ) {}

  async getConnection(): Promise<PlatformConnectionView | null> {
    const connection = await this.findSingleton();
    return connection ? this.toView(connection) : null;
  }

  async upsertConnection(
    dto: UpsertPlatformConnectionDto,
    actorUserId: number,
  ): Promise<PlatformConnectionView> {
    const credential = dto.authCredential?.trim() ?? '';
    const existing = await this.findSingleton();
    const now = new Date();

    if (!credential && !existing?.authCredentialEnc) {
      throw new BadRequestException('授权凭证不能为空');
    }

    const credentialsKey = this.configService.getOrThrow<string>('CREDENTIALS_KEY');
    const enc = credential
      ? encryptCredential(credential, credentialsKey)
      : existing!.authCredentialEnc;

    if (existing) {
      // MVP：全局仅一条连接；切换平台时更新同一行，避免多活
      existing.platformCode = dto.platformCode;
      existing.storeName = dto.storeName?.trim() || existing.storeName;
      existing.authCredentialEnc = enc;
      existing.syncEnabled = dto.syncEnabled;
      existing.connectionStatus = 'connected';
      existing.lastErrorMessage = null;
      existing.updatedAt = now;
      const saved = await this.connectionRepository.save(existing);
      return this.toView(saved);
    }

    const created = this.connectionRepository.create({
      platformCode: dto.platformCode,
      storeName: dto.storeName?.trim() || null,
      storeExternalId: null,
      authCredentialEnc: enc,
      syncEnabled: dto.syncEnabled,
      connectionStatus: 'connected',
      lastSyncAt: null,
      lastSyncStatus: null,
      lastErrorMessage: null,
      createdBy: String(actorUserId),
      createdAt: now,
      updatedAt: now,
    });
    const saved = await this.connectionRepository.save(created);
    return this.toView(saved);
  }

  private async findSingleton(): Promise<PlatformConnection | null> {
    const rows = await this.connectionRepository.find({
      order: { id: 'ASC' },
      take: 1,
    });
    return rows[0] ?? null;
  }

  private toView(connection: PlatformConnection): PlatformConnectionView {
    return {
      id: Number(connection.id),
      platformCode: connection.platformCode,
      storeName: connection.storeName,
      connectionStatus: connection.connectionStatus,
      syncEnabled: connection.syncEnabled,
      lastSyncAt: connection.lastSyncAt ? connection.lastSyncAt.toISOString() : null,
      lastSyncStatus: connection.lastSyncStatus,
      lastErrorMessage: connection.lastErrorMessage,
      hasCredential: Boolean(connection.authCredentialEnc),
    };
  }
}
