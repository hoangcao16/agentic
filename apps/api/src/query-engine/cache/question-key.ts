import { createHash } from 'node:crypto';

/**
 * Khoá cache tầng 1: câu hỏi → SqlPlan (spec mục "Query engine / 5. Cache").
 * Khoá = dự án + câu hỏi đã chuẩn hoá + phiên bản semantic (+ chế độ hỏi).
 *
 * Chuẩn hoá BẢO THỦ: chỉ bỏ khác biệt không mang nghĩa (hoa thường, khoảng trắng, dạng Unicode,
 * dấu câu cuối câu). Không bỏ dấu tiếng Việt, không đổi số, không thay từ đồng nghĩa:
 * trúng cache nhầm câu khác nghĩa thì ra số sai, tệ hơn nhiều so với trượt cache.
 */

const INVISIBLE = /[​-‍⁠﻿]/g;
const UNICODE_SPACE = /[\s  -   　]+/g;
const TRAILING_PUNCT = /[\s?!.。…;:]+$/u;

export function normalizeQuestion(question: string): string {
  return question
    .normalize('NFC') // gộp dấu tổ hợp (NFD) thành ký tự dựng sẵn
    .replace(INVISIBLE, '')
    .replace(UNICODE_SPACE, ' ')
    .toLocaleLowerCase('vi')
    .trim()
    .replace(TRAILING_PUNCT, '');
}

export interface PlanCacheKeyInput {
  projectId: string;
  /** yaml_hash của phiên bản semantic đang dùng: đổi semantic là khoá đổi, cache cũ tự hết hiệu lực. */
  semanticHash: string;
  mode: 'quick' | 'deep';
  question: string;
}

/** Tăng khi đổi cách chuẩn hoá hoặc cấu trúc SqlPlan, để không đọc nhầm cache cũ. */
const KEY_VERSION = 'v1';

export function planCacheKey(input: PlanCacheKeyInput): string {
  // JSON mảng để không thể ghép mơ hồ giữa các phần ("p1"+"ab|c" vs "p1|ab"+"c").
  const material = JSON.stringify([
    input.projectId,
    input.semanticHash,
    input.mode,
    normalizeQuestion(input.question),
  ]);
  // Băm để khoá có độ dài cố định và không lưu nguyên văn câu hỏi trong tên khoá Redis.
  const digest = createHash('sha256').update(material).digest('hex');
  return `arp:plan:${KEY_VERSION}:${digest}`;
}
