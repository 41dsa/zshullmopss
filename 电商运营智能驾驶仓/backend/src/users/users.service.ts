import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SysUser } from './entities/sys-user.entity';

export interface AuthUserView {
  id: number;
  username: string;
  displayName: string;
  roleCodes: string[];
  passwordHash: string;
  status: number;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(SysUser)
    private readonly userRepository: Repository<SysUser>,
  ) {}

  async findByUsernameWithRoles(username: string): Promise<AuthUserView | null> {
    const user = await this.userRepository.findOne({
      where: { username },
      relations: { userRoles: { role: true } },
    });
    return user ? this.toAuthUserView(user) : null;
  }

  async findActiveById(userId: number): Promise<Omit<AuthUserView, 'passwordHash'> | null> {
    const user = await this.userRepository.findOne({
      where: { id: String(userId), status: 1 },
      relations: { userRoles: { role: true } },
    });
    if (!user) {
      return null;
    }
    const view = this.toAuthUserView(user);
    return {
      id: view.id,
      username: view.username,
      displayName: view.displayName,
      roleCodes: view.roleCodes,
      status: view.status,
    };
  }

  private toAuthUserView(user: SysUser): AuthUserView {
    const roleCodes = (user.userRoles ?? [])
      .map((item) => item.role?.roleCode)
      .filter((code): code is string => Boolean(code));
    return {
      id: Number(user.id),
      username: user.username,
      displayName: user.displayName,
      roleCodes: [...new Set(roleCodes)],
      passwordHash: user.passwordHash,
      status: user.status,
    };
  }
}
