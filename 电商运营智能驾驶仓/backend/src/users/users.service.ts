import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, In, Repository } from 'typeorm';
import { AssignableRoleCode } from './dto/update-user-roles.dto';
import { SysRole } from './entities/sys-role.entity';
import { SysUser } from './entities/sys-user.entity';
import { SysUserRole } from './entities/sys-user-role.entity';

export interface AuthUserView {
  id: number;
  username: string;
  displayName: string;
  roleCodes: string[];
  passwordHash: string;
  status: number;
}

export interface UserListItem {
  id: number;
  username: string;
  displayName: string;
  status: number;
  roleCodes: string[];
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(SysUser)
    private readonly userRepository: Repository<SysUser>,
    private readonly dataSource: DataSource,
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

  async findActiveByIdWithPassword(userId: number): Promise<AuthUserView | null> {
    const user = await this.userRepository.findOne({
      where: { id: String(userId), status: 1 },
      relations: { userRoles: { role: true } },
    });
    return user ? this.toAuthUserView(user) : null;
  }

  async updatePasswordHash(userId: number, passwordHash: string): Promise<void> {
    const result = await this.userRepository.update(
      { id: String(userId), status: 1 },
      { passwordHash, updatedAt: new Date() },
    );
    if (!result.affected) {
      throw new NotFoundException('用户不存在或已停用');
    }
  }

  async listUsers(params: {
    keyword?: string;
    page: number;
    pageSize: number;
  }): Promise<{ list: UserListItem[]; total: number }> {
    const page = Math.max(1, params.page);
    const pageSize = Math.min(100, Math.max(1, params.pageSize));
    const keyword = params.keyword?.trim();

    const where = keyword
      ? [{ username: ILike(`%${keyword}%`) }, { displayName: ILike(`%${keyword}%`) }]
      : {};

    const [users, total] = await this.userRepository.findAndCount({
      where,
      relations: { userRoles: { role: true } },
      order: { id: 'ASC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    return {
      total,
      list: users.map((user) => {
        const view = this.toAuthUserView(user);
        return {
          id: view.id,
          username: view.username,
          displayName: view.displayName,
          status: view.status,
          roleCodes: view.roleCodes,
        };
      }),
    };
  }

  async updateUserRoles(
    userId: number,
    roleCodes: AssignableRoleCode[],
  ): Promise<{ userId: number; roleCodes: string[] }> {
    const uniqueCodes = [...new Set(roleCodes)];
    if (uniqueCodes.length === 0) {
      throw new BadRequestException('至少分配一个角色');
    }

    return this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(SysUser, {
        where: { id: String(userId) },
        relations: { userRoles: { role: true } },
      });
      if (!user) {
        throw new NotFoundException('用户不存在');
      }

      const roles = await manager.find(SysRole, {
        where: { roleCode: In(uniqueCodes) },
      });
      if (roles.length !== uniqueCodes.length) {
        throw new BadRequestException('存在无效角色编码');
      }

      const currentCodes = this.toAuthUserView(user).roleCodes;
      const removingAdmin = currentCodes.includes('admin') && !uniqueCodes.includes('admin');
      if (removingAdmin) {
        const adminCount = await manager
          .createQueryBuilder(SysUserRole, 'ur')
          .innerJoin('ur.role', 'r')
          .where('r.role_code = :code', { code: 'admin' })
          .getCount();
        if (adminCount <= 1) {
          throw new BadRequestException('不能移除最后一个管理员角色');
        }
      }

      await manager.delete(SysUserRole, { userId: String(userId) });
      for (const role of roles) {
        await manager.save(
          manager.create(SysUserRole, {
            userId: String(userId),
            roleId: role.id,
          }),
        );
      }

      return { userId: Number(userId), roleCodes: uniqueCodes };
    });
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
