import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { Injectable } from '@nestjs/common';
import { generateObject, generateText, type LanguageModel } from 'ai';
import type { ZodTypeAny, z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { SecretBoxService } from '../common/crypto/secret-box.service';
import type { ModelCaller, ModelCallRequest, ModelCallResult, ResolvedModel } from './model-router';

export interface ProviderCredentials {
  type: ResolvedModel['providerType'];
  apiKey: string;
  baseUrl: string | null;
  name: string;
}

/** Tạo LanguageModel của Vercel AI SDK từ thông tin provider đã giải mã. */
export function buildLanguageModel(p: ProviderCredentials, modelId: string): LanguageModel {
  const baseURL = p.baseUrl ?? undefined;
  switch (p.type) {
    case 'anthropic':
      return createAnthropic({ apiKey: p.apiKey, baseURL })(modelId);
    case 'openai':
      return createOpenAI({ apiKey: p.apiKey, baseURL })(modelId);
    case 'google':
      return createGoogleGenerativeAI({ apiKey: p.apiKey, baseURL })(modelId);
    case 'openai_compatible':
      if (!baseURL) throw new Error('OpenAI-compatible cần baseUrl');
      return createOpenAICompatible({ name: p.name, apiKey: p.apiKey, baseURL })(modelId);
  }
}

@Injectable()
export class AiSdkModelCaller implements ModelCaller {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretBoxService,
  ) {}

  async generateObject<S extends ZodTypeAny>(
    model: ResolvedModel,
    req: ModelCallRequest<S>,
  ): Promise<ModelCallResult<z.infer<S>>> {
    const lm = await this.languageModel(model);
    const result = await generateObject({
      model: lm,
      schema: req.schema,
      system: req.system,
      prompt: req.prompt,
      temperature: 0,
      maxRetries: 0, // ModelRouter tự xử lý fallback
      abortSignal: req.abortSignal,
    });
    return {
      object: result.object as z.infer<S>,
      tokensIn: result.usage.inputTokens ?? 0,
      tokensOut: result.usage.outputTokens ?? 0,
    };
  }

  /** Gọi thử một request rất nhỏ, dùng cho nút "Test connection". */
  async ping(model: ResolvedModel, abortSignal: AbortSignal): Promise<void> {
    await generateText({
      model: await this.languageModel(model),
      prompt: 'Reply with: ok',
      maxOutputTokens: 5,
      temperature: 0,
      maxRetries: 0,
      abortSignal,
    });
  }

  private async languageModel(model: ResolvedModel): Promise<LanguageModel> {
    const provider = await this.prisma.aiProvider.findUniqueOrThrow({ where: { id: model.providerId } });
    return buildLanguageModel(
      {
        type: provider.type,
        apiKey: this.secrets.decrypt(provider.encryptedKey),
        baseUrl: provider.baseUrl,
        name: provider.name,
      },
      model.modelId,
    );
  }
}
