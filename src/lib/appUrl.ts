/** آدرس لینک‌ها فقط مبدأ وب است؛ مسیر، رمز، پارامتر و localhost تولید پذیرفته نمی‌شود. */
export function normalizeAppUrl(value: string, production = false): string | null {
  try {
    const u = new URL(value.trim());
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    if (u.username || u.password || u.search || u.hash || u.pathname !== '/') return null;
    const host = u.hostname.toLowerCase();
    const local = host === 'localhost' || host.endsWith('.localhost') ||
      host === '0.0.0.0' || host === '[::1]' || /^127\./.test(host);
    if (production && (u.protocol !== 'https:' || local)) return null;
    return u.origin;
  } catch {
    return null;
  }
}
