import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(_scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
) => Promise<Buffer>;

const KEYLEN = 64;

/**
 * هش رمز عبور با scrypt (توصیهٔ OWASP) — بدون وابستگی بومی.
 * قالب خروجی: scrypt$<salt-hex>$<hash-hex>
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password.normalize('NFKC'), salt, KEYLEN);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

/** مقایسهٔ امن (ثابت‌زمان) رمز عبور با هش ذخیره‌شده */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [alg, saltHex, hashHex] = stored.split('$');
    if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const actual = await scrypt(password.normalize('NFKC'), salt, expected.length);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** توکن تصادفی امن برای لینک‌های ارزیابی و نشست‌ها */
export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/** هش IP برای نگهداری بدون ذخیرهٔ خود IP */
export function hashIp(ip: string | null | undefined, secret: string): string | null {
  if (!ip) return null;
  return createHash('sha256').update(secret + '|' + ip).digest('hex').slice(0, 32);
}
