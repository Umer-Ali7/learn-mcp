import { env } from "cloudflare:workers";
import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";

// Every 2026-07-28 request carries its own envelope, so there is no handshake
// to run before these calls. Both keys are required by the spec.
const PROTOCOL_VERSION = "2026-07-28";

type ToolResult = {
  content: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

type JsonRpcResponse = {
  result?: ToolResult;
  error?: { code: number; message: string };
};

let nextRequestId = 1;

// `ExportedHandler.fetch` is typed with the incoming Cloudflare request shape,
// so build requests with the matching generic.
const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;

/**
 * Sends one MCP `tools/call` request through the Worker's real `fetch` export.
 */
async function callTool(
  name: string,
  args: Record<string, unknown>,
): Promise<ToolResult> {
  const request = new IncomingRequest("https://example.com/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      // The spec requires the header to agree with the body's envelope version.
      "mcp-protocol-version": PROTOCOL_VERSION,
      // SEP-2243 mirror headers let the edge route a request without reading the body.
      "mcp-method": "tools/call",
      "mcp-name": name,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: nextRequestId++,
      method: "tools/call",
      params: {
        name,
        arguments: args,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });

  // Each request gets its own execution context, just as it would in production.
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);

  if (response.status !== 200) {
    throw new Error(
      `Expected 200, got ${response.status}: ${await response.text()}`,
    );
  }

  const payload = (await response.json()) as JsonRpcResponse;
  if (payload.error) {
    throw new Error(`MCP error ${payload.error.code}: ${payload.error.message}`);
  }
  if (!payload.result) {
    throw new Error("MCP response had no result");
  }
  return payload.result;
}

describe("greet", () => {
  it("returns each caller's own name when 20 calls run at once", async () => {
    const names = [
      "Ada",
      "Grace",
      "Alan",
      "Katherine",
      "Linus",
      "Margaret",
      "Dennis",
      "Barbara",
      "Ken",
      "Frances",
      "Bjarne",
      "Radia",
      "Tim",
      "Anita",
      "Guido",
      "Shafi",
      "Vint",
      "Adele",
      "Donald",
      "Sophie",
    ];

    const results = await Promise.all(
      names.map((name) => callTool("greet", { name })),
    );

    results.forEach((result, index) => {
      const name = names[index]!;
      const greeting = `Hello, ${name}! Welcome from Stockroom's MCP server.`;

      // The reply must be exactly this caller's greeting...
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toEqual({ greeting });
      expect(result.content).toEqual([{ type: "text", text: greeting }]);

      // ...and must not mention any other caller's name.
      const text = result.content[0]?.text ?? "";
      for (const other of names) {
        if (other !== name) {
          expect(text).not.toContain(other);
        }
      }
    });
  });
});

describe("get_time", () => {
  it("defaults to UTC when no timezone is given", async () => {
    const result = await callTool("get_time", {});
    const data = result.structuredContent as {
      timezone: string;
      isoUtc: string;
      localTime: string;
    };

    expect(result.isError).toBeFalsy();
    expect(data.timezone).toBe("UTC");
    expect(data.isoUtc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(data.localTime).toContain(String(new Date().getUTCFullYear()));
  });

  it("returns the time in a valid IANA timezone", async () => {
    const result = await callTool("get_time", { timezone: "Asia/Karachi" });
    const data = result.structuredContent as {
      timezone: string;
      isoUtc: string;
      localTime: string;
    };

    expect(result.isError).toBeFalsy();
    expect(data.timezone).toBe("Asia/Karachi");
    expect(data.isoUtc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(data.localTime).toContain(String(new Date().getUTCFullYear()));
  });

  it("returns a clear error for an invalid timezone", async () => {
    const result = await callTool("get_time", { timezone: "Mars/Olympus" });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(result.content[0]?.text).toContain("Mars/Olympus");
    expect(result.content[0]?.text).toContain("IANA");
  });
});
