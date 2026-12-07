import { Controller, Get, Global, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AdminModule } from './admin/admin.module';
import { AiModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { Public } from './auth/decorators';
import { CryptoModule } from './common/crypto/secret-box.service';
import { ENV, loadEnv } from './config/env';
import { DashboardsModule } from './dashboards/dashboards.module';
import { DatasourcesModule } from './datasources/datasources.module';
import { PrismaModule } from './prisma/prisma.service';
import { ProjectsModule } from './projects/projects.module';
import { QueryEngineModule } from './query-engine/query-engine.module';
import { SemanticModule } from './semantic/semantic.module';

@Global()
@Module({ providers: [{ provide: ENV, useFactory: () => loadEnv() }], exports: [ENV] })
class EnvModule {}

@Controller('health')
class HealthController {
  @Public()
  @Get()
  health() {
    return { ok: true };
  }
}

@Module({
  imports: [
    EnvModule,
    LoggerModule.forRoot({
      pinoHttp: {
        transport: process.env.NODE_ENV === 'production' ? undefined : { target: 'pino-pretty' },
        // Không bao giờ log header chứa token hoặc body chứa key.
        redact: ['req.headers.authorization', 'req.body.apiKey', 'req.body.password'],
      },
    }),
    PrismaModule,
    CryptoModule,
    AuthModule,
    AiModule,
    AdminModule,
    ProjectsModule,
    DatasourcesModule,
    SemanticModule,
    QueryEngineModule,
    DashboardsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
