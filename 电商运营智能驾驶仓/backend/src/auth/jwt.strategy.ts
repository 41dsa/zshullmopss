import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../users/users.service';
import { JwtPayload } from './auth.service';

export interface RequestUser {
  id: number;
  username: string;
  displayName: string;
  roleCodes: string[];
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
      // 缓解前后端时钟轻微偏差
      jsonWebTokenOptions: {
        clockTolerance: 30,
      },
    });
  }

  async validate(payload: JwtPayload): Promise<RequestUser> {
    const userId = Number(payload.sub);
    if (!Number.isFinite(userId)) {
      throw new UnauthorizedException('无效令牌');
    }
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
