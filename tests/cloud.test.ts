import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAppUrl } from '../src/lib/appUrl';
import { hashPassword, verifyPassword } from '../src/lib/crypto';
import { env } from '../src/lib/env';
import { jDate, jDateTime } from '../src/lib/format';

test('public links accept a public HTTPS origin and normalize a trailing slash', () => {
  assert.equal(normalizeAppUrl(' https://evaluation.example.com/ ', true), 'https://evaluation.example.com');
  assert.equal(normalizeAppUrl('https://ppmp.example.workers.dev', true), 'https://ppmp.example.workers.dev');
});

test('production cannot generate local, insecure, path-based or credential-bearing links', () => {
  for (const value of ['http://example.com', 'https://localhost', 'https://x.localhost',
    'https://127.0.0.1', 'https://0.0.0.0', 'https://[::1]', 'https://example.com/admin',
    'https://user:pass@example.com', 'https://example.com?x=1', 'javascript:alert(1)', '']) {
    assert.equal(normalizeAppUrl(value, true), null, value);
  }
});

test('local development retains HTTP support', () => {
  assert.equal(normalizeAppUrl('http://localhost:3000/', false), 'http://localhost:3000');
});

test('Persian dates use Tehran time across UTC servers and users in other timezones', () => {
  assert.equal(jDate('2026-11-02T21:30:00Z'), '۱۲ آبان ۱۴۰۵');
  assert.equal(jDateTime('2026-11-02T21:30:00Z'), '۱۴۰۵/۰۸/۱۲ — ۰۱:۰۰');
});

test('the cloud requires a public URL while local Docker keeps working over HTTP', () => {
  const previous = { target: process.env.DEPLOYMENT_TARGET, url: process.env.APP_BASE_URL };
  try {
    process.env.APP_BASE_URL = 'http://localhost:3000';
    process.env.DEPLOYMENT_TARGET = 'local';
    assert.equal(env.baseUrl, 'http://localhost:3000');
    process.env.DEPLOYMENT_TARGET = 'cloudflare';
    assert.throws(() => env.baseUrl);
    delete process.env.APP_BASE_URL;
    assert.throws(() => env.baseUrl);
    process.env.APP_BASE_URL = 'https://ppmp.example.com';
    assert.equal(env.baseUrl, 'https://ppmp.example.com');
  } finally {
    if (previous.target === undefined) delete process.env.DEPLOYMENT_TARGET;
    else process.env.DEPLOYMENT_TARGET = previous.target;
    if (previous.url === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = previous.url;
  }
});

test('existing scrypt password format is preserved across the migration', async () => {
  const password = 'Cloud-test-only-42!';
  const hash = await hashPassword(password);
  assert.ok(hash.startsWith('scrypt$'));
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword('wrong-password', hash), false);
  assert.equal(await verifyPassword(password, 'broken-hash'), false);
});
