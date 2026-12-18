# Public API, webhooks and MCP server

DevConnect content can be read and published from your own scripts, CI jobs and
AI assistants. Everything below runs as **you**: a token sees exactly the
articles and snippets you can see in the app, and nothing more.

## 1. Personal API tokens

Create a token in the app under **Settings → Developer**, or with the API while
signed in (`POST /v1/api-tokens`). The full token (`dc_pat_...`) is shown
**once**; DevConnect stores only a SHA-256 hash of it.

Send it as a bearer token:

```sh
curl https://api.example.com/v1/article?q=nestjs \
  -H "Authorization: Bearer dc_pat_..."
```

### Scopes

| Scope            | Allows                                                  |
| ---------------- | ------------------------------------------------------- |
| `articles:read`  | `GET /v1/article`, `GET /v1/article/{id}`               |
| `articles:write` | `POST /v1/article`, `PATCH`/`DELETE /v1/article/{id}`   |
| `snippets:read`  | `GET /v1/snippet`, `GET /v1/snippet/{id}`               |
| `snippets:write` | `POST /v1/snippet`, `PATCH`/`DELETE /v1/snippet/{id}`   |

Only these endpoints accept tokens. Every other endpoint (account, projects,
chat, managing tokens and webhooks) answers `403` to a token, so a leaked token
cannot change your password or mint new tokens. In Swagger (`/api`) the public
endpoints carry an `x-api-token-scopes` field and the `api-token` security
scheme.

| Status | Meaning                                                      |
| ------ | ------------------------------------------------------------ |
| `401`  | Token unknown, revoked or expired                            |
| `403`  | Token lacks the scope, or the endpoint does not take tokens  |
| `429`  | Rate limit (same limits as the app, per client IP)           |

Limits: 20 tokens per user; optional expiry of 1 to 365 days. Revoking
(`DELETE /v1/api-tokens/{id}`) takes effect immediately.

## 2. Webhooks

A webhook is a URL that DevConnect calls when **your own** articles or snippets
change (also when someone you shared them with edits them).

Events: `article.published`, `article.updated`, `article.deleted`,
`snippet.published`, `snippet.updated`, `snippet.deleted`. The **Send test
event** button sends `ping`.

Each delivery is a `POST` with a JSON body:

```json
{
  "id": "2532c912-ae69-44eb-96c6-f80b27b807da",
  "event": "article.published",
  "createdAt": "2026-12-18T19:48:00.081Z",
  "data": { "id": 1, "title": "Hello", "content": "...", "author": { "id": 1, "name": "Ali" } }
}
```

For `*.deleted` events `data` holds only `id` and the title (articles) or name
(snippets).

Headers:

| Header                    | Value                                             |
| ------------------------- | ------------------------------------------------- |
| `X-DevConnect-Event`      | Event name                                        |
| `X-DevConnect-Delivery`   | Delivery id, the same on every retry              |
| `X-DevConnect-Timestamp`  | Unix seconds when this attempt was signed         |
| `X-DevConnect-Signature`  | `sha256=` + HMAC-SHA256(secret, `timestamp.body`) |

### Verifying a delivery (Node.js)

```js
import { createHmac, timingSafeEqual } from 'node:crypto';

function isFromDevConnect(rawBody, headers, secret) {
  const timestamp = headers['x-devconnect-timestamp'];
  // Reject old deliveries to stop replays (5 minutes here)
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const expected =
    'sha256=' + createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  const given = headers['x-devconnect-signature'] ?? '';
  return given.length === expected.length &&
    timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
```

Use the raw request body, not re-serialised JSON.

### Delivery rules

- Answer with any `2xx` within 5 seconds. Redirects are not followed.
- Network errors, timeouts, `408`, `429` and `5xx` are retried twice (after
  10 s and 60 s). Other answers are final.
- Retries run inside the API process, so a restart drops pending retries.
- URLs must be `https` and must not point to localhost or private networks
  (checked when saved and again on every connection). For local development
  set `WEBHOOK_ALLOW_INSECURE_URLS=true` and `WEBHOOK_ALLOW_PRIVATE_URLS=true`.
- Up to 10 webhooks per user; the last 50 attempts per webhook are kept and
  shown in the app.

## 3. MCP server for AI assistants

DevConnect speaks the [Model Context Protocol](https://modelcontextprotocol.io)
over Streamable HTTP at `POST /mcp` (stateless, JSON responses). Authenticate
with a personal API token.

| Tool              | Scope            | What it does                              |
| ----------------- | ---------------- | ----------------------------------------- |
| `search_articles` | `articles:read`  | Search your visible articles (summaries)  |
| `get_article`     | `articles:read`  | Read one article in full                  |
| `create_article`  | `articles:write` | Publish an article (Markdown)             |
| `search_snippets` | `snippets:read`  | Search your visible snippets              |
| `get_snippet`     | `snippets:read`  | Read one snippet                          |
| `create_snippet`  | `snippets:write` | Save a snippet                            |

Only tools your token's scopes allow are listed. Articles and snippets created
through MCP fire webhooks like any other.

Claude Code:

```sh
claude mcp add --transport http devconnect https://api.example.com/mcp \
  --header "Authorization: Bearer dc_pat_..."
```

Other clients (Cursor, VS Code, Claude Desktop via `mcp-remote`) take the same
URL and header in their MCP settings.
