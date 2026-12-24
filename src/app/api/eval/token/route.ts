import { type NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { evalProfileSchema } from "@/lib/validation";
import { createEvalUser } from "@/server/auth";
import { readBody } from "@/server/http";

/** Required by the brief: makes a fresh user with this profile and returns their MCP token. */
export async function POST(request: NextRequest) {
  const { data, response } = await readBody(request, evalProfileSchema);
  return response ?? NextResponse.json({ token: await createEvalUser(getDb(), data) });
}
