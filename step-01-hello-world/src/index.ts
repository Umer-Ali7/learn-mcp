import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

const SERVER_NAME = "learn-mcp-step-01";
const SERVER_VERSION = "1.0.0";

// Input and output schemas are the tool's contract with the model: Zod gives us
// the TypeScript type, the runtime check and the JSON Schema the client sees.
const greetInput = z.object({
  name: z.string().min(1).max(80).describe("The name of the person to greet."),
});

const greetOutput = z.object({
  greeting: z.string(),
});

const getTimeInput = z.object({
  timezone: z
    .string()
    .min(1)
    .max(64)
    .optional()
    .describe(
      'IANA time zone name such as "Asia/Karachi" or "Europe/London". Leave it out for UTC.',
    ),
});

const getTimeOutput = z.object({
  timezone: z.string(),
  isoUtc: z.string(),
  localTime: z.string(),
});

/**
 * Builds a fresh MCP server and registers its tools.
 *
 * `createMcpHandler` calls this once per request. Nothing here may be shared
 * between requests: a module-level server would leak one caller's state into
 * another caller's reply.
 */
function createServer(): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

  server.registerTool(
    "greet",
    {
      title: "Greet someone",
      description:
        "Return a friendly greeting for one person. Use this when the user asks you to greet someone by name.",
      inputSchema: greetInput,
      outputSchema: greetOutput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ name }) => {
      const greeting = `Hello, ${name}! Welcome from Stockroom's MCP server.`;

      return {
        content: [{ type: "text", text: greeting }],
        structuredContent: { greeting },
      };
    },
  );

  server.registerTool(
    "get_time",
    {
      title: "Get the current time",
      description:
        "Return the current date and time in UTC, or in a given IANA time zone. Use this when the user asks what time or date it is.",
      inputSchema: getTimeInput,
      outputSchema: getTimeOutput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ timezone }) => {
      const zone = timezone ?? "UTC";
      const now = new Date();

      let localTime: string;
      try {
        localTime = new Intl.DateTimeFormat("en-GB", {
          timeZone: zone,
          dateStyle: "full",
          timeStyle: "long",
        }).format(now);
      } catch {
        // A bad time zone is the caller's mistake, not a server failure, so
        // return a clear, recoverable error instead of throwing.
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `I don't know the time zone "${zone}". Use an IANA name such as "Asia/Karachi", or omit the argument for UTC.`,
            },
          ],
        };
      }

      return {
        content: [
          { type: "text", text: `Current time in ${zone}: ${localTime}` },
        ],
        structuredContent: {
          timezone: zone,
          isoUtc: now.toISOString(),
          localTime,
        },
      };
    },
  );

  return server;
}

// Created once, when the Worker starts. The handler holds no request data:
// every call goes through createServer, so any copy of the Worker can answer
// any request.
const handler = createMcpHandler(createServer);

// Export an object with fetch(), not the callable itself: Wrangler would treat
// a function default export as a WorkerEntrypoint class.
export default {
  fetch(request, env, ctx) {
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
