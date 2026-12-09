# Mints Recipes — MCP server

Remote MCP server (Streamable HTTP) + REST API so Claude and other tools can work with the CMS.

- **Recipes: read-only.** `search_recipes`, `get_recipe`
- **YouTube Calendar (`youtube_videos`): read/write, no delete.** `list_videos`, `get_video`, `create_video`, `update_video`, `add_results`
- Every request needs `Authorization: Bearer <MCP_TOKEN>` (401 otherwise). `/health` is open and returns no data.
- Talks to PocketBase as a dedicated **service account** (auth collection `service_accounts`, no role). The database rules
  only let it read recipes and read/create/update `youtube_videos`, so read-only is enforced by PocketBase, not just this code.
- Every write is logged to stdout and to the `mcp_write_log` collection (tool, record id, changed fields, time).
- Rate limit per IP: 120 requests/min, 30 REST writes/min (`RATE_LIMIT_PER_MIN`, `WRITE_LIMIT_PER_MIN`).

## Endpoints

| MCP | `POST /mcp` |
|---|---|
| REST | `GET /api/youtube/recipes?query=&tags=a,b&category=&status=&limit=` |
| | `GET /api/youtube/recipes/:id-or-sl_no` |
| | `GET /api/youtube/videos?from_date=&to_date=&yt_status=&type=` |
| | `GET /api/youtube/videos/:id` |
| | `POST /api/youtube/videos` (body: video fields; `video_name`, `type` required) |
| | `PATCH /api/youtube/videos/:id` (body: fields to change) |
| | `POST /api/youtube/videos/:id/results` |

## Environment variables

| Name | Value |
|---|---|
| `PB_URL` | `https://pb.mintsrecipes.com` |
| `PB_SERVICE_EMAIL` | from the setup script's secrets file |
| `PB_SERVICE_PASSWORD` | from the setup script's secrets file |
| `MCP_TOKEN` | from the setup script's secrets file (≥ 32 chars) |
| `PORT` | `3000` (default) |

## One-time PocketBase setup

Run from this folder with a superuser env file (see `setup/setup-pocketbase.mjs` header):

```
node --env-file=<superuser.env> setup/setup-pocketbase.mjs --url https://pb.mintsrecipes.com --dry-run --tighten-review-queue
node --env-file=<superuser.env> setup/setup-pocketbase.mjs --url https://pb.mintsrecipes.com --tighten-review-queue
```

It is additive, idempotent, never touches recipes, diffs the recipe snapshot before/after, and writes the
secrets to `D:/dev-app-claude/pb-local/mcp-secrets-<host>.env` (outside the repo). `--rotate` resets the service password.

## Coolify

New resource → this GitHub repo → **Dockerfile** build pack, **Base Directory `/mcp-server`**, port **3000**,
domain `https://mcp.content.mintsrecipes.com`, env vars above. Health check: `/health`.

## Connect Claude

- **claude.ai** (web/desktop/mobile): Settings → Connectors → Add custom connector → URL
  `https://mcp.content.mintsrecipes.com/mcp`, authentication: static header `Authorization: Bearer <MCP_TOKEN>`.
- **Claude Code**: `claude mcp add --transport http mints-cms https://mcp.content.mintsrecipes.com/mcp --header "Authorization: Bearer <MCP_TOKEN>"`

## Test

```
npx @modelcontextprotocol/inspector   # Transport: Streamable HTTP, URL …/mcp, header Authorization: Bearer <token>
curl -i https://mcp.content.mintsrecipes.com/mcp -X POST            # → 401
```
