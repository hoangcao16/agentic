import { Body, Controller, Get, Inject, Module, NotFoundException, Post } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import type { LoginResponse, Me } from '@arp/contracts';
import { ENV, Env } from '../config/env';
import { AUTH_ADAPTER, AuthomAuthAdapter, DevAuthAdapter } from './auth-adapter';
import { AuthService } from './auth.service';
import { CurrentUser, Public, SessionUser } from './decorators';
import { AuthGuard, ProjectAccessGuard } from './guards';

@Controller()
class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Chỉ có khi AUTH_MODE=dev. Bản authOM sẽ có route riêng khi có thông tin tích hợp. */
  @Public()
  @Post('auth/dev-login')
  devLogin(@Body() body: unknown): Promise<LoginResponse> {
    if (this.env.AUTH_MODE !== 'dev') throw new NotFoundException();
    return this.auth.login(body);
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser): Promise<Me> {
    return this.auth.me(user.id);
  }
}

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_SECRET,
        signOptions: { expiresIn: env.JWT_TTL_SECONDS },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    ProjectAccessGuard,
    {
      provide: AUTH_ADAPTER,
      inject: [ENV],
      useFactory: (env: Env) => (env.AUTH_MODE === 'dev' ? new DevAuthAdapter() : new AuthomAuthAdapter()),
    },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [ProjectAccessGuard],
})
export class AuthModule {}
