# SFL Fantasy

A fantasy-football web app for the **Student Football League (Amsterdam)** — a
real amateur league. Built with **Next.js (App Router)**, **TypeScript**, and
**Tailwind CSS**.

This repo is currently at the foundational-setup stage: project scaffold plus an
isolated API adapter and a page to verify it.

## Getting started

```bash
npm install
npm run dev
```

Then open <http://localhost:3000>.

- `/` — landing page with a link to the API test page.
- `/api-test` — calls every adapter function and renders the raw normalized
  result.

### What you should see on `/api-test`

Four cards: **Groups**, **List**, **Player stats**, and **Matchdays**. Because
`SFLEAGUE_API_BASE` in `lib/sfleague/api.ts` is still a **placeholder URL**, each
card will currently show a typed **error** result (e.g. `network` or
`not_found`) rather than data — and that's the expected, healthy outcome at this
stage. The important things to verify:

- The page renders without crashing — no adapter call ever throws.
- Each card shows a well-formed `ApiResult` JSON object with a `success` flag,
  an `error` kind on failure, and a `source` URL.

Once the real base URL and field names are confirmed, the same cards will show
normalized data with no other code changes.

## Project structure

```
app/            App Router pages
  page.tsx        Landing page
  api-test/       Dev page that exercises the API adapter
  layout.tsx
  globals.css
components/      Reusable UI components
lib/
  sfleague/
    api.ts        ← the external API adapter (see below)
```

## Architecture: the SFL API adapter is the single source of truth

`lib/sfleague/api.ts` is the **only** place in the codebase that is allowed to
talk to the external SFL API. This is a hard architectural rule:

- **No other module may call the SFL API directly** — not components, not
  pages, not other lib modules. They import typed functions from this adapter
  instead.
- The adapter **normalizes** raw upstream payloads into local TypeScript types
  (`Group`, `ListEntry`, `PlayerStats`, `Matchday`, …). The rest of the app
  depends on _our_ shapes, never the upstream wire format.
- Every fetch function returns a typed `ApiResult<T>` and **never throws** to
  the caller. Callers branch on `result.success`. Non-200 responses, network
  failures, timeouts, and bad JSON are all returned as typed errors. The
  `matchdays` endpoint's occasional `404` is handled as a normal
  `error: "not_found"` outcome.

Why this matters: when the upstream API changes its field names, base URL, or
error behavior, there is exactly **one file to update**. The rest of the app is
insulated from it.

### Endpoints wrapped

| Function             | Endpoint                          | Returns               |
| -------------------- | --------------------------------- | --------------------- |
| `fetchGroups()`      | `groups`                          | `Group[]`             |
| `fetchList()`        | `list`                            | `ListEntry[]`         |
| `fetchPlayerStats()` | `player-stats?page=N&page_size=M` | `PlayerStatsPage`     |
| `fetchMatchdays()`   | `matchdays` (may 404)             | `Matchday[]`          |

### Before this is production-ready

Search `lib/sfleague/api.ts` for:

- `TODO(config)` — set the real `SFLEAGUE_API_BASE` (move it to an env var).
- `TODO(field-map)` — confirm the exact upstream field names; the adapter
  currently tolerates several likely names defensively.
