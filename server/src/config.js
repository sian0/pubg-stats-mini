const SHARDS = ['steam', 'psn', 'xbox', 'kakao'];

function seconds(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n * 1000 : fallback;
}

export function loadConfig(env = process.env) {
  const rpm = Number(env.RATE_LIMIT_RPM);
  return {
    port: Number(env.PORT) || 3000,
    host: env.HOST || '127.0.0.1',
    pubgApiKey: (env.PUBG_API_KEY || '').trim(),
    pubgBaseUrl: (env.PUBG_API_BASE || 'https://api.pubg.com').replace(/\/+$/, ''),
    rateLimitRpm: Number.isFinite(rpm) && rpm > 0 ? rpm : 10,
    ttls: {
      player: seconds(env.CACHE_TTL_PLAYER_S, 24 * 60 * 60 * 1000),
      seasonList: seconds(env.CACHE_TTL_SEASONS_S, 60 * 60 * 1000),
      seasonStats: seconds(env.CACHE_TTL_STATS_S, 5 * 60 * 1000),
      matches: seconds(env.CACHE_TTL_MATCHES_S, 2 * 60 * 1000),
      matchDetail: seconds(env.CACHE_TTL_MATCH_S, 60 * 60 * 1000),
      response: seconds(env.CACHE_TTL_RESPONSE_S, 60 * 1000),
    },
  };
}

export { SHARDS };
