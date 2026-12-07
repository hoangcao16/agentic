import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGO = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = 'v1';

/**
 * Mã hoá API key và credential DB bằng AES-256-GCM.
 * Định dạng lưu: "v1:<iv base64>:<tag base64>:<ciphertext base64>".
 * Master key nằm trong biến môi trường hoặc KMS, không bao giờ nằm trong DB.
 *
 * VÙNG NHẠY CẢM: mọi thay đổi cần test và người review từng dòng.
 */
export class SecretBox {
  private readonly key: Buffer;

  constructor(masterKeyBase64: string) {
    const key = Buffer.from(masterKeyBase64, 'base64');
    if (key.length !== 32) throw new Error('Master key phải dài đúng 32 byte');
    this.key = key;
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGO, this.key, iv, { authTagLength: TAG_BYTES });
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [VERSION, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join(':');
  }

  decrypt(sealed: string): string {
    const parts = sealed.split(':');
    if (parts.length !== 4 || parts[0] !== VERSION) throw new Error('Dữ liệu mã hoá không đúng định dạng');
    const [, ivB64 = '', tagB64 = '', dataB64 = ''] = parts;
    const decipher = createDecipheriv(ALGO, this.key, Buffer.from(ivB64, 'base64'), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  }
}

/** "sk-ant-abc...wxyz" → "sk-…wxyz". Không bao giờ lộ quá 4 ký tự cuối. */
export function keyHint(secret: string): string {
  const tail = secret.length > 8 ? secret.slice(-4) : '';
  const head = secret.startsWith('sk-') ? 'sk-' : '';
  return `${head}…${tail}`;
}
