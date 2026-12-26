import test from 'node:test';
import assert from 'node:assert/strict';
import { TtlCache } from '../src/cache.js';

test('entries expire after their ttl', () => {
  let time = 1000;
  const cache = new TtlCache({ now: () => time });
  cache.set('a', 1, 100);
  assert.equal(cache.get('a'), 1);
  time = 1099;
  assert.equal(cache.get('a'), 1);
  time = 1100;
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.size, 0);
});

test('getOrLoad de-duplicates concurrent loaders and caches falsy values', async () => {
  const cache = new TtlCache();
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const loader = async () => {
    calls += 1;
    await gate;
    return null;
  };

  const first = cache.getOrLoad('k', 1000, loader);
  const second = cache.getOrLoad('k', 1000, loader);
  release();

  const [a, b] = await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.equal(a, null);
  assert.equal(b, null);

  const third = await cache.getOrLoad('k', 1000, loader);
  assert.equal(calls, 1);
  assert.equal(third, null);
});

test('failed loaders are not cached', async () => {
  const cache = new TtlCache();
  let calls = 0;
  const loader = async () => {
    calls += 1;
    if (calls === 1) throw new Error('boom');
    return 'ok';
  };

  await assert.rejects(() => cache.getOrLoad('k', 1000, loader), /boom/);
  assert.equal(await cache.getOrLoad('k', 1000, loader), 'ok');
  assert.equal(calls, 2);
});
