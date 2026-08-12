import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { parseExpiresInToSeconds } from './jwt-expires.util';

const BCRYPT_COST_FACTOR = 10;
const MIN_NEW_PASSWORD_LENGTH = 8;

export interface JwtPayload {
  sub: number;
  username: string;
  displayName: string;
  roleCodes: string[];
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(username: string, password: string) {
    const user = await this.usersService.findByUsernameWithRoles(username);
    if (!user || user.status !== 1) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    const passwordMatched = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatched) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      displayName: user.displayName,
      roleCodes: user.roleCodes,
    };
    const expiresInConfig = this.configService.get<string>('JWT_EXPIRES_IN', '7d');
    const expiresIn = parseExpiresInToSeconds(expiresInConfig);
    const accessToken = await this.jwtService.signAsync(payload, {
      // 使用秒数，避免不同 @nestjs/jwt 版本对字符串单位的类型差异
      expiresIn,
    });

    return {
      accessToken,
      expiresIn,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        roleCodes: user.roleCodes,
      },
    };
  }

  async me(userId: number) {
    const user = await this.usersService.findActiveById(userId);
    if (!user) {
      throw new UnauthorizedException('登录已失效');
    }
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      roleCodes: user.roleCodes,
    };
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ success: true }> {
    const trimmedCurrentPassword = currentPassword.trim();
    const trimmedNewPassword = newPassword.trim();
    if (trimmedNewPassword.length < MIN_NEW_PASSWORD_LENGTH) {
      throw new BadRequestException(`新密码至少 ${MIN_NEW_PASSWORD_LENGTH} 位`);
    }
    if (trimmedCurrentPassword === trimmedNewPassword) {
      throw new BadRequestException('新密码不能与当前密码相同');
    }

    const user = await this.usersService.findActiveByIdWithPassword(userId);
    if (!user) {
      throw new UnauthorizedException('登录已失效');
    }

    const currentMatched = await bcrypt.compare(
      trimmedCurrentPassword,
      user.passwordHash,
    );
    if (!currentMatched) {
      throw new BadRequestException('当前密码不正确');
    }

    const passwordHash = await bcrypt.hash(trimmedNewPassword, BCRYPT_COST_FACTOR);
    await this.usersService.updatePasswordHash(userId, passwordHash);
    return { success: true };
  }
}
