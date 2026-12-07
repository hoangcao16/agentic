import { describe, expect, it } from 'vitest';
import { normalizeQuestion, planCacheKey } from './question-key';

describe('normalizeQuestion — spec mục "Query engine / 5. Cache", tầng câu hỏi → SqlPlan', () => {
  it('không phân biệt hoa thường', () => {
    expect(normalizeQuestion('Doanh Số 7 NGÀY qua')).toBe(normalizeQuestion('doanh số 7 ngày qua'));
  });

  it('gộp khoảng trắng thừa, tab, xuống dòng', () => {
    expect(normalizeQuestion('  doanh   số\t7 ngày\nqua ')).toBe('doanh số 7 ngày qua');
  });

  it('dấu tiếng Việt dựng sẵn (NFC) và tổ hợp (NFD) cho cùng kết quả', () => {
    const nfc = 'Số người đăng ký mới'.normalize('NFC');
    const nfd = 'Số người đăng ký mới'.normalize('NFD');
    expect(nfc).not.toBe(nfd); // hai chuỗi khác nhau thật
    expect(normalizeQuestion(nfc)).toBe(normalizeQuestion(nfd));
  });

  it('bỏ dấu câu ở cuối', () => {
    expect(normalizeQuestion('Doanh số 7 ngày qua???')).toBe('doanh số 7 ngày qua');
    expect(normalizeQuestion('Doanh số 7 ngày qua.')).toBe('doanh số 7 ngày qua');
    expect(normalizeQuestion('Doanh số 7 ngày qua ?!')).toBe('doanh số 7 ngày qua');
  });

  it('bỏ ký tự vô hình (zero-width, BOM) do copy từ nơi khác', () => {
    expect(normalizeQuestion('doanh​ số﻿ 7 ngày qua')).toBe('doanh số 7 ngày qua');
  });

  it('chuẩn hoá khoảng trắng đặc biệt (non-breaking space)', () => {
    expect(normalizeQuestion('doanh số')).toBe('doanh số');
  });

  it('GIỮ dấu tiếng Việt: khác dấu là khác nghĩa', () => {
    expect(normalizeQuestion('số bàn')).not.toBe(normalizeQuestion('số bán'));
  });

  it('GIỮ con số: 7 ngày khác 30 ngày', () => {
    expect(normalizeQuestion('doanh số 7 ngày qua')).not.toBe(normalizeQuestion('doanh số 30 ngày qua'));
  });

  it('GIỮ dấu câu ở giữa câu (có thể mang nghĩa)', () => {
    expect(normalizeQuestion('kênh app, web')).toBe('kênh app, web');
  });
});

describe('planCacheKey', () => {
  const base = { projectId: 'p1', semanticHash: 'abc', mode: 'quick' as const };

  it('câu hỏi viết khác nhau nhưng cùng nghĩa → cùng khoá', () => {
    expect(planCacheKey({ ...base, question: 'Doanh số 7 ngày qua?' })).toBe(
      planCacheKey({ ...base, question: '  doanh số  7 ngày qua ' }),
    );
  });

  it('khác dự án → khác khoá', () => {
    expect(planCacheKey({ ...base, question: 'x' })).not.toBe(
      planCacheKey({ ...base, projectId: 'p2', question: 'x' }),
    );
  });

  it('semantic đổi phiên bản → khác khoá (cache cũ tự hết hiệu lực)', () => {
    expect(planCacheKey({ ...base, question: 'x' })).not.toBe(
      planCacheKey({ ...base, semanticHash: 'def', question: 'x' }),
    );
  });

  it('phân tích nhanh và phân tích sâu không dùng chung khoá', () => {
    expect(planCacheKey({ ...base, question: 'x' })).not.toBe(
      planCacheKey({ ...base, mode: 'deep', question: 'x' }),
    );
  });

  it('không ghép chuỗi mơ hồ: ("p1", "ab|c") khác ("p1|ab", "c")', () => {
    expect(planCacheKey({ ...base, projectId: 'p1', semanticHash: 'ab|c', question: 'x' })).not.toBe(
      planCacheKey({ ...base, projectId: 'p1|ab', semanticHash: 'c', question: 'x' }),
    );
  });

  it('khoá có tiền tố dễ đọc và độ dài cố định, không chứa nguyên văn câu hỏi', () => {
    const key = planCacheKey({ ...base, question: 'doanh số của khách hàng Nguyễn Văn A' });
    expect(key).toMatch(/^arp:plan:v1:[a-f0-9]{64}$/);
    expect(key).not.toContain('Nguyễn');
  });
});
