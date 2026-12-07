import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { keyHint, SecretBox } from './secret-box';

const masterKey = randomBytes(32).toString('base64');

describe('SecretBox', () => {
  it('giải mã ra đúng chuỗi ban đầu', () => {
    const box = new SecretBox(masterKey);
    const secret = 'sk-ant-api03-very-secret-value-1234';
    expect(box.decrypt(box.encrypt(secret))).toBe(secret);
  });

  it('không chứa chuỗi gốc trong bản mã', () => {
    const box = new SecretBox(masterKey);
    expect(box.encrypt('sk-plain-text-key')).not.toContain('plain-text');
  });

  it('mỗi lần mã hoá cho bản mã khác nhau (IV ngẫu nhiên)', () => {
    const box = new SecretBox(masterKey);
    expect(box.encrypt('same')).not.toBe(box.encrypt('same'));
  });

  it('từ chối bản mã bị sửa', () => {
    const box = new SecretBox(masterKey);
    const [v, iv, tag, data = ''] = box.encrypt('secret-value').split(':');
    const flipped = Buffer.from(data, 'base64');
    flipped[0] = (flipped[0] ?? 0) ^ 0xff;
    expect(() => box.decrypt([v, iv, tag, flipped.toString('base64')].join(':'))).toThrow();
  });

  it('từ chối khi dùng sai master key', () => {
    const sealed = new SecretBox(masterKey).encrypt('secret-value');
    const other = new SecretBox(randomBytes(32).toString('base64'));
    expect(() => other.decrypt(sealed)).toThrow();
  });

  it('từ chối master key sai độ dài', () => {
    expect(() => new SecretBox(randomBytes(16).toString('base64'))).toThrow();
  });
});

describe('keyHint', () => {
  it('chỉ giữ 4 ký tự cuối', () => {
    expect(keyHint('sk-ant-api03-abcdefgh')).toBe('sk-…efgh');
    expect(keyHint('AIzaSyXXXXXXXX1234')).toBe('…1234');
  });

  it('không lộ gì với key ngắn', () => {
    expect(keyHint('short')).toBe('…');
  });
});
