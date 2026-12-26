import { TtlCache } from './cache.js';

export class PubgApiError extends Error {
  constructor(message, { status = 0, code = 'upstream_error' } = {}) {
    super(message);
    this.name = 'PubgApiError';
    this.status = status;
    this.code = code;
  }
}

export const DEFAULT_TTLS = {
  player: 24 * 60 * 60 * 1000,
  seasonList: 60 * 60 * 1000,
  seasonStats: 5 * 60 * 1000,
  matches: 2 * 60 * 1000,
  matchDetail: 60 * 60 * 1000,
};

const STAT_FIELDS = [
  'roundsPlayed',
  'wins',
  'kills',
  'deaths',
  'assists',
  'damageDealt',
  'headshotKills',
  'longestKill',
  'timeSurvived',
  'top10s',
];

export const GAME_MODES = ['solo', 'duo', 'squad', 'solo-fpp', 'duo-fpp', 'squad-fpp'];

/** Keeps only the fields the mini program renders. */
export function pickGameModeStats(all) {
  const out = {};
  for (const mode of GAME_MODES) {
    const raw = all?.[mode];
    if (!raw) continue;
    const picked = {};
    for (const field of STAT_FIELDS) picked[field] = raw[field] ?? 0;
    out[mode] = picked;
  }
  return out;
}

export function createPubgClient({
  apiKey,
  baseUrl = 'https://api.pubg.com',
  limiter,
  fetchImpl = globalThis.fetch,
  cache = new TtlCache(),
  ttls = DEFAULT_TTLS,
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  maxRetries = 2,
}) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('fetchImpl is required (Node.js >= 18 provides global fetch)');
  }

  async function request(path, { limited = true } = {}) {
    if (!apiKey) {
      throw new PubgApiError('PUBG_API_KEY is not configured', { status: 503, code: 'not_configured' });
    }

    const url = `${baseUrl}${path}`;
    const send = () =>
      fetchImpl(url, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/vnd.api+json',
          'User-Agent': 'pubg-stats-mini-server/0.1',
        },
      });

    for (let attempt = 0; ; attempt += 1) {
      let response;
      try {
        response = limited && limiter ? await limiter.schedule(send) : await send();
      } catch (err) {
        throw new PubgApiError(`PUBG API request failed: ${err.message}`, { code: 'network_error' });
      }

      if (response.status === 429 && attempt < maxRetries) {
        const retryAfter = Number(response.headers?.get?.('retry-after'));
        const reset = Number(response.headers?.get?.('x-ratelimit-reset'));
        let waitMs = 5000;
        if (Number.isFinite(retryAfter) && retryAfter > 0) waitMs = retryAfter * 1000;
        else if (Number.isFinite(reset) && reset > 0) waitMs = Math.max(1000, reset * 1000 - now());
        await sleep(Math.min(waitMs, 30000));
        continue;
      }

      const text = await response.text();
      let body = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = null;
      }

      if (!response.ok) {
        const detail = body?.errors?.[0]?.detail || body?.errors?.[0]?.title || `HTTP ${response.status}`;
        throw new PubgApiError(detail, {
          status: response.status,
          code: response.status === 429 ? 'rate_limited' : 'upstream_error',
        });
      }

      return body;
    }
  }

  async function getPlayer(shard, name) {
    const key = `player:${shard}:${name.toLowerCase()}`;
    return cache.getOrLoad(key, ttls.player, async () => {
      const query = `/shards/${shard}/players?filter[playerNames]=${encodeURIComponent(name)}`;
      const body = await request(query);
      const player = body?.data?.[0];
      if (!player) return null;
      return {
        id: player.id,
        name: player.attributes?.name ?? name,
        shard,
        banType: player.attributes?.banType ?? 'Innocent',
        clanId: player.attributes?.clanId ?? null,
        titleId: player.attributes?.titleId ?? null,
      };
    });
  }

  async function getSeasons(shard) {
    return cache.getOrLoad(`seasons:${shard}`, ttls.seasonList, async () => {
      const body = await request(`/shards/${shard}/seasons`);
      return (body?.data || []).map((season) => ({
        id: season.id,
        isCurrent: Boolean(season.attributes?.isCurrentSeason),
      }));
    });
  }

  async function getCurrentSeasonId(shard) {
    const seasons = await getSeasons(shard);
    return (seasons.find((season) => season.isCurrent) || seasons[0] || null)?.id ?? null;
  }

  async function getSeasonStats(shard, playerId, seasonId) {
    const key = `seasonStats:${shard}:${playerId}:${seasonId}`;
    return cache.getOrLoad(key, ttls.seasonStats, async () => {
      const body = await request(`/shards/${shard}/players/${playerId}/seasons/${seasonId}`);
      const attributes = body?.data?.attributes || {};
      return {
        seasonId,
        gameModeStats: pickGameModeStats(attributes.gameModeStats),
      };
    });
  }

  async function getMatchSummary(shard, matchId, playerId) {
    const key = `match:${shard}:${matchId}:${playerId}`;
    return cache.getOrLoad(key, ttls.matchDetail, async () => {
      // Match detail is exempt from the official rate limit (per the PUBG API docs).
      const body = await request(`/shards/${shard}/matches/${matchId}`, { limited: false });
      const match = body?.data || {};
      const participant = (body?.included || []).find(
        (item) => item.type === 'participant' && item.id === playerId,
      );
      const stats = participant?.attributes?.stats || {};
      return {
        matchId,
        createdAt: match.attributes?.createdAt ?? null,
        gameMode: match.attributes?.gameMode ?? null,
        matchType: match.attributes?.matchType ?? null,
        mapName: match.attributes?.mapName ?? null,
        duration: match.attributes?.duration ?? null,
        winPlace: stats.winPlace ?? null,
        kills: stats.kills ?? null,
        assists: stats.assists ?? null,
        deaths: stats.deaths ?? null,
        damageDealt: Math.round(stats.damageDealt ?? 0),
        headshotKills: stats.headshotKills ?? null,
        timeSurvived: stats.timeSurvived ?? null,
      };
    });
  }

  async function getRecentMatches(shard, playerId, limit = 3) {
    const ids = await cache.getOrLoad(`matches:${shard}:${playerId}`, ttls.matches, async () => {
      const body = await request(`/shards/${shard}/players/${playerId}/matches`);
      return (body?.data || []).slice(0, 14).map((match) => match.id).filter(Boolean);
    });
    const take = Math.max(1, Math.min(Number(limit) || 3, 5));
    return Promise.all(ids.slice(0, take).map((id) => getMatchSummary(shard, id, playerId)));
  }

  return { getPlayer, getCurrentSeasonId, getSeasonStats, getRecentMatches };
}
