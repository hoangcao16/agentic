import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import {
  ApplyDefaultRouting,
  CreateAiProvider,
  TaskRouting,
  UpdateAiProvider,
  UpsertAiModel,
  type AiProviderView,
  type ConnectionTestResult,
} from '@arp/contracts';
import { z } from 'zod';
import { AiModule } from '../ai/ai.module';
import { AdminOnly, CurrentUser, SessionUser } from '../auth/decorators';
import { ZodBody } from '../common/zod-body.pipe';
import { AdminAiService } from './admin-ai.service';

const TestRequest = z.object({ modelId: z.string().optional() });

@AdminOnly()
@Controller('admin')
class AdminAiController {
  constructor(private readonly svc: AdminAiService) {}

  @Get('ai-providers')
  listProviders(): Promise<AiProviderView[]> {
    return this.svc.listProviders();
  }

  @Post('ai-providers')
  createProvider(@CurrentUser() u: SessionUser, @Body(new ZodBody(CreateAiProvider)) body: CreateAiProvider) {
    return this.svc.createProvider(u.id, body);
  }

  @Patch('ai-providers/:id')
  updateProvider(
    @CurrentUser() u: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBody(UpdateAiProvider)) body: UpdateAiProvider,
  ) {
    return this.svc.updateProvider(u.id, id, body);
  }

  @Delete('ai-providers/:id')
  @HttpCode(204)
  deleteProvider(@CurrentUser() u: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.deleteProvider(u.id, id);
  }

  @Post('ai-providers/:id/test')
  @HttpCode(200)
  testProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBody(TestRequest)) body: z.infer<typeof TestRequest>,
  ): Promise<ConnectionTestResult> {
    return this.svc.testProvider(id, body.modelId);
  }

  @Get('ai-models')
  listModels() {
    return this.svc.listModels();
  }

  @Post('ai-models')
  upsertModel(@CurrentUser() u: SessionUser, @Body(new ZodBody(UpsertAiModel)) body: UpsertAiModel) {
    return this.svc.upsertModel(u.id, body);
  }

  @Delete('ai-models/:id')
  @HttpCode(204)
  deleteModel(@CurrentUser() u: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.deleteModel(u.id, id);
  }

  @Get('task-routing')
  listRouting() {
    return this.svc.listRouting();
  }

  @Post('task-routing/apply-defaults')
  @HttpCode(200)
  applyDefaults(
    @CurrentUser() u: SessionUser,
    @Body(new ZodBody(ApplyDefaultRouting)) body: ApplyDefaultRouting,
  ) {
    return this.svc.applyDefaultRouting(u.id, body.overwrite);
  }

  @Put('task-routing')
  putRouting(@CurrentUser() u: SessionUser, @Body(new ZodBody(TaskRouting)) body: TaskRouting) {
    return this.svc.putRouting(u.id, body);
  }
}

@Module({
  imports: [AiModule],
  controllers: [AdminAiController],
  providers: [AdminAiService],
})
export class AdminModule {}
