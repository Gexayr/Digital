import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

// Small quota so the test stays fast: 1 MB, 5 files.
process.env.USER_MAX_MB = '1';
process.env.USER_MAX_FILES = '5';
const { openDb } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');

let server, base, dataDir, cookie = '';
before(async () => {
  dataDir = mkdtempSync(path.join(os.tmpdir(), 'vq-'));
  const app = createApp({ db: openDb(':memory:'), clientDist: null, dataDir, filesDir: path.join(dataDir, 'files') });
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function call(method, p, body) {
  const isForm = body instanceof FormData;
  const r = await fetch(base + '/api' + p, {
    method, headers: { ...(body && !isForm ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
  return { status: r.status, body: await r.json() };
}
const PRODUCT = { title: 'Quota Prints', category: 'Digital Art', price: 10, description: 'Twelve risograph style posters in print-ready resolution.', format: '.png', license: 'Commercial' };
const png = async () => new Blob([await sharp({ create: { width: 300, height: 400, channels: 3, background: '#c83' } }).png().toBuffer()], { type: 'image/png' });
const images = async (n) => { const f = new FormData(); for (let i = 0; i < n; i++) f.append('images', await png(), `i${i}.png`); return f; };
const file = (bytes) => { const f = new FormData(); f.append('file', new Blob([Buffer.alloc(bytes, 1)]), 'pack.zip'); return f; };

test('creator storage is capped at the file count and total size', async () => {
  await call('POST', '/auth/register', { name: 'Quota Q', email: 'q@test.dev', password: 'quota-pass-1' });
  await call('PUT', '/studio/profile', { creatorName: 'Quota Studio' });
  const a = (await call('POST', '/studio/products', PRODUCT)).body.id;
  const b = (await call('POST', '/studio/products', { ...PRODUCT, title: 'Quota Prints Two' })).body.id;

  // 3 images + 1 file = 4 files.
  assert.equal((await call('POST', `/studio/products/${a}/images`, await images(3))).status, 200);
  const up = await call('POST', `/studio/products/${a}/file`, file(400_000));
  assert.equal(up.status, 200);
  assert.deepEqual([up.body.storage.files, up.body.storage.maxFiles], [4, 5]);

  // 2 more images would make 6 files.
  const tooMany = await call('POST', `/studio/products/${b}/images`, await images(2));
  assert.equal(tooMany.status, 400);
  assert.equal(tooMany.body.code, 'quota');
  // A file bigger than what is left of 1 MB is refused, and no temp file is left behind.
  const tooBig = await call('POST', `/studio/products/${b}/file`, file(900_000));
  assert.equal(tooBig.status, 400);
  assert.match(tooBig.body.error, /doesn't fit/);
  assert.deepEqual(readdirSync(path.join(dataDir, 'tmp')), []);
  // Replacing an existing file frees its space first.
  assert.equal((await call('POST', `/studio/products/${a}/file`, file(700_000))).status, 200);
  // The 5th file fits; after that nothing more.
  assert.equal((await call('POST', `/studio/products/${b}/images`, await images(1))).status, 200);
  assert.equal((await call('POST', `/studio/products/${b}/file`, file(1000))).body.code, 'quota');

  // Deleting images frees quota.
  const s = await call('GET', '/studio');
  assert.equal(s.body.storage.files, 5);
  const keep = (await call('GET', `/studio/products/${a}`)).body.images.slice(0, 1);
  assert.equal((await call('PUT', `/studio/products/${a}/images`, { images: keep })).body.storage.files, 3);
  assert.equal((await call('POST', `/studio/products/${b}/file`, file(1000))).status, 200);
});
