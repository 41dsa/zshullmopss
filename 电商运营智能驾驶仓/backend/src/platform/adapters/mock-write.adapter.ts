import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Product } from '../entities/product.entity';
import {
  PlatformWriteAdapter,
  PlatformWritePatch,
  PlatformWriteResult,
  PlatformWriteSnapshot,
} from './platform-write.adapter';

@Injectable()
export class MockPlatformWriteAdapter implements PlatformWriteAdapter {
  readonly name = 'mock_write';

  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
  ) {}

  async applyLocal(
    productId: string,
    patch: PlatformWritePatch,
  ): Promise<PlatformWriteResult> {
    const product = await this.requireProduct(productId);
    const nextRaw = { ...(product.rawJson ?? {}) } as Record<string, unknown>;
    const platformWrite = {
      ...((nextRaw.platformWrite as Record<string, unknown> | undefined) ?? {}),
    };

    if (patch.actionType === 'title') {
      product.productName = patch.value.slice(0, 256);
    } else if (patch.actionType === 'main_image') {
      platformWrite.mainImageUrl = patch.value.slice(0, 1024);
      nextRaw.platformWrite = platformWrite;
      product.rawJson = nextRaw;
    } else if (patch.actionType === 'detail') {
      platformWrite.detailHtml = patch.value.slice(0, 20000);
      nextRaw.platformWrite = platformWrite;
      product.rawJson = nextRaw;
    } else if (patch.actionType === 'price') {
      const cents = Number(patch.value);
      if (!Number.isSafeInteger(cents) || cents < 0) {
        throw new BadRequestException('价格分金额无效');
      }
      product.priceCent = String(cents);
    }

    product.updatedAt = new Date();
    const saved = await this.productRepository.save(product);
    return {
      adapter: this.name,
      mode: 'mock_local',
      snapshot: toSnapshot(saved),
    };
  }

  async rollbackLocal(
    productId: string,
    before: PlatformWriteSnapshot,
  ): Promise<PlatformWriteResult> {
    const product = await this.requireProduct(productId);
    product.productName = before.productName.slice(0, 256);
    product.priceCent =
      before.priceCent == null ? null : String(Math.max(0, Math.trunc(before.priceCent)));
    const nextRaw = { ...(before.rawJson ?? {}) } as Record<string, unknown>;
    const platformWrite = {
      ...((nextRaw.platformWrite as Record<string, unknown> | undefined) ?? {}),
    };
    if (before.mainImageUrl != null) {
      platformWrite.mainImageUrl = before.mainImageUrl;
    } else {
      delete platformWrite.mainImageUrl;
    }
    if (before.detailHtml != null) {
      platformWrite.detailHtml = before.detailHtml;
    } else {
      delete platformWrite.detailHtml;
    }
    if (Object.keys(platformWrite).length > 0) {
      nextRaw.platformWrite = platformWrite;
    } else {
      delete nextRaw.platformWrite;
    }
    product.rawJson = Object.keys(nextRaw).length > 0 ? nextRaw : null;
    product.updatedAt = new Date();
    const saved = await this.productRepository.save(product);
    return {
      adapter: this.name,
      mode: 'mock_local',
      snapshot: toSnapshot(saved),
    };
  }

  private async requireProduct(productId: string): Promise<Product> {
    const product = await this.productRepository.findOne({
      where: { id: String(productId) },
    });
    if (!product) {
      throw new NotFoundException('商品不存在');
    }
    return product;
  }
}

export function toSnapshot(product: Product): PlatformWriteSnapshot {
  const raw =
    product.rawJson && typeof product.rawJson === 'object' && !Array.isArray(product.rawJson)
      ? (product.rawJson as Record<string, unknown>)
      : null;
  const platformWrite =
    raw?.platformWrite && typeof raw.platformWrite === 'object' && !Array.isArray(raw.platformWrite)
      ? (raw.platformWrite as Record<string, unknown>)
      : null;
  const priceRaw = product.priceCent;
  const priceCent =
    priceRaw == null || priceRaw === ''
      ? null
      : Number.isFinite(Number(priceRaw))
        ? Number(priceRaw)
        : null;
  return {
    productName: product.productName,
    mainImageUrl:
      platformWrite?.mainImageUrl != null ? String(platformWrite.mainImageUrl) : null,
    detailHtml: platformWrite?.detailHtml != null ? String(platformWrite.detailHtml) : null,
    priceCent,
    rawJson: raw,
  };
}
