# PUBG Stats Mini Program (Unofficial)

A WeChat mini program that lets players look up their own **PUBG: BATTLEGROUNDS (PC / console)** season stats and recent match history.

Data comes from the official **PUBG Developer API** (`https://developer.pubg.com/`). This project is unofficial and not affiliated with, endorsed by, or sponsored by KRAFTON, Inc.

> Status: in development. The experience build is not public yet; see [Experience Access](#experience-access).

## Features

- Player lookup by in-game name (Steam / PSN / Xbox / Kakao shards)
- Season stats and recent match list for the queried player
- Server-side response caching to keep official API usage low and predictable
- No account registration inside the mini program; read-only queries

## Architecture

```
WeChat mini program  ---HTTPS--->  Own backend (serverless function)  ---HTTPS--->  api.pubg.com
   UI only, no secrets                 - holds API key in env var
                                       - cache (player, season, match)
                                       - rate-limit aware queue
```

- The official API key is stored **only** as a server-side environment variable. It is never shipped in the mini program bundle and never committed to this repository.
- The mini program only talks to our own backend domain, which is configured in the mini program's `request` domain allow-list.
- Backend and client are separate; this repository holds the public project overview and the mini program source.

## Official API Usage

| Item | Value |
| --- | --- |
| Base URL | `https://api.pubg.com` |
| Auth header | `Authorization: Bearer <api-key>` |
| Accept header | `application/vnd.api+json` |
| Shards | `steam`, `psn`, `xbox`, `kakao` |
| Default limit | 10 requests / minute (development tier; increase requested before launch) |

### Endpoints used

- `GET /shards/{shard}/players?filter[playerNames]={name}` — resolve a player name to an account id
- `GET /shards/{shard}/players/{accountId}/seasons/{seasonId}` — season stats
- `GET /shards/{shard}/players/{accountId}/matches` — recent match ids
- `GET /shards/{shard}/matches/{matchId}` — match details (not counted against the rate limit)

### Caching and rate-limit strategy

- Player name -> account id mapping is cached with a long TTL (account ids are stable).
- Season stats are cached per player per season for a short TTL; repeated lookups are served from cache.
- Recent match lists are cached and refreshed lazily.
- `/matches` and telemetry requests are exempt from the rate limit, so they are fetched as needed.
- All outbound API calls go through a single server-side queue that respects `X-RateLimit-Remaining` / `X-RateLimit-Reset` and backs off on `429`.

## Data Attribution and Compliance

- Data is sourced from the official PUBG Developer API and presented as-is without modification of facts.
- The API key stays server-side. No credentials, tokens, or personal data are stored in this repository.
- Data is not used to build a competing API, to impersonate the official PUBG Developer API, or to estimate player counts.
- The project is a read-only community tool; no game modification, automation, or cheating functionality is included.

## Repository Layout

```
README.md                  project overview (this file)
.gitignore                 ignores secrets, local WeChat config, build output
docs/screenshots/          screenshots of the experience build (added after UI freeze)
```

## Experience Access

- Experience build (体验版) QR code: `<TBD: add after first internal build>`
- Walkthrough screenshots: see `docs/screenshots/`

Reviewers who need to try the mini program before it is published: contact the address below and an experience QR code will be provided.

## Contact

`<TBD: contact email>`

## 中文说明

这是一个非官方的微信小程序，用于查询《PUBG: BATTLEGROUNDS》端游（Steam / 主机 / Kakao）玩家的赛季战绩与近期对局。数据来自官方 PUBG Developer API，API key 仅保存在服务端环境变量中，客户端与仓库内均不含密钥；对局与玩家数据做服务端缓存，按官方限速策略排队请求，不用于搭建竞争性接口或估算玩家总数。
