import 'reflect-metadata';
import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { describe, expect, it } from 'vitest';
import { AdminOnly, Public, type AuthedRequest } from './decorators';
import { AuthGuard } from './guards';

/**
 * Spec mục "Bảo mật và phân quyền"; CHECKLIST mục 0.B: route không token → 401, member gọi /admin/* → 403.
 * VÙNG NHẠY CẢM: không sửa test để code qua.
 */

const SECRET = 'test-secret-'.padEnd(48, 'x');
const jwt = new JwtService({ secret: SECRET });
const guard = new AuthGuard(jwt, new Reflector());

class OpenController {
  @Public()
  health(): void {}

  me(): void {}

  @AdminOnly()
  adminAction(): void {}
}

@AdminOnly()
class AdminController {
  listProviders(): void {}
}

function context(handler: () => void, cls: object, authorization?: string) {
  const req = { headers: authorization ? { authorization } : {} } as AuthedRequest;
  const ctx = {
    getHandler: () => handler,
    getClass: () => cls,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { ctx, req };
}

const token = (role: 'admin' | 'member', opts: { expiresIn?: number; secret?: string } = {}) =>
  jwt.sign(
    { sub: '11111111-1111-4111-8111-111111111111', email: `${role}@example.com`, role },
    { expiresIn: opts.expiresIn ?? 3600, secret: opts.secret ?? SECRET },
  );

const proto = OpenController.prototype;

describe('AuthGuard — không có token', () => {
  it('route @Public() cho qua không cần token', async () => {
    const { ctx } = context(proto.health, OpenController);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('route thường không có header Authorization → 401', async () => {
    const { ctx } = context(proto.me, OpenController);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('sai scheme (không phải Bearer) → 401', async () => {
    const { ctx } = context(proto.me, OpenController, `Basic ${token('member')}`);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('"Bearer" mà không có token → 401', async () => {
    const { ctx } = context(proto.me, OpenController, 'Bearer ');
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('AuthGuard — token không hợp lệ', () => {
  it('token ký bằng secret khác → 401', async () => {
    const forged = token('admin', { secret: 'another-secret-'.padEnd(48, 'y') });
    const { ctx } = context(proto.me, OpenController, `Bearer ${forged}`);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('token hết hạn → 401', async () => {
    const expired = token('member', { expiresIn: -10 });
    const { ctx } = context(proto.me, OpenController, `Bearer ${expired}`);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('token bị sửa phần payload (tự nâng role lên admin) → 401', async () => {
    const [header, , signature] = token('member').split('.');
    const payload = Buffer.from(
      JSON.stringify({ sub: '11111111-1111-4111-8111-111111111111', email: 'x@example.com', role: 'admin' }),
    ).toString('base64url');
    const { ctx } = context(proto.adminAction, OpenController, `Bearer ${header}.${payload}.${signature}`);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('token "alg: none" không chữ ký → 401', async () => {
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${enc({ alg: 'none', typ: 'JWT' })}.${enc({ sub: 'x', email: 'x@example.com', role: 'admin' })}.`;
    const { ctx } = context(proto.adminAction, OpenController, `Bearer ${none}`);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('chuỗi rác → 401', async () => {
    const { ctx } = context(proto.me, OpenController, 'Bearer not-a-jwt');
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('AuthGuard — token hợp lệ', () => {
  it('member gọi route thường → qua, req.user lấy từ token', async () => {
    const { ctx, req } = context(proto.me, OpenController, `Bearer ${token('member')}`);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.user).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'member@example.com',
      role: 'member',
    });
  });

  it('member gọi route @AdminOnly() trên method → 403', async () => {
    const { ctx } = context(proto.adminAction, OpenController, `Bearer ${token('member')}`);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('member gọi controller @AdminOnly() (như /admin/*) → 403', async () => {
    const { ctx } = context(AdminController.prototype.listProviders, AdminController, `Bearer ${token('member')}`);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('admin gọi controller @AdminOnly() → qua', async () => {
    const { ctx } = context(AdminController.prototype.listProviders, AdminController, `Bearer ${token('admin')}`);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });
});
