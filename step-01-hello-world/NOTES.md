# Step 01 Notes

Live MCP endpoint: https://learn-mcp-step-01.umerali-mcp.workers.dev/mcp

## What I built

A remote MCP server called `learn-mcp-step-01`, built with TypeScript and the
Cloudflare `createMcpHandler` from `agents/mcp/server`, deployed as a Worker on
my own Cloudflare account. Clients reach it over Streamable HTTP at `/mcp`, so
there is nothing to install on the user's machine: I added the URL once as a
connector in Claude and as a custom MCP server in ChatGPT.

It exposes two tools:

- `greet` takes a `name` and returns a friendly greeting, both as text and as
  structured content.
- `get_time` returns the current date and time in UTC by default, or in any IANA
  time zone such as `Asia/Karachi`. An unknown zone comes back as a clear,
  recoverable error instead of a crash.

`greet` is the tool I used to prove the server works in both clients.

## Choices I made

- **One handler, a fresh server per request.** `createMcpHandler` is created
  once at module level, but the server and its tools are built inside
  `createServer()`, which the handler calls for every request. Nothing at module
  level holds request data, so concurrent callers can't see each other's names
  or times.
- **A contract per tool.** Every input and output is a Zod 4 `z.object(...)`
  schema, which gives the TypeScript type, the runtime check and the JSON
  Schema the model reads.
- **Tools described for the model.** Names, titles and descriptions say when to
  use each tool, not just what it does.
- **Honest annotations.** Both tools are read-only, non-destructive, idempotent
  and closed-world.
- **Small, recoverable errors.** A bad time zone returns `isError` with
  instructions on the correct format, so the model can retry instead of the
  request failing.
- **Pinned versions.** `@modelcontextprotocol/server` 2.4.0, `agents` 0.35.1,
  `zod` 4.6.7 and `wrangler` 4.172.1, with no Node compatibility flag.

## How to run, test and deploy

From inside `step-01-hello-world/`:

```bash
npm install
npm run dev       # local Worker on http://localhost:8787/mcp
npm test          # Vitest in the Workers runtime
npm run typecheck # wrangler types && tsc
npm run deploy    # wrangler deploy
```

I checked the local server with the MCP Inspector (listing the tools and calling
`greet`) before deploying, and the tests cover a 20-way concurrent `greet` run
and three `get_time` cases (default UTC, a named zone, an invalid zone).

## Verification

- MCP Inspector: listed `greet` and `get_time` and called `greet` successfully.
- 20 concurrent `greet` calls in the test suite: each reply had its own name.
- Claude (claude.ai free plan): connector added, both tools listed and called.
- ChatGPT (free plan, custom MCP server): both tools listed and called.
- Live endpoint above answered from both clients after deployment.

## Practice

Practice: _write your own answers here before opening the answers, e.g._
`Practice: 1 B, 2 D, 3 A, …`

## Reflection

- What I learned: _write this in your own words._
- What was hard and how I got past it: _write this in your own words._
- What I will learn next on my own: _write this in your own words._
