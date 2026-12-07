import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';

export interface SessionUser {
  id: string;
  email: string;
  role: 'admin' | 'member';
}

export type AuthedRequest = Request & { user?: SessionUser };

export const IS_PUBLIC = 'isPublic';
/** Bỏ qua AuthGuard. Chỉ dùng cho login và health. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ADMIN_ONLY = 'adminOnly';
export const AdminOnly = () => SetMetadata(ADMIN_ONLY, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): SessionUser => {
  const user = ctx.switchToHttp().getRequest<AuthedRequest>().user;
  if (!user) throw new Error('CurrentUser dùng trên route không có AuthGuard');
  return user;
});
