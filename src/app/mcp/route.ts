import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { userFromToken } from "@/server/auth";
import { createMcpServer } from "@/server/mcp";

/**
 * The MCP endpoint (Streamable HTTP). Each request brings its own token and nothing is kept
 * between requests, so it does not matter which Vercel server answers.
 */
export async function POST(request: NextRequest) {
  const db = getDb();
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const user = await userFromToken(db, token, "mcp");
  if (!user) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "A valid bearer token is required." } },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }

  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await createMcpServer(db, user).connect(transport);
  return transport.handleRequest(request);
}
