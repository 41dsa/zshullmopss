import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ROLES_KEY } from './roles.decorator';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn(),
  };
  let guard: RolesGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new RolesGuard(reflector as unknown as Reflector);
  });

  function contextWithRoles(roleCodes: string[]) {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { roleCodes } }),
      }),
    } as never;
  }

  it('allows when no roles required', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(contextWithRoles(['operator']))).toBe(true);
  });

  it('rejects operator for admin-only endpoint (403)', () => {
    reflector.getAllAndOverride.mockImplementation((key: unknown) =>
      key === ROLES_KEY ? ['admin'] : undefined,
    );
    expect(() => guard.canActivate(contextWithRoles(['operator']))).toThrow(ForbiddenException);
  });

  it('allows multi-role union (ops_lead + operator covers ops_lead)', () => {
    reflector.getAllAndOverride.mockImplementation((key: unknown) =>
      key === ROLES_KEY ? ['ops_lead', 'admin'] : undefined,
    );
    expect(guard.canActivate(contextWithRoles(['ops_lead', 'operator']))).toBe(true);
  });

  it('allows internal auth without user roles', () => {
    reflector.getAllAndOverride.mockImplementation((key: unknown) =>
      key === ROLES_KEY ? ['admin'] : undefined,
    );
    const context = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ internalAuth: true }),
      }),
    } as never;
    expect(guard.canActivate(context)).toBe(true);
  });
});
