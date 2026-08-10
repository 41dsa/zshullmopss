import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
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

export interface PlatformConnectionOption {
  id: number;
  platformCode: string;
  storeName: string | null;
  connectionStatus: string;
}

@Injectable()
export class PlatformService {
  constructor(
    @InjectRepository(PlatformConnection)
    private readonly connectionRepository: Repository<PlatformConnection>,
    private readonly configService: ConfigService,
  ) {}

  /** 管理端：完整连接列表（含 hasCredential） */
  async listConnections(): Promise<{ list: PlatformConnectionView[] }> {
    const rows = await this.connectionRepository.find({
      order: { id: 'ASC' },
    });
    return { list: rows.map((row) => this.toView(row)) };
  }

  /** 首页筛选：轻量选项（运营角色可读） */
  async listConnectionOptions(): Promise<{ list: PlatformConnectionOption[] }> {
    const rows = await this.connectionRepository.find({
      order: { id: 'ASC' },
    });
    return {
      list: rows.map((row) => ({
        id: Number(row.id),
        platformCode: row.platformCode,
        storeName: row.storeName,
        connectionStatus: row.connectionStatus,
      })),
    };
  }

  /** 兼容旧客户端：返回 id 最小的一条 */
  async getConnection(): Promise<PlatformConnectionView | null> {
    const rows = await this.connectionRepository.find({
      order: { id: 'ASC' },
      take: 1,
    });
    return rows[0] ? this.toView(rows[0]) : null;
  }

  async upsertConnection(
    dto: UpsertPlatformConnectionDto,
    actorUserId: number,
  ): Promise<PlatformConnectionView> {
    const credential = dto.authCredential?.trim() ?? '';
    const existing = await this.connectionRepository.findOne({
      where: { platformCode: dto.platformCode },
    });
    const now = new Date();

    if (!credential && !existing?.authCredentialEnc) {
      throw new BadRequestException('授权凭证不能为空');
    }

    const credentialsKey = this.configService.getOrThrow<string>('CREDENTIALS_KEY');
    const enc = credential
      ? encryptCredential(credential, credentialsKey)
      : existing!.authCredentialEnc;

    if (existing) {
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

  async requireConnection(connectionId: number): Promise<PlatformConnection> {
    const connection = await this.connectionRepository.findOne({
      where: { id: String(connectionId) },
    });
    if (!connection) {
      throw new NotFoundException('平台连接不存在');
    }
    return connection;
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
