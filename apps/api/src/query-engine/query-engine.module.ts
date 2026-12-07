import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ModelRouter } from '../ai/model-router';
import { SemanticModule } from '../semantic/semantic.module';
import { SemanticStore } from '../semantic/semantic-store';
import { IntentRouter } from './intent/intent-router';

/**
 * Query engine — spec mục "Query engine". Hiện có intent router (1.E).
 * Thêm dần: SQL generator (2), SQL Guard (1.C), executor (1.D), cache (1.F), luồng hỏi đáp (1.G).
 */
@Module({
  imports: [AiModule, SemanticModule],
  providers: [
    {
      provide: IntentRouter,
      inject: [SemanticStore, ModelRouter],
      useFactory: (semantics: SemanticStore, model: ModelRouter) => new IntentRouter(semantics, model),
    },
  ],
  exports: [IntentRouter],
})
export class QueryEngineModule {}
