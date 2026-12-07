import { Module } from '@nestjs/common';
import { AiSdkModelCaller } from './ai-sdk';
import { ModelRouter } from './model-router';
import { PrismaRoutingSource, PrismaUsageSink } from './prisma-routing';

/** Timeout cho một lời gọi LLM. Hết hạn thì chuyển sang model dự phòng. */
const LLM_TIMEOUT_MS = 20_000;

@Module({
  providers: [
    AiSdkModelCaller,
    PrismaRoutingSource,
    PrismaUsageSink,
    {
      provide: ModelRouter,
      inject: [PrismaRoutingSource, AiSdkModelCaller, PrismaUsageSink],
      useFactory: (routing: PrismaRoutingSource, caller: AiSdkModelCaller, usage: PrismaUsageSink) =>
        new ModelRouter(routing, caller, usage, { timeoutMs: LLM_TIMEOUT_MS }),
    },
  ],
  exports: [ModelRouter, AiSdkModelCaller],
})
export class AiModule {}
