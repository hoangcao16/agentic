import { z } from 'zod';
import { ChartSpec } from './chart-spec.js';

export const AskMode = z.enum(['quick', 'deep']);

export const AskRequest = z.object({
  question: z.string().trim().min(3).max(500),
  mode: AskMode.default('quick'),
});
export type AskRequest = z.infer<typeof AskRequest>;

export const AskAccepted = z.object({ questionId: z.string().uuid() });
export type AskAccepted = z.infer<typeof AskAccepted>;

export const QuestionStep = z.enum(['routing', 'generating', 'validating', 'executing', 'done']);

/** Sự kiện gửi qua SSE GET /questions/:id/stream. */
export const QuestionEvent = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('step'), step: QuestionStep }),
  z.object({
    kind: z.literal('clarify'),
    questionToUser: z.string(),
    options: z.array(z.string()),
  }),
  z.object({ kind: z.literal('result'), chart: ChartSpec, summary: z.string().optional() }),
  z.object({
    kind: z.literal('error'),
    /** Thông báo tiếng Việt cho người dùng. */
    message: z.string(),
    code: z.enum(['guard_rejected', 'too_large', 'execution_failed', 'out_of_scope', 'budget', 'internal']),
  }),
]);
export type QuestionEvent = z.infer<typeof QuestionEvent>;

export const ClarifyAnswer = z.object({ answer: z.string().trim().min(1).max(200) });

export const Feedback = z.object({
  rating: z.enum(['up', 'down']),
  note: z.string().max(1000).optional(),
});
export type Feedback = z.infer<typeof Feedback>;
