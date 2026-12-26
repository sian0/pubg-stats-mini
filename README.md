# PUBG Stats Mini Program (Unofficial)

A WeChat mini program that lets players look up their own **PUBG: BATTLEGROUNDS (PC / console)** season stats and recent match history.

Data comes from the official **PUBG Developer API** (`https://developer.pubg.com/`). This project is unofficial and not affiliated with, endorsed by, or sponsored by KRAFTON, Inc.

> Status: reference implementation complete (backend proxy + mini program UI). The experience build is not published yet; see [Experience Access](#experience-access).

## Features

- Player lookup by in-game name (Steam / PSN / Xbox / Kakao shards)
- Current-season stats per game mode (solo / duo / squad, TPP and FPP): rounds, wins, win rate, K/D, top-10 rate, average damage, average survival
- Recent matches (up to 3 by default) with placement, map, mode, K/A/D, damage and survival time
- Server-side proxy that keeps the official API key off the client
- Server-side TTL cache and a request-spacing limiter so the default 10 req/min quota is never tripped
- Query history kept locally on the device; no account or login inside the mini program

## Repository Layout

```
README.md                          project overview and run instructions
.gitignore                         ignores secrets, local WeChat config, build output
docs/screenshots/                  screenshots of the experience build (added after UI freeze)
miniprogram/                       WeChat mini program (open this folder in WeChat DevTools)
  app.js                           global config (backend baseUrl)
  app.json / app.wxss / sitemap.json
  project.config.json              appid: touristappid (replace with your own before release)
  pages/index/                     search page: nickname input, platform picker, recent queries
  pages/player/                    result page: player card, season stats, recent matches
  utils/api.js                     wx.request wrapper around the own backend
  utils/format.js                  labels, number/time formatting, view models
server/                            Node.js >= 18 backend proxy (zero npm dependencies)
  src/server.js                    entry point: loads config, wires limiter/client/server
  src/app.js                       HTTP handlers: /healthz and /api/player
  src/pubgClient.js                official PUBG API client (players, seasons, matches)
  src/rateLimiter.js               serial queue, spaces calls at 60000 / RATE_LIMIT_RPM ms
  src/cache.js                     in-memory TTL cache with in-flight de-duplication
  src/config.js                    environment variable parsing and defaults
  test/                            18 unit/integration tests (node --test)
  .env.example                     environment template; copy to .env and add your key
```

## Architecture

```
WeChat mini program  ---HTTPS--->  Own backend (Node.js)  ---HTTPS--->  api.pubg.com
  UI only, no secrets               - PUBG_API_KEY in env
  talks to your domain              - TTL cache (player, seasons, stats, matches)
                                    - spacing limiter + 429 retry
                                    - result cache (60 s per query)
```

- The official API key exists **only** as a server-side environment variable (`PUBG_API_KEY`). It is never shipped in the mini program bundle and never committed to this repository; `.env` is ignored by git.
- The mini program only calls the backend's `/api/player` endpoint. In production that backend sits on your own ICP-filed HTTPS domain, which is added to the mini program's `request` domain allow-list.
- Repeated lookups of the same player within the cache window are served without touching the official API.

## Official API Usage

| Item | Value |
| --- | --- |
| Base URL | `https://api.pubg.com` |
| Auth header | `Authorization: Bearer <api-key>` |
| Accept header | `application/vnd.api+json` |
| Shards | `steam`, `psn`, `xbox`, `kakao` |
| Default limit | 10 requests / minute per key (development tier; increase requested before launch) |

### Endpoints used

- `GET /shards/{shard}/players?filter[playerNames]={name}` — resolve a player name to an account id
- `GET /shards/{shard}/seasons` — find the current season id (cached for 1 hour)
- `GET /shards/{shard}/players/{accountId}/seasons/{seasonId}` — season stats
- `GET /shards/{shard}/players/{accountId}/matches` — recent match ids
- `GET /shards/{shard}/matches/{matchId}` — match details, including the queried participant's stats

### Caching and rate-limit strategy

- The outbound limiter is a serial queue that starts calls at least `60000 / RATE_LIMIT_RPM` ms apart (6 s at the default 10 RPM), so the per-minute window is respected without counting requests.
- `429` responses are retried up to two times, honouring `Retry-After` (or `X-RateLimit-Reset`) and capping the wait at 30 s.
- Player name → account id is cached for 24 h (ids are stable); season list for 1 h; season stats for 5 min; match id list for 2 min; match details for 1 h; the aggregated `/api/player` response for 60 s.
- Concurrent lookups of the same key share one in-flight loader (no duplicate upstream calls).
- `/matches` and telemetry endpoints are exempt from the official rate limit, so match details bypass the limiter while still using the cache.

## Run the Backend Locally

Requires Node.js 18 or newer (uses built-in `fetch`); there are no npm dependencies to install.

```bash
cd server
cp .env.example .env        # then edit .env and set PUBG_API_KEY=<your key>
node --env-file=.env src/server.js   # Node >= 20.6 loads .env natively
```

On Node 18 (no `--env-file`), export the variables first instead: `export PUBG_API_KEY=...` (Git Bash) or `set PUBG_API_KEY=...` (cmd), then run `node src/server.js`. The process manager of your hosting platform can inject the same variables in production.

Smoke test:

```bash
curl "http://127.0.0.1:3000/healthz"
curl "http://127.0.0.1:3000/api/player?name=shroud&shard=steam&limit=3"
```

Run the test suite (18 tests, network is mocked):

```bash
cd server
npm test
```

Response shape of `/api/player`:

```json
{
  "player": { "id": "account.xxx", "name": "shroud", "shard": "steam", "banType": "Innocent", "clanId": null, "titleId": "pubg" },
  "shardLabel": "PC (Steam)",
  "season": { "id": "division.bro.official.pc-2018-41", "gameModeStats": { "squad-fpp": { "roundsPlayed": 20, "wins": 3, "kills": 45, "deaths": 40, "assists": 12, "damageDealt": 3200, "headshotKills": 5, "longestKill": 210.5, "timeSurvived": 20000, "top10s": 8 } } },
  "matches": [ { "matchId": "...", "createdAt": "...", "gameMode": "squad-fpp", "matchType": "ranked", "mapName": "Baltic_Main", "duration": 1790, "winPlace": 1, "kills": 5, "assists": 2, "deaths": 0, "damageDealt": 612, "headshotKills": 2, "timeSurvived": 1790 } ],
  "source": "official PUBG Developer API",
  "fetchedAt": "2026-12-26T07:00:00.000Z",
  "cached": false
}
```

## Run the Mini Program

1. Open WeChat DevTools, import the `miniprogram/` folder. `project.config.json` uses `touristappid` for local preview; replace it with your own AppID before release.
2. In DevTools: Details → Local Settings → check "不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书" for local development.
3. Start the backend (see above). The default `baseUrl` in `miniprogram/app.js` is `http://127.0.0.1:3000`.
4. For preview on a real phone, change `baseUrl` to your computer's LAN address (same Wi-Fi) or a deployed HTTPS domain.
5. Before release: set `baseUrl` to your own HTTPS domain, configure it under "request 合法域名" in the mini program admin console, and turn domain checking back on.

## Compliance Notes

- Data is sourced from the official PUBG Developer API and presented as-is; no facts are altered and nothing is invented when the API returns no data.
- The API key stays server-side. No credentials, tokens, or personal data are stored in this repository.
- Data is not used to build a competing API, to impersonate the official PUBG Developer API, or to estimate player counts.
- The project is a read-only community tool: no game modification, automation, or cheating functionality.
- The UI deliberately avoids PUBG / KRAFTON logos and official branding; it is labelled as an unofficial tool with the data source credited.

## Experience Access

- Experience build (体验版) QR code: `<TBD: add after first internal build>`
- Walkthrough screenshots: see `docs/screenshots/`

Reviewers who need to try the mini program before it is published: contact the address below and an experience QR code will be provided.

## Contact

`<TBD: contact email>`

## 中文说明

这是一个非官方的微信小程序，用于查询《PUBG: BATTLEGROUNDS》端游（Steam / 主机 / Kakao）玩家的当前赛季数据与近期对局。仓库包含两部分：`server/` 是零依赖的 Node.js 后端代理，负责保管官方 API key、缓存数据并按 10 次/分钟的限额排队请求官方 PUBG Developer API；`miniprogram/` 是微信小程序端，只调用自建后端，不包含任何密钥。单元测试覆盖缓存、限速器、官方 API 客户端（含 429 重试）与 HTTP 接口。本项目与 KRAFTON 无关联，不用于搭建竞争性接口、冒充官方或估算玩家总数。
