import test from 'node:test';
import assert from 'node:assert/strict';
import { RateLimiter } from '../src/rateLimiter.js';

test('10 rpm spaces calls 6000 ms apart', async () => {
  let time = 0;
  const waits = [];
  const starts = [];
  const limiter = new RateLimiter({
    rpm: 10,
    now: () => time,
    sleep: async (ms) => {
      waits.push(ms);
      time += ms;
    },
  });

  const results = await Promise.all(
    [1, 2, 3].map((n) =>
      limiter.schedule(async () => {
        starts.push({ n, at: time });
        return n;
      }),
    ),
  );

  assert.deepEqual(results, [1, 2, 3]);
  assert.deepEqual(starts, [
    { n: 1, at: 0 },
    { n: 2, at: 6000 },
    { n: 3, at: 12000 },
  ]);
  assert.deepEqual(waits, [6000, 6000]);
  assert.equal(limiter.minIntervalMs, 6000);
});

test('a failed task does not stall the queue', async () => {
  let time = 0;
  const limiter = new RateLimiter({
    minIntervalMs: 100,
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
  });

  const failing = limiter.schedule(async () => {
    throw new Error('upstream failed');
  });
  const next = limiter.schedule(async () => 'still runs');

  await assert.rejects(() => failing, /upstream failed/);
  assert.equal(await next, 'still runs');
  assert.equal(time, 100);
});
