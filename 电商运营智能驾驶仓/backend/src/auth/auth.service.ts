import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { parseExpiresInToSeconds } from './jwt-expires.util';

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
}
