import { Injectable, NotImplementedException, UnauthorizedException } from '@nestjs/common';
import { DevLoginRequest } from '@arp/contracts';

/** Danh tính đã được xác thực. authOM chỉ xác thực, không mang quyền. */
export interface VerifiedIdentity {
  subject: string;
  email: string;
  name: string;
}

/**
 * Cổng xác thực. Bản dev đăng nhập bằng email; bản authOM sẽ verify token công ty.
 * VÙNG NHẠY CẢM: mọi thay đổi cần test và người review từng dòng.
 */
export interface AuthAdapter {
  verify(credential: unknown): Promise<VerifiedIdentity>;
}

export const AUTH_ADAPTER = Symbol('AUTH_ADAPTER');

@Injectable()
export class DevAuthAdapter implements AuthAdapter {
  async verify(credential: unknown): Promise<VerifiedIdentity> {
    const parsed = DevLoginRequest.safeParse(credential);
    if (!parsed.success) throw new UnauthorizedException('Email không hợp lệ');
    const email = parsed.data.email.toLowerCase();
    return { subject: `dev:${email}`, email, name: email.split('@')[0] ?? email };
  }
}

/** Chờ thông tin tích hợp authOM: giao thức, endpoint, cách verify token. */
@Injectable()
export class AuthomAuthAdapter implements AuthAdapter {
  async verify(): Promise<VerifiedIdentity> {
    throw new NotImplementedException('Chưa có thông tin tích hợp authOM');
  }
}
