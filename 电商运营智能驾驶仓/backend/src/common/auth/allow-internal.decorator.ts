import { SetMetadata } from '@nestjs/common';

/** 允许 Agent Worker 以 x-internal-token 调用（与 JWT 二选一） */
export const ALLOW_INTERNAL_KEY = 'allowInternal';
export const AllowInternal = () => SetMetadata(ALLOW_INTERNAL_KEY, true);
