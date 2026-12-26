import test from 'node:test';
import assert from 'node:assert/strict';
import { createPubgClient, pickGameModeStats, PubgApiError } from '../src/pubgClient.js';
import { TtlCache } from '../src/cache.js';

function response(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  };
}

function mockFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init, calls.length);
  };
  fn.calls = calls;
  return fn;
}

const playerBody = {
  data: [
    {
      id: 'account.abc123',
      type: 'player',
      attributes: { name: 'Shroud', shardId: 'steam', banType: 'Innocent', clanId: 'clan-1' },
    },
  ],
};

test('getPlayer sends bearer auth and caches by lower-cased name', async () => {
  const fetchImpl = mockFetch(() => response(200, playerBody));
  const client = createPubgClient({ apiKey: 'test-key', fetchImpl, cache: new TtlCache() });

  const first = await client.getPlayer('steam', 'Shroud');
  const second = await client.getPlayer('steam', 'shroud');

  assert.equal(first.id, 'account.abc123');
  assert.equal(second.name, 'Shroud');
  assert.equal(fetchImpl.calls.length, 1);

  const { url, init } = fetchImpl.calls[0];
  assert.equal(url, 'https://api.pubg.com/shards/steam/players?filter[playerNames]=Shroud');
  assert.equal(init.headers.Authorization, 'Bearer test-key');
  assert.equal(init.headers.Accept, 'application/vnd.api+json');
});

test('getPlayer returns null for an unknown player and caches the miss', async () => {
  const fetchImpl = mockFetch(() => response(200, { data: [] }));
  const cache = new TtlCache();
  const client = createPubgClient({ apiKey: 'k', fetchImpl, cache });

  assert.equal(await client.getPlayer('steam', 'nobody'), null);
  assert.equal(await client.getPlayer('steam', 'nobody'), null);
  assert.equal(fetchImpl.calls.length, 1);
});

test('429 responses are retried after Retry-After seconds', async () => {
  const fetchImpl = mockFetch((url, init, call) =>
    call === 1 ? response(429, { errors: [{ title: 'too many' }] }, { 'retry-after': '3' }) : response(200, playerBody),
  );
  const sleeps = [];
  const client = createPubgClient({
    apiKey: 'k',
    fetchImpl,
    cache: new TtlCache(),
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });

  const player = await client.getPlayer('steam', 'Shroud');
  assert.equal(player.id, 'account.abc123');
  assert.deepEqual(sleeps, [3000]);
  assert.equal(fetchImpl.calls.length, 2);
});

test('upstream errors surface as PubgApiError with the upstream status', async () => {
  const fetchImpl = mockFetch(() => response(401, { errors: [{ detail: 'Invalid API key' }] }));
  const client = createPubgClient({ apiKey: 'bad', fetchImpl, cache: new TtlCache() });

  await assert.rejects(
    () => client.getPlayer('steam', 'Shroud'),
    (err) => err instanceof PubgApiError && err.status === 401 && /Invalid API key/.test(err.message),
  );
});

test('missing API key is reported as not_configured without calling fetch', async () => {
  const fetchImpl = mockFetch(() => response(200, playerBody));
  const client = createPubgClient({ apiKey: '', fetchImpl, cache: new TtlCache() });

  await assert.rejects(
    () => client.getPlayer('steam', 'Shroud'),
    (err) => err instanceof PubgApiError && err.code === 'not_configured' && err.status === 503,
  );
  assert.equal(fetchImpl.calls.length, 0);
});

test('season id resolves from the current season and stats are trimmed', async () => {
  const fetchImpl = mockFetch((url) => {
    if (url.endsWith('/seasons')) {
      return response(200, {
        data: [
          { id: 'division.bro.official.pc-2018-40', attributes: { isCurrentSeason: false } },
          { id: 'division.bro.official.pc-2018-41', attributes: { isCurrentSeason: true } },
        ],
      });
    }
    return response(200, {
      data: {
        attributes: {
          gameModeStats: {
            squad: { roundsPlayed: 20, wins: 3, kills: 45, damageDealt: 3200.6, unusedField: 'x' },
            'squad-fpp': { roundsPlayed: 5, wins: 1, kills: 9 },
          },
        },
      },
    });
  });
  const client = createPubgClient({ apiKey: 'k', fetchImpl, cache: new TtlCache() });

  const seasonId = await client.getCurrentSeasonId('steam');
  assert.equal(seasonId, 'division.bro.official.pc-2018-41');

  const stats = await client.getSeasonStats('steam', 'account.abc123', seasonId);
  assert.equal(stats.gameModeStats.squad.roundsPlayed, 20);
  assert.equal(stats.gameModeStats.squad.kills, 45);
  assert.equal(stats.gameModeStats.squad.unusedField, undefined);
  assert.equal(stats.gameModeStats.solo, undefined);
});

test('recent matches: only the list call uses the limiter, details are exempt', async () => {
  const fetchImpl = mockFetch((url) => {
    if (url.includes('/players/account.abc123/matches')) {
      return response(200, { data: [{ id: 'match-1' }, { id: 'match-2' }] });
    }
    return response(200, {
      data: {
        attributes: {
          createdAt: '2026-12-24T10:00:00Z',
          gameMode: 'squad-fpp',
          matchType: 'official',
          mapName: 'Baltic_Main',
          duration: 1800,
        },
      },
      included: [
        {
          type: 'participant',
          id: 'account.abc123',
          attributes: {
            stats: { winPlace: 4, kills: 5, assists: 2, deaths: 1, damageDealt: 512.7, timeSurvived: 900 },
          },
        },
      ],
    });
  });

  let scheduled = 0;
  const limiter = {
    schedule: (task) => {
      scheduled += 1;
      return task();
    },
  };
  const client = createPubgClient({ apiKey: 'k', fetchImpl, limiter, cache: new TtlCache() });

  const matches = await client.getRecentMatches('steam', 'account.abc123', 2);

  assert.equal(scheduled, 1);
  assert.equal(matches.length, 2);
  assert.deepEqual(matches[0], {
    matchId: 'match-1',
    createdAt: '2026-12-24T10:00:00Z',
    gameMode: 'squad-fpp',
    matchType: 'official',
    mapName: 'Baltic_Main',
    duration: 1800,
    winPlace: 4,
    kills: 5,
    assists: 2,
    deaths: 1,
    damageDealt: 513,
    headshotKills: null,
    timeSurvived: 900,
  });
});

test('pickGameModeStats keeps only supported modes and fields', () => {
  const result = pickGameModeStats({
    solo: { roundsPlayed: 1, wins: 0, kills: 2, random: 'drop' },
    'duo-fpp': { roundsPlayed: 4, wins: 1, kills: 7 },
    war: { roundsPlayed: 9 },
  });
  assert.deepEqual(Object.keys(result).sort(), ['duo-fpp', 'solo']);
  assert.equal(result.solo.roundsPlayed, 1);
  assert.equal(result.solo.random, undefined);
  assert.equal(result['duo-fpp'].wins, 1);
});
