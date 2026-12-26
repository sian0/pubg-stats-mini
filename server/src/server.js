import { loadConfig } from './config.js';
import { RateLimiter } from './rateLimiter.js';
import { createPubgClient } from './pubgClient.js';
import { createServer } from './app.js';

const config = loadConfig();

if (!config.pubgApiKey) {
  console.warn('[startup] PUBG_API_KEY is empty: /api/player will answer 503 until it is set.');
}

const limiter = new RateLimiter({ rpm: config.rateLimitRpm });
const client = createPubgClient({
  apiKey: config.pubgApiKey,
  baseUrl: config.pubgBaseUrl,
  limiter,
  ttls: config.ttls,
});

const server = createServer({
  client,
  responseTtlMs: config.ttls.response,
});

server.listen(config.port, config.host, () => {
  console.log(`[startup] listening on http://${config.host}:${config.port}`);
  console.log(`[startup] official API calls are spaced at >= ${Math.ceil(60000 / config.rateLimitRpm)} ms`);
});
