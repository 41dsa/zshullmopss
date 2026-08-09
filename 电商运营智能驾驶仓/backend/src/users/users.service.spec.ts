import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { DataSource, Repository } from 'typeorm';
import { SysUser } from './entities/sys-user.entity';
import { UsersService } from './users.service';

describe('UsersService.updateUserRoles', () => {
  const userRepository = {} as Repository<SysUser>;
  const manager = {
    findOne: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    find: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    createQueryBuilder: jest.fn(),
    delete: jest.fn(),
    save: jest.fn(),
    create: jest.fn((_entity: unknown, value: unknown) => value),
  };
  const dataSource = {
    transaction: jest.fn(async (fn: (m: typeof manager) => Promise<unknown>) => fn(manager)),
  };

  let service: UsersService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new UsersService(userRepository, dataSource as unknown as DataSource);
  });

  it('blocks removing the last admin role', async () => {
    manager.findOne.mockResolvedValue({
      id: '1',
      username: 'admin',
      displayName: '管理员',
      status: 1,
      passwordHash: 'x',
      userRoles: [{ role: { roleCode: 'admin' } }],
    });
    manager.find.mockResolvedValue([{ id: '10', roleCode: 'operator' }]);
    manager.createQueryBuilder.mockReturnValue({
      innerJoin: () => ({
        where: () => ({
          getCount: async () => 1,
        }),
      }),
    });

    await expect(service.updateUserRoles(1, ['operator'])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(manager.delete).not.toHaveBeenCalled();
  });
});
