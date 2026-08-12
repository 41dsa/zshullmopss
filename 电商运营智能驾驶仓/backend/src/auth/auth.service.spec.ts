import { BadRequestException, UnauthorizedException } from '@nestjs/common';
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
    findActiveByIdWithPassword: jest.fn<UsersService['findActiveByIdWithPassword']>(),
    updatePasswordHash: jest.fn<UsersService['updatePasswordHash']>(),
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
    usersService.updatePasswordHash.mockResolvedValue(undefined);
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

  it('rejects change-password when current password is wrong', async () => {
    const hash = await bcrypt.hash('Passw0rd!', 10);
    usersService.findActiveByIdWithPassword.mockResolvedValue({
      id: 1,
      username: 'admin',
      displayName: '管理员',
      roleCodes: ['admin'],
      passwordHash: hash,
      status: 1,
    });

    await expect(
      service.changePassword(1, 'wrong-current', 'NewPassw0rd!'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(usersService.updatePasswordHash).not.toHaveBeenCalled();
  });

  it('rejects change-password when new password equals current', async () => {
    await expect(
      service.changePassword(1, 'Passw0rd!', 'Passw0rd!'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(usersService.findActiveByIdWithPassword).not.toHaveBeenCalled();
  });

  it('updates password hash for valid change-password', async () => {
    const hash = await bcrypt.hash('Passw0rd!', 10);
    usersService.findActiveByIdWithPassword.mockResolvedValue({
      id: 1,
      username: 'admin',
      displayName: '管理员',
      roleCodes: ['admin'],
      passwordHash: hash,
      status: 1,
    });

    const result = await service.changePassword(1, 'Passw0rd!', 'NewPassw0rd!');
    expect(result).toEqual({ success: true });
    expect(usersService.updatePasswordHash).toHaveBeenCalledTimes(1);
    const [, nextHash] = usersService.updatePasswordHash.mock.calls[0];
    expect(await bcrypt.compare('NewPassw0rd!', nextHash)).toBe(true);
  });
});
