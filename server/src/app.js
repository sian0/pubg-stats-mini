import http from 'node:http';
import { PubgApiError } from './pubgClient.js';
import { SHARDS } from './config.js';
import { TtlCache } from './cache.js';

const SHARD_LABELS = { steam: 'PC (Steam)', psn: 'PlayStation', xbox: 'Xbox', kakao: 'Kakao' };

function json(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

/**
 * Builds the HTTP server around an already configured PUBG client.
 * Keeping the client injectable makes the handlers testable without network access.
 */
export function createServer({ client, responseCache = new TtlCache(), responseTtlMs = 60000, logger = console }) {
  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    if (req.method !== 'GET') {
      json(res, 405, { error: 'method_not_allowed', message: 'Only GET is supported' });
      return;
    }

    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/healthz') {
      json(res, 200, { ok: true, service: 'pubg-stats-mini-server' });
      return;
    }

    if (url.pathname !== '/api/player') {
      json(res, 404, { error: 'not_found', message: 'Unknown endpoint' });
      return;
    }

    const name = (url.searchParams.get('name') || '').trim();
    const shard = (url.searchParams.get('shard') || 'steam').toLowerCase();
    const limit = Math.max(1, Math.min(Number(url.searchParams.get('limit')) || 3, 5));

    if (name.length < 1 || name.length > 64) {
      json(res, 400, { error: 'invalid_name', message: '玩家昵称长度需在 1-64 个字符之间' });
      return;
    }
    if (!SHARDS.includes(shard)) {
      json(res, 400, { error: 'invalid_shard', message: `平台参数需为 ${SHARDS.join(' / ')} 之一` });
      return;
    }

    const cacheKey = `response:${shard}:${limit}:${name.toLowerCase()}`;
    const cached = responseCache.get(cacheKey);
    if (cached) {
      json(res, 200, { ...cached, cached: true });
      return;
    }

    try {
      const player = await client.getPlayer(shard, name);
      if (!player) {
        json(res, 404, { error: 'player_not_found', message: '未找到该玩家，请检查昵称和所在平台' });
        return;
      }

      const seasonId = await client.getCurrentSeasonId(shard);
      const [seasonStats, matches] = await Promise.all([
        seasonId ? client.getSeasonStats(shard, player.id, seasonId) : Promise.resolve(null),
        client.getRecentMatches(shard, player.id, limit),
      ]);

      const payload = {
        player,
        shardLabel: SHARD_LABELS[shard] || shard,
        season: seasonId ? { id: seasonId, gameModeStats: seasonStats?.gameModeStats || {} } : null,
        matches,
        source: 'official PUBG Developer API',
        fetchedAt: new Date().toISOString(),
      };

      responseCache.set(cacheKey, payload, responseTtlMs);
      json(res, 200, { ...payload, cached: false });
    } catch (err) {
      if (err instanceof PubgApiError) {
        if (err.code === 'not_configured') {
          json(res, 503, { error: 'not_configured', message: '服务端尚未配置 PUBG_API_KEY' });
          return;
        }
        if (err.code === 'rate_limited') {
          json(res, 503, { error: 'rate_limited', message: '查询过于频繁，请稍后再试' }, { 'Retry-After': '10' });
          return;
        }
        logger.warn?.(`[pubg] upstream error: ${err.message}`);
        json(res, 502, { error: 'upstream_error', message: '官方 API 暂时不可用，请稍后再试' });
        return;
      }
      logger.error?.(err);
      json(res, 500, { error: 'internal_error', message: '服务器内部错误' });
    }
  });
}
