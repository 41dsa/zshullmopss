import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const usersService = {
    findByUsernameWithRoles: jest.fn<UsersService['findByUsernameWithRoles']>(),
    findActiveById: jest.fn<UsersService['findActiveById']>(),
  };
  const jwtService = {
    signAsync: jest.fn<JwtService['signAsync']>().mockResolvedValue('signed-token'),
  };
  const configService = {
    get: jest.fn<ConfigService['get']>().mockReturnValue('7d'),
  };

  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(
      usersService as unknown as UsersService,
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
    );
  });

  it('rejects wrong password', async () => {
    const hash = await bcrypt.hash('Passw0rd!', 10);
    usersService.findByUsernameWithRoles.mockResolvedValue({
      id: 1,
      username: 'admin',
      displayName: '管理员',
      roleCodes: ['admin'],
      passwordHash: hash,
      status: 1,
    });

    await expect(service.login('admin', 'wrong-password')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });

  it('issues token for valid credentials', async () => {
    const hash = await bcrypt.hash('Passw0rd!', 10);
    usersService.findByUsernameWithRoles.mockResolvedValue({
      id: 1,
      username: 'admin',
      displayName: '管理员',
      roleCodes: ['admin'],
      passwordHash: hash,
      status: 1,
    });

    const result = await service.login('admin', 'Passw0rd!');
    expect(result.accessToken).toBe('signed-token');
    expect(result.expiresIn).toBe(604800);
    expect(result.user.roleCodes).toEqual(['admin']);
  });
});
