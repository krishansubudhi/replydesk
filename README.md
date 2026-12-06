# ReplyDesk

Free AI replies to Google reviews for small businesses. Paste reviews, get thoughtful draft replies in seconds. No login.

- `web/`: React + TypeScript + Tailwind (Vite), served from GitHub Pages.
- `worker/`: Cloudflare Worker that calls Claude Haiku with a server-side key, enforces per-visitor and per-IP limits, a global daily spend cap, a kill switch, anonymous counters and the early-access signup.
- `shared/api.ts`: request and response types used by both.

## Operate
- Kill switch: `npx wrangler kv key put kill 1 --binding KV --remote` (resume: `kv key delete kill`), or set `KILL = "1"` in `wrangler.toml` and deploy.
- Daily cap: `DAILY_USD_CAP` in `worker/wrangler.toml`.
- Stats: `GET /api/stats?token=<STATS_TOKEN>`.
- Secrets: `wrangler secret put ANTHROPIC_API_KEY|STATS_TOKEN|HASH_SALT`.
- Tests: `npm test` in `worker/` and in `web/`.
