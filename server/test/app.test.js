import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/app.js';

function fakeClient(overrides = {}) {
  const calls = { player: 0, seasonId: 0, stats: 0, matches: 0 };
  const client = {
    async getPlayer() {
      calls.player += 1;
      return { id: 'account.abc123', name: 'Shroud', shard: 'steam', banType: 'Innocent', clanId: null };
    },
    async getCurrentSeasonId() {
      calls.seasonId += 1;
      return 'division.bro.official.pc-2018-41';
    },
    async getSeasonStats() {
      calls.stats += 1;
      return { seasonId: 'division.bro.official.pc-2018-41', gameModeStats: { squad: { roundsPlayed: 10, wins: 2 } } };
    },
    async getRecentMatches() {
      calls.matches += 1;
      return [{ matchId: 'match-1', winPlace: 3, kills: 4 }];
    },
    ...overrides,
  };
  return { client, calls };
}

async function withServer(client, fn) {
  const server = createServer({ client, logger: { warn() {}, error() {} } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('health check and unknown route', async () => {
  const { client } = fakeClient();
  await withServer(client, async (base) => {
    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true, service: 'pubg-stats-mini-server' });

    const missing = await fetch(`${base}/nope`);
    assert.equal(missing.status, 404);
  });
});

test('validates name and shard before calling the official API', async () => {
  const { client, calls } = fakeClient();
  await withServer(client, async (base) => {
    const noName = await fetch(`${base}/api/player`);
    assert.equal(noName.status, 400);
    assert.equal((await noName.json()).error, 'invalid_name');

    const badShard = await fetch(`${base}/api/player?name=Shroud&shard=mobile`);
    assert.equal(badShard.status, 400);
    assert.equal((await badShard.json()).error, 'invalid_shard');
    assert.equal(calls.player, 0);
  });
});

test('returns 404 when the player does not exist', async () => {
  const { client } = fakeClient({ async getPlayer() { return null; } });
  await withServer(client, async (base) => {
    const res = await fetch(`${base}/api/player?name=ghost`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error, 'player_not_found');
  });
});

test('aggregates player, season and matches, then serves repeat lookups from cache', async () => {
  const { client, calls } = fakeClient();
  await withServer(client, async (base) => {
    const first = await fetch(`${base}/api/player?name=Shroud&shard=steam&limit=1`);
    assert.equal(first.status, 200);
    const body = await first.json();
    assert.equal(body.cached, false);
    assert.equal(body.player.id, 'account.abc123');
    assert.equal(body.season.id, 'division.bro.official.pc-2018-41');
    assert.equal(body.matches.length, 1);
    assert.equal(body.shardLabel, 'PC (Steam)');

    const second = await fetch(`${base}/api/player?name=shroud&shard=steam&limit=1`);
    const repeat = await second.json();
    assert.equal(repeat.cached, true);
    assert.equal(calls.player, 1);
    assert.equal(calls.matches, 1);
  });
});

test('maps upstream errors without leaking internals', async () => {
  const { PubgApiError } = await import('../src/pubgClient.js');
  const { client } = fakeClient({
    async getPlayer() {
      throw new PubgApiError('Invalid API key', { status: 401 });
    },
  });
  const { client: unconfigured } = fakeClient({
    async getPlayer() {
      throw new PubgApiError('PUBG_API_KEY is not configured', { status: 503, code: 'not_configured' });
    },
  });

  await withServer(client, async (base) => {
    const res = await fetch(`${base}/api/player?name=Shroud`);
    assert.equal(res.status, 502);
    assert.equal((await res.json()).error, 'upstream_error');
  });

  await withServer(unconfigured, async (base) => {
    const res = await fetch(`${base}/api/player?name=Shroud`);
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, 'not_configured');
  });
});
