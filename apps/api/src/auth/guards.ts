import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ADMIN_ONLY, AuthedRequest, IS_PUBLIC, SessionUser } from './decorators';

/** Guard toàn cục: mọi route cần JWT của app, trừ route @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Chưa đăng nhập');

    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; email: string; role: SessionUser['role'] }>(token);
      req.user = { id: payload.sub, email: payload.email, role: payload.role };
    } catch {
      throw new UnauthorizedException('Phiên đăng nhập hết hạn hoặc không hợp lệ');
    }

    if (this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY, targets) && req.user.role !== 'admin') {
      throw new ForbiddenException('Chỉ admin được dùng chức năng này');
    }
    return true;
  }
}

/**
 * Kiểm tra quyền xem dự án (route có :projectId hoặc :id của dự án).
 * Bản demo: mọi tài khoản đăng nhập hợp lệ xem được mọi dự án (ADR 0001).
 * Khi bật phân quyền: tra bảng project_members ở đây, không sửa luồng nơi khác.
 */
@Injectable()
export class ProjectAccessGuard implements CanActivate {
  canActivate(): boolean {
    return true;
  }
}
