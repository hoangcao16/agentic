import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { LoginResponse, Me } from '@arp/contracts';
import { ENV, Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AUTH_ADAPTER, AuthAdapter } from './auth-adapter';

@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_ADAPTER) private readonly adapter: AuthAdapter,
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(credential: unknown): Promise<LoginResponse> {
    const identity = await this.adapter.verify(credential);
    const makeAdmin = this.env.AUTH_MODE === 'dev' && this.env.DEV_ADMIN_EMAILS.includes(identity.email);

    const user = await this.prisma.user.upsert({
      where: { email: identity.email },
      create: {
        email: identity.email,
        name: identity.name,
        authomSubject: identity.subject,
        role: makeAdmin ? 'admin' : 'member',
      },
      update: { name: identity.name, ...(makeAdmin ? { role: 'admin' as const } : {}) },
    });

    await this.prisma.auditLog.create({
      data: { actorId: user.id, action: 'auth.login', payload: { mode: this.env.AUTH_MODE } },
    });

    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, role: user.role });
    return { accessToken, me: toMe(user) };
  }

  async me(userId: string): Promise<Me> {
    return toMe(await this.prisma.user.findUniqueOrThrow({ where: { id: userId } }));
  }
}

function toMe(u: { id: string; email: string; name: string; role: 'admin' | 'member' }): Me {
  return { id: u.id, email: u.email, name: u.name, role: u.role };
}
